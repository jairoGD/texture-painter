// Copy a projected stroke just beyond UV borders for texture filtering.
// Occupied pixels block expansion, so a nearby island cannot receive the gutter.
export function padProjectedStroke(pixels, topology, width, height, margin, mask = null) {
  if (margin <= 0 || !pixels.size) return pixels;
  let frontier = [...pixels.keys()].filter((pixel) => topology.owners[pixel]);
  for (let step = 0; step < margin && frontier.length; step++) {
    const next = [];
    for (const pixel of frontier) {
      const x = pixel % width, y = (pixel - x) / width;
      const neighbors = [y * width + (x + width - 1) % width,
        y * width + (x + 1) % width,
        ((y + height - 1) % height) * width + x,
        ((y + 1) % height) * width + x];
      for (const neighbor of neighbors) {
        if (topology.owners[neighbor] || pixels.has(neighbor) ||
            (mask && !mask[neighbor])) continue;
        pixels.set(neighbor, pixels.get(pixel));
        next.push(neighbor);
      }
    }
    frontier = next;
  }
  return pixels;
}

// Extend only along each UV border's outward direction. A flood fill can turn
// the end of a thin line into a rounded arrowhead by also growing sideways.
export function padProjectedLine(pixels, topology, width, height, margin, mask = null) {
  if (margin <= 0 || !pixels.size) return pixels;
  const original = [...pixels.entries()].filter(([pixel]) => topology.owners[pixel]);
  for (const [pixel, value] of original) {
    const x = pixel % width, y = (pixel - x) / width;
    const directions = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dx, dy] of directions) {
      const firstX = (x + dx + width) % width;
      const firstY = (y + dy + height) % height;
      if (topology.owners[firstY * width + firstX]) continue;
      for (let step = 1; step <= margin; step++) {
        const nextX = (x + dx * step % width + width) % width;
        const nextY = (y + dy * step % height + height) % height;
        const next = nextY * width + nextX;
        if (topology.owners[next] || (mask && !mask[next])) break;
        if (!pixels.has(next)) pixels.set(next, value);
      }
    }
  }
  return pixels;
}
