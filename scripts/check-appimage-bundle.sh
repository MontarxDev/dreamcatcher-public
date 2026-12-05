#!/usr/bin/env bash
# Verifies a built DreamCatcher AppImage carries what dictation needs (regression: GStreamer missing, QA r4).
# Usage: scripts/check-appimage-bundle.sh [path/to/DreamCatcher.AppImage]
set -euo pipefail
img="${1:-$(ls -t src-tauri/target/release/bundle/appimage/*.AppImage 2>/dev/null | head -1)}"
[ -n "$img" ] && [ -f "$img" ] || { echo "no AppImage found"; exit 1; }
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
cp "$img" "$work/app.AppImage"; chmod +x "$work/app.AppImage"
(cd "$work" && ./app.AppImage --appimage-extract >/dev/null)
root="$work/squashfs-root"
fail=0
check() { if [ -n "$(find "$root" -path "$root/$1" -print -quit)" ]; then echo "ok   $1"; else echo "MISS $1"; fail=1; fi; }
check "usr/bin/*"
check "usr/lib/*libgstreamer-1.0.so*"
check "usr/lib/*gstreamer-1.0/libgstapp.so"
check "usr/lib/*gstreamer-1.0/libgstautodetect.so"
check "usr/lib/*libwebkit2gtk-4.1.so*"
# Host-built on a too-new distro: bundled libgcrypt must not need newer libgpg-error
# symbols than Ubuntu 24.04 / Mint 22 provide (v1.47 / GPG_ERROR_1.0 without gpgrt_add_post_log_func).
gc="$(find "$root/usr/lib" -name 'libgcrypt.so.20*' -print -quit)"
if [ -n "$gc" ] && [ -z "$(find "$root/usr/lib" -name 'libgpg-error.so*' -print -quit)" ] \
   && strings "$gc" | grep -q gpgrt_add_post_log_func; then
  echo "BAD  bundled libgcrypt needs a newer libgpg-error than Ubuntu 24.04 (build with scripts/build-appimage-noble.sh)"; fail=1
else echo "ok   libgcrypt/libgpg-error compatible with Ubuntu 24.04"; fi
[ "$fail" = 0 ] && echo "check-appimage-bundle: OK ($(du -h "$img" | cut -f1))"
exit "$fail"
