//! Data profiles. `READING_EPUB_PROFILE=test` makes the app keep its database, cover cache, fs
//! scope and WebView data under `profiles/test/`, so automated tests never touch the user's
//! Library and can run next to the user's own instance. Without the variable a release build uses
//! the default locations (the user's Library), and a debug build (`npm run tauri dev`) the "dev"
//! profile: only release builds can open the user's Library.

use std::path::PathBuf;

pub const PROFILE_ENV: &str = "READING_EPUB_PROFILE";
/// The profile of debug builds when the variable names none.
const DEV_PROFILE: &str = "dev";

/// A validated profile name: 1–32 characters of `a-z`, `0-9` and `-`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Profile(String);

impl Profile {
    pub fn name(&self) -> &str {
        &self.0
    }

    /// Relative folder of this profile inside the app's data directories.
    pub fn subdir(&self) -> PathBuf {
        PathBuf::from("profiles").join(&self.0)
    }
}

/// The variable holds a name that isn't a valid profile; the app must not start (its data would
/// land somewhere unexpected).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InvalidProfile(pub String);

impl InvalidProfile {
    /// For the terminal.
    pub fn message(&self) -> String {
        format!(
            "{PROFILE_ENV}={:?} is not a valid profile name (use 1-32 characters: a-z, 0-9, -)",
            self.0
        )
    }

    /// For the dialog shown before the app quits (in Indonesian, like the rest of the app).
    pub fn dialog_text(&self) -> String {
        let shown: String = self.0.chars().take(64).flat_map(char::escape_default).collect();
        format!(
            // The rule on its own line: a wrapped line could break inside "0–9".
            "{PROFILE_ENV}=\"{shown}\" bukan nama profil yang valid.\nPakai 1–32 karakter: \
             a–z, 0–9, dan tanda -.\n\nApp tidak dibuka supaya data tidak tersimpan di tempat \
             yang salah."
        )
    }
}

/// Parses the variable's value; unset, empty or "default" means the default profile.
pub fn parse(value: Option<&str>) -> Result<Option<Profile>, InvalidProfile> {
    let Some(name) = value.map(str::trim).filter(|v| !v.is_empty() && *v != "default") else {
        return Ok(None);
    };
    let valid = name.len() <= 32
        && name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    if valid {
        Ok(Some(Profile(name.to_owned())))
    } else {
        Err(InvalidProfile(name.to_owned()))
    }
}

/// The profile to run with. In a debug build this is never the default one, not even when the
/// variable asks for it by name.
fn choose(value: Option<&str>, debug_build: bool) -> Result<Option<Profile>, InvalidProfile> {
    Ok(parse(value)?.or_else(|| debug_build.then(|| Profile(DEV_PROFILE.to_owned()))))
}

pub fn from_env() -> Result<Option<Profile>, InvalidProfile> {
    // Not UTF-8: refuse it like any other bad name, never fall back to another profile.
    let value = std::env::var_os(PROFILE_ENV).map(|v| v.to_string_lossy().into_owned());
    choose(value.as_deref(), cfg!(debug_assertions))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_profile() {
        assert_eq!(parse(None), Ok(None));
        assert_eq!(parse(Some("")), Ok(None));
        assert_eq!(parse(Some("  ")), Ok(None));
        assert_eq!(parse(Some("default")), Ok(None));
    }

    #[test]
    fn debug_builds_never_open_the_users_library() {
        for value in [None, Some(""), Some("  "), Some("default")] {
            assert_eq!(choose(value, true).unwrap().unwrap().name(), "dev");
            assert_eq!(choose(value, false), Ok(None));
        }
        assert_eq!(choose(Some("test"), true).unwrap().unwrap().name(), "test");
        assert_eq!(choose(Some("test"), false).unwrap().unwrap().name(), "test");
        assert!(choose(Some("../x"), true).is_err());
        // Tests are a debug build themselves.
        assert!(from_env().unwrap().is_some());
    }

    #[test]
    fn named_profiles() {
        let p = parse(Some("test")).unwrap().unwrap();
        assert_eq!(p.name(), "test");
        assert_eq!(p.subdir(), PathBuf::from("profiles").join("test"));
        assert!(parse(Some("perf-2")).unwrap().is_some());
    }

    #[test]
    fn rejects_unsafe_names() {
        for bad in ["../x", "Test", "a/b", "a\\b", "te st", "x.y", &"a".repeat(33)] {
            assert!(parse(Some(bad)).is_err(), "{bad} should be rejected");
        }
    }

    #[test]
    fn explains_an_invalid_name() {
        let err = parse(Some("Uji Saya")).unwrap_err();
        assert_eq!(err, InvalidProfile("Uji Saya".into()));
        assert!(err.message().contains("\"Uji Saya\" is not a valid profile name"));
        let text = err.dialog_text();
        assert!(text.starts_with("READING_EPUB_PROFILE=\"Uji Saya\" bukan nama profil yang valid."));
        assert!(text.contains("\nPakai 1–32 karakter: a–z, 0–9, dan tanda -.\n"));
        assert!(text.contains("App tidak dibuka"));
        // Control characters and very long names stay readable in the dialog.
        let odd = InvalidProfile(format!("a\nb{}", "x".repeat(100))).dialog_text();
        assert!(odd.contains("a\\nb") && !odd.contains(&"x".repeat(70)));
    }
}
