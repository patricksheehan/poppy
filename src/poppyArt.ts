// Poppies like those in the icon. The iOS widget has its own, in targets/widget/PoppyArt.swift.

interface Bloom {
  lines: string[];
  stem: number; // the column where its stem starts
}

const BLOOMS = {
  bud: { lines: ['0'], stem: 0 },
  buds: { lines: ['0', '0'], stem: 0 },
  small: { lines: ['.@.@.', '@@@@@', "'@@@'"], stem: 2 },
  left: { lines: ['  .@@.', ".@@@@'", " '@@'"], stem: 2 },
  right: { lines: [' .@@.', "'@@@@.", "  '@@'"], stem: 3 },
  wide: { lines: ['.@@.@@.', '@@@@@@@', "'@@:@@'", "  '@'"], stem: 3 },
  medium: { lines: ['.@@. .@.', '@@@@.@@@', "'@@%:%@'", "  '@@@'"], stem: 4 },
  large: { lines: ['.@@@.  .@.', '@@@@@@.@@@', "'@@%::%@@'", "  '@@@@'"], stem: 5 },
  huge: { lines: [' .@@@.  .@@.', '@@@@@@@.@@@@@', "'@@@%:::%@@@'", "  '@@@@@@@'"], stem: 6 },
  bigLeft: { lines: ['     .@@.', "  .@@@@@'", ".@@@@@'", " '@@'"], stem: 3 },
  bigRight: { lines: ['.@@.', "'@@@@@.", "  '@@@@@.", "    '@@'"], stem: 5 },
} satisfies Record<string, Bloom>;

/** Where a bloom is: the column of its stem, and how far down, from 0 to 1. */
type Head = [bloom: keyof typeof BLOOMS, column: number, down: number];

interface Plant {
  root: number; // the same column at every size
  heads: [young: Head, grown: Head, tall: Head];
}

/** The ones at the back first. */
const PLANTS: Plant[] = [
  { root: 11, heads: [['bud', 9, 0], ['buds', 7, 0.05], ['buds', 5, 0.04]] },
  { root: 22, heads: [['bud', 21, 0.1], ['buds', 20, 0], ['buds', 21, 0.02]] },
  { root: 36, heads: [['bud', 38, 0], ['buds', 38, 0], ['buds', 38, 0]] },
  { root: 27, heads: [['large', 29, 0], ['huge', 29, 0.03], ['huge', 29, 0]] },
  { root: 14, heads: [['medium', 15, 0.3], ['large', 14, 0.1], ['huge', 13, 0.09]] },
  { root: 39, heads: [['wide', 44, 0.1], ['large', 46, 0.08], ['huge', 47, 0.07]] },
  { root: 8, heads: [['left', 3, 0.5], ['bigLeft', 3, 0.42], ['bigLeft', 3, 0.3]] },
  { root: 45, heads: [['right', 52, 0.5], ['bigRight', 52, 0.4], ['bigRight', 52, 0.33]] },
  { root: 19, heads: [['small', 22, 1], ['medium', 22, 0.58], ['large', 21, 0.38]] },
  { root: 33, heads: [['small', 37, 1], ['wide', 37, 0.5], ['large', 38, 0.34]] },
  { root: 48, heads: [['bud', 55, 1], ['bud', 55, 0.8], ['buds', 55, 0.6]] },
  { root: 42, heads: [['bud', 47, 0.9], ['small', 46, 0.83], ['medium', 47, 0.64]] },
  { root: 12, heads: [['bud', 8, 0.9], ['small', 11, 0.8], ['medium', 11, 0.62]] },
  { root: 30, heads: [['bud', 31, 0.85], ['small', 30, 0.92], ['wide', 30, 0.68]] },
];

export const COLUMNS = 56;
export const SHORTEST = 10; // lines
const GROWN = 20;
const TALL = 34;
const SHORTEST_STEM = 3;

/** Poppies that fill `rows` lines, at least `SHORTEST`. With more of them the same plants are taller, with larger blooms. */
export function drawPoppies(rows: number): string {
  const grid = Array.from({ length: rows }, () => new Array<string>(COLUMNS).fill(' '));
  const plants = PLANTS.map(({ root, heads }) => {
    const [name, column, down] = heads[rows >= TALL ? 2 : rows >= GROWN ? 1 : 0];
    const { lines, stem } = BLOOMS[name];
    const top = Math.round(down * (rows - SHORTEST_STEM - lines.length));
    return { root, column, lines, left: column - stem, top, start: top + lines.length };
  });
  for (const { root, column, start } of plants) {
    const length = rows - 1 - start;
    const columnAt = (row: number) => {
      const up = (rows - 1 - row) / length;
      return Math.round(root + (column - root) * up + Math.min(1.5, length / 14) * Math.sin(up * 2 * Math.PI + root));
    };
    for (let row = start; row < rows; row++) {
      const x = row === rows - 1 ? root : Math.min(COLUMNS - 1, Math.max(0, columnAt(row)));
      const step = row < rows - 2 ? columnAt(row + 1) - x : row < rows - 1 ? root - x : 0;
      const char = step > 0 ? '\\' : step < 0 ? '/' : '|';
      const other = grid[row][x];
      grid[row][x] = other === ' ' || other === char ? char : 'X';
    }
  }
  // After all the stems, which go behind them.
  for (const { lines, left, top } of plants) {
    lines.forEach((line, i) =>
      [...line].forEach((char, j) => {
        if (char !== ' ') grid[top + i][left + j] = char;
      }),
    );
  }
  return grid.map((line) => line.join('').trimEnd()).join('\n');
}
