import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { surfaceWandTopology } from '../src/editor/surface-wand-topology.js';
import { surfaceIslandAlpha } from '../src/editor/surface-island-mask.js';
import { rasterizePixelStroke } from '../src/editor/pixel-brush.js';

test('a large surface brush cannot reach a neighboring UV island', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0, 1, 0, 0, 0, 1, 0,
    1, 0, 0, 1, 1, 0, 0, 1, 0,
    5, 0, 0, 6, 0, 0, 5, 1, 0
  ], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([
    0.05, 0.05, 0.35, 0.05, 0.05, 0.95,
    0.55, 0.05, 0.85, 0.05, 0.55, 0.95,
    0.85, 0.05, 0.99, 0.05, 0.85, 0.95
  ], 2));
  const topology = surfaceWandTopology(geometry, 0, 64);
  const mask = surfaceIslandAlpha(topology, 0, 64, 64);
  const first = topology.owners.indexOf(1);
  const seamNeighbor = topology.owners.indexOf(2);
  const unrelated = topology.owners.indexOf(3);
  assert.equal(mask[first], 255);
  assert.equal(mask[seamNeighbor], 0);
  assert.equal(mask[unrelated], 0);
  assert.equal(surfaceIslandAlpha(topology, 1, 64, 64)[seamNeighbor], 255);
  const data = rasterizePixelStroke({ width: 64, height: 64, left: 0, top: 0,
    from: { x: first % 64 + 0.5, y: Math.floor(first / 64) + 0.5 },
    to: { x: first % 64 + 0.5, y: Math.floor(first / 64) + 0.5 },
    steps: 1, hasPrevious: false, size: 128, hardness: 100,
    color: '#ff0000', mask: { alpha: mask } });
  assert.equal(data[first * 4 + 3], 255);
  assert.equal(data[seamNeighbor * 4 + 3], 0);
  assert.equal(data[unrelated * 4 + 3], 0);
});

test('UV seam margin extends five pixels into empty atlas space but stops at other islands', () => {
  const owners = Uint32Array.from([0, 0, 1, 0, 0, 2, 0, 0, 0, 0, 0, 0]);
  const topology = { owners, islandForFace: () => 1,
    islandAt: (pixel) => owners[pixel] };
  const exact = surfaceIslandAlpha(topology, 0, 12, 1, 0);
  assert.deepEqual([...exact], [0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const padded = surfaceIslandAlpha(topology, 0, 12, 1, 5);
  assert.deepEqual([...padded], [255, 255, 255, 255, 255, 0,
    0, 0, 0, 255, 255, 255]);
});
