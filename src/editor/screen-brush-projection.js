// Convert a screen-space brush footprint into texture pixels using the visible
// mesh's UV picking buffer. Each screen pixel may cover multiple texture texels.
import { strokeWidthAt } from './stroke-profile.js';

function simplifyPath(points, tolerance = 1) {
  if (points.length <= 2) return points;
  const kept = new Uint8Array(points.length);
  kept[0] = kept[points.length - 1] = 1;
  const visit = (first, last) => {
    const a = points[first], b = points[last];
    const dx = b.x - a.x, dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    let farthest = -1, distance = tolerance;
    for (let index = first + 1; index < last; index++) {
      const p = points[index];
      const t = lengthSquared ? Math.max(0, Math.min(1,
        ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared)) : 0;
      const next = Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
      if (next > distance) { distance = next; farthest = index; }
    }
    if (farthest < 0) return;
    kept[farthest] = 1;
    visit(first, farthest);
    visit(farthest, last);
  };
  visit(0, points.length - 1);
  return points.filter((_, index) => kept[index]);
}

export function screenBrushPathCoverage(capture, paths, radius, topology, width,
  height, options, mask = null) {
  const coverage = new Map();
  for (const rawPath of paths) {
    const path = simplifyPath(rawPath);
    if (!path.length) continue;
    const lengths = [0];
    for (let index = 1; index < path.length; index++)
      lengths.push(lengths.at(-1) + Math.hypot(path[index].x - path[index - 1].x,
        path[index].y - path[index - 1].y));
    const total = lengths.at(-1);
    for (let index = 0; index < Math.max(1, path.length - 1); index++) {
      const end = path[Math.min(index + 1, path.length - 1)];
      const start = path[index];
      const progress = total ? (lengths[index] + lengths[Math.min(index + 1,
        path.length - 1)]) / (2 * total) : 0.5;
      const widthAt = strokeWidthAt(options.size, options.brushProfile,
        options.taperAmount, progress);
      const segment = screenBrushCoverage(capture, end, radius * widthAt /
        Math.max(1, options.size), topology, width, height,
        options.hardness, mask, start, Math.max(1, Math.ceil(widthAt / 2)));
      for (const [pixel, strength] of segment)
        if (strength > (coverage.get(pixel) ?? 0)) coverage.set(pixel, strength);
    }
  }
  return coverage;
}

export function screenBrushCoverage(capture, center, radius, topology, width, height,
  hardness = 100, mask = null, previousCenter = null, maxTexelReach = 12) {
  const coverage = new Map();
  if (!capture || radius <= 0) return coverage;
  const { buffer, width: screenWidth, height: screenHeight } = capture;
  const read = (x, y) => {
    if (x < 0 || y < 0 || x >= screenWidth || y >= screenHeight) return null;
    const offset = ((screenHeight - 1 - y) * screenWidth + x) * 4;
    if (buffer[offset] === 255 && buffer[offset + 1] === 255 &&
      buffer[offset + 2] === 255 && buffer[offset + 3] === 255) return null;
    return { x: Math.min(width - 1, Math.floor((buffer[offset] * 256 +
      buffer[offset + 1]) / 65534 * width)),
    y: Math.min(height - 1, Math.floor((1 - (buffer[offset + 2] * 256 +
      buffer[offset + 3]) / 65534) * height)) };
  };
  const from = previousCenter ?? center;
  const vx = center.x - from.x, vy = center.y - from.y;
  const lengthSquared = vx * vx + vy * vy;
  const left = Math.max(0, Math.floor(Math.min(center.x, from.x) - radius));
  const right = Math.min(screenWidth - 1, Math.ceil(Math.max(center.x, from.x) + radius));
  const top = Math.max(0, Math.floor(Math.min(center.y, from.y) - radius));
  const bottom = Math.min(screenHeight - 1, Math.ceil(Math.max(center.y, from.y) + radius));
  const inner = radius * Math.max(0, hardness) / 100;
  for (let sy = top; sy <= bottom; sy++) for (let sx = left; sx <= right; sx++) {
    const px = sx + 0.5, py = sy + 0.5;
    const t = lengthSquared ? Math.max(0, Math.min(1,
      ((px - from.x) * vx + (py - from.y) * vy) / lengthSquared)) : 0;
    const distance = Math.hypot(px - from.x - t * vx, py - from.y - t * vy);
    if (distance > radius) continue;
    const uv = read(sx, sy);
    if (!uv) continue;
    let island = topology?.islandAt(uv.y * width + uv.x) ?? 0;
    if (topology && !island) {
      for (let reach = 1; reach <= 2 && !island; reach++)
        for (let dy = -reach; dy <= reach && !island; dy++)
          for (let dx = -reach; dx <= reach; dx++) {
            const x = uv.x + dx, y = uv.y + dy;
            if (x < 0 || y < 0 || x >= width || y >= height) continue;
            const candidate = y * width + x;
            const found = topology.islandAt(candidate);
            if (found) { island = found; break; }
          }
    }
    if (topology && !island) continue;
    const scales = [read(sx + 1, sy), read(sx - 1, sy),
      read(sx, sy + 1), read(sx, sy - 1)].flatMap((next) => {
      if (!next || (topology && topology.islandAt(next.y * width + next.x) !== island))
        return [];
      const dx = Math.abs(next.x - uv.x), dy = Math.abs(next.y - uv.y);
      if (dx > width * 0.2 || dy > height * 0.2) return [];
      return [Math.hypot(dx, dy)];
    });
    // A neighbor across a UV discontinuity can be very far away in the atlas.
    // The smallest local derivative gives this screen pixel's footprint without
    // turning that discontinuity into a giant circular stamp.
    const scale = scales.length ? Math.min(...scales) : 1;
    const reach = Math.min(maxTexelReach, Math.max(1, Math.ceil(scale * 0.6)));
    const strength = hardness >= 100 || distance <= inner ? 1 :
      Math.max(0, 1 - (distance - inner) / Math.max(0.001, radius - inner));
    for (let y = Math.max(0, uv.y - reach); y <= Math.min(height - 1, uv.y + reach); y++)
      for (let x = Math.max(0, uv.x - reach); x <= Math.min(width - 1, uv.x + reach); x++) {
        if ((x - uv.x) ** 2 + (y - uv.y) ** 2 > reach * reach) continue;
        const pixel = y * width + x;
        if ((topology && topology.islandAt(pixel) !== island) ||
          (mask && !mask[pixel])) continue;
        if (strength > (coverage.get(pixel) ?? 0)) coverage.set(pixel, strength);
      }
  }
  return coverage;
}
