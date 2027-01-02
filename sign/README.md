# Poppy LED sign

<img src="../docs/sign.png" height="200" alt="LED sign showing minutes to the next trains in both directions (sample data)"/>

Shows one stop's next departures in both directions.

Run all commands from the top folder of the repository.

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

## ESPHome

`sign/esphome/` is the window sign for an ESP32 instead of a Raspberry Pi, for one line at two 511 stops. There are two kinds:

| File | LEDs | Shows |
|---|---|---|
| `poppy-window.yaml` | four 64x32 HUB75 panels with 4 mm pitch | the large layout, 128x64 |
| `poppy-window-ws2812b.yaml` | six 16x16 WS2812B (NeoPixel) panels of 160 mm | a smaller layout, 48x32, with labels of about 8 letters |

[The parts list](PARTS.md) has links and prices for both.

To set up either:

1. [Install ESPHome](https://esphome.io/guides/installing_esphome) 2026.12 or later.
2. Copy `sign/esphome/secrets.example.yaml` to `sign/esphome/secrets.yaml` and fill it in.
3. Set your stops, labels and colors in a copy of the sign's file in the same folder. Git ignores names that start with `my-`. A stop code is the number on the pole.
4. Connect the board by USB and run `esphome run` with that file. Later updates go over Wi-Fi.

In Home Assistant, the sign has a switch and its day and night brightness. After changing `sign/font.ts` or `sign/poppy.ts`, run `node sign/esphome/art.ts`.

### HUB75 panels

**Hardware:** an [Adafruit Matrix Portal S3](https://www.adafruit.com/product/6475), the panels, and a 5V 10A supply for them. That version of the board also needs a 2.4 GHz uFL antenna.

Chain the panels as above, starting from the board. Power the board by USB-C and the panels from the 5V supply, and do not connect the supply to the board's 5V terminal.

The board can plug straight into the first panel's input, but then it sticks out past the edge. To keep it inside a frame, connect it with one of the panels' ribbon cables instead. Leave its address E jumper open, which is for 64x64 panels.

Indoor panels are hard to read in daylight. Outdoor ones are made for it: look for P4, 256x128 mm, 64x32, HUB75 and a 1/8 scan rate, and set `scan_wiring` in the file. If a panel stays dark or shows garbage, it may have another driver chip: try `FM6126A` as `shift_driver`.

To try one panel first, run:

```sh
esphome -s panel_rows 1 -s panel_cols 1 -s panel_layout HORIZONTAL run sign/esphome/my-window.yaml
```

It shows the top left quarter of the sign. An indoor panel can be powered by the board for this. Give an outdoor one its own 5V supply, because it can draw more.

### WS2812B panels

**Hardware:** a [Mini Sparkle Motion](https://www.adafruit.com/product/6314), which has an ESP32 and the 5V signal these LEDs need, the panels, and two 5V 10A supplies.

1. Fix the panels to a rigid back in two rows of three, all the same way up.
2. Seen from the front, connect the data of each panel's output to the next one's input: the top row from left to right, then the bottom row from right to left. Connect the board's output 32 and ground to the first panel's input, but not its 5V.
3. Use one supply for each row, and connect it to the separate power wires of all three panels. Panels also pass 5V along with the data, so cut that wire between the two rows. Connect the grounds of everything.
4. Power the board by USB-C.
5. Set `test` to `"true"` in the file to see how the LEDs in your panels are connected, then set `first_led` and `led_runs` to match. The blue dots count the panels.

To show pictures instead of names, set `top_picture` and `bottom_picture` to `wave` or `baseball`. Each direction then has two times, with the next one 5.5 in tall.

All LEDs at full white would need over 90 A. The sign lights few of them, and dims itself to stay under `max_milliamps`. **Do not connect other software to the panels without such a limit.**
