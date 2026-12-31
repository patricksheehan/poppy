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
for t in testLarge testXL; do
  xcodebuild test-without-building -project R.xcodeproj -scheme R -destination id=$ID -derivedDataPath dd -only-testing:UITests/UI/$t 2>&1 | tail -250 | cut -c1-260
done
echo LOGS
xcrun simctl spawn $ID log show --last 12m --info --predicate '(process == "chronod" OR process == "PoppyWidget" OR process == "SpringBoard") AND (eventMessage CONTAINS[c] "tmp.poppy" OR process == "PoppyWidget" OR eventMessage CONTAINS[c] "archiv")' > /tmp/log.txt
wc -l /tmp/log.txt
grep -iE "error|fail|too large|exceed|limit|memory|archiv|jetsam|budget|timed out|crash|invalid|too many" /tmp/log.txt | cut -c1-420 | awk '!s[substr($0,60)]++' | tail -150
ls ~/Library/Logs/DiagnosticReports | tail
