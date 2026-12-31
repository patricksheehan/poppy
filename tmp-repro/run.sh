set -x
brew install xcodegen >/dev/null 2>&1
cd tmp-repro; mkdir -p widget /tmp/shots
cp ../targets/widget/*.swift widget/; cp ../targets/widget/Info.plist .
python3 - <<'P'
p='widget/Nearby.swift'; s=open(p).read()
a='        Keychain.read("widget").flatMap { try? JSONDecoder().decode(Settings.self, from: $0) } ?? Settings()'
assert a in s
s=s.replace(a,'        Settings(serverUrl: URL(string: "https://poppy-api.poppy-transit.workers.dev"), place: Place(lat: 37.7650, lon: -122.4197, label: "x"))')
open(p,'w').write(s)
P
python3 variant.py
for p in lightRail:tram subway:subway train:train bus:bus; do
  i=${p%%:*}; mkdir -p A.xcassets/$i.imageset; cp ../assets/${p##*:}.png A.xcassets/$i.imageset/i.png
  echo '{"images":[{"idiom":"universal","filename":"i.png"}],"info":{"version":1,"author":"x"}}' > A.xcassets/$i.imageset/Contents.json
done
xcodegen
xcrun simctl list runtimes | grep iOS
if [ -n "$OS" ]; then ID=$(xcrun simctl create t 'iPhone 17' com.apple.CoreSimulator.SimRuntime.iOS-$OS); fi
[ -n "$ID" ] || ID=$(xcrun simctl list devices available | grep 'iPhone 17 (' | tail -1 | grep -oE '[0-9A-F-]{36}')
xcrun simctl boot $ID; xcrun simctl bootstatus $ID >/dev/null
xcodebuild build-for-testing -project R.xcodeproj -scheme R -destination id=$ID -derivedDataPath dd 2>&1 | grep -E "error|BUILD|FAILED" 
xcrun simctl location $ID set 37.7650,-122.4197
xcrun simctl install $ID dd/Build/Products/*-iphonesimulator/Poppy.app
xcrun simctl privacy $ID grant location-always tmp.poppy
for i in 1 2 3; do xcrun simctl launch $ID tmp.poppy && break; sleep 10; done; sleep 20
for t in $TEST; do
  xcodebuild test-without-building -project R.xcodeproj -scheme R -destination id=$ID -derivedDataPath dd -only-testing:UITests/UI/$t 2>&1 | tail -250 | cut -c1-260
done
echo LOGS
xcrun simctl spawn $ID log show --last 8m --info --predicate 'eventMessage CONTAINS "MEASURE" OR (process == "chronod" AND eventMessage CONTAINS "reload: succeeded")' | grep -E "MEASURE|tmp.poppy" > /tmp/log.txt
wc -l /tmp/log.txt; sed -E 's/^[^ ]+ ([^ ]+) .*(MEASURE|reload)/\1 \2/' /tmp/log.txt | cut -c1-160
true
