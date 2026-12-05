set -e
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl ca-certificates build-essential file git libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev libssl-dev libasound2-dev pkg-config patchelf gstreamer1.0-plugins-base gstreamer1.0-plugins-good libgstreamer1.0-dev libgstreamer-plugins-base1.0-dev xdg-utils >/dev/null
curl -fsSL https://deb.nodesource.com/setup_20.x | bash - >/dev/null
apt-get install -y -qq nodejs >/dev/null
curl -sSf https://sh.rustup.rs | sh -s -- -y -q --profile minimal
. $HOME/.cargo/env
cd /src
npm ci --no-audit --no-fund >/dev/null
APPIMAGE_EXTRACT_AND_RUN=1 npx tauri build --bundles appimage
echo BUILD_OK
