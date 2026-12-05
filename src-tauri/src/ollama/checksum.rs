//! Verify the downloaded Ollama tarball's SHA256 against the official
//! checksum manifest before the elevated extract/install step.
//!
//! Threat model: a same-UID attacker could race-replace the tarball on disk
//! between `download_tarball` finishing and `pkexec` running the install
//! helper. Verifying SHA256 against an allowlisted, officially-published
//! checksum file immediately before elevation closes that window.

use super::allowlist::is_allowlisted_checksum_url;
use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::Read;
use std::path::Path;
use std::time::Duration;

/// Fetch an allowlisted checksum manifest (e.g. `sha256sum.txt`) over HTTPS.
fn fetch_checksum_file(url: &str) -> Result<String, String> {
    if !is_allowlisted_checksum_url(url) {
        return Err("Internal error: checksum URL not on allowlist.".into());
    }
    let response = ureq::get(url)
        .timeout(Duration::from_secs(30))
        .call()
        .map_err(|e| format!("Checksum manifest download failed: {e}"))?;

    if !(200..300).contains(&response.status()) {
        return Err(format!(
            "Checksum manifest download HTTP {}",
            response.status()
        ));
    }

    response
        .into_string()
        .map_err(|e| format!("Checksum manifest read error: {e}"))
}

/// Parse a `sha256sum.txt`-style manifest (GNU coreutils `sha256sum` output:
/// `<hex>␠␠<filename>` or `<hex>␠*<filename>` for binary mode) and return the
/// lowercase hex digest for the line matching `filename`.
///
/// Comparison is done on the file's basename, since some manifests prefix
/// entries with `./`. Returns `None` when no line matches `filename` or when
/// the matching line's digest is not a well-formed 64-char hex SHA256.
pub fn parse_checksum_file(contents: &str, filename: &str) -> Option<String> {
    for line in contents.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let mut parts = line.split_whitespace();
        let hex_candidate = parts.next()?;
        let name = parts.last()?;
        let name = name.trim_start_matches('*');
        let name_base = name.rsplit('/').next().unwrap_or(name);
        if name_base == filename && is_hex_sha256(hex_candidate) {
            return Some(hex_candidate.to_lowercase());
        }
    }
    None
}

fn is_hex_sha256(s: &str) -> bool {
    s.len() == 64 && s.chars().all(|c| c.is_ascii_hexdigit())
}

