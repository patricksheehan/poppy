# Poppy

Poppy is the transit app for locals.

- ✔️ It is the quickest way to know when the next bus, light rail or train leaves from the stops nearest you.
- ✖️ It will **not** tell you how to get where you're going.

It comes in two forms that share the same code: a phone app, and an LED sign for your window.

<p>
  <img src="docs/app.png" height="480" alt="App showing the nearest bus, light rail and train stops with minutes to each departure (demo data)"/>
  <img src="docs/sign.png" height="200" alt="LED sign showing minutes to the next trains in both directions (sample data)"/>
</p>

## Phone app

Built with [Expo](https://expo.dev) (React Native and TypeScript), for iOS and Android. You need Node 22.18 or later.

1. Get a free [Transitland API key](https://www.transit.land/documentation).
2. Copy `.env.example` to `.env` and add the key.
3. Run `npm install`, then `npx expo start`, and scan the QR code with your phone.

To look around without a key, set `EXPO_PUBLIC_DEMO=1` in `.env`.

Transitland covers agencies worldwide, so this is not limited to the Bay Area.

**Before publishing to an app store:** the key is built into the app, where anyone can extract it, and everyone would share its 10,000 free requests a month. A refresh uses about 5 requests, or 8 to 9 when you have moved. It refreshes when opened and every 2 minutes while on screen. A public release needs a small server in between to hold the key and cache results.

## LED sign

Shows one stop's next departures in both directions.

**Try it without hardware.** This needs no key and no `npm install`:

```bash
node sign/main.ts sign/examples/bart.json --preview
```

**Hardware:** a Raspberry Pi (Zero 2 W, 3 or 4), a 64x32 HUB75 RGB LED panel, an Adafruit RGB Matrix Bonnet or HAT, and a 5V 4A power supply. Check [the LED driver's notes](https://github.com/hzeller/rpi-rgb-led-matrix) before using a Pi 5.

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
- `refreshSeconds`: the default stays within each source's free limit.
- `panel`: `rows`, `cols`, `chain`, `brightness`, `wiring`, `gpioSlowdown`. Try a higher `gpioSlowdown` if the panel flickers.

Gray-brown times come from the timetable. The others are live.

## Code

- `core/`: fetches and organizes departures. No dependencies.
- `src/`: the phone app.
- `sign/`: the LED sign.
- `legacy-ios/`: the original SwiftUI app and its Home Screen widget. Its bundled BART timetable expired in January 2024, so it shows no departures.

Run `npm test` and `npm run typecheck` to check changes.

## Contributing

Improvements are welcome, especially a Home Screen widget and drivers for other LED displays.
