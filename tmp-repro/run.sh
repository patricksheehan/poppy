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
for p in lightRail:tram subway:subway train:train bus:bus; do
  i=${p%%:*}; mkdir -p A.xcassets/$i.imageset; cp ../assets/${p##*:}.png A.xcassets/$i.imageset/i.png
  echo '{"images":[{"idiom":"universal","filename":"i.png"}],"info":{"version":1,"author":"x"}}' > A.xcassets/$i.imageset/Contents.json
done
xcodegen
ID=$(xcrun simctl list devices available | grep 'iPhone 17 (' | tail -1 | grep -oE '[0-9A-F-]{36}')
xcrun simctl boot $ID; xcrun simctl bootstatus $ID >/dev/null
xcodebuild build-for-testing -project R.xcodeproj -scheme R -destination id=$ID -derivedDataPath dd 2>&1 | grep -E "error|BUILD|FAILED" 
xcrun simctl install $ID dd/Build/Products/*-iphonesimulator/Poppy.app
for i in 1 2 3; do xcrun simctl launch $ID tmp.poppy && break; sleep 15; done; sleep 60
for t in testXL; do
  xcodebuild test-without-building -project R.xcodeproj -scheme R -destination id=$ID -derivedDataPath dd -only-testing:UITests/UI/$t 2>&1 | tail -250 | cut -c1-260
done
echo LOGS
xcrun simctl spawn $ID log show --last 8m --info --debug --predicate '(process == "chronod" AND (eventMessage CONTAINS[c] "tmp.poppy" OR eventMessage CONTAINS[c] "archiv")) OR (process == "PoppyWidget" AND subsystem CONTAINS "chrono") OR eventMessage CONTAINS[c] "PoppyWidget"' > /tmp/log.txt
wc -l /tmp/log.txt
grep -iE "ExtraLarge|archiv|error|jetsam|crash|exit|too " /tmp/log.txt | grep -v "Cache miss" | cut -c1-900 | tail -130
ls ~/Library/Logs/DiagnosticReports | grep -i poppy
