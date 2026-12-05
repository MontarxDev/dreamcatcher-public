//! Closed allowlist for the Ollama Linux tarball download.
//! Frontend never supplies URLs or paths used for install.

/// Absolute tool paths (never from FE).
pub const PKEXEC: &str = "/usr/bin/pkexec";
pub const SYSTEMCTL: &str = "/usr/bin/systemctl";

pub const OLLAMA_BASE_URL: &str = "http://127.0.0.1:11434";

pub const URL_AMD64: &str = "https://ollama.com/download/ollama-linux-amd64.tar.zst";
pub const URL_ARM64: &str = "https://ollama.com/download/ollama-linux-arm64.tar.zst";

/// Official checksum manifest, published per GitHub release ("latest" always
/// resolves to the newest tagged release). Used to verify the tarball's
/// SHA256 after download and before the elevated extract/install step, so a
/// same-UID attacker cannot swap the file between download and pkexec.
pub const CHECKSUM_URL_GITHUB: &str =
    "https://github.com/ollama/ollama/releases/latest/download/sha256sum.txt";

/// Closed allowlist of checksum manifest URLs (separate from tarball URLs).
pub const CHECKSUM_URLS: &[&str] = &[CHECKSUM_URL_GITHUB];

/// "latest" redirect used only to learn the current release tag (HEAD, no body).
pub const LATEST_RELEASE_PREFIX: &str = "https://github.com/ollama/ollama/releases/latest/download/";
/// Pinned release assets: `<prefix><tag>/<file>`. Pinning the tag means a resumed
/// download and its checksum always come from the same release.
pub const PINNED_RELEASE_PREFIX: &str = "https://github.com/ollama/ollama/releases/download/";

/// Release tags look like `v0.40.17` (optionally `-rc3`). Anything else is refused.
pub fn is_valid_release_tag(tag: &str) -> bool {
    let Some(rest) = tag.strip_prefix('v') else {
        return false;
    };
    let (ver, rc) = match rest.split_once("-rc") {
        Some((v, rc)) => (v, Some(rc)),
        None => (rest, None),
    };
    let parts: Vec<&str> = ver.split('.').collect();
    let num = |p: &str| !p.is_empty() && p.len() <= 6 && p.chars().all(|c| c.is_ascii_digit());
    parts.len() == 3
        && parts.iter().all(|p| num(p))
        && rc.is_none_or(num)
}

/// Pull the tag out of the `Location` the "latest" redirect points at.
pub fn tag_from_release_location(location: &str) -> Option<String> {
    let rest = location.strip_prefix(PINNED_RELEASE_PREFIX)?;
    let (tag, _file) = rest.split_once('/')?;
    is_valid_release_tag(tag).then(|| tag.to_string())
}

pub fn pinned_asset_url(tag: &str, file: &str) -> Option<String> {
    is_valid_release_tag(tag).then(|| format!("{PINNED_RELEASE_PREFIX}{tag}/{file}"))
}

pub fn pinned_checksum_url(tag: &str) -> Option<String> {
    pinned_asset_url(tag, "sha256sum.txt")
}

fn is_pinned_url_for(url: &str, files: &[&str]) -> bool {
    let Some(rest) = url.strip_prefix(PINNED_RELEASE_PREFIX) else {
        return false;
    };
    match rest.split_once('/') {
        Some((tag, file)) => is_valid_release_tag(tag) && files.contains(&file),
        None => false,
    }
}

/// Static size estimates (compressed tarball); update if official payloads change.
pub const APPROX_TARBALL_AMD64: u64 = 1_600_000_000;
pub const APPROX_TARBALL_ARM64: u64 = 1_500_000_000;

/// Binary candidates for detect (fixed list; not FE PATH shell).
pub const BINARY_CANDIDATES: &[&str] = &["/usr/local/bin/ollama", "/usr/bin/ollama", "/bin/ollama"];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OllamaArch {
    Amd64,
    Arm64,
}

impl OllamaArch {
    pub fn as_str(self) -> &'static str {
        match self {
            OllamaArch::Amd64 => "amd64",
            OllamaArch::Arm64 => "arm64",
        }
    }

    pub fn tarball_url(self) -> &'static str {
        match self {
            OllamaArch::Amd64 => URL_AMD64,
            OllamaArch::Arm64 => URL_ARM64,
        }
    }

    pub fn approx_tarball_bytes(self) -> u64 {
        match self {
            OllamaArch::Amd64 => APPROX_TARBALL_AMD64,
            OllamaArch::Arm64 => APPROX_TARBALL_ARM64,
        }
    }

    pub fn tarball_filename(self) -> &'static str {
        match self {
            OllamaArch::Amd64 => "ollama-linux-amd64.tar.zst",
            OllamaArch::Arm64 => "ollama-linux-arm64.tar.zst",
        }
    }
}

