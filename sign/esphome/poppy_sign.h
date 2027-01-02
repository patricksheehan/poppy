// Draws the large layout of ../render.ts, and a small one for 48x32 LEDs. It needs nothing from ESPHome, so the
// tests can check on a computer that both draw the same.
#pragma once
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <string>
#include <vector>
#include "poppy_art.h"
#include "poppy_pictures.h"

namespace poppy {

constexpr int WIDTH = 128;
constexpr int HEIGHT = 64;
constexpr uint32_t AMBER = 0xffa000;
constexpr uint32_t DIM = 0x806030;
constexpr uint32_t LAVENDER = 0xc3c6f7;
/** Predictions keep counting down through a short outage, then stop being trusted. */
constexpr int64_t STALE_SECONDS = 10 * 60;

struct Departure {
  int64_t time;  // Unix seconds
  bool live;
};

struct Stop {
  std::string label;
  uint32_t color;
  std::vector<Departure> departures;
  int64_t loaded_at = 0;
  bool failed = false;
};

/** What the sign shows, kept here because ESPHome's globals cannot use this file's types. */
inline std::vector<Stop> stops;

inline int text_width(const std::string &text) {
  int width = 0;
  for (size_t i = 0; i < text.size(); i++) {
    const unsigned char ch = text[i];
    width += GLYPHS[ch >= 32 && ch < 128 ? ch - 32 : 0].width + (i ? 1 : 0);
  }
  return width;
}

/** `set` is called with x, y and 0xRRGGBB for each lit pixel. */
template<typename Set>
void draw_text(Set &&set, const std::string &text, int left, int top, uint32_t color, int scale = 1) {
  int x = left;
  for (const unsigned char ch : text) {
    const Glyph &glyph = GLYPHS[ch >= 32 && ch < 128 ? ch - 32 : 0];
    for (int i = 0; i < glyph.width; i++, x += scale) {
      for (int dot = 0; dot < 7 * scale * scale; dot++) {
        const int px = x + dot % scale;
        const int dy = dot / scale;
        if (((glyph.columns[i] >> (dy / scale)) & 1) && px >= 0 && px < WIDTH && top + dy < HEIGHT)
          set(px, top + dy, color);
      }
    }
    x += scale;
  }
}

template<typename Set> void draw_message(Set &&set, const std::string &first, const std::string &second = "") {
  draw_text(set, first, 0, 0, AMBER, 2);
  draw_text(set, second, 0, 16, AMBER, 2);
}

/** Tells people where to get the app. */
template<typename Set> void draw_address(Set &&set) {
  for (int y = 0; y < FLOWER_ROWS; y++) {
    for (int x = 0; FLOWER[y][x]; x++) {
      if (FLOWER[y][x] != '.') set(2 + x, 3 + y, FLOWER_SHADES[FLOWER[y][x] - '0']);
    }
  }
  draw_text(set, "Poppy", 39, 7, AMBER, 3);
  const std::string second = "transit.app";
  draw_text(set, second, (WIDTH - text_width(second) * 2) / 2, 40, LAVENDER, 2);
}

/** The departures of each stop that are still to come and fit in two digits, in order. Empty if no stop has any. */
inline std::vector<std::vector<Departure>> coming(const std::vector<Stop> &stops, int64_t now) {
  std::vector<std::vector<Departure>> soon;
  bool any = false;
  for (const Stop &stop : stops) {
    std::vector<Departure> left;
    for (const Departure &d : stop.departures) {
      if (d.time < now) continue;
      any = true;
      if ((d.time - now) / 60 < 100) left.push_back(d);
    }
    std::stable_sort(left.begin(), left.end(), [](const Departure &a, const Departure &b) { return a.time < b.time; });
    soon.push_back(left);
  }
  if (!any) soon.clear();
  return soon;
}

/** A label for each stop, then minutes to its next three departures. */
template<typename Set> void draw_departures(Set &&set, const std::vector<Stop> &stops, int64_t now) {
  const auto soon = coming(stops, now);
  if (soon.empty()) return draw_message(set, "No", "departures");
  for (size_t i = 0; i < stops.size() && i < 2; i++) {
    const int top = i * 32;
    draw_text(set, stops[i].label, 1, top + 1, stops[i].color);
    for (size_t j = 0; j < soon[i].size() && j < 3; j++) {
      const std::string text = std::to_string((soon[i][j].time - now) / 60);
      const int right = WIDTH - 2 - (2 - int(j)) * 46;
      draw_text(set, text, right - text_width(text) * 3, top + 10, soon[i][j].live ? stops[i].color : DIM, 3);
    }
  }
}

enum class Screen { LOADING, NO_CONNECTION, ADDRESS, DEPARTURES };

/** What to show at a moment. The address is shown for 5 seconds each minute. */
inline Screen screen_at(const std::vector<Stop> &stops, int64_t now, bool show_address) {
  for (const Stop &stop : stops) {
    if (stop.loaded_at ? now - stop.loaded_at > STALE_SECONDS : stop.failed) return Screen::NO_CONNECTION;
  }
  for (const Stop &stop : stops) {
    if (!stop.loaded_at) return Screen::LOADING;
  }
  return show_address && now % 60 < 5 ? Screen::ADDRESS : Screen::DEPARTURES;
}

/** Everything the large sign shows at a moment. */
template<typename Set>
void draw_sign(Set &&set, const std::vector<Stop> &stops, int64_t now, bool show_address) {
  switch (screen_at(stops, now, show_address)) {
    case Screen::LOADING: return draw_message(set, "Loading");
    case Screen::NO_CONNECTION: return draw_message(set, "No", "connection");
    case Screen::ADDRESS: return draw_address(set);
    case Screen::DEPARTURES: return draw_departures(set, stops, now);
  }
}

// The small sign: six panels of 16x16 LEDs, in two rows of three.
constexpr int PANEL = 16;
constexpr int SMALL_WIDTH = 3 * PANEL;
constexpr int SMALL_HEIGHT = 2 * PANEL;

/** Draws a number in the large digits, and ends left of `right`. */
template<typename Set> void draw_digits(Set &&set, const std::string &number, int right, int top, uint32_t color) {
  int x = right;
  for (size_t i = number.size(); i-- > 0; x--) {
    const int digit = number[i] - '0';
    const int width = digit == 1 ? DIGIT_WIDTH - 2 : DIGIT_WIDTH;
    x -= width;
    for (int dy = 0; dy < DIGIT_HEIGHT; dy++) {
      const char *row = DIGITS[dy] + (digit + 1) * DIGIT_WIDTH - width;
      for (int dx = 0; dx < width; dx++) {
        if (row[dx] != '.') set(x + dx, top + dy, color);
      }
    }
  }
}

/**
 * Everything the small sign shows at a moment. A stop with one of the `pictures` has that instead of its name,
 * and its next two departures, with the first one large.
 */
template<typename Set>
void draw_small_sign(Set &&set_any, const std::vector<Stop> &stops, int64_t now, bool show_address,
                     const std::vector<std::string> &pictures = {}) {
  const auto set = [&](int x, int y, uint32_t color) {
    if (x < SMALL_WIDTH && y < SMALL_HEIGHT) set_any(x, y, color);
  };
  const auto centered = [&](const std::string &text, int top, uint32_t color) {
    draw_text(set, text, (SMALL_WIDTH - text_width(text)) / 2, top, color);
  };
  const auto message = [&](const std::string &first, const std::string &second) {
    centered(first, 7, AMBER);
    centered(second, 17, AMBER);
  };
  switch (screen_at(stops, now, show_address)) {
    case Screen::LOADING: return centered("Loading", 12, AMBER);
    case Screen::NO_CONNECTION: return message("No", "signal");
    case Screen::ADDRESS:
      centered("Poppy", 2, AMBER);
      centered("transit", 12, LAVENDER);
      return centered(".app", 22, LAVENDER);
    case Screen::DEPARTURES: break;
  }
  const auto soon = coming(stops, now);
  if (soon.empty()) return message("No", "times");
  for (size_t i = 0; i < stops.size() && i < 2; i++) {
    const int top = i * PANEL;
    if (const char *const *picture = i < pictures.size() ? find_picture(pictures[i]) : nullptr) {
      for (int dot = 0; dot < PICTURE_SIZE * PICTURE_SIZE; dot++) {
        const int x = dot % PICTURE_SIZE, y = dot / PICTURE_SIZE;
        if (const uint32_t color = picture_color(picture[y][x])) set(x, top + 1 + y, color);
      }
      for (size_t j = 0; j < soon[i].size() && j < 2; j++) {
        const std::string text = std::to_string((soon[i][j].time - now) / 60);
        const uint32_t color = soon[i][j].live ? stops[i].color : DIM;
        if (j == 0) draw_digits(set, text, 32, top + 1, color);
        else draw_text(set, text, SMALL_WIDTH - text_width(text), top + 8, color);
      }
      continue;
    }
    draw_text(set, stops[i].label, 0, top, stops[i].color);
    for (size_t j = 0; j < soon[i].size() && j < 3; j++) {
      const std::string text = std::to_string((soon[i][j].time - now) / 60);
      const int right = SMALL_WIDTH - (2 - int(j)) * 17;
      draw_text(set, text, right - text_width(text), top + 8, soon[i][j].live ? stops[i].color : DIM);
    }
  }
}

/**
 * Where a dot of the small sign is in the chain of LEDs. Seen from the front, the chain goes through the top
 * panels from left to right, then through the bottom ones from right to left. In a panel it goes back and forth.
 */
struct LedOrder {
  bool right, bottom, down;
  LedOrder(const std::string &first_led, const std::string &runs)
      : right(first_led.find("right") != std::string::npos),
        bottom(first_led.find("bottom") != std::string::npos),
        down(runs == "down") {}
  int index(int x, int y) const {
    const int column = x / PANEL;
    const int panel = y < PANEL ? column : 5 - column;
    const int from_side = right ? PANEL - 1 - x % PANEL : x % PANEL;
    const int from_end = bottom ? PANEL - 1 - y % PANEL : y % PANEL;
    const int run = down ? from_side : from_end;
    const int along = down ? from_end : from_side;
    return (panel * PANEL + run) * PANEL + (run % 2 ? PANEL - 1 - along : along);
  }
};

/** Shows how the panels are connected: the first LED white, the rest of its run green, and as many blue as its number. */
template<typename Set> void draw_led_test(Set &&set) {
  for (int panel = 0; panel < 6; panel++) {
    const int first = panel * PANEL * PANEL;
    for (int i = 0; i < PANEL; i++) set(first + i, i ? 0x008000 : 0x808080);
    for (int i = 0; i <= panel; i++) set(first + 4 * PANEL + i, 0x0000ff);
  }
}

/** Unix seconds for a time like "2027-01-01T23:20:39Z" or with "-08:00", or 0. */
inline int64_t parse_time(const char *text) {
  int y, mo, d, h, mi, s, used = 0;
  if (!text || sscanf(text, "%4d-%2d-%2dT%2d:%2d:%2d%n", &y, &mo, &d, &h, &mi, &s, &used) != 6) return 0;
  int offset = 0, oh, om;
  const char *zone = text + used;
  if (*zone == '.') {
    zone++;
    while (*zone >= '0' && *zone <= '9') zone++;
  }
  if ((*zone == '+' || *zone == '-') && sscanf(zone + 1, "%2d:%2d", &oh, &om) == 2)
    offset = (oh * 60 + om) * (*zone == '-' ? -60 : 60);
  // Days since 1970, counting years from March so that leap days come last.
  y -= mo <= 2;
  const int64_t days = 365LL * y + y / 4 - y / 100 + y / 400 + (153 * (mo + (mo > 2 ? -3 : 9)) + 2) / 5 + d - 1 - 719468;
  return days * 86400 + h * 3600 + mi * 60 + s - offset;
}

/** Reads 511's answer, like ../../core/fiveEleven.ts. `Json` is ArduinoJson's JsonVariantConst. False if it is not one. */
template<typename Json> bool read_511(Json root, const std::string &line, std::vector<Departure> &out) {
  if (root["ServiceDelivery"].isNull()) return false;
  Json visits = root["ServiceDelivery"]["StopMonitoringDelivery"]["MonitoredStopVisit"];
  if (visits.isNull()) visits = root["ServiceDelivery"]["StopMonitoringDelivery"][0]["MonitoredStopVisit"];
  out.clear();
  for (size_t i = 0; i < visits.size(); i++) {
    const Json journey = visits[i]["MonitoredVehicleJourney"];
    if (!line.empty() && line != (journey["LineRef"] | "")) continue;
    const Json call = journey["MonitoredCall"];
    int64_t time = 0;
    bool live = true;
    for (const char *key : {"ExpectedDepartureTime", "ExpectedArrivalTime", "AimedDepartureTime", "AimedArrivalTime"}) {
      live = key[0] == 'E';
      if ((time = parse_time(call[key] | ""))) break;
    }
    if (time) out.push_back({time, live});
  }
  return true;
}

}  // namespace poppy
