/** Like those in the icon. The iOS widget has its own, in targets/widget/PoppyArt.swift. */
interface Plant {
  top: number; // the row of the bloom's first line, when the art is at its shortest
  left: number; // the column of the bloom
  bloom: string[];
  stem: number[]; // its columns from the bloom down, when the art is at its shortest
}

export interface Size {
  minRows: number;
  tallest: number; // the most lines of a bloom
  plants: Plant[];
}

export const GROWN: Size = { minRows: 13, tallest: 4, plants: [
  { top: 0, left: 10, bloom: ['0'], stem: [10, 10, 9, 9, 9, 8, 8, 7, 7, 7, 6, 7] },
  { top: 0, left: 13, bloom: ['.@@. .@.', '@@@@.@@@', "'@@%:%@'", "  '@@@'"], stem: [17, 16, 15, 14, 14, 13, 12, 11, 10] },
  { top: 0, left: 25, bloom: ['0', '0'], stem: [25, 25, 24, 24, 24, 23, 23, 22, 21, 21, 20] },
  { top: 1, left: 2, bloom: ['  .@@.', ".@@@@'", " '@@'"], stem: [4, 5, 7, 8, 10, 11, 12, 14, 14] },
  { top: 2, left: 27, bloom: [' .@@.', "'@@@@.", "  '@@'"], stem: [31, 30, 28, 27, 25, 24, 22, 21] },
  { top: 5, left: 21, bloom: ['.@.@.', '@@@@@', "'@@@'"], stem: [22, 21, 18, 16, 16] },
  { top: 6, left: 0, bloom: ['.@', '@@@', "'@'"], stem: [1, 3, 5, 6] },
  { top: 6, left: 34, bloom: ['0'], stem: [34, 32, 31, 29, 28, 26] },
] };

/** The same plants when young, from the same roots and in the same order. */
export const YOUNG: Size = { minRows: 7, tallest: 3, plants: [
  { top: 0, left: 10, bloom: ['0'], stem: [10, 9, 9, 8, 8, 7] },
  { top: 0, left: 12, bloom: ['.@.@.', '@@@@@', "'@@@'"], stem: [14, 13, 12, 10] },
  { top: 0, left: 23, bloom: ['0'], stem: [23, 23, 22, 22, 21, 20] },
  { top: 1, left: 5, bloom: ['.@@.', "'@@'"], stem: [8, 10, 12, 14] },
  { top: 0, left: 25, bloom: [' .@@.', "'@@@@.", "  '@@'"], stem: [27, 25, 23, 21] },
  { top: 3, left: 18, bloom: ['.@@.', "'@@'"], stem: [18, 16] },
  { top: 1, left: 0, bloom: ['.@', '@@@', "'@'"], stem: [2, 4, 6] },
  { top: 2, left: 34, bloom: ['0'], stem: [32, 30, 28, 26] },
] };

export const COLUMNS = 35;

/** Poppies that fill `rows` lines, at least `minRows`. With more of them the stems are longer, and the blooms further apart. */
export function drawPoppies({ minRows, tallest, plants }: Size, rows: number): string {
  const grid = Array.from({ length: rows }, () => new Array<string>(COLUMNS).fill(' '));
  const stretch = (rows - tallest) / (minRows - tallest);
  const topOf = (plant: Plant) => Math.round(plant.top * stretch);
  for (const plant of plants) {
    const start = topOf(plant) + plant.bloom.length;
    const columnAt = (row: number) => {
      const at = ((row - start) / (rows - 1 - start)) * (plant.stem.length - 1);
      const i = Math.min(Math.floor(at), plant.stem.length - 2);
      return Math.round(plant.stem[i] + (plant.stem[i + 1] - plant.stem[i]) * (at - i));
    };
    for (let row = start; row < rows; row++) {
      const x = columnAt(row);
      const step = row < rows - 1 ? columnAt(row + 1) - x : 0;
      const char = step > 0 ? '\\' : step < 0 ? '/' : '|';
      const other = grid[row][x];
      grid[row][x] = other === ' ' || other === char ? char : 'X';
    }
  }
  // After all the stems, which go behind them.
  for (const plant of plants) {
    plant.bloom.forEach((line, i) =>
      [...line].forEach((char, j) => {
        if (char !== ' ') grid[topOf(plant) + i][plant.left + j] = char;
      }),
    );
  }
  return grid.map((line) => line.join('').trimEnd()).join('\n');
}