/// Map host arch string / `std::env::consts::ARCH` to supported Ollama arch.
pub fn resolve_arch(host_arch: &str) -> Result<OllamaArch, String> {
    match host_arch {
        "x86_64" | "amd64" => Ok(OllamaArch::Amd64),
        "aarch64" | "arm64" => Ok(OllamaArch::Arm64),
        other => Err(format!(
            "Unsupported architecture for in-app Ollama install: {other}. Supported: amd64, arm64."
        )),
    }
}

pub fn host_arch() -> Result<OllamaArch, String> {
    resolve_arch(std::env::consts::ARCH)
}

/// Reject any URL that is not on the closed allowlist.
pub fn is_allowlisted_url(url: &str) -> bool {
    url == URL_AMD64
        || url == URL_ARM64
        || is_pinned_url_for(
            url,
            &[
                OllamaArch::Amd64.tarball_filename(),
                OllamaArch::Arm64.tarball_filename(),
            ],
        )
}

/// Reject any checksum-manifest URL that is not on the closed allowlist.
/// Kept separate from `is_allowlisted_url` since checksum manifests are a
/// distinct, single-purpose category of allowlisted request.
pub fn is_allowlisted_checksum_url(url: &str) -> bool {
    CHECKSUM_URLS.contains(&url) || is_pinned_url_for(url, &["sha256sum.txt"])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_arch_amd64_aliases() {
        assert_eq!(resolve_arch("x86_64").unwrap(), OllamaArch::Amd64);
        assert_eq!(resolve_arch("amd64").unwrap(), OllamaArch::Amd64);
    }

    #[test]
    fn resolve_arch_arm64_aliases() {
        assert_eq!(resolve_arch("aarch64").unwrap(), OllamaArch::Arm64);
        assert_eq!(resolve_arch("arm64").unwrap(), OllamaArch::Arm64);
    }

    #[test]
    fn resolve_arch_other_errors() {
        let err = resolve_arch("riscv64").unwrap_err();
        assert!(err.contains("Unsupported"));
        assert!(err.contains("riscv64"));
    }

    #[test]
    fn allowlisted_urls_only() {
        assert!(is_allowlisted_url(URL_AMD64));
        assert!(is_allowlisted_url(URL_ARM64));
        assert!(!is_allowlisted_url("https://evil.example/ollama.tar.zst"));
        assert!(!is_allowlisted_url(
            "https://ollama.com/download/ollama-linux-amd64-rocm.tar.zst"
        ));
    }

    #[test]
    fn arch_maps_to_url_and_size() {
        assert_eq!(OllamaArch::Amd64.tarball_url(), URL_AMD64);
        assert_eq!(OllamaArch::Arm64.tarball_url(), URL_ARM64);
        assert!(OllamaArch::Amd64.approx_tarball_bytes() > 0);
        assert!(OllamaArch::Arm64.approx_tarball_bytes() > 0);
    }

    #[test]
    fn allowlisted_checksum_urls_only() {
        assert!(is_allowlisted_checksum_url(CHECKSUM_URL_GITHUB));
        assert!(!is_allowlisted_checksum_url(
            "https://evil.example/sha256sum.txt"
        ));
        assert!(!is_allowlisted_checksum_url(
            "https://ollama.com/download/sha256sum.txt"
        ));
        // Tarball URLs must not be usable as checksum URLs, and vice versa.
        assert!(!is_allowlisted_checksum_url(URL_AMD64));
        assert!(!is_allowlisted_url(CHECKSUM_URL_GITHUB));
    }

    #[test]
    fn release_tags_are_strict() {
        assert!(is_valid_release_tag("v0.40.17"));
        assert!(is_valid_release_tag("v0.5.0-rc3"));
        assert!(!is_valid_release_tag("0.40.17"));
        assert!(!is_valid_release_tag("v0.40"));
        assert!(!is_valid_release_tag("v0.40.17/../x"));
        assert!(!is_valid_release_tag("v0.40.x"));
        assert!(!is_valid_release_tag("v0.40.17-rc"));
    }

    #[test]
    fn tag_parsed_from_latest_redirect() {
        assert_eq!(
            tag_from_release_location(
                "https://github.com/ollama/ollama/releases/download/v0.40.17/ollama-linux-amd64.tar.zst"
            )
            .as_deref(),
            Some("v0.40.17")
        );
        assert_eq!(
            tag_from_release_location("https://evil.example/releases/download/v1.2.3/x"),
            None
        );
    }

    #[test]
    fn pinned_urls_are_allowlisted_only_for_known_files() {
        let tar = pinned_asset_url("v0.40.17", "ollama-linux-amd64.tar.zst").unwrap();
        assert!(is_allowlisted_url(&tar));
        assert!(!is_allowlisted_checksum_url(&tar));
        let sum = pinned_checksum_url("v0.40.17").unwrap();
        assert!(is_allowlisted_checksum_url(&sum));
        assert!(!is_allowlisted_url(&sum));
        assert!(!is_allowlisted_url(
            "https://github.com/ollama/ollama/releases/download/v0.40.17/ollama-linux-amd64-rocm.tar.zst"
        ));
        assert!(pinned_asset_url("../x", "ollama-linux-amd64.tar.zst").is_none());
    }
}
