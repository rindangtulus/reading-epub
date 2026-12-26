//! One app per data profile. Opening the app again shows the window that is already open.
//!
//! Each profile has a named mutex, held by the running app until its process ends (also when it
//! crashes), and two named events: `show` asks the running app for its window, `shown` is its
//! answer. A second start asks and waits for whichever comes first: the answer (it then quits), or
//! the mutex, when the app was just closing or restarting (it then starts as usual). Nothing
//! network-like is involved, and the names carry the app identifier, so builds with another
//! identifier never meet. tauri-plugin-single-instance has one lock per identifier, which would
//! keep the profiles from running side by side.
//!
//! Windows only; elsewhere every start is the first.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

/// How long a second start waits. Covers a slow start (backup and migrations come before the
/// window) and a close that is still saving.
pub const ANSWER_TIMEOUT: Duration = Duration::from_secs(10);

pub enum Claim {
    /// This is the only app of its profile now.
    First(Arc<Instance>),
    /// The running app has shown its window; this one can quit.
    Shown,
    /// An app of this profile runs, but it didn't answer.
    NoAnswer,
}

pub struct Instance {
    #[cfg(windows)]
    objects: windows::Objects,
    /// Set once the app closes or restarts: from then on it doesn't answer, so that a new start
    /// waits for its turn instead of quitting for a window that is about to go.
    leaving: AtomicBool,
}

impl Instance {
    pub fn leave(&self) {
        self.leaving.store(true, Ordering::SeqCst);
    }

    fn leaving(&self) -> bool {
        self.leaving.load(Ordering::SeqCst)
    }

    /// Calls `show` (on its own thread) each time another start asks for the window. It should
    /// call `answer` once the window is up, from the thread that owns it: an app that hangs then
    /// doesn't answer.
    pub fn listen(self: &Arc<Self>, show: impl Fn(Arc<Self>) + Send + 'static) {
        #[cfg(windows)]
        {
            let this = Arc::clone(self);
            std::thread::spawn(move || {
                while this.objects.wait_for_request() {
                    if !this.leaving() {
                        show(Arc::clone(&this));
                    }
                }
            });
        }
        #[cfg(not(windows))]
        let _ = show;
    }

    pub fn answer(&self) {
        #[cfg(windows)]
        if !self.leaving() {
            self.objects.answer();
        }
    }
}

/// `identifier` and `profile` name the lock, see above.
pub fn claim(identifier: &str, profile: Option<&str>, timeout: Duration) -> Claim {
    #[cfg(windows)]
    {
        windows::claim(&format!("{identifier}.{}", profile.unwrap_or_default()), timeout)
    }
    #[cfg(not(windows))]
    {
        let _ = (identifier, profile, timeout);
        Claim::First(Arc::new(Instance { leaving: AtomicBool::new(false) }))
    }
}

#[cfg(windows)]
mod windows {
    use std::ptr::{null, null_mut};
    use std::time::Instant;

