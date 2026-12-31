import * as T from 'three'
import {metal,Ti,windowBlue} from './forge'

// The family fleet is created on demand. Keep only its warmup finishes for
// the lifetime of the renderer, sharing the forge texture maps.
function fleetFinishes(){
  const carrier=[Ti,windowBlue].map(color=>{
    const material=metal(color).clone()
    material.fog=false
    return material
  })
  return {carrier,hull:[metal(Ti),new T.MeshStandardMaterial()]}
}
const fleetCache=new WeakMap<T.WebGLRenderer,ReturnType<typeof fleetFinishes>>()

/** Prepare the WebGL programs used after leaving Home, without showing the
 * destination or changing any actual light, shadow, material or camera. */
export async function warmLunarFlight(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.Camera,
  ship?:T.Object3D,homeObjects:T.Object3D[]=[]){
  // compileAsync counts visible lights on BOTH arguments, including lights
  // attached to a model. Borrow live references without moving the originals.
  // The sample group is hidden for light collection. Three still compiles
  // the materials of its invisible children.
  const samples=new T.Group(),target=new T.Scene()
  samples.visible=false
  target.fog=scene.fog
  target.environment=scene.environment
  const home=new Set(homeObjects),fixtures:T.Light[]=[]
  for(const root of scene.children){
    if(home.has(root)){
      // A save can open on the Moon with all Home roots hidden.
      root.traverse(o=>{if(o instanceof T.Light)fixtures.push(o)})
      continue
    }
    root.traverseVisible(o=>{
      if(!(o instanceof T.Light))return
      // Family starts with the default sun until its first weather tick.
      if(o.castShadow&&!renderer.shadowMap.enabled){
        const light=o.clone(false)
        light.castShadow=false
        target.add(light)
      }else target.children.push(o)
    })
  }
  const sky=scene.getObjectByName('Clouds, canyon haze and sky')
  if(sky)samples.children.push(sky)
  if(ship)samples.children.push(ship)
  // Match the position, normal and UV layout of the flight meshes. Three
  // forces flat shading on a standard material without vertex normals, so
  // a position-only placeholder would compile a different shader.
  const probe=new T.BoxGeometry()
  const selected=new Set<T.Material>()
  let rock:T.Material|undefined
  scene.traverse(o=>{
    if(o.userData.orbital||o instanceof T.Points&&o.material instanceof T.PointsMaterial&&!o.material.fog)samples.children.push(o)
    if(!(o instanceof T.Mesh)||Array.isArray(o.material))return
    const surface=o.material.userData.surface
    // Rubble, solid ground and the coloured ridges revealed at the crater
    // use different instancing variants. Also prepare the projected river
    // and globe materials encountered on the return to Home.
    if([1,2,17,25].includes(surface)&&!selected.has(o.material)){
      selected.add(o.material)
      if(surface===25&&o.material.vertexColors)rock=o.material
      if(o.geometry.attributes.position)samples.children.push(o)
      else samples.add(new T.Mesh(probe,o.material))
    }
    // The vertical jets stir dust only in the final metres before touchdown.
    if(o.parent===scene&&o instanceof T.InstancedMesh&&o.material instanceof T.MeshBasicMaterial&&
      o.material.transparent&&o.material.side===T.DoubleSide)samples.children.push(o)
  })
  const ridge=rock?new T.InstancedMesh(probe,rock,1):undefined
  if(ridge){ridge.setColorAt(0,new T.Color());samples.add(ridge)}
  // On family the real hulls are not present at login. Liftoff exposes
  // both plain and brushed instanced panels. Looking back at the belt
  // exposes Meridian's unfogged metal and glazing.
  const panels:T.InstancedMesh[]=[]
  if(!ship){
    const finishes=fleetCache.get(renderer)??fleetFinishes()
    fleetCache.set(renderer,finishes)
    for(const finish of finishes.hull)panels.push(new T.InstancedMesh(probe,finish,1))
    samples.add(...panels)
    for(const finish of finishes.carrier)samples.add(new T.Mesh(probe,finish))
  }
  try{
    const existing=new Set(renderer.info.programs)
    await renderer.compileAsync(samples,camera,target)
    if(fixtures.length){
      // Reuse the same samples on the return, with the Home lights restored.
      target.children.push(...fixtures)
      await renderer.compileAsync(samples,camera,target)
    }
    // compileAsync waits for link readiness. Three still defers link status,
    // uniforms and attribute queries until first draw. Resolve only the new
    // flight programs here, while the loading screen is still visible.
    for(const program of renderer.info.programs??[])if(!existing.has(program))program.getUniforms()
  }finally{
    for(const panel of panels)panel.dispose()
    ridge?.dispose()
    probe.dispose()
  }
}
