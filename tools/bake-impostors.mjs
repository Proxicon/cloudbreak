// Run with Node 24 after updating the checked-in tree models. No WebGL,
// browser, game save or authoring software is used by this bake.
import { writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'
import { block, columnsFor, depthOf, grid, levels, tile, viewBasis } from '../src/impostor-grid.js'

const destination = new URL('../src/', import.meta.url)
const aa = 3, width = tile * aa, samples = width * width
const byte = value => Math.max(0, Math.min(255, Math.round(255 * value)))
const dot = (x, y, z, axis) => x * axis[0] + y * axis[1] + z * axis[2]

export function bounds(g) {
  g.computeBoundingBox()
  const p = g.attributes.position, { min, max } = g.boundingBox
  const x = .5 * (min.x + max.x), y = .5 * (min.y + max.y), z = .5 * (min.z + max.z)
  let radius = 0
  for (let k = 0; k < p.count; k++) {
    radius = Math.max(radius, Math.hypot(p.getX(k) - x, p.getY(k) - y, p.getZ(k) - z))
  }
  if (!(radius > 0)) throw Error('Invalid tree bounds')
  // Two texels at each edge for bilinear filtering, including corner leaves.
  return [x, y, z, radius * tile / (tile - 4)]
}

// One orthographic capture. A pixel in the scratch buffer stores RGB and
// the signed local normal of the nearest opaque sample. Depth of 2 is sky.
export function capture(g, image, sphere, frame) {
  const [cx, cy, cz, radius] = sphere, { view, right, up } = frame
  const { position: p, normal, color, uv1 } = g.attributes
  const projected = new Float32Array(p.count * 3), scale = width / (2 * radius)
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k) - cx, y = p.getY(k) - cy, z = p.getZ(k) - cz
    projected[3*k] = width / 2 - .5 + dot(x, y, z, right) * scale
    projected[3*k+1] = width / 2 - .5 + dot(x, y, z, up) * scale
    projected[3*k+2] = depthOf(dot(x, y, z, view), radius)
  }
  const depth = new Float32Array(samples).fill(2), rgb = new Float32Array(samples * 3)
  const normals = new Float32Array(samples * 3), indices = g.index?.array
  for (let k = 0; k < (indices?.length ?? p.count); k += 3) {
    const a = indices ? indices[k] : k, b = indices ? indices[k+1] : k+1, c = indices ? indices[k+2] : k+2
    const ax = projected[3*a], ay = projected[3*a+1]
    const bx = projected[3*b], by = projected[3*b+1]
    const cx = projected[3*c], cy = projected[3*c+1]
    const left = Math.ceil(Math.min(ax, bx, cx)), right = Math.floor(Math.max(ax, bx, cx))
    const bottom = Math.ceil(Math.min(ay, by, cy)), top = Math.floor(Math.max(ay, by, cy))
    const cross = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    if (left > right || bottom > top || Math.abs(cross) < 1e-10) continue
    const sign = cross > 0 ? 1 : -1
    for (let y = bottom; y <= top; y++) for (let x = left; x <= right; x++) {
      const wb = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / cross
      const wc = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / cross
      const wa = 1 - wb - wc
      if (wa < 0 || wb < 0 || wc < 0) continue
      const at = y * width + x
      const z = wa * projected[3*a+2] + wb * projected[3*b+2] + wc * projected[3*c+2]
      if (depth[at] <= z) continue
      const u = wa * uv1.getX(a) + wb * uv1.getX(b) + wc * uv1.getX(c)
      const v = wa * uv1.getY(a) + wb * uv1.getY(b) + wc * uv1.getY(c)
      const column = Math.min(image.width - 1, Math.max(0, Math.floor(u * image.width)))
      const row = Math.min(image.height - 1, Math.max(0, Math.floor(v * image.height)))
      const texel = (row * image.width + column) * 4
      if (image.data[texel + 3] < 255 * .28) continue
      depth[at] = z
      for (let j = 0; j < 3; j++) {
        const tint = wa * color.getComponent(a, j) + wb * color.getComponent(b, j) + wc * color.getComponent(c, j)
        const n = wa * normal.getComponent(a, j) + wb * normal.getComponent(b, j) + wc * normal.getComponent(c, j)
        rgb[3*at+j] = tint * image.data[texel + j] / 255
        normals[3*at+j] = n * sign
      }
    }
  }
  return { depth, rgb, normals }
}

