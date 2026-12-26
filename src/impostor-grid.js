// A padded, odd grid includes a true overhead view for the flight camera.
// Each square holds one tree in its own local space, with +Y up.
export const grid = 7, tile = 40, levels = 4
export const block = grid * tile
// Keep Home below 4096 pixels even with the two stacked image planes.
export const columnsFor = count => count > 16 ? 8 : 4

export function viewBasis(i, j, size = grid) {
  const x = (i + j) / (size - 1) - 1, z = (i - j) / (size - 1)
  const y = Math.max(0, 1 - Math.abs(x) - Math.abs(z))
  const length = Math.hypot(x, y, z), flat = Math.hypot(x, z)
  const view = [x / length, y / length, z / length]
  const right = flat > 1e-6 ? [z / flat, 0, -x / flat] : [1, 0, 0]
  const up = [view[1] * right[2], flat / length, -view[1] * right[0]]
  return { view, right, up }
}

// CPU reference for the independent shader implementations, including
// the direction straight down through a crown and below-horizon cameras.
export function viewWeights([x, y, z], size = grid) {
  const last = size - 1, length = Math.abs(x) + Math.max(0, y) + Math.abs(z) || 1
  const u = (1 + (x + z) / length) * .5 * last, v = (1 + (x - z) / length) * .5 * last
  const i = Math.min(last - 1, Math.floor(u)), j = Math.min(last - 1, Math.floor(v))
  const dx = u - i, dy = v - j
  return dx + dy > 1
    ? [[i + 1, j + 1, dx + dy - 1], [i, j + 1, 1 - dx], [i + 1, j, 1 - dy]]
    : [[i, j, 1 - dx - dy], [i + 1, j, dx], [i, j + 1, dy]]
}

export const depthOf = (height, radius) => .5 - height / (2 * radius)
