//! Opt-in check against one release feed. Nothing is downloaded or installed.
//!
//! [`RELEASES_URL`] is the only feed address. It points at the public
//! `latest.json` on DreamCatcher-releases. A failed read is
//! "Couldn't check for updates" plus the reason, never "You're up to date".

use serde::Deserialize;
use std::cmp::Ordering;
use std::time::Duration;

/// The only update feed.
pub const RELEASES_URL: &str =
    "https://github.com/MontarxDev/DreamCatcher-releases/releases/latest/download/latest.json";

const RELEASE_PAGE_PREFIX: &str =
    "https://github.com/MontarxDev/DreamCatcher-releases/releases/tag/";
const CHECK_FAILED: &str = "Couldn't check for updates";
const UP_TO_DATE: &str = "You're up to date";
const NO_STABLE: &str = "No stable release found";

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheck {
    pub outcome: String,
    pub message: String,
    pub latest_version: Option<String>,
    pub page_url: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GhRelease {
    tag_name: String,
    #[serde(default)]
    draft: bool,
}

/// A hand-published feed. See `docs/updates.md`. The GitHub API shape stays supported.
#[derive(Debug, Deserialize)]
struct ReleaseManifest {
    version: String,
    url: String,
    sha256: String,
    notes: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct StableRelease {
    version: (u64, u64, u64),
    tag: String,
}

pub fn couldnt_check(reason: &str) -> UpdateCheck {
    UpdateCheck {
        outcome: "unreachable".into(),
        message: format!("{CHECK_FAILED}. {reason}"),
        latest_version: None,
        page_url: None,
    }
}

fn reason_for_status(status: u16) -> String {
    match status {
        401 => "The release feed refused an anonymous request (401).".into(),
        403 => "The release feed refused the request (403).".into(),
        404 => "The release feed is not publicly readable (404).".into(),
        0 => "The release feed could not be reached.".into(),
        _ => format!("The release feed returned HTTP {status}."),
    }
}

/// `test-*` tags are pre-releases and are ignored. Other tags must be `X.Y.Z`
/// with an optional leading `v`.
pub fn parse_stable_tag(tag: &str) -> Option<(u64, u64, u64)> {
    let tag = tag.trim();
    if tag.is_empty() {
        return None;
    }
    let bare = tag
        .strip_prefix('v')
        .or_else(|| tag.strip_prefix('V'))
        .unwrap_or(tag);
    if bare.starts_with("test-") {
        return None;
    }
    let mut parts = bare.split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next()?.parse().ok()?;
    let patch = parts.next()?.parse().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor, patch))
}

fn newest_stable(releases: &[GhRelease]) -> Option<StableRelease> {
    let mut best: Option<StableRelease> = None;
    for release in releases {
        if release.draft {
            continue;
        }
        let Some(version) = parse_stable_tag(&release.tag_name) else {
            continue;
        };
        let replace = match &best {
            None => true,
            Some(current) => version > current.version,
        };
        if replace {
            best = Some(StableRelease {
                version,
                tag: release.tag_name.clone(),
            });
        }
    }
    best
}

fn release_page(tag: &str) -> Option<String> {
    if tag.is_empty()
        || tag
            .chars()
            .any(|c| c.is_whitespace() || matches!(c, '/' | '\\' | '?' | '#' | '"' | '\''))
    {
        return None;
    }
    Some(format!("{RELEASE_PAGE_PREFIX}{tag}"))
}

fn manifest_is_usable(manifest: &ReleaseManifest) -> bool {
    let sha = manifest.sha256.trim();
    let url = manifest.url.trim();
    parse_stable_tag(manifest.version.trim()).is_some()
        && sha.len() == 64
        && sha.chars().all(|c| c.is_ascii_hexdigit())
        && url.starts_with("https://")
        && !url.chars().any(|c| c.is_whitespace())
}

