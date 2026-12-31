import * as THREE from 'three'

const STEP = 4
const WIDTH = 288
const DEPTH = 264
const X0 = -576
const Z0 = -672
const TILE = 24
const STRIDE = WIDTH + 1

type Quality = 'low' | 'balanced' | 'high'
type Tile = { x: number; z: number; w: number; d: number; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> }

const saturate = (n: number) => Math.min(1, Math.max(0, n))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (a: number, b: number, x: number) => {
  const t = saturate((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

function hash(x: number, z: number, seed: number) {
  let n = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 2246822519)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function noise(x: number, z: number, seed: number) {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const ax = smooth(0, 1, x - ix)
  const az = smooth(0, 1, z - iz)
  return mix(mix(hash(ix, iz, seed), hash(ix + 1, iz, seed), ax), mix(hash(ix, iz + 1, seed), hash(ix + 1, iz + 1, seed), ax), az)
}

function dune(x: number, z: number, seed: number) {
  return noise(x * 0.017, z * 0.017, seed) * 0.62 +
    noise(x * 0.035, z * 0.035, seed + 3) * 0.25 +
    noise(x * 0.095, z * 0.095, seed + 7) * 0.13
}

function mesa(x: number, z: number, cx: number, cz: number, rx: number, rz: number, summit: number, seed: number) {
  const dx = (x - cx) / rx
  const dz = (z - cz) / rz
  if (dx * dx + dz * dz > 2.45) return 0
  const eroded = (noise(x * 0.028, z * 0.029, seed) - 0.5) * 0.28
  const r = Math.hypot(dx + dz * 0.13, dz) + eroded
  const cliff = 1 - smooth(0.28, 0.84, r)
  const skirt = Math.pow(1 - smooth(0, 1.25, r), 1.7)
  const crest = (noise(x * 0.052, z * 0.08, seed + 1) - 0.5) * 0.24
  const level = cliff * (0.79 + crest) + skirt * 0.25
  const raw = summit * level
  const strata = Math.sin(raw * 0.31 + x * 0.015 - z * 0.008) * 1.75
  return Math.max(0, raw + strata * smooth(2, 16, raw))
}

function track(x: number, z: number) {
  const loop = Math.abs(Math.hypot(x / 61, (z - 17) / 42) - 1) * 45
  const approach = Math.abs(x + 18 - Math.sin((z - 25) / 33) * 7)
  const service = Math.abs(z - 23)
  return Math.min(loop, z > 24 && z < 113 ? approach : 99, Math.abs(x) < 50 ? service : 99)
}

function textureFrom(canvas: HTMLCanvasElement) {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function grainTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 192
  const context = canvas.getContext('2d',{willReadFrequently:true})!
  const image = context.createImageData(canvas.width, canvas.height)
  for (let z = 0; z < canvas.height; z++) {
    for (let x = 0; x < canvas.width; x++) {
      const index = (z * canvas.width + x) * 4
      const fleck = hash(x, z, 381)
      const clusters = noise(x / 9, z / 9, 16) * 0.55 + noise(x / 2.7, z / 2.7, 31) * 0.45
      const value = 201 + clusters * 47 + fleck * 14 - (fleck < 0.042 ? 40 : 0)
      image.data.set([value, value, value, 255], index)
    }
  }
  context.putImageData(image, 0, 0)
  const texture = textureFrom(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

function luminousTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, 'rgba(255,252,223,0.98)')
  gradient.addColorStop(0.12, 'rgba(255,224,170,0.65)')
  gradient.addColorStop(0.36, 'rgba(255,201,143,0.21)')
  gradient.addColorStop(1, 'rgba(255,179,128,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)
  return textureFrom(canvas)
}

export function homeElevations(currentSeed: number, heights = new Float32Array(STRIDE * (DEPTH + 1))) {
    let elevationCode = 0
    const ridges: Array<[number, number, number, number, number]> = [
      [8 + (hash(3, 18, currentSeed) - 0.5) * 25, -211, 47, 60, 63 + hash(6, 2, currentSeed) * 18],
      [-117, -222 + 30 * hash(2, 3, currentSeed), 81, 91, 75 + hash(4, 5, currentSeed) * 26],
      [130 + 70 * hash(8, 12, currentSeed), -267, 115, 89, mix(76, 109, hash(7, 7, currentSeed))],
      [-218, -307, 120, 93, 95], [-287, -206, 104, 72, 76],
      [286, -262, 91, 78, mix(68, 102, hash(17, 6, currentSeed))],
      [-369, -370, 140, 133, 119], [-162, -449, 132, 96, mix(111, 143, hash(19, 23, currentSeed))],
      [14 - 45 * hash(9, 11, currentSeed), -452, 144, 112, 53 + 36 * hash(12, 7, currentSeed)],
      [205, -471, 162, 123, mix(109, 156, hash(29, 31, currentSeed))],
      [377, -429, 148, 111, 108], [473, -155, 167, 135, 97], [-478, -117, 165, 126, 90],
      [198, 117, 111, 106, 49], [-243, 158, 125, 104, 55], [61, 272, 113, 95, 33],
    ]
    for (let iz = 0; iz <= DEPTH; iz++) {
      const z = Z0 + iz * STEP
      for (let ix = 0; ix <= WIDTH; ix++) {
        const x = X0 + ix * STEP
        const address = iz * STRIDE + ix
        const boundary = Math.max(Math.abs(x) - 62, z - 85, -z - 42)
        const natural = smooth(0, 39, boundary)
        let ridge = 0
        for (const [cx, cz, rx, rz, top] of ridges) ridge = Math.max(ridge, mesa(x, z, cx, cz, rx, rz, top, currentSeed))
        const roll = (dune(x, z, currentSeed) - 0.32) * 14 + 2.2 * Math.sin(x * 0.021 + z * 0.012)
        const graded = (z > -45 && z < 115 && Math.abs(x) < 105) ? mix(0.12, 1, smooth(3.7, 9.5, track(x, z))) : 1
        heights[address] = Math.max(-3, (roll * graded + ridge) * natural)
        if (ix % 17 === 0 && iz % 13 === 0) elevationCode = Math.imul(elevationCode, 33) ^ Math.round(heights[address] * 100)
      }
    }
    return {heights, elevationCode}
}

export function createValley(scene: THREE.Scene, initialSeed: number, sharedClock = false) {
  let currentSeed = initialSeed >>> 0
  let edits = 0
  let elevationCode = 0
  let time = 0
  let previousHour = -1
  const heights = new Float32Array((WIDTH + 1) * (DEPTH + 1))
  const original = new Float32Array(heights.length)
  const ground = new THREE.Group()
  ground.name = 'Editable canyon floor and sandstone ridges'
  scene.add(ground)
  const grain = grainTexture()
  const terrainMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, map: grain, roughness: 1, vertexColors: true })
  const tiles: Tile[] = []
  const bottom = new THREE.Color('#7f5b46')
  const rock = new THREE.Color('#a96140')
  const ledge = new THREE.Color('#e1aa75')
  const road = new THREE.Color('#bc9b76')
  const fresh = new THREE.Color('#bc7448')
  const color = new THREE.Color()
  const normal = new THREE.Vector3()

  for (let z = 0; z < DEPTH; z += TILE) {
    for (let x = 0; x < WIDTH; x += TILE) {
      const w = Math.min(TILE, WIDTH - x)
      const d = Math.min(TILE, DEPTH - z)
      const length = (w + 1) * (d + 1)
      const geometry = new THREE.BufferGeometry()
      const position = new Float32Array(length * 3)
      const uv = new Float32Array(length * 2)
      const indices = []
      for (let dz = 0; dz <= d; dz++) {
        for (let dx = 0; dx <= w; dx++) {
          const i = dz * (w + 1) + dx
          position[i * 3] = (x + dx) * STEP
          position[i * 3 + 2] = (z + dz) * STEP
          // World-aligned coordinates keep material detail continuous across tile edges.
          uv[i * 2] = (X0 + position[i * 3]) / 18
          uv[i * 2 + 1] = (Z0 + position[i * 3 + 2]) / 18
          if (dx < w && dz < d) {
            indices.push(i, i + w + 1, i + 1, i + 1, i + w + 1, i + w + 2)
          }
        }
      }
      geometry.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage))
      geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(length * 3), 3).setUsage(THREE.DynamicDrawUsage))
      geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(length * 3), 3).setUsage(THREE.DynamicDrawUsage))
      geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      geometry.setIndex(indices)
      const mesh = new THREE.Mesh(geometry, terrainMaterial)
      mesh.position.set(X0, 0, Z0)
      mesh.receiveShadow = true
      ground.add(mesh)
      tiles.push({ x, z, w, d, mesh })
    }
  }

  function heightAt(x: number, z: number): number {
    const gx = Math.max(0, Math.min(WIDTH, (x - X0) / STEP))
    const gz = Math.max(0, Math.min(DEPTH, (z - Z0) / STEP))
    const ix = Math.min(WIDTH - 1, Math.floor(gx))
    const iz = Math.min(DEPTH - 1, Math.floor(gz))
    const a = iz * STRIDE + ix
    const dx = gx - ix
    const dz = gz - iz
    // Match the same diagonal and interpolation as the visible terrain triangles.
    if (dx + dz <= 1) return heights[a] + (heights[a + 1] - heights[a]) * dx + (heights[a + STRIDE] - heights[a]) * dz
    return heights[a + STRIDE + 1] + (heights[a + STRIDE] - heights[a + STRIDE + 1]) * (1 - dx) +
      (heights[a + 1] - heights[a + STRIDE + 1]) * (1 - dz)
  }

  function updateTile(tile: Tile) {
    const position = tile.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    const normals = tile.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute
    const colors = tile.mesh.geometry.getAttribute('color') as THREE.BufferAttribute
    for (let lz = 0; lz <= tile.d; lz++) {
      const iz = lz + tile.z
      const z = Z0 + iz * STEP
      for (let lx = 0; lx <= tile.w; lx++) {
        const ix = lx + tile.x
        const i = lz * (tile.w + 1) + lx
        const address = iz * STRIDE + ix
        const x = X0 + ix * STEP
        const y = heights[address]
        const hx = heights[iz * STRIDE + Math.min(WIDTH, ix + 1)] - heights[iz * STRIDE + Math.max(0, ix - 1)]
        const hz = heights[Math.min(DEPTH, iz + 1) * STRIDE + ix] - heights[Math.max(0, iz - 1) * STRIDE + ix]
        normal.set(-hx, STEP * 2, -hz).normalize()
        position.setY(i, y)
        normals.setXYZ(i, normal.x, normal.y, normal.z)
        const bands = 0.5 + 0.5 * Math.sin(y * 0.58 + x * 0.022 - z * 0.036)
        const bandShape = smooth(0.28, 0.85, bands)
        const stained = dune(x, z, currentSeed + 265)
        const rocky = Math.max(smooth(2, 22, y), 1 - normal.y)
        color.copy(bottom).lerp(rock, rocky)
        color.lerp(ledge, (0.13 + bandShape * 0.58) * rocky + stained * 0.14)
        if (Math.abs(x) < 110 && z > -52 && z < 121 && y < 2) {
          const dirt = 1 - smooth(2.2, 6.2, track(x, z))
          color.lerp(road, dirt * 0.71)
        }
        color.lerp(fresh, smooth(2, 15, original[address] - y) * 0.70)
        const grainGain = mix(0.77, 1.17, stained) * mix(0.91, 1.09, noise(x * 0.7, z * 0.7, 729))
        color.multiplyScalar(grainGain)
        colors.setXYZ(i, color.r, color.g, color.b)
      }
    }
    position.needsUpdate = normals.needsUpdate = colors.needsUpdate = true
    tile.mesh.geometry.computeBoundingBox()
    tile.mesh.geometry.computeBoundingSphere()
  }

  const scenery = new THREE.Group()
  scenery.name = 'Ground scatter and saltbush'
  scene.add(scenery)
  const smallRock = new THREE.DodecahedronGeometry(1, 0)
  const leaf = new THREE.IcosahedronGeometry(1, 1)
  const gravelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, flatShading: true })
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, flatShading: true })
  const gravel = new THREE.InstancedMesh(smallRock, gravelMat, 780)
  const plants = new THREE.InstancedMesh(leaf, leafMat, 510)
  scenery.add(gravel, plants)
  gravel.receiveShadow = true
  plants.receiveShadow = true
  const prop = new THREE.Object3D()
  const shadowGrass = new THREE.Color('#4b5536')
  const dryGrass = new THREE.Color('#9c966b')
  function scatter() {
    let stones = 0
    let leaves = 0
    for (let i = 0; i < 2000; i++) {
      const x = mix(-148, 148, hash(i, 101, currentSeed))
      const z = mix(-108, 130, hash(i, 108, currentSeed))
      if (Math.abs(x) < 55 && z > -33 && z < 37) continue
      if (track(x, z) < 6.5 && Math.abs(x) < 95 && z > -50) continue
      const y = heightAt(x, z)
      if (stones < 780) {
        const raw = hash(i, 44, currentSeed)
        const size = 0.13 + (raw ** 5) * 2.0
        prop.position.set(x, y + size * 0.22, z)
        prop.rotation.set(hash(i, 33, currentSeed) * 0.8, raw * Math.PI * 2, 0)
        prop.scale.set(size * 1.15, size * 0.62, size * mix(0.5, 1.15, raw))
        prop.updateMatrix()
        gravel.setMatrixAt(stones, prop.matrix)
        gravel.setColorAt(stones, color.copy(bottom).lerp(ledge, raw * 0.85))
        stones++
      }
      if (leaves + 2 < 510 && hash(i, 11, currentSeed) < 0.21 && y < 9) {
        const size = mix(0.17, 0.69, hash(i, 63, currentSeed))
        for (let l = 0; l < 2; l++) {
          prop.position.set(x + l * size * 0.73, y + size * (0.48 - l * 0.16), z - l * size * 0.52)
          prop.rotation.set(-0.22 + l * 0.55, hash(i, l, currentSeed) * Math.PI * 2, -0.22)
          prop.scale.set(size * (1.28 - l * 0.39), size * (0.63 - l * 0.12), size * 1.12)
          prop.updateMatrix()
          plants.setMatrixAt(leaves, prop.matrix)
          plants.setColorAt(leaves, color.copy(shadowGrass).lerp(dryGrass, hash(i, 74 + l, currentSeed)))
          leaves++
        }
      }
    }
    gravel.count = stones
    plants.count = leaves
    gravel.instanceMatrix.needsUpdate = plants.instanceMatrix.needsUpdate = true
    if (gravel.instanceColor) gravel.instanceColor.needsUpdate = true
    if (plants.instanceColor) plants.instanceColor.needsUpdate = true
    gravel.computeBoundingSphere()
    plants.computeBoundingSphere()
  }

  let body=0
  // A lunar visit needs the light rig, but never edits or draws this
  // legacy Home mesh. Leave its original elevation grid ready for return.
  function skyBody(seed:number){
    body=seed<0?-seed%10:0
    previousHour=-1
  }
  function reset(seed: number) {
    skyBody(seed)
    currentSeed = seed >>> 0
    edits = 0
    elevationCode = 0
    elevationCode = homeElevations(currentSeed, heights).elevationCode
    original.set(heights)
    tiles.forEach(updateTile)
    scatter()
  }

  function isEditable(x: number, z: number) {
    return z < -108 && z > -563 && Math.abs(x) < 441
  }

  const rayPosition = new THREE.Vector3()
  function rayHit(origin: THREE.Vector3, direction: THREE.Vector3): THREE.Vector3 | null {
    if (direction.lengthSq() < 0.001) return null
    const scale = 1 / direction.length()
    const dx = direction.x * scale
    const dy = direction.y * scale
    const dz = direction.z * scale
    for (let at = 2; at < 760; at += 2) {
      const x = origin.x + at * dx
      const y = origin.y + at * dy
      const z = origin.z + at * dz
      if (x < X0 || x > -X0 || z < Z0 || z > Z0 + DEPTH * STEP) return null
      if (y > heightAt(x, z)) continue
      if (!isEditable(x, z)) return null
      let near = at - 2
      let far = at
      for (let i = 0; i < 8; i++) {
        const midpoint = (near + far) / 2
        if (origin.y + midpoint * dy > heightAt(origin.x + midpoint * dx, origin.z + midpoint * dz)) near = midpoint
        else far = midpoint
      }
      rayPosition.set(origin.x + far * dx, 0, origin.z + far * dz)
      rayPosition.y = heightAt(rayPosition.x, rayPosition.z)
      return rayPosition.clone()
    }
    return null
  }

  function deform(point: THREE.Vector3) {
    const before = heightAt(point.x, point.z)
    if (!isEditable(point.x, point.z)) return { before, after: before }
    const uphill = new THREE.Vector2(heightAt(point.x + 9, point.z) - heightAt(point.x - 9, point.z),
      heightAt(point.x, point.z + 9) - heightAt(point.x, point.z - 9))
    if (uphill.lengthSq() > 0.05) uphill.normalize().multiplyScalar(15)
    const cx = point.x + uphill.x
    const cz = point.z + uphill.y
    const radius = 62
    const minX = Math.max(1, Math.floor((cx - radius - X0) / STEP))
    const maxX = Math.min(WIDTH - 1, Math.ceil((cx + radius - X0) / STEP))
    const minZ = Math.max(1, Math.floor((cz - radius - Z0) / STEP))
    const maxZ = Math.min(DEPTH - 1, Math.ceil((cz + radius - Z0) / STEP))
    for (let iz = minZ; iz <= maxZ; iz++) {
      const z = Z0 + iz * STEP
      for (let ix = minX; ix <= maxX; ix++) {
        const x = X0 + ix * STEP
        if (!isEditable(x, z)) continue
        const irregular = mix(0.79, 1.29, noise(x * 0.086, z * 0.079, currentSeed + 137))
        const r = Math.hypot(x - cx, z - cz) * irregular / radius
        if (r >= 1) continue
        const address = iz * STRIDE + ix
        const baseDepth = Math.max(20, Math.min(79, heights[address] * 0.89 + 14))
        const erosion = (1 - smooth(0.18, 1, r)) * baseDepth
        heights[address] = Math.max(-4, heights[address] - erosion)
      }
    }
    for (const tile of tiles) {
      if (tile.x > maxX + 1 || tile.z > maxZ + 1 || tile.x + tile.w < minX - 1 || tile.z + tile.d < minZ - 1) continue
      updateTile(tile)
    }
    edits++
    return { before, after: heightAt(point.x, point.z) }
  }

  const atmosphere = new THREE.Group()
  atmosphere.name = 'Clouds, canyon haze and sky'
  scene.add(atmosphere)
  const skyGeometry = new THREE.SphereGeometry(14500, 52, 32)
  const skyPositions = skyGeometry.getAttribute('position')
  const skyColors = new THREE.BufferAttribute(new Float32Array(skyPositions.count * 3), 3)
  skyGeometry.setAttribute('color', skyColors)
  const skyMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false })
  const sky = new THREE.Mesh(skyGeometry, skyMaterial)
  sky.renderOrder = -30
  atmosphere.add(sky)

  const haze = new THREE.FogExp2('#b49983', 0.0013)
  scene.fog = haze
  const sun = new THREE.DirectionalLight(0xffe2bc, 3.2)
  sun.userData.sun = true
  sun.castShadow = true
  sun.shadow.autoUpdate = false
  sun.shadow.needsUpdate = true
  sun.shadow.mapSize.set(1536, 1536)
  Object.assign(sun.shadow.camera, { left: -92, right: 92, bottom: -80, top: 80, near: 12, far: 486 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.076
  sun.shadow.bias = -0.00016
  sun.shadow.radius = 2.3
  const bounce = new THREE.HemisphereLight(0xc4ecff, 0x916445, 1.7)
  const fill = new THREE.DirectionalLight(0x88baff, 0.12)
  fill.position.set(90, 104, 71)
  // The dome moves with the eye. A hemisphere light takes its direction
  // from its absolute position, so it must stay at the world origin.
  const solarRig=new THREE.Group()
  solarRig.add(sun)
  scene.add(bounce,fill,solarRig)
  const starMap = luminousTexture()
  const starsGeometry = new THREE.BufferGeometry()
  const starPositions = new Float32Array(720 * 3)
  for (let i = 0; i < 720; i++) {
    const y = 0.10 + hash(i, 54, 331) * 0.90
    const angle = hash(i, 82, 67) * Math.PI * 2
    const width = Math.sqrt(1 - y * y)
    starPositions.set([Math.sin(angle) * width * 920, 920 * y, Math.cos(angle) * width * 920], i * 3)
  }
  starsGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
  const starMaterial = new THREE.PointsMaterial({
    color: 0xffffff, size: 2.4, sizeAttenuation: false, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false, toneMapped: false,
  })
  const fixedStars = new THREE.Points(starsGeometry, starMaterial)
  atmosphere.add(fixedStars)

  const sphere = new THREE.SphereGeometry(1, 22, 15)
  const sunDisc = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color: 0xfff3c5, fog: false, toneMapped: false }))
  sunDisc.scale.setScalar(144)
  sunDisc.renderOrder = -26
  const sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: starMap, color: 0xffe1bb, blending: THREE.AdditiveBlending, opacity: 0.60, transparent: true, depthWrite: false, fog: false, toneMapped: false }))
  sunHalo.scale.set(2160, 2160, 1)
  sunHalo.renderOrder = -25
  const moonDisc = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color: 0xe8f0e9, transparent:true, fog: false, toneMapped: false }))
  moonDisc.scale.setScalar(204)
  moonDisc.position.set(240, 346, -710)
  atmosphere.add(sunDisc, sunHalo, moonDisc)

  const zenith = new THREE.Color()
  const horizon = new THREE.Color()
  const sunlight = new THREE.Color()

  const skyNight = new THREE.Color('#102142')
  const horizonNight = new THREE.Color('#3f576c')
  const skyTwilight = new THREE.Color('#416d87')
  const horizonTwilight = new THREE.Color('#e2a171')
  const skyDay = new THREE.Color('#347ba9')
  const horizonDay = new THREE.Color('#d3dfdc')
  const gold = new THREE.Color('#ffb477')



  const daySun = new THREE.Color('#fff3d7')
  const nightSun = new THREE.Color('#759bbf')
  const sunVector = new THREE.Vector3()

  let previousQuality: Quality | null = null

  function update(dt: number, hour: number, quality: Quality,fog=1) {
    time += dt
    if (Math.abs(hour - previousHour) > (sharedClock ? 0.0002 : 0.025)) {
      previousHour = hour
      const arc = (hour - 6) * Math.PI / 12
      const altitude = Math.sin(arc)
      const daylight = smooth(-0.27, 0.48, altitude)
      const onHorizon = smooth(-0.18, 0.20, altitude) * (1 - smooth(0.20, 0.82, altitude))
      sunVector.set(Math.cos(arc) * 0.65, altitude * 1.33, -0.83).normalize()
      zenith.copy(skyNight).lerp(skyDay, daylight).lerp(skyTwilight, onHorizon * 0.36)
      horizon.copy(horizonNight).lerp(horizonDay, daylight).lerp(horizonTwilight, onHorizon * 0.73)
      sunlight.copy(daySun).lerp(gold, onHorizon * 0.76)


      haze.color.copy(horizon).lerp(bottom, daylight * 0.29)
      haze.density = fog*mix(0.0018, 0.00121, daylight)
      for (let i = 0; i < skyPositions.count; i++) {
        normal.fromBufferAttribute(skyPositions, i).normalize()
        const rise = Math.max(0, normal.y)
        const peachGlow = Math.pow(Math.max(0, normal.dot(sunVector)), 8) * smooth(-0.2, 0.26, altitude)
        color.copy(horizon).lerp(zenith, smooth(-0.08, 0.51, rise))
        color.lerp(sunlight, peachGlow * (0.19 + onHorizon * 0.16))
        if (normal.y < -0.05) color.lerp(horizon, 0.53)
        skyColors.setXYZ(i, color.r, color.g, color.b)
      }
      skyColors.needsUpdate = true
      // Keep the original angular sizes but put these lights behind both
      // navigable bodies. The near sky dome does not write depth.
      const distanceScale=body===0||body===7?32:1
      fixedStars.scale.setScalar(body===0?370:1)
      sunDisc.position.copy(sunVector).multiplyScalar(10332*distanceScale)
      sunDisc.scale.setScalar(144*distanceScale)
      sunHalo.position.copy(sunVector).multiplyScalar(10152*distanceScale)
      sunHalo.scale.set(2160*distanceScale,2160*distanceScale,1)
      sunDisc.visible = altitude > -0.032
      sunHalo.visible = sunDisc.visible
      sunHalo.material.opacity = daylight * 0.49 + 0.2
      moonDisc.position.set(-sunVector.x*8448,-sunVector.y*8448,5376)
      // Home now has a navigable, textured body. Keep the old direction
      // for the ambient night light and the disc on the other planets.
      moonDisc.visible = body!==0 && body!==7 && altitude < .04
      moonDisc.material.opacity = 1-smooth(-.21,.04,altitude)
      starMaterial.opacity = body===7?0:(1 - daylight) * 0.88
      if(body===7){
        skyColors.array.fill(0)
        haze.density=0
      }
      const moonlight=1-smooth(-.24,.04,altitude)
      // Interpolate unit directions. The distant moon used to overwhelm
      // the sun as soon as its blend weight rose above zero.
      sun.position.copy(sunVector).lerp(normal.copy(moonDisc.position).normalize(),moonlight)
      sun.position.y=Math.max(.055,sun.position.y)
      sun.position.normalize().multiplyScalar(214)
      sun.color.copy(nightSun).lerp(sunlight, daylight)
      sun.intensity = mix(0.76, 3.04, daylight)
      sun.shadow.needsUpdate = true

      bounce.groundColor.copy(bottom).lerp(horizonNight, 1 - daylight)
      bounce.intensity = mix(1.08, 1.73, daylight)
      fill.intensity = mix(0.55, 0.15, daylight)
    }
    if (quality !== previousQuality) {
      sun.castShadow = quality !== 'low'
      sun.shadow.needsUpdate = true
      previousQuality = quality
    }
  }

  reset(initialSeed)
  update(0, 15.8, 'balanced')
  return {
    sun,solarRig,bounce,fill,zenith,horizon,
    get seed() { return currentSeed },
    ground,
    heightAt,
    rayHit,
    deform,
    reset,
    skyBody,
    update,
    stats: () => ({ edits, elevationCode, samples: heights.length, tiles: tiles.length }),
    refreshShadows: () => { sun.shadow.needsUpdate = true },
    dispose() {
      scene.remove(ground, atmosphere, scenery, bounce, fill, solarRig)
      if (scene.fog === haze) scene.fog = null
      tiles.forEach((tile) => tile.mesh.geometry.dispose())
      scenery.traverse((object) => {
        if (object instanceof THREE.InstancedMesh) object.dispose()
      })
      atmosphere.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Sprite) {
          object.material.dispose()
        }
      })
      sun.shadow.dispose()
      skyGeometry.dispose()
      starsGeometry.dispose()
      sphere.dispose()
      grain.dispose()
      terrainMaterial.dispose()
      smallRock.dispose()
      leaf.dispose()
      gravelMat.dispose()
      leafMat.dispose()
      starMap.dispose()

    },
  }
}
