import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { surfaceWandTopology } from '../src/editor/surface-wand-topology.js';
import { surfaceSeamDistances } from '../src/editor/surface-seam-coverage.js';
import { paintAcrossSurfaceSeams } from '../src/editor/surface-seam-paint.js';

function splitSurface() {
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
  return surfaceWandTopology(geometry, 0, 64);
}

test('brush footprint reaches the connected side of a UV seam only', () => {
  const topology = splitSurface();
  const source = [...topology.portals.keys()].find((pixel) =>
    topology.owners[pixel] === 1 && [...topology.portals.get(pixel)].some((other) =>
      topology.owners[other] === 2));
  assert.ok(source != null);
  const center = { x: source % 64 + 0.5, y: Math.floor(source / 64) + 0.5 };
  const near = surfaceSeamDistances(topology, center, 0, 9, 64, 64);
  assert.ok([...near.keys()].some((pixel) => topology.owners[pixel] === 2));
  assert.equal([...near.keys()].some((pixel) => topology.owners[pixel] === 3), false);
  assert.equal(surfaceSeamDistances(topology, center, 0, 0, 64, 64).size, 0);

  const data = new Uint8ClampedArray(64 * 64 * 4);
  const surface = { canvas: { width: 64, height: 64 }, imageLayer: true,
    context: {
      getImageData(left, top, width, height) {
        const image = { width, height, data: new Uint8ClampedArray(width * height * 4) };
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++)
          image.data.set(data.subarray(((top + y) * 64 + left + x) * 4,
            ((top + y) * 64 + left + x) * 4 + 4), (y * width + x) * 4);
        return image;
      },
      putImageData(image, left, top) {
        for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++)
          data.set(image.data.subarray((y * image.width + x) * 4,
            (y * image.width + x) * 4 + 4), ((top + y) * 64 + left + x) * 4);
      }
    } };
  const regions = paintAcrossSurfaceSeams({ surface, topology, faceIndex: 0,
    point: center, previous: null, kind: 'brush', options: { size: 18,
      hardness: 100, opacity: 100, color: '#ff0000', uvMargin: 0 } });
  assert.ok(regions.length);
  assert.ok([...near.keys()].some((pixel) => topology.owners[pixel] === 2 &&
    data[pixel * 4] === 255 && data[pixel * 4 + 3] === 255));
  assert.equal([...topology.owners.keys()].some((pixel) => topology.owners[pixel] === 3 &&
    data[pixel * 4 + 3] > 0), false);

  data.fill(0);
  const selection = new Uint8Array(64 * 64);
  for (let pixel = 0; pixel < selection.length; pixel++)
    if (topology.owners[pixel] === 1) selection[pixel] = 255;
  assert.equal(paintAcrossSurfaceSeams({ surface, topology, faceIndex: 0,
    point: center, previous: null, kind: 'line', baseMask: { alpha: selection },
    options: { size: 18, hardness: 100, opacity: 100,
      color: '#ff0000', uvMargin: 0 } }).length, 0);
  assert.equal(data.some((value) => value !== 0), false);
});
