# Changelog

What changed and why, newest first. The README and the code comments describe only how Poppy works now.

## 2027-01-02

- **Ferries are on by default**, in the app, widget and website, also for people who chose their modes before. They can be switched off behind the info icon like any other kind, and are now stored in `hidden` too. A choice made while they were off by default cannot be told from no choice, so whoever had switched them on and off again has to switch them off once more.
- With five kinds of transit, the small and medium widgets were too short on most iPhones. Their lines now move a little closer together, and on the smallest iPhones the last kind is left out.
- **The buttons at the top scroll with the page**, in the app and on the website, instead of floating over it on a blurred bar. That leaves more room for departures. The website's other pages do the same with their header. The app's content stops below the status bar, so that it never runs through the clock.
- **One line per stop** in the app and on the website, as in the widget: the icon, the name and the distance. More departures fit on the screen. The icon still shows only when there are several kinds of transit. Long stop names are cut off, but long destinations still wrap.
- **The top of the screen in Safari on iPhone** matches the website's background. Since iOS 26 Safari ignores `theme-color`, and used the darker color from the bottom of the page. A thin strip at the top now gives Safari the right color. What scrolls up ends there, as in the app, so that it never runs through the clock.
- **Poppies on the website:** a field of ASCII poppies sways behind the pages on wide screens, which were empty at the sides. It is fainter and blurred behind the text, on a panel with a shadow, and stays still for people who ask for less motion. Phones and the app have no room for it.
- **Live times for the New York City Subway.** Transitland had none, because the trips in the MTA's live feeds have other names than in its timetable. The server now reads those feeds itself, and has a list of the stations, so it answers there without Transitland. It gets the feeds only when someone asks, which takes about half a second for the first visitor and nothing for those after.
- These times come without a timetable, which is simpler, but has no scheduled times. So the app and the widget tell the server when "Scheduled times" is on, and it then asks Transitland. Earlier versions do not, so they show no subway times in New York with that switched on.
- **Lighter background:** the app, website and icon go from a lighter navy at the top to a darker one at the bottom, to match the widget. The widget's own color is still plain navy, because iOS adds that sheen to it on the Home Screen.
- On iOS 26 the sheen only reaches halfway down, which left the widget darker than the app at the bottom, so there the widget has a gradient that makes up for it.
- **Screenshots:** a workflow that someone starts by hand takes the App Store's and the README's in iPhone simulators. A browser would be much faster, but it cannot draw the widget, and the website differs from the app around the edges. It does not run on every change, because it takes long and live times make every image different.
- The screenshots no longer wait 12 minutes for the app's animations to end. The blur of its bars is an animation that is held partway, so they never did.
- The screenshots show a weekday at a chosen hour, whenever they are taken. At night and at weekends there were few departures. A stand-in server gives the app the planned times as live ones, so the app itself has no code for this.
- Taking them is faster: the simulator starts while the app is being built, and a build is used again until the app changes. `store/shots/local.sh` takes them on a Mac, which is faster still.
- `header.png` and `search.png` have the app's lighter background. A script now draws them after each time, so that they always match the app and the widget.
- Screenshots are only of the 6.3-inch iPhone, the one size that App Store Connect asks for.
- The test that takes them now checks that each button worked. Since the buttons scroll with the page, the app missed one, and the picture of the subway showed everything.
- The screenshots clear any notification first. iOS sends some on a new iPhone, and one covered the app's buttons.
- **New icon:** the widget's large ASCII poppies, in the app's colors and in place of the painted ones, to match the app. On iPhone it is Liquid Glass, with every character its own piece of glass.
- **Ferries**, in the app, widget and website. Without `modes`, the server leaves them out too, because earlier versions of the widget cannot read them.
- 511's data seldom says where a ferry goes, so the server's timetables name the trip's last stop. With your own key, the route's name shows instead.
- Golden Gate, Treasure Island and Angel Island ferries have no live times, so their scheduled times always show, in red. Otherwise they would never appear for most people.
- **Pictures on the WS2812B sign:** a wave and a baseball can replace the names of the directions, which leaves room for a next time that is twice as tall.
- The contact email is now support@poppytransit.app, to match the website's address.

## 2027-01-01

