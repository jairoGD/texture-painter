// Find texels across geometric UV seams without reaching unrelated islands
// that merely happen to be close together in the texture atlas.
export function surfaceSeamDistances(topology, point, faceIndex, radius, width, height) {
  const sourceIsland = topology.islandForFace(faceIndex);
  const distances = new Map();
  if (!sourceIsland || !topology.portalTiles?.size || radius <= 0) return distances;
  const heap = [];
  const push = (pixel, distance) => {
    if (distance >= radius || distance >= (distances.get(pixel) ?? Infinity)) return;
    distances.set(pixel, distance);
    let index = heap.length;
    heap.push([distance, pixel]);
    while (index) {
      const parent = (index - 1) >> 1;
      if (heap[parent][0] <= distance) break;
      heap[index] = heap[parent];
      index = parent;
    }
    heap[index] = [distance, pixel];
  };
  const pop = () => {
    const first = heap[0];
    const last = heap.pop();
    if (heap.length) {
      let index = 0;
      while (index * 2 + 1 < heap.length) {
        const left = index * 2 + 1;
        const right = left + 1;
        const child = right < heap.length && heap[right][0] < heap[left][0] ?
          right : left;
        if (heap[child][0] >= last[0]) break;
        heap[index] = heap[child];
        index = child;
      }
      heap[index] = last;
    }
    return first;
  };
  const left = Math.max(0, Math.floor((point.x - radius) / 64));
  const right = Math.min(Math.ceil(width / 64) - 1,
    Math.floor((point.x + radius) / 64));
  const top = Math.max(0, Math.floor((point.y - radius) / 64));
  const bottom = Math.min(Math.ceil(height / 64) - 1,
    Math.floor((point.y + radius) / 64));
  for (let tileY = top; tileY <= bottom; tileY++)
    for (let tileX = left; tileX <= right; tileX++)
      for (const source of topology.portalTiles.get(`${tileX}:${tileY}`) ?? []) {
        if (topology.islandAt(source) !== sourceIsland) continue;
        const distance = Math.hypot(source % width + 0.5 - point.x,
          Math.floor(source / width) + 0.5 - point.y) + 0.5;
        if (distance >= radius) continue;
        for (const remote of topology.portals.get(source) ?? [])
          if (topology.islandAt(remote) !== sourceIsland) push(remote, distance);
      }
  while (heap.length) {
    const [distance, pixel] = pop();
    if (distance !== distances.get(pixel)) continue;
    const x = pixel % width, y = (pixel - x) / width;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const neighbor = ny * width + nx;
      if (topology.connected(pixel, neighbor))
        push(neighbor, distance + (dx && dy ? Math.SQRT2 : 1));
    }
    for (const remote of topology.portals.get(pixel) ?? [])
      push(remote, distance + 1);
  }
  for (const pixel of distances.keys())
    if (topology.islandAt(pixel) === sourceIsland) distances.delete(pixel);
  return distances;
}
