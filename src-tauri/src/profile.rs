//! Data profiles. `READING_EPUB_PROFILE=test` makes the app keep its database, cover cache, fs
//! scope and WebView data under `profiles/test/`, so automated tests never touch the user's
//! Library and can run next to the user's own instance. Without the variable everything stays
//! at the default locations.

use std::path::PathBuf;

pub const PROFILE_ENV: &str = "READING_EPUB_PROFILE";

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

/// Parses the variable's value; unset, empty or "default" means the default profile.
pub fn parse(value: Option<&str>) -> Result<Option<Profile>, String> {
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
        Err(format!(
            "{PROFILE_ENV}={name:?} is not a valid profile name (use 1-32 characters: a-z, 0-9, -)"
        ))
    }
}

pub fn from_env() -> Result<Option<Profile>, String> {
    parse(std::env::var(PROFILE_ENV).ok().as_deref())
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
}
