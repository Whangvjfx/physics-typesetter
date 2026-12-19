#!/bin/bash
# Manual CI only. The device IPA is already archived before this runs.
set -euo pipefail
app_id=com.whangvjfx.physicstypesetter.formulavariants
runtime=$(xcrun simctl list runtimes -j | python3 -c '
import json, sys
ios = [r for r in json.load(sys.stdin)["runtimes"] if r["isAvailable"] and ".iOS-" in r["identifier"]]
print(max(ios, key=lambda r: tuple(map(int, r["version"].split("."))))["identifier"])')
device=$(xcrun simctl create PhotoSaverTest com.apple.CoreSimulator.SimDeviceType.iPhone-14 "$runtime")
echo "Testing on iPhone 14 with $runtime"
trap 'xcrun simctl delete "$device" || true' EXIT
xcrun simctl bootstatus "$device" -b
cd ios/App
# Inject clicks only in this throwaway simulator build on the CI runner.
cp App/public/index.html "$RUNNER_TEMP/untouched-index.html"
cat >> App/public/index.html <<'HTML'
<script>
window.addEventListener('load', () => {
  const input = document.getElementById('ai-input');
  input.value = Array.from({length: 14}, (_, i) =>
    '第' + (i + 1) + '行，由牛顿第二定律得$F=ma$').join('\\\\');
  document.getElementById('gen-btn').click();
  const timer = setInterval(() => {
    const save = document.getElementById('save-all');
    if (!save.hidden && !save.disabled) {
      clearInterval(timer);
      save.click();
    }
  }, 250);
});
</script>
HTML
xcodebuild -quiet -project App.xcodeproj -scheme App -configuration Release \
  -destination "platform=iOS Simulator,id=$device" -derivedDataPath build \
  CODE_SIGNING_ALLOWED=NO build
cp "$RUNNER_TEMP/untouched-index.html" App/public/index.html
xcrun simctl install "$device" build/Build/Products/Release-iphonesimulator/App.app
xcrun simctl privacy "$device" grant photos-add "$app_id"
xcrun simctl launch "$device" "$app_id"
# Inspect only the fresh simulator's library. Distinguish generated pages by size.
dcim="$HOME/Library/Developer/CoreSimulator/Devices/$device/data/Media/DCIM"
for i in {1..30}; do
  sleep 2
  count=0
  while IFS= read -r -d '' file; do
    size=$(sips -g pixelWidth -g pixelHeight "$file" | awk '/pixelWidth|pixelHeight/ {print $2}' | paste -sd x -)
    if [[ $size == "1600x2262" ]]; then
      count=$((count+1))
    fi
  done < <(find "$dcim" -type f \( -iname '*.jpg' -o -iname '*.jpeg' \) -print0 2>/dev/null)
  if [[ $count -ge 2 ]]; then break; fi
done
sleep 3
xcrun simctl io "$device" screenshot "$RUNNER_TEMP/save-result.png"
echo "Found $count generated JPEG pages at 1600x2262 in simulator Photos"
test "$count" = 2
