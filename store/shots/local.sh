#!/bin/bash
# Takes the screenshots on this Mac, into store/, and draws the other images there:
#   local.sh [hour]   at this hour, from 5 to 21, or else 17
#   local.sh warm     only gets ready, so that the next time is fast
#   local.sh stop     deletes the simulator, which otherwise stays on for the next time
# Needs Xcode, xcodegen and CocoaPods, and TRANSITLAND_API_KEY in .env. MADE_UP=1 shows made-up times instead,
# without a key.
set -euo pipefail
shots=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$shots/../.." && pwd)
work=$shots/.local
app=$work/app/build/Build/Products/Release-iphonesimulator/Poppy.app
export DEVELOPER_DIR=${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer} LANG=en_US.UTF-8 CI=1
start=$(date +%s)
say() { echo "$(( $(date +%s) - start ))s: $*"; }
hour=${1:-17}
if [[ $hour == stop ]]; then
  if [[ -f $work/iphone/simulator ]]; then
    xcrun simctl delete "$(cat "$work/iphone/simulator")" || true
    rm "$work/iphone/simulator"
  fi
  exit
fi
if [[ $hour != warm && -z ${MADE_UP:-} && -z ${TRANSITLAND_API_KEY:-} ]] && ! grep -q '^TRANSITLAND_API_KEY=.' "$root/.env" 2> /dev/null; then
  echo "Put TRANSITLAND_API_KEY in $root/.env, or set MADE_UP=1" >&2
  exit 1
fi
zone=$(bash "$shots/zone.sh" "${hour/warm/17}" 1)

build() {
  # Everything that the app is made of, and how.
  local made
  made=$(cd "$root" && { cat index.ts app.json package-lock.json "$shots/local.sh"; xcodebuild -version
    find src core assets targets -type f -not -path '*/Assets.xcassets/*' | sort | tr '\n' '\0' | xargs -0 md5; } | md5)
  if [[ -d $app && $(cat "$work/made" 2> /dev/null) == "$made" ]]; then echo 'Nothing changed'; return; fi
  rm -f "$work/made"
  # In a copy, because this changes some files.
  mkdir -p "$work/app"
  rsync -a --delete --exclude '/ios/' --exclude '/android/' --exclude '/build/' --exclude /.prebuilt --exclude '/store/' \
    --exclude '/targets/*/Assets.xcassets/' --exclude /.git --exclude '/legacy-ios/' --exclude '/.env*' --exclude '/.claude/' "$root/" "$work/app/"
  cd "$work/app"
  /usr/libexec/PlistBuddy -c 'Add :NSAppTransportSecurity dict' \
    -c 'Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true' targets/widget/Info.plist
  # Before 27, Xcode lacks this widget size. The screenshots do not use it.
  if (( $(xcodebuild -version | sed -n 's/^Xcode \([0-9]*\).*/\1/p') < 27 )); then
    sed -i '' '/systemExtraLargePortrait/d' targets/widget/PoppyWidget.swift
  fi
  # Only these change the Xcode project.
  local inputs
  inputs=$( { cat app.json package-lock.json targets/widget/expo-target.config.js; find targets assets -type f -not -path '*/Assets.xcassets/*' | sort; find assets -type f -exec md5 -q {} +; } | md5)
  if [[ $(cat .prebuilt 2> /dev/null) != "$inputs" ]]; then
    npx expo prebuild --platform ios --clean
    echo "$inputs" > .prebuilt
  fi
  EXPO_PUBLIC_SERVER_URL=http://localhost:8787 xcodebuild -workspace ios/Poppy.xcworkspace -scheme Poppy \
    -configuration Release -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath build \
    ARCHS=arm64 ONLY_ACTIVE_ARCH=NO CODE_SIGN_IDENTITY=-
  echo "$made" > "$work/made"
}

# Compiles <name> from what follows, if that has changed.
tool() {
  local name=$1 made
  shift
  made=$( (echo "$*"; cat "${@: -1}" "$shots/$name.swift") | md5)
  if [[ -x $work/$name && $(cat "$work/$name.made" 2> /dev/null) == "$made" ]]; then return; fi
  xcrun swiftc "$@" -o "$work/$name"
  echo "$made" > "$work/$name.made"
}

# Runs these at once, and stops if any fails.
together() {
  local failed=0 pid
  for pid in "$@"; do wait "$pid" || failed=1; done
  (( failed == 0 )) || { echo "Failed. See the logs in $work"; exit 1; }
}

mkdir -p "$work"
pids=()
(build > "$work/build.log" 2>&1; say 'The app is built') & pids+=($!)
(bash "$shots/boot.sh" 'iPhone 17 Pro' "$zone" "$work/iphone" > "$work/boot.log" 2>&1; say 'The simulator is on') & pids+=($!)
(tool opaque "$shots/opaque.swift"
  tool images -parse-as-library "$shots/images.swift" "$root/targets/widget/PoppyArt.swift") > "$work/tools.log" 2>&1 & pids+=($!)
together "${pids[@]}"
if [[ $hour == warm ]]; then say 'Ready'; exit; fi

rm -rf "$work/out"
bash "$shots/serve.sh" "$zone" bash "$shots/run.sh" "$app" "$work/iphone" "$work/out" > "$work/run.log" 2>&1 \
  || { tail -20 "$work/run.log"; exit 1; }
mkdir -p "$root/store/iphone-6.3in"
for file in "$work/out"/*.png; do
  "$work/opaque" "$file" "$root/store/iphone-6.3in/$(basename "$file")" # the App Store takes no transparency
done
"$work/images" "$root/store/iphone-6.3in" "$root/store"
sips --resampleWidth 804 "$root/store/iphone-6.3in/1-app-all.png" --out "$root/docs/app.png" > /dev/null
say "Done: see $root/store/"
