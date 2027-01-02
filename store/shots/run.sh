#!/bin/bash
# Takes the screenshots on one new simulator: run.sh <Poppy.app> <device type> <output folder>
# The app must be built to use the server that this starts, which needs TRANSITLAND_API_KEY.
set -euxo pipefail
app=$1 device=$2 out=$3
debug=/tmp/shots-debug
mkdir -p "$out" "$debug"
cd "$(dirname "$app")"
app=$PWD/$(basename "$app")
cd "$(git rev-parse --show-toplevel)/store/shots"

node server.ts > "$debug/server.log" 2>&1 &
server=$!
trap 'kill $server; cat "$debug/server.log"' EXIT
# Also loads the first times.
curl -sS --fail --retry 10 --retry-delay 1 --retry-all-errors -o /dev/null 'http://localhost:8787/nearby?lat=37.7648&lon=-122.4240'

# The newest iOS that runs on this iPhone. Some are only for newer ones.
runtime=$(xcrun simctl list runtimes available -j |
  jq -r --arg device "$device" '[.runtimes[] | select(.platform == "iOS" and any(.supportedDeviceTypes[]; .name == $device))] | max_by(.version | split(".") | map(tonumber)) | .identifier')
id=$(xcrun simctl create Shots "$device" "$runtime")
xcrun simctl bootstatus "$id" -b
xcrun simctl install "$id" "$app"
xcrun simctl privacy "$id" grant location pjsheehan.Poppy
xcrun simctl location "$id" set 37.7648,-122.4240 # near 16th and Mission
xcrun simctl ui "$id" appearance dark
xcrun simctl status_bar "$id" override --dataNetwork wifi --wifiBars 3 --cellularBars 4 \
  --batteryState discharging --batteryLevel 100

xcodegen
TEST_RUNNER_OUT=$out TEST_RUNNER_DEBUG=$debug \
  xcodebuild test -project Shots.xcodeproj -scheme Shots -destination "id=$id" > "$debug/test.log" 2>&1 \
  || { grep -E 'error:|Test Case' "$debug/test.log"; tail -30 "$debug/test.log"; exit 1; }

# The test leaves the widget on the Home Screen. This is without the test's own apps there.
xcrun simctl uninstall "$id" test.shots.ui.xctrunner
xcrun simctl uninstall "$id" test.shots.host
sleep 5
xcrun simctl io "$id" screenshot "$out/2-widget.png"
ls -l "$out"
