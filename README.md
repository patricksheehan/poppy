# Poppy

Poppy is the transit app for locals.

- ✔️ It is the quickest way to know when the next light rail, subway, train or bus leaves from the stops nearest you.
- ✖️ It will **not** tell you how to get where you're going.

It comes in two forms that share the same code: a phone app, and an LED sign for your window.

<p>
  <img src="docs/app.png" height="480" alt="App showing the nearest light rail, subway, train and bus stops with minutes to each departure"/>
  <img src="docs/sign.png" height="200" alt="LED sign showing minutes to the next trains in both directions (sample data)"/>
</p>

## Phone app

Built with [Expo](https://expo.dev) (React Native and TypeScript), for iOS and Android. You need Node 22.18 or later.

Run `npm install`, then `npx expo start`, and scan the QR code with your phone.

Unless it has a server to use (see Deployment), the app asks for a free [Transitland API key](https://www.transit.land/documentation) and keeps it on the device. You can also try it with made-up times. While developing, you can put the key in `.env` instead (see `.env.example`).

Transitland covers agencies worldwide, so this is not limited to the Bay Area.

Tap a kind of transit at the top to see only its nearest stops, and tap it again to see every kind. You can also swipe left or right to go through them. To hide a kind you never use, or to add ferries, which are off at first, tap the info icon at the bottom.

It shows only live times. To see the timetable instead, tap the info icon and switch on "Scheduled times". Those times are red and underlined. Golden Gate, Treasure Island and Angel Island ferries have no live times, so theirs show without the switch too.

If you do not share your location, you can enter an address instead. To change it later, tap the info icon at the bottom. [Photon](https://photon.komoot.io), a free public service, looks it up.

It opens with the stops and times it showed last, and gets new ones meanwhile. It checks your location whenever it refreshes and every 30 seconds while on screen, and looks for stops again once you have moved more than 100 m.

It knows the Bay Area's BART, Muni, Caltrain and other rail stations and ferry terminals by itself (see Station list), so those show at once.

With your own key, a refresh uses about 7 requests, or a few more when you have moved. It refreshes when opened and every 2 minutes while on screen. The free plan allows 10,000 a month.

**Do not build a key into a published app or website,** because anyone could extract it. To spare people from getting their own, deploy the server in `worker/`, which holds the key and shares recent answers between users. They all share your monthly quota, which the server spreads over the month (see Limits).

### iOS widget

Shows the same departures on the Home Screen, in four sizes. The extra-large one fills a page and needs an iPhone with iOS 27. The others need iOS 17. All need a server (see Deployment), and you have to open the app once first. When you add it, allow it to use your location, or enter an address in the app.

Its buttons choose what it shows, as in the app, and the two share one choice, including scheduled times. The small size has no room for them and just follows. The buttons do nothing while the phone is locked. After a press, what it shows is dimmed until the new times have loaded.

To see it without unlocking, add it to the Today View, then swipe right on the Lock Screen.

It counts down by itself, and refreshes about every 15 minutes on weekdays from 7:00 to 9:00 and from 16:00 to 18:30 local time, at about 7:00 and 16:00 at weekends, after you have moved far enough for iOS to notice, and when you close the app. iOS decides exactly when. The button at the bottom shows when the times are from, with a checkmark for the first minute. After 5 minutes it shows their age instead, and the times dim. Once the times are an hour old or have run out, it shows poppies instead. Tap the button at the bottom to get new times at once; iOS ignores it while the phone is locked. Each refresh uses about 7 to 10 requests of the server's monthly quota, so the scheduled ones use up to about 3,000 to 4,500 a month for each widget, and moves and taps add to that.

The widget is written in Swift and does not run in Expo Go. On a Mac with Xcode 27, run `npx expo run:ios`.

## LED sign

Shows one stop's next departures in both directions.

**Try it without hardware.** This needs no key and no `npm install`:

```bash
node sign/main.ts sign/examples/bart.json --preview
```

**Hardware:** a Raspberry Pi (Zero 2 W, 3 or 4), a 64x32 HUB75 RGB LED panel, an Adafruit RGB Matrix Bonnet or HAT, and a 5V 4A power supply. Check [the LED driver's notes](https://github.com/hzeller/rpi-rgb-led-matrix) before using a Pi 5.

**For a window,** use four of these panels with 4 mm pitch, two across and two down, which make a sign of 20 x 10 in with numbers 3.3 in tall. Start from `sign/examples/window.json`, which is for the N at Judah and 19th Avenue. Use a 5V 10A supply, and give every panel its own power cable.

Chain the panels in a U. Seen from the front, the Pi connects to the top right panel, and the chain goes left, then down, and ends at the bottom right. The bottom two panels are upside down.

**Set up:**

1. Install Node 22.18 or later on the Pi and clone this repository.
2. Run `npm install --prefix sign` to build the LED driver.
3. Copy a file from `sign/examples/` to `sign/config.json` and edit it.
4. Run `sudo node sign/main.ts`. To start it at boot, see `sign/poppy-sign.service`.

**Choose a source:**

| `source` | Covers | `stops` | Key |
| --- | --- | --- | --- |
| `bart` | BART | A [station code](https://api.bart.gov/docs/overview/abbrev.aspx), e.g. `16TH` | None |
| `511` | All Bay Area agencies. Also set `agency`, e.g. `SF` for Muni | Stop codes, one for each direction | [Free](https://511.org/open-data/token), in `API_KEY_511` |
| `transitland` | Worldwide. Refreshes slowly on the free plan | Onestop IDs | Free, in `TRANSITLAND_API_KEY` |

**Optional settings:**

- `routes`: show only these, e.g. `["14"]`.
- `labels`: rename a direction or stop, e.g. `{"North": "East Bay"}`.
- `colors`: a color for a direction or stop, e.g. `{"North": "#35b0ff"}`.
- `showAddress`: `true` shows poppytransit.app for 5 seconds each minute.
- `refreshSeconds`: the default stays within each source's free limit.
- `panel`: `rows`, `cols`, `chain` (the number of panels), `stacked` (`true` for two rows of panels), `brightness`, `nightBrightness` (from 21:00 to 7:00), `wiring`, `gpioSlowdown`. Try a higher `gpioSlowdown` if the panel flickers.

Gray-brown times come from the timetable. The others are live.

### ESPHome

`sign/esphome/` is the window sign for an ESP32 instead of a Raspberry Pi, for one line at two 511 stops. There are two kinds:

| File | LEDs | Shows |
|---|---|---|
| `poppy-window.yaml` | four 64x32 HUB75 panels with 4 mm pitch | the large layout, 128x64 |
| `poppy-window-ws2812b.yaml` | six 16x16 WS2812B (NeoPixel) panels of 160 mm | a smaller layout, 48x32, with labels of about 8 letters |

[The parts list](sign/PARTS.md) has links and prices for both.

To set up either:

1. [Install ESPHome](https://esphome.io/guides/installing_esphome) 2026.12 or later.
2. Copy `sign/esphome/secrets.example.yaml` to `sign/esphome/secrets.yaml` and fill it in.
3. Set your stops, labels and colors in a copy of the sign's file in the same folder. Git ignores names that start with `my-`. A stop code is the number on the pole.
4. Connect the board by USB and run `esphome run` with that file. Later updates go over Wi-Fi.

In Home Assistant, the sign has a switch and its day and night brightness. After changing `sign/font.ts` or `sign/poppy.ts`, run `node sign/esphome/art.ts`.

#### HUB75 panels

**Hardware:** an [Adafruit Matrix Portal S3](https://www.adafruit.com/product/6475), the panels, and a 5V 10A supply for them. That version of the board also needs a 2.4 GHz uFL antenna.

Chain the panels as above, starting from the board. Power the board by USB-C and the panels from the 5V supply, and do not connect the supply to the board's 5V terminal.

The board can plug straight into the first panel's input, but then it sticks out past the edge. To keep it inside a frame, connect it with one of the panels' ribbon cables instead. Leave its address E jumper open, which is for 64x64 panels.

Indoor panels are hard to read in daylight. Outdoor ones are made for it: look for P4, 256x128 mm, 64x32, HUB75 and a 1/8 scan rate, and set `scan_wiring` in the file. If a panel stays dark or shows garbage, it may have another driver chip: try `FM6126A` as `shift_driver`.

To try one panel first, run:

```sh
esphome -s panel_rows 1 -s panel_cols 1 -s panel_layout HORIZONTAL run sign/esphome/my-window.yaml
```

It shows the top left quarter of the sign. An indoor panel can be powered by the board for this. Give an outdoor one its own 5V supply, because it can draw more.

#### WS2812B panels

**Hardware:** a [Mini Sparkle Motion](https://www.adafruit.com/product/6314), which has an ESP32 and the 5V signal these LEDs need, the panels, and two 5V 10A supplies.

1. Fix the panels to a rigid back in two rows of three, all the same way up.
2. Seen from the front, connect the data of each panel's output to the next one's input: the top row from left to right, then the bottom row from right to left. Connect the board's output 32 and ground to the first panel's input, but not its 5V.
3. Use one supply for each row, and connect it to the separate power wires of all three panels. Panels also pass 5V along with the data, so cut that wire between the two rows. Connect the grounds of everything.
4. Power the board by USB-C.
5. Set `test` to `"true"` in the file to see how the LEDs in your panels are connected, then set `first_led` and `led_runs` to match. The blue dots count the panels.

To show pictures instead of names, set `top_picture` and `bottom_picture` to `wave` or `baseball`. Each direction then has two times, with the next one 5.5 in tall.

All LEDs at full white would need over 90 A. The sign lights few of them, and dims itself to stay under `max_milliamps`. **Do not connect other software to the panels without such a limit.**

## Deployment

Every push runs the checks. When they pass on `main`, `.github/workflows/ci.yml` also deploys:

**Server** (optional), to Cloudflare Workers. It holds your Transitland key. To set up:

1. Create a free [Cloudflare account](https://dash.cloudflare.com/sign-up) and open Workers & Pages once, to choose your `workers.dev` name.
2. Create an [API token](https://dash.cloudflare.com/profile/api-tokens) from the "Edit Cloudflare Workers" template.
3. Add three repository secrets (Settings > Secrets and variables > Actions): `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (shown under Workers & Pages) and `TRANSITLAND_API_KEY`. For live times without waiting, add your [511 token](https://511.org/open-data/token) as `API_KEY_511`, which must not be used elsewhere, because the server needs nearly all of its 60 requests an hour.
4. Run the CI workflow on `main`, then put the server's address in `src/config.ts` and your website's in `ALLOWED_ORIGINS` in `worker/wrangler.jsonc`. In a fork, use your own server's address there, or leave it empty.

#### Limits

The server is not a way into Transitland: it only answers `/nearby`, with the next departures around one place, and `/status`, which says whether the monthly limit is reached, whether its station list is up to date, and how old its live times are. Other websites cannot use it, though scripts can ignore that. It also limits requests to Transitland, in `worker/wrangler.jsonc`: 10,000 a calendar month (UTC) as a hard cap, 1,000 a day in all, and 640 a day for each visitor, who may use them within an hour. Shared answers are free. Past a limit it gives answers up to 30 minutes old, and then says it is busy. To spread the month's requests evenly, lower the daily limit to about 320.

**Website**, to GitHub Pages. To set up, go to the repository's Settings > Pages and set Source to "GitHub Actions". You can add a custom domain on the same page, then run the workflow again so that links use it.

**iOS app**, to TestFlight, when the app itself changed. GitHub builds it, which is free for public repositories. Expo stores the signing certificate and passes the build to Apple. To set up, once, on your own computer:

1. Create a free [Expo account](https://expo.dev/signup). You also need a paid Apple Developer account.
2. Run `npx eas-cli login`, then `npx eas-cli init`. This adds a project ID to `app.json`.
3. In a fork, replace the Apple team ID `9ZW3R444U6` wherever it appears in this repository. In `eas.json`, set `submit.production.ios.ascAppId` to the app's Apple ID, a number under App Information in App Store Connect.
4. Run `npx eas-cli build --platform ios --auto-submit`. Sign in to Apple when asked, and let Expo create the signing certificate and the App Store Connect API key. It stores both for later builds.
5. Commit and push `app.json` and `eas.json`.
6. Create an [Expo access token](https://expo.dev/settings/access-tokens) and save it as a repository secret named `EXPO_TOKEN` (Settings > Secrets and variables > Actions).

Until `EXPO_TOKEN` exists, the iOS step is skipped.

### Station list

`core/stationList.ts` has the Bay Area's rail stations: BART, Muni Metro, streetcars and cable cars, Caltrain, VTA and other trains. It also has the ferry terminals. Bus stops are not in it.

`.github/workflows/stations.yml` makes the list again each Monday, with about 6 requests to Transitland that the server's limit does not count. If it changed, it commits the new one to `main` and runs CI, which updates the server, the website and TestFlight. It stops with an error, and so an issue, if an agency has lost a fifth of its stations, which is more likely a broken feed. To make it yourself, run `TRANSITLAND_API_KEY=... node scripts/stations.ts`, with `--force` if so many really are gone.

In between, when Transitland no longer knows a station in the list, Poppy looks up the stops nearby instead. The server's `/status` lists such stations under `gone`. Copies of the app with an older list still get the right stops from the server.

### Protecting `main`

Everything on `main` is published, so it should only take pull requests that pass the checks. To set up:

1. So that the station list can still update itself, make a key with `ssh-keygen -t ed25519 -N '' -C stations -f stations-key`. Add `stations-key.pub` under Settings > Deploy keys, with write access, and the contents of `stations-key` as a repository secret named `STATIONS_DEPLOY_KEY`. Then delete both files.
2. Under Settings > Rules > Rulesets, add a branch ruleset for the default branch. Add "Deploy keys" to its bypass list. Turn on "Restrict deletions", "Block force pushes", "Require a pull request before merging" (with 0 approvals if you work alone, because you cannot approve your own) and "Require status checks to pass", with `check` and `widget`.
3. Under Settings > Actions > General, require approval for all external contributors, so that nobody new can run workflows unseen.

Pull requests from forks get no secrets. People with write access could read them through a branch, so give that only to those you trust with the deployments.

### Live times without waiting

With an `API_KEY_511`, the server gets 511's live times for the whole Bay Area every 60 seconds, while it has had visitors in the last day. It is published with the timetables of all stops for the next 10 days, which `scripts/timetables.ts` makes. It also has a list of all bus stops. So it answers without asking anyone. `/status` says how old the live times are, as `feedAgeSeconds`.

`.github/workflows/server.yml` makes the timetables again each day and publishes the server. When 511 fails, or an agency has just changed its timetable, or without that key, the server asks Transitland for times.

### New York City Subway

The server gets the subway's live times from the MTA, which needs no key. It asks when someone is near a station and the times it has are older than 45 seconds. `worker/subwayList.ts` has the stations of the subway, PATH and AirTrain Newark, so nobody has to wait for Transitland to find them. `node scripts/subway.ts` makes that list, each Monday along with the other one.

The feeds have no scheduled times. Those come from Transitland, and so do all times when the MTA's feeds fail. PATH and AirTrain Newark always do.

### Screenshots

`store/` has the screenshots to upload to App Store Connect, in the one iPhone size that it requires, 6.3 inches (1206 × 2622). To take them again, run "Screenshots" from the Actions tab. It builds the app, opens it near 16th and Mission in a simulator, adds the widget to the Home Screen, and opens a pull request with the new images, including the one at the top of this page. On a branch other than `main`, it commits them to that branch instead.

You can run it at any time. The images show the departures planned for next Tuesday at the hour you choose, 5 PM unless you change it, as if they were live. `store/shots/server.ts` gives those to the app in place of the real server. It uses about 50 Transitland requests, which the server's monthly limit does not count.

To set up, allow GitHub Actions to create pull requests under Settings > Actions > General. It uses the `TRANSITLAND_API_KEY` secret, and the `STATIONS_DEPLOY_KEY` from Protecting `main`, so that the checks run on its pull request.

On a Mac, `bash store/shots/local.sh` does the same much faster, and puts them in `store/`. It needs Xcode, `xcodegen`, CocoaPods, and `TRANSITLAND_API_KEY` in `.env`. `bash store/shots/local.sh 8` shows 8 AM. The simulator stays on, so that the next time is faster. `bash store/shots/local.sh stop` removes it. With `MADE_UP=1` before it, the times are made up, which needs no key and is enough to check the design.

`store/shots/` drives the simulator. It adds the widget by tapping through iOS's own screens, so a new iOS version can break it. If a run fails, its `debug` files show the screen at each step.

### Monitoring

`.github/workflows/live.yml` checks four times a day that the server gives upcoming departures, and live ones for New York's subway, and that the website loads. On the 1st of each month it also sends a fresh build to TestFlight, where builds expire after 90 days. In a fork, change the addresses in it.

`.github/workflows/quota.yml` asks the server once a day whether it has reached the monthly limit. If so, it opens an issue assigned to the repository's owner, once a month, and closes it when requests are available again. In a fork, change the address in it. The live check may fail then too, because the server has no new departures to give.

When the live check, the quota check, the station list, the daily server update or CI on `main` fails, `alert.yml` opens an issue assigned to the repository's owner, which GitHub emails to them. It closes the issue once the workflow passes again. To test this, run "Live check" from the Actions tab with "Fail on purpose" ticked.

## Code

- `core/`: finds stops, and fetches and organizes departures. No dependencies.
- `src/`: the phone app.
- `public/`: website pages. `index.html` is the page the app loads into. `privacy.html` is the privacy policy, which the app links to. Update it when the app's use of data changes. `terms.html` has the terms of use and data credits. `style.css` styles these pages to match the app, so change the two together. `field.js` draws the poppies behind all of them on wide screens. `icon.png` is a small copy of `assets/icon.png` for these pages. `support.html` says how to get help; the app links to it, and it is the Support URL for the App Store.
- `assets/`: the font and icons. `AppIcon.icon` is the iPhone app's icon, in layers that iOS draws as Liquid Glass. Icon Composer, which comes with Xcode, can open it. `icon.png` is the same icon without the glass, for Android and the website, so change the two together.
- `targets/widget/`: the iOS widget. `npx expo prebuild` adds it to the Xcode project.
- `sign/`: the LED sign.
- `store/`: the App Store screenshots, and what takes them. `store/shots/images.swift` draws `header.png`, a banner for the product page with the poppies of the app and the widget, and `search.png`, the image for search results with two of the screenshots in it.
- `scripts/`: makes the station list and the server's timetables.
- `worker/`: the server that holds the Transitland key. `index.ts` takes requests, `cache.ts` answers them, `budget.ts` keeps to the limits, `liveTimes.ts` has 511's live times and timetables, and `subway.ts` has the New York City Subway's.
- `legacy-ios/`: the original SwiftUI app and its Home Screen widget, only for reference. Its BART timetable has expired, so it shows no departures.

Run `npm test`, and `npm run typecheck` here and in `worker/`, to check changes.

`CHANGELOG.md` has the history of changes and the reasons for them. Comments and this page only describe how things are now.

### Making the widget faster

**Times, on your computer.** `npm run bench` runs the server's code with nothing cached, at 8 places in San Francisco, as the medium widget does for light rail. It needs `TRANSITLAND_API_KEY` in `.env`.

1. Run `npm run bench -- --record` once. It keeps Transitland's answers and how long they took, for about 40 requests.
2. Change the code and run `npm run bench`. It replays them, so it costs nothing and only your change makes a difference.
3. Confirm with `npm run bench -- --live`, for about 40 requests.

`worker/bench.ts` lists the other options, such as `--mode bus`.

`npm run bench -- --live --feed` times the server as it is with an `API_KEY_511`. For that, unzip 511's [timetables](https://api.511.org/transit/datafeeds?operator_id=RG) and run `node scripts/timetables.ts <that folder> worker/timetables`.

**Everything, on an iPhone.** Only debug builds (`npx expo run:ios --device`) show how long the last load took, at the bottom of the widget:

```
wait 0.06 loc 1.80 net 0.91 = 2.77s med 2.60/5
```

That is the seconds from the press until iOS started the load, to find the location, and to hear from the server, then the total, and the median of the last 5 presses of that kind. Drawing it afterwards is not counted. It stays for a minute, even if iOS loads the widget again.

- To time finding the location afresh, hold the widget, choose Edit Widget and turn on Ignore known location. `loc` then says `newloc`. If it is 3 seconds, it gave up and used the last known one. The simulator finds its location at once, so this needs a real iPhone.
- `(cached)` means that the server already had the times. It keeps them for 45 seconds, so wait that long between tries.
- Turn on WidgetKit Developer Mode in Settings > Developer, so that iOS does not limit refreshes.

## Contributing

Improvements are welcome, especially an Android widget and drivers for other LED displays. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[GNU GPL v3](LICENSE), with an [exception](APP-STORE-EXCEPTION.md) that allows distribution through app stores. The icons have their own licenses, in `assets/`.
