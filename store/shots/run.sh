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
  xcrun simctl status_bar "$id" override --dataNetwork wifi --wifiBars 3 --cellularBars 4 --batteryState charged --batteryLevel 100
  xcodebuild test -project store/shots/Shots.xcodeproj -scheme Shots -destination "id=$id" 2>&1 | tail -60 || failed=1
  # Without the test's own apps on the Home Screen, which still shows the widget.
  xcrun simctl uninstall "$id" test.shots.ui.xctrunner; xcrun simctl uninstall "$id" test.shots.host; sleep 5
  xcrun simctl io "$id" screenshot "/tmp/shots/${name//_/-}/widget-large.png"
  xcrun simctl spawn "$id" log show --last 6m --style compact --predicate 'process CONTAINS "PoppyWidget"' \
    | grep -iE 'error|failed|timed|status|denied' | tail -40 | cut -c1-400
  xcrun simctl shutdown "$id"
done
ls -R /tmp/shots
# Small copies in the log, to see what went wrong.
set +x
for f in /tmp/shots/iPhone-17-Pro/*.png; do
  sips -Z 500 -s format jpeg -s formatOptions 40 "$f" --out /tmp/small.jpg > /dev/null
  echo "SMALL $(basename "$f") $(base64 -i /tmp/small.jpg | tr -d '\n')"
done
