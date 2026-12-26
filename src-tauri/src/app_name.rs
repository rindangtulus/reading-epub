//! The app's name. `src/app-name.txt` is its only source: the page (src/lib/appName.ts) reads the
//! same file. The identifier `com.rindang.readingepub`, and with it the data folders, never
//! follows the name.

pub const APP_NAME: &str = include_str!("../../src/app-name.txt").trim_ascii();

/// The name shown for a data profile: "Purposetakaan", or "Purposetakaan [test]".
pub fn app_title(profile: Option<&str>) -> String {
    match profile {
        Some(profile) => format!("{APP_NAME} [{profile}]"),
        None => APP_NAME.to_owned(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn titles() {
        assert_eq!(APP_NAME, "Purposetakaan");
        assert_eq!(app_title(None), "Purposetakaan");
        assert_eq!(app_title(Some("test")), "Purposetakaan [test]");
        assert_eq!(app_title(Some("dev")), "Purposetakaan [dev]");
    }

    /// The name may change; where the user's data lives may not.
    #[test]
    fn the_identifier_does_not_follow_the_name() {
        let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(conf["identifier"], "com.rindang.readingepub");
    }
}
