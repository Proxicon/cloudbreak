import * as T from 'three'
import { block, levels } from './impostor-grid.js'
import { treeCardMaterial } from './impostor-material.js'
import { packs } from './impostor-packs.js'
import type { ForestTree } from './forest'

type Pack = {url:string, columns:number, glow:number, models:{id:string,variant:number,sphere:number[]}[]}
type Form = { index:number, sphere:number[], pack:Pack }
const forms = new Map<string,Form[]>()
for (const pack of packs as Pack[]) pack.models.forEach(({id,variant,sphere}, index) => {
  if (!forms.has(id)) forms.set(id, [])
  forms.get(id)![variant] = { index, sphere, pack }
})

// One resident atlas per world. Keep the mips made by the baker so every
// renderer sees the same premultiplied coverage. The browser decompresses
// off the main thread. An interrupted journey cannot install an old atlas.
async function loadAtlas(pack:Pack, signal:AbortSignal) {
  const response = await fetch(pack.url, {signal})
  if (!response.ok || !response.body) throw Error('Atlas response ' + response.status)
  const bytes = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const columns = pack.columns
  let offset = 0, width = block * columns
  let height = block * 2 * Math.ceil(pack.models.length / columns)
  const mips = []
  for (let i=0; i<levels; i++) {
    const data = new Uint8Array(bytes, offset, width * height * 4)
    mips.push({data,width,height})
    offset += data.length
    width /= 2
    height /= 2
  }
  if(offset!==bytes.byteLength) throw Error('Tree atlas size mismatch')
  const first = mips[0]
  const atlas = new T.DataTexture(first.data, first.width, first.height)
  atlas.userData.treeAtlas = true
  atlas.mipmaps = mips
  atlas.generateMipmaps = false
  atlas.magFilter = T.LinearFilter
  atlas.minFilter = T.LinearMipmapLinearFilter
  atlas.needsUpdate = true
  return atlas
}

function makeBatch(capacity:number) {
  const geometry = new T.InstancedBufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute([-1,-1,0, 1,-1,0, -1,1,0, 1,1,0], 3))
  geometry.setIndex([0,1,2, 2,1,3])
  const buffer = new T.InstancedInterleavedBuffer(new Float32Array(capacity * 12), 12)
  buffer.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('treeSphere', new T.InterleavedBufferAttribute(buffer,4,0))
  geometry.setAttribute('treeForm', new T.InterleavedBufferAttribute(buffer,4,4))
  geometry.setAttribute('treeTint', new T.InterleavedBufferAttribute(buffer,4,8))
  geometry.instanceCount = 0
  return { geometry, buffer }
}

export function createImpostors(scene:T.Scene, modern:boolean) {
  const sky = new T.Vector4(0,1,0,1), haze = new T.Vector4(0,0,0,0)
  const direction = new T.Vector3()
  let sun:T.DirectionalLight|undefined
  let active:Pack|undefined, book:T.DataTexture|undefined, job:AbortController|undefined
  let mesh:T.Mesh<T.InstancedBufferGeometry,T.Material>|undefined
  let batch:ReturnType<typeof makeBatch>|undefined
  let count=0
  function reset() {
    job?.abort()
    job=undefined
    active=undefined
    if(mesh) {
      scene.remove(mesh)
      mesh.geometry.dispose()
      mesh.material.dispose()
      mesh=undefined
    }
    batch=undefined
    book?.dispose()
    book=undefined
    count=0
  }
  function request(pack:Pack) {
    active=pack
    if(!globalThis.location?.href || typeof DecompressionStream==='undefined') return
    const controller = job = new AbortController()
    loadAtlas(pack,controller.signal).then(atlas=>{
      if(controller!==job){atlas.dispose();return}
      book = atlas
      batch = makeBatch(2048)
      mesh = new T.Mesh(batch.geometry,treeCardMaterial(modern,atlas,sky,haze))
      mesh.name = 'Forest / distant views'
      mesh.frustumCulled = false
      mesh.visible = false
      scene.add(mesh)
    }).catch(error=>{
      if (controller===job) console.warn('Using the distant tree meshes',error)
    })
  }
  function begin(_camera:T.Camera) {
    count=0
    if (!sun) scene.traverse(o=>{if(o instanceof T.DirectionalLight && o.userData.sun)sun=o})
    if (sun) {
      direction.subVectors(sun.position,sun.target.position).normalize()
      sky.set(direction.x,direction.y,direction.z,T.MathUtils.clamp((sun.intensity-.45)/2.7,.035,1))
    }
    const fog=scene.fog
    if(fog instanceof T.FogExp2) haze.set(fog.color.r,fog.color.g,fog.color.b,fog.density)
  }
  function add(tree:ForestTree, variant:number, fade:number, tint:T.Color) {
    const form = forms.get(tree.species)?.[variant]
    if (!form) return false
    if (!active) request(form.pack)
    if (active!==form.pack || !batch || !mesh) return false
    if (count===batch.buffer.count) {
      const previous=batch
      batch=makeBatch(count*2)
      batch.buffer.array.set(previous.buffer.array)
      mesh.geometry=batch.geometry
      previous.geometry.dispose()
    }
    const data=batch.buffer.array, start=count++*12
    const c=Math.cos(tree.yaw), s=Math.sin(tree.yaw), h=tree.height, center=form.sphere
    data[start]=tree.x+(center[0]*c+center[2]*s)*h
    data[start+1]=tree.y+center[1]*h
    data[start+2]=tree.z+(center[2]*c-center[0]*s)*h
    data[start+3]=center[3]*h
    data[start+4]=c
    data[start+5]=s
    data[start+6]=form.index
    data[start+7]=fade
    data[start+8]=tint.r
    data[start+9]=tint.g
    data[start+10]=tint.b
    data[start+11]=active.glow
    return true
  }
  function end() {
    if(!batch||!mesh)return
    mesh.visible=count>0
    batch.geometry.instanceCount=count
    batch.buffer.clearUpdateRanges()
    if(count>0){
      batch.buffer.addUpdateRange(0,count*12)
      batch.buffer.needsUpdate=true
    }
  }
  function prepare(tree:ForestTree){
    const pack=forms.get(tree.species)?.[0]?.pack
    if(pack&&!active)request(pack)
  }
  return {begin,add,end,reset,prepare,dispose:reset}
}