/// Stream-compute the SHA256 hex digest of a local file.
pub fn compute_sha256_hex(path: &Path) -> Result<String, String> {
    let mut file = File::open(path)
        .map_err(|e| format!("Could not open tarball for checksum verification: {e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file
            .read(&mut buf)
            .map_err(|e| format!("Read error during checksum verification: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ChecksumError {
    /// The file is damaged or not the published one — delete it.
    Mismatch(String),
    /// Could not check (manifest unreachable, no entry, read error) — keep the file.
    Other(String),
}

/// Verify `dest`'s SHA256 against the entry for `filename` in an allowlisted
/// manifest (normally the one pinned to the same release as the tarball).
/// Does NOT delete `dest`; the caller decides based on the error kind.
pub fn verify_tarball_checksum_at(
    dest: &Path,
    filename: &str,
    manifest_url: &str,
) -> Result<(), ChecksumError> {
    let manifest = fetch_checksum_file(manifest_url).map_err(ChecksumError::Other)?;
    verify_against_manifest(dest, filename, &manifest)
}

pub fn verify_against_manifest(
    dest: &Path,
    filename: &str,
    manifest: &str,
) -> Result<(), ChecksumError> {
    let expected = parse_checksum_file(manifest, filename).ok_or_else(|| {
        ChecksumError::Other(format!(
            "No checksum entry found for `{filename}` in the official checksum manifest."
        ))
    })?;
    let actual = compute_sha256_hex(dest).map_err(ChecksumError::Other)?;
    if actual != expected {
        return Err(ChecksumError::Mismatch(format!(
            "SHA256 mismatch for `{filename}`: expected {expected}, got {actual}. \
             The downloaded file may be corrupted or was tampered with."
        )));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    const AMD64_HEX: &str = "deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef";
    const ARM64_HEX: &str = "cafebabecafebabecafebabecafebabecafebabecafebabecafebabecafebabe";

    fn sample_manifest() -> String {
        format!(
            "{AMD64_HEX}  ollama-linux-amd64.tar.zst\n{ARM64_HEX}  ollama-linux-arm64.tar.zst\n"
        )
    }

    #[test]
    fn parses_matching_line_two_space_format() {
        let digest = parse_checksum_file(&sample_manifest(), "ollama-linux-amd64.tar.zst");
        assert_eq!(digest, Some(AMD64_HEX.to_string()));
    }

    #[test]
    fn parses_matching_line_binary_star_format() {
        let manifest = format!("{AMD64_HEX} *ollama-linux-amd64.tar.zst\n");
        let digest = parse_checksum_file(&manifest, "ollama-linux-amd64.tar.zst");
        assert_eq!(digest, Some(AMD64_HEX.to_string()));
    }

    #[test]
    fn parses_matching_line_with_leading_path_component() {
        let manifest = format!("{AMD64_HEX}  ./ollama-linux-amd64.tar.zst\n");
        let digest = parse_checksum_file(&manifest, "ollama-linux-amd64.tar.zst");
        assert_eq!(digest, Some(AMD64_HEX.to_string()));
    }

    #[test]
    fn digest_is_returned_lowercase_even_if_uppercase_in_file() {
        let manifest = format!("{}  ollama-linux-amd64.tar.zst\n", AMD64_HEX.to_uppercase());
        let digest = parse_checksum_file(&manifest, "ollama-linux-amd64.tar.zst");
        assert_eq!(digest, Some(AMD64_HEX.to_string()));
    }

    #[test]
    fn rejects_wrong_filename() {
        let digest = parse_checksum_file(&sample_manifest(), "ollama-linux-riscv64.tar.zst");
        assert_eq!(digest, None);
    }

    #[test]
    fn rejects_similar_but_different_filename() {
        // Must not fuzzy-match a rocm/variant build against the plain arch name.
        let manifest = format!("{AMD64_HEX}  ollama-linux-amd64-rocm.tar.zst\n");
        let digest = parse_checksum_file(&manifest, "ollama-linux-amd64.tar.zst");
        assert_eq!(digest, None);
    }

    #[test]
    fn ignores_malformed_and_comment_lines() {
        let manifest = "\
# comment
not-a-valid-hex-digest ollama-linux-amd64.tar.zst
shorthash ollama-linux-amd64.tar.zst

"
        .to_string()
            + &sample_manifest();
        let digest = parse_checksum_file(&manifest, "ollama-linux-amd64.tar.zst");
        assert_eq!(digest, Some(AMD64_HEX.to_string()));
    }

    #[test]
    fn empty_manifest_has_no_entries() {
        assert_eq!(parse_checksum_file("", "ollama-linux-amd64.tar.zst"), None);
    }

    #[test]
    fn compute_sha256_matches_known_vector_for_empty_file() {
        let dir = std::env::temp_dir().join(format!(
            "ollama-checksum-test-empty-{}-{:?}",
            std::process::id(),
            std::thread::current().id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("empty.bin");
        std::fs::write(&path, b"").unwrap();
        let digest = compute_sha256_hex(&path).unwrap();
        // Well-known SHA256 of the empty string.
        assert_eq!(
            digest,
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn compute_sha256_matches_known_vector_for_abc() {
        let dir = std::env::temp_dir().join(format!(
            "ollama-checksum-test-abc-{}-{:?}",
            std::process::id(),
            std::thread::current().id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("abc.bin");
        let mut f = std::fs::File::create(&path).unwrap();
        f.write_all(b"abc").unwrap();
        drop(f);
        let digest = compute_sha256_hex(&path).unwrap();
        // Well-known SHA256("abc").
        assert_eq!(
            digest,
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn mismatch_and_unavailable_are_told_apart() {
        let dir = std::env::temp_dir().join(format!("ollama-checksum-kind-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("ollama-linux-amd64.tar.zst");
        std::fs::write(&path, b"abc").unwrap();
        let good = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  ./ollama-linux-amd64.tar.zst\n";
        assert_eq!(verify_against_manifest(&path, "ollama-linux-amd64.tar.zst", good), Ok(()));
        assert!(matches!(
            verify_against_manifest(&path, "ollama-linux-amd64.tar.zst", &sample_manifest()),
            Err(ChecksumError::Mismatch(_))
        ));
        assert!(matches!(
            verify_against_manifest(&path, "ollama-linux-amd64.tar.zst", ""),
            Err(ChecksumError::Other(_))
        ));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn compute_sha256_errors_on_missing_file() {
        let path = std::env::temp_dir().join("ollama-checksum-test-does-not-exist.bin");
        let _ = std::fs::remove_file(&path);
        assert!(compute_sha256_hex(&path).is_err());
    }
}
