import { surfaceSeamDistances } from './surface-seam-coverage.js';
import { padProjectedLine, padProjectedStroke } from './projected-stroke-gutter.js';
import { strokeWidthAt } from './stroke-profile.js';
import { screenBrushCoverage, screenBrushPathCoverage } from './screen-brush-projection.js';

const TILE = 64;

// Paint the portion of a screen-space dab that lies across a geometric UV seam.
// The ordinary canvas stroke still handles the island under the cursor.
export function paintAcrossSurfaceSeams(command) {
  const { surface, topology, faceIndex, point, previous, options, kind, baseMask } = command;
  if (!topology?.portalTiles?.size || faceIndex == null) return [];
  const width = surface.canvas.width, height = surface.canvas.height;
  const from = previous ?? point;
  const length = Math.hypot(point.x - from.x, point.y - from.y);
  const steps = Math.max(1, Math.ceil(length / Math.max(1, options.size * 0.16)));
  const coverage = new Map();
  const first = previous ? 0 : steps;
  for (let step = first; step <= steps; step++) {
    const t = step / steps;
    const progress = (options.profileFrom ?? 0) +
      ((options.profileTo ?? 1) - (options.profileFrom ?? 0)) * t;
    const size = strokeWidthAt(options.size, options.brushProfile,
      options.taperAmount, progress);
    const radius = Math.max(0.5, size / 2) *
      (options.brushProfile === 'square' ? Math.SQRT2 : 1);
    const center = { x: from.x + (point.x - from.x) * t,
      y: from.y + (point.y - from.y) * t };
    const distances = surfaceSeamDistances(topology, center, faceIndex,
      radius, width, height);
    const inner = radius * Math.max(0, options.hardness) / 100;
    for (const [pixel, distance] of distances) {
      const strength = options.hardness >= 100 || distance <= inner ? 1 :
        Math.max(0, 1 - (distance - inner) / Math.max(0.001, radius - inner));
      if (strength > (coverage.get(pixel) ?? 0)) coverage.set(pixel, strength);
    }
  }
  return paintCoverage(command, coverage);
}

export function paintScreenBrush(command) {
  const { surface, topology, projection, options, baseMask } = command;
  const width = surface.canvas.width, height = surface.canvas.height;
  const coverage = projection.paths ? screenBrushPathCoverage(projection.capture,
    projection.paths, projection.radius, topology, width, height, options,
    baseMask?.alpha ?? null) : screenBrushCoverage(projection.capture,
    projection.center, projection.radius, topology, width, height,
    options.hardness, baseMask?.alpha ?? null, projection.previousCenter);
  return paintCoverage(command, coverage);
}

function paintCoverage(command, coverage) {
  const { surface, topology, options, kind, baseMask } = command;
  if (!coverage.size) return [];
  const width = surface.canvas.width, height = surface.canvas.height;
  const margin = Math.max(0, Math.min(256, Math.floor(options.uvMargin ?? 0)));
  if (margin && topology) {
    const pad = kind === 'line' ? padProjectedLine : padProjectedStroke;
    pad(coverage, topology, width, height, margin, baseMask?.alpha ?? null);
  }
  const tiles = new Map();
  for (const [pixel, strength] of coverage) {
    if (!strength || (baseMask && !baseMask.alpha[pixel])) continue;
    const x = pixel % width, y = (pixel - x) / width;
    const left = Math.floor(x / TILE) * TILE, top = Math.floor(y / TILE) * TILE;
    const key = `${left}:${top}`;
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key).push({ x, y, pixel, strength });
  }
  const color = kind === 'eraser' ? '#ffffff' : options.color;
  const red = Number.parseInt(color.slice(1, 3), 16);
  const green = Number.parseInt(color.slice(3, 5), 16);
  const blue = Number.parseInt(color.slice(5, 7), 16);
  const regions = [];
  for (const [key, pixels] of tiles) {
    const [left, top] = key.split(':').map(Number);
    const tileWidth = Math.min(TILE, width - left);
    const tileHeight = Math.min(TILE, height - top);
    const image = surface.context.getImageData(left, top, tileWidth, tileHeight);
    for (const { x, y, pixel, strength } of pixels) {
      const offset = ((y - top) * tileWidth + x - left) * 4;
      const alpha = Math.min(1, strength * options.opacity / 100 *
        (baseMask ? baseMask.alpha[pixel] / 255 : 1));
      if (kind === 'eraser' && surface.imageLayer) {
        image.data[offset + 3] = Math.round(image.data[offset + 3] * (1 - alpha));
        continue;
      }
      const oldAlpha = image.data[offset + 3] / 255;
      const newAlpha = alpha + oldAlpha * (1 - alpha);
      if (!newAlpha) continue;
      for (const [channel, value] of [red, green, blue].entries())
        image.data[offset + channel] = Math.round((value * alpha +
          image.data[offset + channel] * oldAlpha * (1 - alpha)) / newAlpha);
      image.data[offset + 3] = Math.round(newAlpha * 255);
    }
    surface.context.putImageData(image, left, top);
    regions.push({ left, top, right: left + tileWidth, bottom: top + tileHeight });
  }
  return regions;
}
