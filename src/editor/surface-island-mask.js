// Keep a surface dab on the UV island hit by the ray. A neighboring island can
// be only a few atlas pixels away while being far away on the model.
export function surfaceIslandAlpha(topology, faceIndex, width, height, margin = 0) {
  const island = topology.islandForFace(faceIndex);
  if (!island) return null;
  const alpha = new Uint8Array(topology.owners.length);
  for (let pixel = 0; pixel < alpha.length; pixel++)
    if (topology.islandAt(pixel) === island) alpha[pixel] = 255;
  if (margin <= 0) return alpha;
  let frontier = [];
  for (let pixel = 0; pixel < alpha.length; pixel++) if (alpha[pixel]) {
    const x = pixel % width, y = (pixel - x) / width;
    const neighbors = [y * width + (x + width - 1) % width,
      y * width + (x + 1) % width,
      ((y + height - 1) % height) * width + x,
      ((y + 1) % height) * width + x];
    if (neighbors.some((neighbor) => !alpha[neighbor])) frontier.push(pixel);
  }
  for (let step = 0; step < margin && frontier.length; step++) {
    const next = [];
    for (const pixel of frontier) {
      const x = pixel % width, y = (pixel - x) / width;
      const neighbors = [y * width + (x + width - 1) % width,
        y * width + (x + 1) % width,
        ((y + height - 1) % height) * width + x,
        ((y + 1) % height) * width + x];
      for (const neighbor of neighbors) {
        if (alpha[neighbor] || (topology.owners[neighbor] &&
            topology.islandAt(neighbor) !== island)) continue;
        alpha[neighbor] = 255;
        next.push(neighbor);
      }
    }
    frontier = next;
  }
  return alpha;
}
