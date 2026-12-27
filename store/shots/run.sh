#!/bin/bash
set -x
mkdir -p /tmp/shots
app=$(ls -d build/Build/Products/Release-iphonesimulator/Poppy.app)
(cd store/shots && xcodegen)
failed=0
for name in ${DEVICES:-"iPhone_17_Pro"}; do
  id=$(xcrun simctl list devices available -j | jq -r --arg n "${name//_/ }" '[.devices[][] | select(.name == $n)] | last.udid')
  xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b
  xcrun simctl install "$id" "$app"
  xcrun simctl privacy "$id" grant location pjsheehan.Poppy
  xcrun simctl location "$id" set 37.7648,-122.4240
  xcrun simctl ui "$id" appearance dark
  xcrun simctl status_bar "$id" override --time 9:41 --dataNetwork wifi --wifiBars 3 --cellularBars 4 --batteryState charged --batteryLevel 100
  xcodebuild test -project store/shots/Shots.xcodeproj -scheme Shots -destination "id=$id" 2>&1 | tail -60 || failed=1
  xcrun simctl shutdown "$id"
done
ls -R /tmp/shots
# Small copies in the log, to see what went wrong.
set +x
for f in /tmp/shots/iPhone-17-Pro/debug-*.png; do
  sips -Z 500 -s format jpeg -s formatOptions 40 "$f" --out /tmp/small.jpg > /dev/null
  echo "SMALL $(basename "$f") $(base64 -i /tmp/small.jpg | tr -d '\n')"
done
