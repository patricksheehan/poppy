// Draws the large layout of ../render.ts. It needs nothing from ESPHome, so the
// tests can check on a computer that both draw the same.
#pragma once
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <string>
#include <vector>
#include "poppy_art.h"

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

/** A label for each stop, then minutes to its next three departures. */
template<typename Set> void draw_departures(Set &&set, const std::vector<Stop> &stops, int64_t now) {
  std::vector<std::vector<Departure>> soon;
  bool any = false;
  for (const Stop &stop : stops) {
    std::vector<Departure> left;
    for (const Departure &d : stop.departures) {
      if (d.time < now) continue;
      any = true;
      if ((d.time - now) / 60 < 100) left.push_back(d);  // two digits fit
    }
    std::stable_sort(left.begin(), left.end(), [](const Departure &a, const Departure &b) { return a.time < b.time; });
    soon.push_back(left);
  }
  if (!any) return draw_message(set, "No", "departures");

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

/** Everything the sign shows at a moment. The address is shown for 5 seconds each minute. */
template<typename Set>
void draw_sign(Set &&set, const std::vector<Stop> &stops, int64_t now, bool show_address) {
  for (const Stop &stop : stops) {
    if (stop.loaded_at ? now - stop.loaded_at > STALE_SECONDS : stop.failed)
      return draw_message(set, "No", "connection");
  }
  for (const Stop &stop : stops) {
    if (!stop.loaded_at) return draw_message(set, "Loading");
  }
  if (show_address && now % 60 < 5) return draw_address(set);
  draw_departures(set, stops, now);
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