    use windows_sys::Win32::Foundation::{
        ERROR_ACCESS_DENIED, GetLastError, HANDLE, WAIT_ABANDONED_0, WAIT_OBJECT_0,
    };
    use windows_sys::Win32::System::Threading::{
        CreateEventW, CreateMutexW, INFINITE, ResetEvent, SetEvent, WaitForMultipleObjects, WaitForSingleObject,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{ASFW_ANY, AllowSetForegroundWindow};

    use super::*;

    /// Asking again now and then: the running app may have been replaced by a new one meanwhile.
    const ASK_EVERY: Duration = Duration::from_millis(500);

    /// Kernel objects, kept open until the process ends.
    pub struct Objects {
        mutex: HANDLE,
        show: HANDLE,
        shown: HANDLE,
    }

    // SAFETY: handles of kernel objects may be used from any thread; the mutex is only taken (by the
    // thread that calls `claim`) and never released before that thread ends.
    unsafe impl Send for Objects {}
    unsafe impl Sync for Objects {}

    impl Objects {
        /// `Local\`: per login session, like the app's windows.
        fn open(key: &str) -> Result<Self, u32> {
            let name = |kind: &str| -> Vec<u16> { format!("Local\\{key}.{kind}\0").encode_utf16().collect() };
            let check = |handle: HANDLE| if handle.is_null() { Err(unsafe { GetLastError() }) } else { Ok(handle) };
            // SAFETY: the names are NUL-terminated and outlive the calls; default security. The
            // events reset themselves when a wait takes them.
            unsafe {
                Ok(Self {
                    mutex: check(CreateMutexW(null(), 0, name("instance").as_ptr()))?,
                    show: check(CreateEventW(null(), 0, 0, name("show").as_ptr()))?,
                    shown: check(CreateEventW(null(), 0, 0, name("shown").as_ptr()))?,
                })
            }
        }

        pub fn wait_for_request(&self) -> bool {
            // SAFETY: valid handle.
            unsafe { WaitForSingleObject(self.show, INFINITE) == WAIT_OBJECT_0 }
        }

        pub fn answer(&self) {
            // SAFETY: valid handle.
            unsafe { SetEvent(self.shown) };
        }
    }

    pub fn claim(key: &str, timeout: Duration) -> Claim {
        let objects = match Objects::open(key) {
            Ok(objects) => objects,
            // They exist, but belong to an app that was started as administrator.
            Err(ERROR_ACCESS_DENIED) => return Claim::NoAnswer,
            Err(code) => {
                eprintln!("instance lock not available (error {code}); starting without it");
                return Claim::First(Arc::new(Instance {
                    objects: Objects { mutex: null_mut(), show: null_mut(), shown: null_mut() },
                    leaving: AtomicBool::new(true),
                }));
            }
        };
        // SAFETY: valid handles throughout. An abandoned mutex (its app is gone) is ours as well.
        let taken = unsafe { WaitForSingleObject(objects.mutex, 0) };
        if !matches!(taken, WAIT_OBJECT_0 | WAIT_ABANDONED_0) {
            let deadline = Instant::now() + timeout;
            // An answer nobody waited for any more isn't meant for this start.
            unsafe { ResetEvent(objects.shown) };
            loop {
                let left = deadline.saturating_duration_since(Instant::now());
                if left.is_zero() {
                    return Claim::NoAnswer;
                }
                // SAFETY: this process was just started by the user, so it may hand on the right to
                // come to the front.
                let answer = unsafe {
                    AllowSetForegroundWindow(ASFW_ANY);
                    SetEvent(objects.show);
                    let handles = [objects.mutex, objects.shown];
                    WaitForMultipleObjects(2, handles.as_ptr(), 0, left.min(ASK_EVERY).as_millis() as u32)
                };
                const SHOWN: u32 = WAIT_OBJECT_0 + 1;
                match answer {
                    WAIT_OBJECT_0 | WAIT_ABANDONED_0 => break,
                    SHOWN => return Claim::Shown,
                    _ => {}
                }
            }
        }
        Claim::First(Arc::new(Instance { objects, leaving: AtomicBool::new(false) }))
    }

    #[cfg(test)]
    mod tests {
        use std::sync::mpsc::{Sender, channel};
        use std::thread::{JoinHandle, spawn};

        use super::*;
        use crate::instance::claim;

        const SOON: Duration = Duration::from_millis(300);
        const LONG: Duration = Duration::from_secs(10);

        fn id(test: &str) -> String {
            format!("test.{}.{test}", std::process::id())
        }

        /// A running app: a thread that holds the lock until told to end (the end of a thread
        /// abandons its mutex, as the end of a process does).
        fn app(id: &str, profile: Option<&'static str>) -> (Arc<Instance>, Sender<()>, JoinHandle<()>) {
            let (id, (tell, told), (end, ended)) = (id.to_owned(), channel(), channel());
            let thread = spawn(move || {
                let Claim::First(instance) = claim(&id, profile, SOON) else { panic!("not the first") };
                tell.send(instance).unwrap();
                let _ = ended.recv();
            });
            (told.recv().unwrap(), end, thread)
        }

        #[test]
        fn a_second_start_gets_the_window_shown() {
            let id = id("shown");
            let (instance, _end, _thread) = app(&id, None);
            let (tell, asked) = channel();
            instance.listen(move |i| {
                let _ = tell.send(());
                i.answer();
            });
            for _ in 0..3 {
                assert!(matches!(claim(&id, None, LONG), Claim::Shown));
                asked.recv().unwrap();
            }
        }

        #[test]
        fn a_hanging_app_is_reported() {
            let id = id("hangs");
            let (instance, _end, _thread) = app(&id, None);
            assert!(matches!(claim(&id, None, SOON), Claim::NoAnswer));
            // Its answer to that start comes too late, and must not send the next one away.
            instance.answer();
            assert!(matches!(claim(&id, None, SOON), Claim::NoAnswer));
        }

        #[test]
        fn a_start_during_the_close_takes_over() {
            let id = id("closing");
            let (instance, end, thread) = app(&id, None);
            instance.listen(|i| i.answer());
            instance.leave();
            let next = spawn(move || matches!(claim(&id, None, LONG), Claim::First(_)));
            std::thread::sleep(SOON);
            assert!(!next.is_finished());
            end.send(()).unwrap();
            thread.join().unwrap();
            assert!(next.join().unwrap());
        }

        #[test]
        fn profiles_and_identifiers_do_not_meet() {
            let id = id("profiles");
            let _user = app(&id, None);
            let _dev = app(&id, Some("dev"));
            let _test = app(&id, Some("test"));
            let _other = app(&format!("{id}.uji"), None);
        }
    }
}
