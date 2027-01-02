#!/bin/bash
# Takes the screenshots on this Mac, into store/: local.sh [hour]
# Needs Xcode, xcodegen and CocoaPods, and TRANSITLAND_API_KEY in .env. MADE_UP=1 shows made-up times instead,
# without a key. SIZES=6.3 takes only that iPhone's. The first run is the slowest, because the rest reuse its build.
set -euo pipefail
shots=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$shots/../.." && pwd)
work=$shots/.local
app=$work/app/build/Build/Products/Release-iphonesimulator/Poppy.app
export DEVELOPER_DIR=${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer} LANG=en_US.UTF-8 CI=1
start=$(date +%s)
say() { echo "$(( $(date +%s) - start ))s: $*"; }
zone=$(bash "$shots/zone.sh" "${1:-17}" 2)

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

clean() {
  for file in "$work"/iphone-*/simulator; do
    if [[ -f $file ]]; then xcrun simctl delete "$(cat "$file")" || true; rm "$file"; fi
  done
}
clean # those of a run that was stopped
trap clean EXIT

# Runs these at once, and stops if any fails.
together() {
  local failed=0 pid
  for pid in "$@"; do wait "$pid" || failed=1; done
  (( failed == 0 )) || { echo "Failed. See the logs in $work"; exit 1; }
}

sizes=(${SIZES:-6.3 6.9})
device() { case $1 in 6.3) echo 'iPhone 17 Pro' ;; 6.9) echo 'iPhone 17 Pro Max' ;; *) echo "No size $1" >&2; exit 1 ;; esac; }

mkdir -p "$work"
pids=()
(build > "$work/build.log" 2>&1; say "Built the app") & pids+=($!)
for size in "${sizes[@]}"; do
  (bash "$shots/boot.sh" "$(device "$size")" "$zone" "$work/iphone-${size}in" > "$work/boot-$size.log" 2>&1; say "Booted $size") & pids+=($!)
done
together "${pids[@]}"

take() {
  pids=()
  for size in "${sizes[@]}"; do
    (bash "$shots/run.sh" "$app" "$work/iphone-${size}in" \
      "$work/out/iphone-${size}in" > "$work/run-$size.log" 2>&1; say "Took $size") & pids+=($!)
  done
  together "${pids[@]}"
}
export -f say device together take
export shots work app start
rm -rf "$work/out"
bash "$shots/serve.sh" "$zone" bash -c 'set -euo pipefail; sizes=("$@"); take' take "${sizes[@]}" > "$work/serve.log" 2>&1 \
  || { tail -20 "$work/serve.log"; exit 1; }
for size in "${sizes[@]}"; do
  mkdir -p "$root/store/iphone-${size}in"
  for file in "$work/out/iphone-${size}in"/*.png; do
    # The App Store takes no transparency.
    swift "$shots/opaque.swift" "$file" "$root/store/iphone-${size}in/$(basename "$file")"
  done
done
say "Done: see store/"