fn interpret_manifest(manifest: &ReleaseManifest, current: &str) -> UpdateCheck {
    if !manifest_is_usable(manifest) {
        return couldnt_check("The release manifest is incomplete.");
    }
    let Some(latest) = parse_stable_tag(manifest.version.trim()) else {
        return couldnt_check("The release manifest is incomplete.");
    };
    let shown = format_version(latest);
    let notes = manifest.notes.trim();
    let note = if notes.is_empty() {
        String::new()
    } else {
        format!(" {}", notes.chars().take(240).collect::<String>())
    };
    let Some(current_version) = parse_stable_tag(current) else {
        return UpdateCheck {
            outcome: "unreachable".into(),
            message: format!("{CHECK_FAILED}. This build's version could not be compared."),
            latest_version: Some(shown),
            page_url: Some(manifest.url.trim().to_string()),
        };
    };
    if current_version.cmp(&latest) == Ordering::Less {
        return UpdateCheck {
            outcome: "available".into(),
            message: format!("Version {shown} is available.{note} SHA-256 {}.", manifest.sha256.trim()),
            latest_version: Some(shown),
            page_url: Some(manifest.url.trim().to_string()),
        };
    }
    UpdateCheck {
        outcome: "up_to_date".into(),
        message: UP_TO_DATE.into(),
        latest_version: Some(shown),
        page_url: None,
    }
}

pub fn interpret_release_response(status: u16, body: &str, current: &str) -> UpdateCheck {
    if status != 200 {
        return couldnt_check(&reason_for_status(status));
    }
    if let Ok(manifest) = serde_json::from_str::<ReleaseManifest>(body) {
        if manifest.version.trim().is_empty() && manifest.url.trim().is_empty() {
            return couldnt_check("The release feed did not return a release list.");
        }
        return interpret_manifest(&manifest, current);
    }
    let releases: Vec<GhRelease> = match serde_json::from_str(body) {
        Ok(value) => value,
        Err(_) => return couldnt_check("The release feed did not return a release list."),
    };
    let Some(latest) = newest_stable(&releases) else {
        return UpdateCheck {
            outcome: "no_stable".into(),
            message: NO_STABLE.into(),
            latest_version: None,
            page_url: None,
        };
    };
    let Some(current_version) = parse_stable_tag(current) else {
        return UpdateCheck {
            outcome: "unreachable".into(),
            message: format!("{CHECK_FAILED}. This build's version could not be compared."),
            latest_version: Some(format_version(latest.version)),
            page_url: release_page(&latest.tag),
        };
    };
    if current_version.cmp(&latest.version) == Ordering::Less {
        let shown = format_version(latest.version);
        return UpdateCheck {
            outcome: "available".into(),
            message: format!("Version {shown} is available"),
            latest_version: Some(shown),
            page_url: release_page(&latest.tag),
        };
    }
    UpdateCheck {
        outcome: "up_to_date".into(),
        message: UP_TO_DATE.into(),
        latest_version: Some(format_version(latest.version)),
        page_url: None,
    }
}

fn format_version(version: (u64, u64, u64)) -> String {
    format!("{}.{}.{}", version.0, version.1, version.2)
}

