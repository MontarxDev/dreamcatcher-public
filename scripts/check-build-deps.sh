#!/usr/bin/env bash
# Build-host prerequisites for optional native stacks (future whisper.cpp / cpal).
# Current AppImage mic capture uses pw-record/parec at runtime — no ALSA-dev needed.
# End users of AppImage/.deb do NOT need these packages.
set -euo pipefail

missing=()

need_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    missing+=("$1")
  fi
}

need_cmd cmake
need_cmd pkg-config
need_cmd gcc
need_cmd g++

if ! pkg-config --exists alsa 2>/dev/null; then
  missing+=("libasound2-dev (alsa.pc)")
fi

if [[ ${#missing[@]} -eq 0 ]]; then
  echo "OK: build dependencies present."
  exit 0
fi

echo "Missing build dependencies:"
for m in "${missing[@]}"; do
  echo "  - $m"
done
echo
echo "On Linux Mint / Ubuntu, install with:"
echo "  sudo apt update && sudo apt install -y \\"
echo "    build-essential cmake pkg-config libasound2-dev \\"
echo "    libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf"
exit 1