// Colour+coverage above local normal+depth. Write both halves multiplied
// by coverage so filtering never pulls black into a translucent edge.
export function resolve({ depth, rgb, normals }, out, pitch, rows, x0, y0) {
  const buffer = new Float64Array(8)
  for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) {
    buffer.fill(0)
    for (let j = y * aa; j < (y + 1) * aa; j++) for (let i = x * aa; i < (x + 1) * aa; i++) {
      const k = j * width + i
      if (depth[k] > 1) continue
      for (let c = 0; c < 3; c++) {
        buffer[c] += rgb[3*k+c]
        buffer[c+4] += .5 + .5 * normals[3*k+c]
      }
      buffer[3]++
      buffer[7] += depth[k]
    }
    const offset = 4 * ((y0 + y) * pitch + x0 + x)
    for (let c = 0; c < 4; c++) {
      out[offset + c] = byte(buffer[c] / (aa * aa))
      out[offset + c + rows * pitch * 4] = byte(buffer[c+4] / (aa * aa))
    }
  }
}

function mipmaps(data, w, h) {
  const result = [data]
  for (let i = 1; i < levels; i++) {
    const mip = Buffer.alloc(w * h)
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) for (let c = 0; c < 4; c++) {
      const at = (w * y + x) * 4 + c, below = at + w * 4
      mip[w*y + 2*x + c] = (data[at] + data[at+4] + data[below] + data[below+4] + 2) >> 2
    }
    result.push(mip)
    w /= 2
    h /= 2
    data = mip
  }
  return Buffer.concat(result)
}

async function bake() {
  const { treeModel, treeSpecies, treeVariants, treeTexture } = await import('../src/tree-models.ts')
  const foliage = treeTexture().image
  const packs = {
    home: 'oak beech birch scotsPine sycamore cypress riverGum spruce fir larch burOak camelThorn marula pohutukawa stonePine datePalm',
    lumina: 'fanPine fanTree dragon willow jacaranda cedar',
    verdara: 'kapok rainbowGum fig banyan loopRoot poinciana',
    ocean: 'seaGrape coconut almond breadfruit royalPalm'
  }
  const manifest = []
  for (const [name, names] of Object.entries(packs)) {
    const forms = names.split(' ').flatMap(id => {
      if (!treeSpecies.includes(id)) throw Error('Unknown species ' + id)
      return Array.from({length: treeVariants(id)}, (_, variant) => ({id, variant}))
    })
    const columns = columnsFor(forms.length)
    const pitch = columns * block, rows = Math.ceil(forms.length / columns) * block
    const out = Buffer.alloc(pitch * rows * 8)
    const models = forms.map(({ id, variant }, index) => {
      const g = treeModel(id, variant, 0), sphere = bounds(g)
      const left = index % columns * block, bottom = Math.floor(index / columns) * block
      for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) {
        const frame = capture(g, foliage, sphere, viewBasis(i, j))
        resolve(frame, out, pitch, rows, left + i * tile, bottom + j * tile)
      }
      return { id, variant, sphere: sphere.map(value => +value.toFixed(7)) }
    })
    const data = gzipSync(mipmaps(out, pitch, rows * 2), { level: 9 })
    console.log(name, forms.length, data.byteLength)
    const file = './impostor-' + name + '.bin'
    writeFileSync(new URL(file, destination), data)
    manifest.push("  { url: new URL('" + file + "', import.meta.url).href, columns: " + columns + ", glow: " + (name==='lumina' ? .26 : 0) + ", models: " + JSON.stringify(models) + ' }')
  }
  writeFileSync(new URL('./impostor-packs.js', destination),
    '// Generated by node tools/bake-impostors.mjs\nexport const packs = [\n' + manifest.join(',\n') + '\n]\n')
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await bake()
