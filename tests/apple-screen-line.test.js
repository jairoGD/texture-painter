import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { surfaceWandTopology } from '../src/editor/surface-wand-topology.js';
import { screenBrushPathCoverage } from '../src/editor/screen-brush-projection.js';

function appleGeometry() {
  const bytes = readFileSync(new URL('../app/apple.glb', import.meta.url));
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString());
  const binaryStart = 20 + Math.ceil(jsonLength / 4) * 4 + 8;
  const values = (id, Type, components) => {
    const accessor = gltf.accessors[id];
    const view = gltf.bufferViews[accessor.bufferView];
    return new Type(bytes.buffer, bytes.byteOffset + binaryStart +
      view.byteOffset, accessor.count * components).slice();
  };
  const primitive = gltf.meshes[0].primitives[0];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(values(
    primitive.attributes.POSITION, Float32Array, 3), 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(values(
    primitive.attributes.TEXCOORD_0, Float32Array, 2), 2));
  geometry.setIndex(new THREE.BufferAttribute(values(primitive.indices,
    Uint16Array, 1), 1));
  return geometry;
}

test('Line projects through the visible center of apple.glb', () => {
  const geometry = appleGeometry();
  const mesh = new THREE.Mesh(geometry,
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 0, 3);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  mesh.updateMatrixWorld();
  const width = 128, height = 128, textureSize = 256;
  const buffer = new Uint8Array(width * height * 4).fill(255);
  const raycaster = new THREE.Raycaster();
  const visible = new Map();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    raycaster.setFromCamera(new THREE.Vector2((x + 0.5) / width * 2 - 1,
      1 - (y + 0.5) / height * 2), camera);
    const hit = raycaster.intersectObject(mesh, false)[0];
    if (!hit?.uv) continue;
    const u = Math.round((((hit.uv.x % 1) + 1) % 1) * 65534);
    const v = Math.round((((hit.uv.y % 1) + 1) % 1) * 65534);
    buffer.set([u >> 8, u & 255, v >> 8, v & 255],
      ((height - 1 - y) * width + x) * 4);
    visible.set(y * width + x, hit);
  }
  const topology = surfaceWandTopology(geometry, 0, textureSize);
  const path = [{ x: 38, y: 64 }, { x: 90, y: 64 }];
  const coverage = screenBrushPathCoverage({ buffer, width, height },
    [path], 2, topology, textureSize, textureSize,
    { size: 4, brushProfile: 'circle', hardness: 100 });
  for (const x of [42, 64, 86]) {
    const hit = visible.get(64 * width + x);
    assert.ok(hit, `apple should be visible at screen x=${x}`);
    const pixelX = Math.floor(hit.uv.x * textureSize);
    const pixelY = Math.floor((1 - hit.uv.y) * textureSize);
    const pixel = pixelY * textureSize + pixelX;
    assert.ok(coverage.has(pixel), `line should cover screen x=${x}`);
  }
});
