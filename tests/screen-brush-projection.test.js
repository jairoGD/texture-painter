import assert from 'node:assert/strict';
import test from 'node:test';
import { screenBrushCoverage, screenBrushPathCoverage } from
  '../src/editor/screen-brush-projection.js';

function pickingBuffer() {
  const width = 10, height = 5;
  const buffer = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = Math.round((x < 5 ? 0.25 : 0.75) * 65534);
    const v = Math.round(0.5 * 65534);
    const offset = ((height - 1 - y) * width + x) * 4;
    buffer.set([u >> 8, u & 255, v >> 8, v & 255], offset);
  }
  return { buffer, width, height };
}

test('screen brush paints both visible UV islands inside one dab', () => {
  const topology = { islandAt(pixel) { return pixel % 64 < 32 ? 1 : 2; } };
  const coverage = screenBrushCoverage(pickingBuffer(), { x: 4.5, y: 2.5 },
    3, topology, 64, 64);
  assert.ok([...coverage.keys()].some((pixel) => topology.islandAt(pixel) === 1));
  assert.ok([...coverage.keys()].some((pixel) => topology.islandAt(pixel) === 2));
  const mask = new Uint8Array(64 * 64);
  for (let pixel = 0; pixel < mask.length; pixel++)
    if (topology.islandAt(pixel) === 1) mask[pixel] = 255;
  const selected = screenBrushCoverage(pickingBuffer(), { x: 4.5, y: 2.5 },
    3, topology, 64, 64, 100, mask);
  assert.ok(selected.size);
  assert.equal([...selected.keys()].some((pixel) => topology.islandAt(pixel) === 2), false);
});

test('a sudden UV jump does not inflate the projected brush footprint', () => {
  const width = 5, height = 3;
  const buffer = new Uint8Array(width * height * 4);
  const uValues = [0.1, 0.101, 0.2, 0.201, 0.202];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = Math.round(uValues[x] * 65534);
    const v = Math.round((0.5 + (y - 1) * 0.001) * 65534);
    buffer.set([u >> 8, u & 255, v >> 8, v & 255],
      ((height - 1 - y) * width + x) * 4);
  }
  const coverage = screenBrushCoverage({ buffer, width, height },
    { x: 1.5, y: 1.5 }, 2, { islandAt: () => 1 }, 1024, 1024);
  assert.ok([...coverage.keys()].some((pixel) => pixel % 1024 < 110));
  assert.ok([...coverage.keys()].some((pixel) => pixel % 1024 > 195));
  assert.equal([...coverage.keys()].some((pixel) => {
    const x = pixel % 1024;
    return x > 115 && x < 190;
  }), false);
});

test('one projected segment covers the entire drag in a single pass', () => {
  const coverage = screenBrushCoverage(pickingBuffer(), { x: 8.5, y: 2.5 },
    1, { islandAt(pixel) { return pixel % 64 < 32 ? 1 : 2; } },
    64, 64, 100, null, { x: 1.5, y: 2.5 });
  assert.ok([...coverage.keys()].some((pixel) => pixel % 64 < 32));
  assert.ok([...coverage.keys()].some((pixel) => pixel % 64 >= 32));
});

test('a projected Line follows the visible horizontal path across a UV split', () => {
  const width = 12, height = 12;
  const buffer = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = Math.round((x < 6 ? 0.15 + x * 0.005 :
      0.7 + (x - 6) * 0.005) * 65534);
    const v = Math.round((0.3 + y * 0.025) * 65534);
    buffer.set([u >> 8, u & 255, v >> 8, v & 255],
      ((height - 1 - y) * width + x) * 4);
  }
  const path = Array.from({ length: 10 }, (_, index) =>
    ({ x: 10 - index, y: 5.5 }));
  const coverage = screenBrushPathCoverage({ buffer, width, height },
    [path], 1.5, { islandAt: () => 1 }, 256, 256,
    { size: 3, brushProfile: 'circle', hardness: 100 });
  assert.ok([...coverage.keys()].some((pixel) => pixel % 256 < 60));
  assert.ok([...coverage.keys()].some((pixel) => pixel % 256 > 170));
  assert.equal([...coverage.keys()].some((pixel) => {
    const y = Math.floor(pixel / 256);
    return y < 138 || y > 156;
  }), false);
});

test('thin Line does not gain a wide UV stamp at a seam', () => {
  const width = 5, height = 3;
  const buffer = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = Math.round((0.2 + x * 0.05) * 65534);
    const v = Math.round((0.4 + y * 0.1) * 65534);
    buffer.set([u >> 8, u & 255, v >> 8, v & 255],
      ((height - 1 - y) * width + x) * 4);
  }
  const pixels = screenBrushPathCoverage({ buffer, width, height },
    [[{ x: 0.5, y: 1.5 }, { x: 4.5, y: 1.5 }]], 0.9,
    { islandAt: () => 1 }, 256, 256,
    { size: 2, brushProfile: 'circle', hardness: 100 });
  const rows = [...new Set([...pixels.keys()].map((pixel) => Math.floor(pixel / 256)))];
  assert.ok(rows.length > 0);
  assert.ok(Math.max(...rows) - Math.min(...rows) <= 2);
});
