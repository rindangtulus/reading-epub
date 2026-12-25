fn main() {
    // tauri-build only reruns when tauri.conf.json or the capabilities change, so a new icon would
    // reach the exe (and the window) only after a clean build.
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
