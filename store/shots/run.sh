#!/bin/bash
# Takes the screenshots on the simulator that boot.sh made: run.sh <Poppy.app> <work folder> <output folder>
# The app must be built to use the server that serve.sh starts.
set -euxo pipefail
app=$1 work=$2 out=$3
debug=$work/debug
mkdir -p "$out" "$debug"
work=$(cd "$work" && pwd) out=$(cd "$out" && pwd) debug=$(cd "$debug" && pwd)
id=$(cat "$work/simulator")

made=$(find "$app" -type f | sort | tr '\n' '\0' | xargs -0 md5 -q | md5)
if [[ $(cat "$work/installed" 2> /dev/null) != "$made" ]]; then
  rm -f "$work/installed"
  xcrun simctl install "$id" "$app"
  xcrun simctl privacy "$id" grant location pjsheehan.Poppy
  echo "$made" > "$work/installed"
fi

TEST_RUNNER_OUT=$out TEST_RUNNER_DEBUG=$debug \
  xcodebuild test-without-building -project "$work/Shots.xcodeproj" -scheme Shots -destination "id=$id" \
  -derivedDataPath "$work/build" > "$debug/test.log" 2>&1 \
  || { grep -E 'error:|Test Case' "$debug/test.log"; tail -30 "$debug/test.log"; exit 1; }

# The test leaves the widget on the Home Screen. This is without the test's own apps there.
xcrun simctl uninstall "$id" test.shots.ui.xctrunner
xcrun simctl uninstall "$id" test.shots.host
sleep 5
xcrun simctl io "$id" screenshot "$out/2-widget.png"
ls -l "$out"
