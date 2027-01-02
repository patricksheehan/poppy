// Writes poppy_art.h, so that the ESPHome sign has the same font and flower.
// Run it after changing them: node sign/esphome/art.ts
import { writeFileSync } from 'node:fs';
import { textColumns } from '../font.ts';
import { POPPY, POPPY_SHADES } from '../poppy.ts';

const hex = (n: number, digits: number) => `0x${n.toString(16).padStart(digits, '0')}`;

export function artHeader(): string {
  const glyphs = Array.from({ length: 96 }, (_, i) => String.fromCharCode(32 + i)).map((ch) => {
    const columns = textColumns(ch);
    const padded = [...columns, 0, 0, 0, 0, 0].slice(0, 5).map((c) => hex(c, 2));
    return `    {${columns.length}, {${padded.join(', ')}}},`;
  });
  return `// Made by art.ts from ../font.ts and ../poppy.ts. Do not edit.
#pragma once
#include <cstdint>

namespace poppy {

struct Glyph {
  uint8_t width;
  uint8_t columns[5];  // lowest bit at the top
};

// From the space on, in ASCII order.
constexpr Glyph GLYPHS[96] = {
${glyphs.join('\n')}
};

constexpr uint32_t FLOWER_SHADES[] = {${POPPY_SHADES.map((c) => hex(c, 6)).join(', ')}};
constexpr int FLOWER_ROWS = ${POPPY.length};
constexpr const char *FLOWER[FLOWER_ROWS] = {
${POPPY.map((row) => `    "${row}",`).join('\n')}
};

}  // namespace poppy
`;
}

if (import.meta.main) writeFileSync(new URL('poppy_art.h', import.meta.url), artHeader());
