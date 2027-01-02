import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLUMNS, drawPoppies, SHORTEST } from '../src/poppyArt.ts';

test('poppies of every height fill their lines, from the same roots', () => {
  const roots = new Set<string | undefined>();
  for (let rows = SHORTEST; rows <= 90; rows++) {
    const lines = drawPoppies(rows).split('\n');
    assert.equal(lines.length, rows);
    assert.ok(lines.every((line) => line.length > 0 && line.length <= COLUMNS));
    roots.add(lines.at(-1));
  }
  assert.equal(roots.size, 1);
});
