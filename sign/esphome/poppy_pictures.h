// Pictures and large digits for the small sign, as rows of dots.
#pragma once
#include <cstdint>
#include <string>

namespace poppy {

constexpr int PICTURE_SIZE = 13;
constexpr const char *WAVE[PICTURE_SIZE] = {
    ".....wwww....",
    "...wwbbbbww..",
    "..wbbbbbwwbw.",
    ".wbbbbww..ww.",
    ".wbbbw.....w.",
    "wbbbb........",
    "wbbbb........",
    "bbbbbb.......",
    "bbbbbbb.....b",
    "bbbbbbbbb.bbb",
    "bbbbbbbbbbbbb",
    "dbbdddbbdddbb",
    "ddddddddddddd",
};
constexpr const char *BASEBALL[PICTURE_SIZE] = {
    "....wwwww....",
    "..wwwwwwwww..",
    ".wrwwwwwwwrw.",
    ".wwrwwwwwrww.",
    "wwwrwwwwwrwww",
    "wwwwrwwwrwwww",
    "wwwwrwwwrwwww",
    "wwwwrwwwrwwww",
    "wwwrwwwwwrwww",
    ".wwrwwwwwrww.",
    ".wrwwwwwwwrw.",
    "..wwwwwwwww..",
    "....wwwww....",
};

/** A picture by its name, or nullptr. */
inline const char *const *find_picture(const std::string &name) {
  return name == "wave" ? WAVE : name == "baseball" ? BASEBALL : nullptr;
}

/** The color of a dot in a picture, or 0 if it is off. */
inline uint32_t picture_color(char dot) {
  switch (dot) {
    case 'w': return 0xb0b0b0;  // less than full white, which draws the most current by far
    case 'b': return 0x35b0ff;
    case 'd': return 0x1458b0;
    case 'r': return 0xff2020;
    default: return 0;
  }
}

// The digits from 0 to 9 next to each other. The 1 has two empty columns first.
constexpr int DIGIT_WIDTH = 7;
constexpr int DIGIT_HEIGHT = 14;
constexpr const char *DIGITS[DIGIT_HEIGHT] = {
    ".#####......##.#####..#####.....##.#######.#####.#######.#####..#####.",
    "#######....#################...###.###################################",
    "##...##...######...####...##..####.##.....##..........####...####...##",
    "##...##..#####.....##.....##.##.##.##.....##..........####...####...##",
    "##...##..#####.....##.....####..##.##.....##..........####...####...##",
    "##...##.....##.....##.....####..##.######.######.....##.##...####...##",
    "##...##.....##....##...####.##..##.##############....##..#####.##...##",
    "##...##.....##...##....####.#######.....####...##...##...#####.#######",
    "##...##.....##..##........#########.....####...##...##..##...##.######",
    "##...##.....##.##.........##....##......####...##..##...##...##.....##",
    "##...##.....##.##.........##....##......####...##..##...##...##.....##",
    "##...##.....####.....##...##....##.##...####...##..##...##...##.....##",
    "#######.....################....##.##############..##...##############",
    ".#####......#########.#####.....##..#####..#####...##....#####..#####.",
};

}  // namespace poppy
