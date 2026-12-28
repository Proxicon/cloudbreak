import * as T from 'three'
import type {WebGPURenderer} from 'three/webgpu'

// The WebGL backend of Three's node renderer projects only visible objects
// during compileAsync. Keep probes out of the live scene. The original lamp
// identities and the instance buffer sizes are part of this renderer's keys.
export async function warmCompatFlight(renderer:WebGPURenderer,scene:T.Scene,camera:T.Camera,
  ship:T.Object3D,homeObjects:T.Object3D[]){
  const moon=new T.Scene(),home=new T.Scene(),samples=new T.Group()
  for(const target of [moon,home]){
    target.fog=scene.fog
    target.environment=scene.environment
  }
  for(const root of scene.children){
    if(homeObjects.includes(root)){
      root.traverse(o=>{if(o instanceof T.Light)home.children.push(o)})
    }else root.traverseVisible(o=>{
      if(o instanceof T.Light){moon.children.push(o);home.children.push(o)}
    })
  }

  // Local rock and globe buffers have not arrived from their workers yet.
  const probe=new T.BoxGeometry()
  probe.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(probe.attributes.position.count*3),3))
  const bare=probe.clone()
  bare.deleteAttribute('uv')
  const seen=new Set<string>()
  function prepare(o:T.Object3D){
    if(!(o instanceof T.Mesh)||Array.isArray(o.material))return
    const surface=o.material.userData.surface
    const instance=o instanceof T.InstancedMesh
    const count=instance?o.instanceMatrix.count:0
    const key=[o.material.uuid,count,o.receiveShadow,o.geometry.hasAttribute('color'),instance&&!!o.instanceColor].join('/')
    if(seen.has(key))return
    seen.add(key)
    const geometry=o.geometry.hasAttribute('position')?o.geometry:surface===17?bare:probe
    const sample=instance?new T.InstancedMesh(geometry,o.material,count):new T.Mesh(geometry,o.material)
    if(sample instanceof T.InstancedMesh&&instance&&o.instanceColor)sample.setColorAt(0,new T.Color())
    sample.frustumCulled=false
    sample.receiveShadow=o.receiveShadow
    samples.add(sample)
    if(surface===1&&!o.receiveShadow){
      const near=new T.Mesh(probe,o.material)
      near.frustumCulled=false
      near.receiveShadow=true
      samples.add(near)
    }
    if(surface===25&&o.material.vertexColors&&!samples.getObjectByName('Mineral ridge')){
      const ridge=new T.InstancedMesh(bare,o.material,10)
      ridge.name='Mineral ridge'
      ridge.setColorAt(0,new T.Color())
      ridge.receiveShadow=true
      ridge.frustumCulled=false
      samples.add(ridge)
    }
  }
  ship.traverse(prepare)
  scene.getObjectByName('Plasma flight')?.traverse(prepare)
  scene.traverse(o=>{
    if(o instanceof T.Mesh&&([1,2,17,25].includes(o.material.userData?.surface)||o.userData.orbital))prepare(o)
  })
  await renderer.compileAsync(samples,camera,moon)
  scene.getObjectByName('Meridian • orbital carrier')?.traverse(prepare)
  await renderer.compileAsync(samples,camera,home)
}
