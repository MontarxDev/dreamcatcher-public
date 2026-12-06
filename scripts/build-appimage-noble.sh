#!/usr/bin/env bash
# Build the Linux AppImage inside Ubuntu 24.04 (noble), same as the CI AppImage job.
# Building on a newer host (e.g. Debian trixie) bundles a libgcrypt that needs a
# newer libgpg-error than Mint 22 / Ubuntu 24.04 ship -> instant
# "symbol lookup error: gpgrt_add_post_log_func" on launch.
# Needs podman (or docker). Usage: scripts/build-appimage-noble.sh
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
eng="$(command -v podman || command -v docker)"
"$eng" run --rm -v "$here:/src" -v "$here/scripts/appimage-noble-inner.sh:/b.sh:ro" \
  docker.io/library/ubuntu:24.04 bash /b.sh
