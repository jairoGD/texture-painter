import assert from 'node:assert/strict';
import test from 'node:test';
import { padProjectedLine, padProjectedStroke } from
  '../src/editor/projected-stroke-gutter.js';

test('projected Line and Curve strokes pad five pixels without painting the next UV island', () => {
  const pixels = new Map([[2, [255, 0, 0, 255]]]);
  const topology = { owners: Uint32Array.from([0, 0, 1, 0, 0, 2,
    0, 0, 0, 0, 0, 0]) };
  padProjectedStroke(pixels, topology, 12, 1, 5);
  assert.deepEqual([...pixels.keys()].sort((a, b) => a - b),
    [0, 1, 2, 3, 4, 9, 10, 11]);
  assert.deepEqual(pixels.get(4), [255, 0, 0, 255]);
  assert.equal(pixels.has(5), false);
  assert.equal(pixels.has(6), false);
  const exact = new Map([[2, [255, 0, 0, 255]]]);
  padProjectedStroke(exact, topology, 12, 1, 0);
  assert.deepEqual([...exact.keys()], [2]);
});

test('line margin keeps the same thickness at a UV cut', () => {
  const width = 10, height = 7;
  const owners = new Uint32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x <= 4; x++)
    owners[y * width + x] = 1;
  const pixels = new Map([[3 * width + 2, 1], [3 * width + 3, 1],
    [3 * width + 4, 1]]);
  padProjectedLine(pixels, { owners }, width, height, 3);
  for (const x of [5, 6, 7]) assert.equal(pixels.get(3 * width + x), 1);
  for (const y of [2, 4]) for (const x of [5, 6, 7])
    assert.equal(pixels.has(y * width + x), false);
});