- **LED sign on an ESP32:** the window sign also runs on a Matrix Portal S3 with ESPHome, which is cheaper than a Raspberry Pi and has no SD card to wear out. Its drawing code is a copy in C++, so a test checks that both draw the same pixels.
- **LED sign with WS2812B panels:** a second ESPHome sign, for LEDs bright enough to read in daylight. They are larger and fewer, so it has its own small layout. Both signs share `common.yaml`.
- The HUB75 sign for ESPHome can also use outdoor panels, which are wired differently inside.
- Added a parts list for both ESPHome signs. The WS2812B one is the one selected to build, because its panels are easier to get.
- **LED sign for a window:** signs of 128x64 and up draw the times three times as large, to be read from the street. Panels can be stacked in two rows, directions can have colors, the sign can dim at night, and it can show poppytransit.app once a minute. With two stops, they are shown in the order of the config, not by number.
- **Open to contributions:** added a contributing guide, issue forms, a security policy and a code of conduct. Poppy's license now has an exception for app stores, whose terms can conflict with the GPL, so that other people's work can be in the published app. The station list can update itself with a deploy key, so that `main` can require pull requests.
- **Widget age:** times dim and show their age after 5 minutes, and a checkmark shows for a minute after they load. iOS has no way to show that it is reloading a widget by itself, so this shows when that is due and when it has happened.
- On the website the info icon stays in place when pressed: the info opens above it, as in the app. Before, opening the info scrolled the icon away, and the scrollbar that appeared moved everything sideways.
- The website moved from patricksheehan.co/poppy to poppytransit.app, and the app links there. GitHub redirects the old address, which earlier versions of the app still open. The server accepts requests from both.
- Tidied the code: split the largest files of the app, `core/` and the server, and removed duplicates. The server no longer sends `nearest` and `others`, which only earlier versions of the widget used, to name stops while it loaded them.
- All text is lowercase, except the codes of lines, and the static pages use the app's font.
- Swipe left or right to go through the kinds of transit, and around from the last to all of them.
- A stop is named after its station, and light rail stops with different names are only merged when they share a line. Before, the F's Market & Main was merged with Embarcadero.

## 2026-12-31

- **Widget refreshes** every 15 minutes during weekday commutes. For a few hours before that it was twice a day and after moves. iOS never says when the widget is looked at, so it has recent times ready when that is likely.
- **Widget loading:** it shows poppies when it has no recent times, and dims what it shows while it loads. Earlier versions drew the stops first, then the times. iOS always draws the widget once after a press, but may take long to draw it again, so that drawing now has the times.
- Added the extra-large widget, which needs iOS 27, so builds use Xcode 27.
- **Live times from 511:** with an `API_KEY_511`, the server keeps the live times, timetables and bus stops of the whole Bay Area, and answers without waiting for Transitland.
- A move of 100 m is enough to look for new stops. It was 500 m, but Duboce and Noe is only about 450 m from Church Station.
- The nearest stops are listed even when they have no times. Looking for others instead took a second round of requests. Four Muni stops where nothing can be boarded are left out of the station list.
- Added `npm run bench`, and timings in debug builds of the widget.

## 2026-12-29

- Lighter text, filled icons, and see-through bars that blur what is behind them. The violet is Solarized's, lightened to be readable.
- The website's icons replaced Apple's in the iPhone app and widget, because Apple's looked like outlines next to the train.
- The website's footer moved to the end of the content, so that nothing covers what shows behind Safari's bar. The app's floats, and hides while scrolling down.

## 2026-12-28

- Only live times are shown, unless scheduled times are switched on. Scheduled departures without a live prediction often never show up.

## 2026-12-27

- **Rewrote Poppy in Expo**, with bus, light rail and train as well as BART, and added the LED sign. The SwiftUI app moved to `legacy-ios/`, and the workflow that updated its timetable is gone.
- **Server:** a Cloudflare Worker holds the Transitland key, so that nobody needs their own. It soon stopped passing on Transitland's own answers, and got limits for each visitor and day. After a move to Transitland's pay-as-you-go plan, it got a hard cap of 10,000 requests a month, which is what the contract includes.
- **iOS widget**, with buttons to choose a kind of transit.
  - It shares settings through the Keychain, not an App Group, so that CI can sign it.
  - It adds up line heights to see what fits. `ViewThatFits` drew every option for each minute, which made refreshing take many seconds.
  - Its identifier ends in `.departures`, because the old app's widget has `.Widget`.
- **Station list:** the Bay Area's rail stations are built in, so that they show at once. Platforms that Transitland leaves out of big stations, such as Powell's for BART, are asked for apart.
- The names of Muni's rail stops (`core/stopNames.ts`) and the stops where nobody can board (`scripts/toStations.ts`) were last checked in December 2026.
- People can enter an address instead of sharing their location.
- CI deploys the server, the website and TestFlight builds. iOS builds run on GitHub instead of Expo's servers, which is free for public repositories.
- Added the privacy, terms and support pages.

## 2022-12-30 to 2023-12-15

- The original SwiftUI app and widget, for BART only. The last timetable bundled with it expired in January 2024.