pub fn fetch_and_classify(current: &str) -> UpdateCheck {
    match ureq::get(RELEASES_URL)
        .timeout(Duration::from_secs(8))
        .set("User-Agent", "DreamCatcher")
        .set("Accept", "application/vnd.github+json")
        .call()
    {
        Ok(response) => {
            let status = response.status();
            let body = response.into_string().unwrap_or_default();
            interpret_release_response(status, &body, current)
        }
        Err(ureq::Error::Status(code, response)) => {
            let body = response.into_string().unwrap_or_default();
            interpret_release_response(code, &body, current)
        }
        Err(_) => couldnt_check("The release feed could not be reached."),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const CURRENT: &str = "0.2.0";

    #[test]
    fn ignores_test_prereleases_and_picks_the_highest_stable_tag() {
        assert!(parse_stable_tag("test-installed-feel-abc").is_none());
        assert!(parse_stable_tag("vtest-1.0.0").is_none());
        assert_eq!(parse_stable_tag("v0.10.0"), Some((0, 10, 0)));
        assert_eq!(parse_stable_tag("0.2.0"), Some((0, 2, 0)));
        assert!(parse_stable_tag("0.2.0-beta").is_none());

        let body = r#"[
            {"tag_name":"test-installed-feel-abc","prerelease":true},
            {"tag_name":"v0.2.1","prerelease":false},
            {"tag_name":"v0.10.0","prerelease":true},
            {"tag_name":"v0.3.0","draft":true}
        ]"#;
        let result = interpret_release_response(200, body, CURRENT);
        assert_eq!(result.outcome, "available");
        assert_eq!(result.latest_version.as_deref(), Some("0.10.0"));
        assert_eq!(result.message, "Version 0.10.0 is available");
        assert_eq!(
            result.page_url.as_deref(),
            Some("https://github.com/MontarxDev/DreamCatcher-releases/releases/tag/v0.10.0")
        );
        assert!(!result.message.contains("up to date"));
    }

    #[test]
    fn equal_or_newer_local_version_is_up_to_date() {
        let body = r#"[{"tag_name":"v0.2.0"}]"#;
        let result = interpret_release_response(200, body, CURRENT);
        assert_eq!(result.outcome, "up_to_date");
        assert_eq!(result.message, "You're up to date");
        assert!(result.page_url.is_none());

        let older = r#"[{"tag_name":"v0.1.9"}]"#;
        assert_eq!(
            interpret_release_response(200, older, CURRENT).outcome,
            "up_to_date"
        );
    }

    #[test]
    fn http_404_says_the_feed_is_not_publicly_readable() {
        let body = r#"{"message":"Not Found"}"#;
        let result = interpret_release_response(404, body, CURRENT);
        assert_eq!(result.outcome, "unreachable");
        assert_eq!(
            result.message,
            "Couldn't check for updates. The release feed is not publicly readable (404)."
        );
        assert!(!result.message.to_lowercase().contains("up to date"));
    }

    #[test]
    fn http_401_names_the_refusal() {
        let result = interpret_release_response(401, "", CURRENT);
        assert_eq!(
            result.message,
            "Couldn't check for updates. The release feed refused an anonymous request (401)."
        );
        assert!(!result.message.to_lowercase().contains("up to date"));
    }

    #[test]
    fn transport_failures_and_junk_are_never_up_to_date() {
        assert_eq!(
            interpret_release_response(0, "", CURRENT).message,
            "Couldn't check for updates. The release feed could not be reached."
        );
        assert_eq!(
            interpret_release_response(403, "", CURRENT).message,
            "Couldn't check for updates. The release feed refused the request (403)."
        );
        assert_eq!(
            interpret_release_response(500, "", CURRENT).message,
            "Couldn't check for updates. The release feed returned HTTP 500."
        );
        let junk = interpret_release_response(200, "<html>nope</html>", CURRENT);
        assert_eq!(
            junk.message,
            "Couldn't check for updates. The release feed did not return a release list."
        );
        assert!(!junk.message.to_lowercase().contains("up to date"));
        let object = interpret_release_response(200, r#"{"message":"Not Found"}"#, CURRENT);
        assert_eq!(object.outcome, "unreachable");
        assert!(!object.message.to_lowercase().contains("up to date"));
    }

    #[test]
    fn only_test_tags_is_not_up_to_date() {
        let body = r#"[{"tag_name":"test-installed-feel-abc","prerelease":true}]"#;
        let result = interpret_release_response(200, body, CURRENT);
        assert_eq!(result.outcome, "no_stable");
        assert_eq!(result.message, "No stable release found");
        assert_ne!(result.message, "You're up to date");
    }

    #[test]
    fn public_json_manifest_reports_a_newer_version_and_its_sha256() {
        let body = r#"{
            "version": "0.3.0",
            "url": "https://downloads.example.com/DreamCatcher.AppImage",
            "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            "notes": "Typing and export fixes."
        }"#;
        let result = interpret_release_response(200, body, CURRENT);
        assert_eq!(result.outcome, "available");
        assert_eq!(result.latest_version.as_deref(), Some("0.3.0"));
        assert!(result.message.starts_with("Version 0.3.0 is available."));
        assert!(result.message.contains("Typing and export fixes."));
        assert!(result.message.contains("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
        assert_eq!(
            result.page_url.as_deref(),
            Some("https://downloads.example.com/DreamCatcher.AppImage")
        );

        let same = interpret_release_response(
            200,
            r#"{"version":"0.2.0","url":"https://downloads.example.com/a","sha256":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","notes":""}"#,
            CURRENT,
        );
        assert_eq!(same.outcome, "up_to_date");
        assert_eq!(same.message, "You're up to date");
    }

    #[test]
    fn incomplete_manifest_is_couldnt_check_not_up_to_date() {
        let body = r#"{"version":"0.3.0","url":"http://insecure.example/a","sha256":"nope","notes":"x"}"#;
        let result = interpret_release_response(200, body, CURRENT);
        assert_eq!(result.outcome, "unreachable");
        assert!(result.message.starts_with("Couldn't check for updates."));
        assert!(!result.message.to_lowercase().contains("up to date"));
    }

    #[test]
    fn releases_url_is_the_feed_address() {
        assert_eq!(
            RELEASES_URL,
            "https://github.com/MontarxDev/DreamCatcher-releases/releases/latest/download/latest.json"
        );
    }
}
