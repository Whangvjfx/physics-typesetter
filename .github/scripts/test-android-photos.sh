#!/bin/bash
set -euo pipefail
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"
sudo setfacl -m "u:$(id -un):rw" /dev/kvm
image="system-images;android-35;google_apis;x86_64"
sdkmanager --install "emulator" "$image" >/dev/null
export ANDROID_USER_HOME="$HOME/.android"
export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
echo no | avdmanager create avd --force --name PhotoTest --package "$image" --device pixel_6
if [[ ! -f "$ANDROID_AVD_HOME/PhotoTest.ini" ]]; then
  config=$(find "$HOME" -name PhotoTest.ini -print -quit)
  test -n "$config"
  export ANDROID_AVD_HOME="$(dirname "$config")"
fi
emulator -list-avds
emulator -avd PhotoTest -no-window -no-snapshot -no-boot-anim -no-audio -gpu swiftshader_indirect -camera-back none -camera-front none > "$RUNNER_TEMP/emulator.log" 2>&1 &
emulator_pid=$!
trap 'adb emu kill || true' EXIT
for i in {1..100}; do
  if ! kill -0 "$emulator_pid"; then tail -80 "$RUNNER_TEMP/emulator.log"; exit 1; fi
  if [[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d "\r")" == 1 ]]; then break; fi
  sleep 3
done
adb shell input keyevent 82
adb shell getprop ro.build.version.release
cd android
./gradlew :app:connectedDebugAndroidTest --stacktrace
adb shell ls -l '/sdcard/Pictures/物理排版/'
