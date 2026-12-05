//! Unpack the Ollama `.tar.zst` into DreamCatcher's own folder, in-process.
//!
//! No external `tar`/`zstd` tools and no password: the archive is decoded with
//! the `zstd` and `tar` crates into a staging folder next to the target, then
//! swapped into place. Entries that would land outside the folder are refused.

use std::fs::File;
use std::io::{BufReader, Read};
use std::path::{Component, Path};

struct Counting<R> {
    inner: R,
    read: u64,
    on: Box<dyn FnMut(u64)>,
    last: u64,
}

impl<R: Read> Read for Counting<R> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let n = self.inner.read(buf)?;
        self.read += n as u64;
        if self.read - self.last >= 8 * 1024 * 1024 {
            self.last = self.read;
            (self.on)(self.read);
        }
        Ok(n)
    }
}

fn entry_is_safe(path: &Path) -> bool {
    !path.components().any(|c| {
        matches!(c, Component::ParentDir | Component::RootDir | Component::Prefix(_))
    })
}

/// Extract `archive` into `target` (replacing it). `on_progress` gets the
/// number of compressed bytes consumed so far.
pub fn extract_tar_zst(
    archive: &Path,
    target: &Path,
    on_progress: Box<dyn FnMut(u64)>,
) -> Result<(), String> {
    let parent = target.parent().ok_or("Install folder has no parent")?;
    std::fs::create_dir_all(parent).map_err(|e| format!("Could not create {}: {e}", parent.display()))?;
    let staging = parent.join(format!(
        "{}.unpacking",
        target.file_name().and_then(|s| s.to_str()).unwrap_or("ollama")
    ));
    let _ = std::fs::remove_dir_all(&staging);
    std::fs::create_dir_all(&staging).map_err(|e| e.to_string())?;

    let file = File::open(archive).map_err(|e| format!("Could not open the download: {e}"))?;
    let counting = Counting { inner: BufReader::new(file), read: 0, on: on_progress, last: 0 };
    let decoder = zstd::stream::read::Decoder::new(counting)
        .map_err(|e| format!("The download is not a valid .tar.zst file: {e}"))?;
    let mut tar = tar::Archive::new(decoder);
    tar.set_preserve_permissions(true);
    tar.set_overwrite(true);

    let result = (|| -> Result<(), String> {
        let entries = tar.entries().map_err(|e| format!("Could not read the archive: {e}"))?;
        for entry in entries {
            let mut entry = entry.map_err(|e| format!("The archive is damaged: {e}"))?;
            let path = entry.path().map_err(|e| e.to_string())?.into_owned();
            if !entry_is_safe(&path) {
                return Err(format!("Refusing unsafe archive entry: {}", path.display()));
            }
            let ok = entry.unpack_in(&staging).map_err(|e| {
                if e.raw_os_error() == Some(libc::ENOSPC) {
                    "The disk is full, so Ollama could not be unpacked. Free up some space and try again.".to_string()
                } else {
                    format!("Could not unpack {}: {e}", path.display())
                }
            })?;
            if !ok {
                return Err(format!("Refusing unsafe archive entry: {}", path.display()));
            }
        }
        Ok(())
    })();

    if let Err(e) = result {
        let _ = std::fs::remove_dir_all(&staging);
        return Err(e);
    }

    let old = parent.join(format!(
        "{}.old",
        target.file_name().and_then(|s| s.to_str()).unwrap_or("ollama")
    ));
    let _ = std::fs::remove_dir_all(&old);
    if target.exists() {
        std::fs::rename(target, &old).map_err(|e| format!("Could not replace the old copy: {e}"))?;
    }
    std::fs::rename(&staging, target).map_err(|e| format!("Could not finish the install: {e}"))?;
    let _ = std::fs::remove_dir_all(&old);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::os::unix::fs::PermissionsExt;

    fn tmpdir(name: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("dc-x-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn make_archive(path: &Path, evil: bool) {
        let f = File::create(path).unwrap();
        let enc = zstd::stream::write::Encoder::new(f, 3).unwrap().auto_finish();
        let mut b = tar::Builder::new(enc);
        let data = b"#!/bin/sh\necho ollama\n";
        let mut h = tar::Header::new_gnu();
        h.set_size(data.len() as u64);
        h.set_mode(0o755);
        h.set_cksum();
        b.append_data(&mut h, "bin/ollama", &data[..]).unwrap();
        let lib = b"lib";
        let mut h = tar::Header::new_gnu();
        h.set_size(3);
        h.set_mode(0o644);
        h.set_cksum();
        b.append_data(&mut h, "lib/ollama/libggml.so", &lib[..]).unwrap();
        if evil {
            let mut h = tar::Header::new_gnu();
            h.set_size(4);
            h.set_mode(0o644);
            let name = b"../escape.txt";
            h.as_old_mut().name[..name.len()].copy_from_slice(name);
            h.set_cksum();
            b.append(&h, &b"evil"[..]).unwrap();
        }
        b.into_inner().unwrap().flush().unwrap();
    }

    #[test]
    fn extracts_layout_and_keeps_exec_bit() {
        let d = tmpdir("ok");
        let a = d.join("o.tar.zst");
        make_archive(&a, false);
        let target = d.join("local-ai").join("ollama");
        extract_tar_zst(&a, &target, Box::new(|_| {})).unwrap();
        let bin = target.join("bin/ollama");
        assert!(bin.is_file());
        assert!(std::fs::metadata(&bin).unwrap().permissions().mode() & 0o111 != 0);
        assert!(target.join("lib/ollama/libggml.so").is_file());
        assert!(!d.join("local-ai/ollama.unpacking").exists());
        // Re-extract replaces cleanly.
        extract_tar_zst(&a, &target, Box::new(|_| {})).unwrap();
        assert!(bin.is_file());
    }

    #[test]
    fn refuses_path_traversal_and_leaves_no_partial_install() {
        let d = tmpdir("evil");
        let a = d.join("o.tar.zst");
        make_archive(&a, true);
        let target = d.join("local-ai").join("ollama");
        let err = extract_tar_zst(&a, &target, Box::new(|_| {})).unwrap_err();
        assert!(err.contains("unsafe"), "{err}");
        assert!(!d.join("local-ai/escape.txt").exists());
        assert!(!d.join("escape.txt").exists());
        assert!(!target.exists());
    }

    #[test]
    fn garbage_file_gives_plain_error() {
        let d = tmpdir("bad");
        let a = d.join("o.tar.zst");
        std::fs::write(&a, b"not an archive").unwrap();
        let err = extract_tar_zst(&a, &d.join("t/ollama"), Box::new(|_| {})).unwrap_err();
        assert!(!err.is_empty());
    }
}
