import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLUMNS, drawPoppies, GROWN, YOUNG } from '../src/poppyArt.ts';

test('poppies of every size fill their rows, from the same roots', () => {
  const roots = new Set<string | undefined>();
  for (const size of [YOUNG, GROWN]) {
    for (let rows = size.minRows; rows <= 60; rows++) {
      const lines = drawPoppies(size, rows).split('\n');
      assert.equal(lines.length, rows);
      assert.ok(lines.every((line) => line.length > 0 && line.length <= COLUMNS));
      roots.add(lines.at(-1));
    }
  }
  assert.equal(roots.size, 1);
});
