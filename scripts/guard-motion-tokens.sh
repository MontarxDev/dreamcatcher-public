#!/usr/bin/env bash
# Fail if a Tailwind arbitrary animation hardcodes a duration.
# Durations belong in the --dc-motion-* tokens (src/styles/themes.css).
set -euo pipefail
cd "$(dirname "$0")/.."
hits=$(grep -RInE 'animate-\[[^]]*_[0-9.]+(ms|s)' src --include='*.tsx' --include='*.ts' --include='*.css' || true)
if [ -n "$hits" ]; then
  echo "raw duration in animate-[…]; use motion tokens:"
  echo "$hits"
  exit 1
fi
echo "guard-motion-tokens: OK"
