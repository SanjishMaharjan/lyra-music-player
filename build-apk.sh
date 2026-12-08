#!/usr/bin/env bash
# Build the Lyrics Finder APK on Linux without Android Studio.
# Usage (from the project folder):  bash build-apk.sh
# Safe to re-run: every step skips work that is already done.
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
SDK="${ANDROID_HOME:-$HOME/Android/Sdk}"
export ANDROID_HOME="$SDK"
export NODE_OPTIONS="--dns-result-order=ipv4first"   # avoids flaky IPv6 drops

step() { printf '\n\033[1;33m==> %s\033[0m\n' "$1"; }
die()  { printf '\n\033[1;31mERROR: %s\033[0m\n' "$1"; exit 1; }

# 1. Java 17 ------------------------------------------------------------------
step "Checking Java 17"
if ! java -version 2>&1 | grep -q 'version "17'; then
  if [ -d /usr/lib/jvm/java-17-openjdk-amd64 ]; then
    echo "Java 17 is installed but not the default; using it for this build."
  else
    echo "Installing OpenJDK 17 (needs your password)..."
    sudo apt-get update && sudo apt-get install -y openjdk-17-jdk unzip wget
  fi
  export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
  export PATH="$JAVA_HOME/bin:$PATH"
fi
java -version 2>&1 | head -1

# 2. Android command-line tools (no Android Studio) ---------------------------
SDKMANAGER="$SDK/cmdline-tools/latest/bin/sdkmanager"
step "Checking Android SDK command-line tools in $SDK"
if [ ! -x "$SDKMANAGER" ]; then
  command -v unzip >/dev/null || sudo apt-get install -y unzip
  ZIP_NAME=$(wget -qO- https://developer.android.com/studio \
    | grep -o 'commandlinetools-linux-[0-9]*_latest\.zip' | head -1 || true)
  [ -n "$ZIP_NAME" ] || ZIP_NAME="commandlinetools-linux-13114758_latest.zip"
  echo "Downloading $ZIP_NAME (~150 MB)..."
  mkdir -p "$SDK/cmdline-tools"
  wget -c -O "/tmp/$ZIP_NAME" "https://dl.google.com/android/repository/$ZIP_NAME" \
    || die "Download failed. Download 'Command line tools only' for Linux from https://developer.android.com/studio, put the zip in /tmp, and re-run."
  rm -rf "$SDK/cmdline-tools/latest" "$SDK/cmdline-tools/cmdline-tools"
  unzip -q "/tmp/$ZIP_NAME" -d "$SDK/cmdline-tools"
  mv "$SDK/cmdline-tools/cmdline-tools" "$SDK/cmdline-tools/latest"
fi

step "Accepting SDK licenses and installing platform-tools"
yes | "$SDKMANAGER" --licenses >/dev/null || true
"$SDKMANAGER" "platform-tools" >/dev/null

# 3. JavaScript dependencies ---------------------------------------------------
cd "$PROJECT_DIR"
step "Installing npm packages (quick when nothing changed)"
npm config set fetch-retries 5
npm config set fetch-retry-maxtimeout 120000
npm install --legacy-peer-deps \
  || npm install --legacy-peer-deps --registry=https://registry.npmmirror.com \
  || die "npm install failed — check your internet and re-run this script."

# app.json changes (version, plugins) need a fresh native project
if [ -d android ] && [ app.json -nt android/app/build.gradle ]; then
  echo "app.json changed since the last build — regenerating the Android project."
  rm -rf android
fi

# 4. Native Android project ----------------------------------------------------
step "Generating the Android project"
[ -d android ] || npx expo prebuild -p android --no-install
echo "sdk.dir=$SDK" > android/local.properties

# 5. Build ---------------------------------------------------------------------
step "Building the APK (first time downloads ~1 GB and takes 10-20 min)"
cd android
for attempt in 1 2 3; do
  if ./gradlew assembleRelease; then break; fi
  [ "$attempt" = 3 ] && die "Gradle build failed. Copy the '* What went wrong:' part and send it to Claude."
  echo "Build failed (attempt $attempt) — retrying in case it was a network drop..."
  sleep 5
done

VERSION=$(node -p "require('../app.json').expo.version")
OUT="$PROJECT_DIR/LyricsFinder-$VERSION.apk"
cp app/build/outputs/apk/release/app-release.apk "$OUT"

step "Done!"
echo "APK: $OUT"
echo "Copy it to your phone (USB, Telegram, Drive...) and tap it to install."
if command -v adb >/dev/null || [ -x "$SDK/platform-tools/adb" ]; then
  echo "Or, with the phone plugged in and USB debugging on:"
  echo "  $SDK/platform-tools/adb install -r \"$OUT\""
fi
