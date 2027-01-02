#!/bin/bash
# Gets one new simulator ready for run.sh, and builds the test that drives it: boot.sh <device type> <time zone> <work folder>
# Apart from run.sh, so that it can go on while the app is being built.
set -euxo pipefail
device=$1 zone=$2 work=$3
mkdir -p "$work"
work=$(cd "$work" && pwd)
cd "$(dirname "$0")"

# The newest iOS that runs on this iPhone. Some are only for newer ones.
runtime=$(xcrun simctl list runtimes available -j |
  jq -r --arg device "$device" '[.runtimes[] | select(.platform == "iOS" and any(.supportedDeviceTypes[]; .name == $device))] | max_by(.version | split(".") | map(tonumber)) | .identifier')
id=$(xcrun simctl create "Shots $device" "$device" "$runtime")
echo "$id" > "$work/simulator" # for run.sh
SIMCTL_CHILD_TZ=$zone xcrun simctl boot "$id"
cp project.yml Host.swift Shots.swift "$work/"
(cd "$work" && xcodegen)
xcodebuild build-for-testing -project "$work/Shots.xcodeproj" -scheme Shots -destination "id=$id" \
  -derivedDataPath "$work/build" > "$work/build.log" 2>&1 || { grep -E 'error:' "$work/build.log"; tail -30 "$work/build.log"; exit 1; }
xcrun simctl bootstatus "$id"
xcrun simctl location "$id" set 37.7648,-122.4240 # near 16th and Mission
xcrun simctl ui "$id" appearance dark
xcrun simctl status_bar "$id" override --dataNetwork wifi --wifiBars 3 --cellularBars 4 \
  --batteryState discharging --batteryLevel 100
