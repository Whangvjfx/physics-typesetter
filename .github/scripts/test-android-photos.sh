#!/bin/bash
set -euo pipefail
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"
sudo setfacl -m "u:$(id -un):rw" /dev/kvm
image="system-images;android-35;google_apis;x86_64"
sdkmanager --install "emulator" "$image" >/dev/null
echo no | avdmanager create avd --force --name PhotoTest --package "$image" --device pixel_6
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
