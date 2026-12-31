import * as T from 'three'
import {palettes} from '../vendor/fireyjs/presets.js'
import {nozzle} from './burner'

// Keep the glow soft even in the direct WebGL renderer without bloom.
// A shared radial mask also works in headless pose and geometry tests.
const mask=new Uint8Array(64*64*4)
for(let i=0;i<4096;i++){
 const r=Math.hypot(i%64-31.5,Math.floor(i/64)-31.5)/32
 mask.set([255,255,255,Math.round(255*Math.max(0,1-r)**3)],i*4)
}
const texture=new T.DataTexture(mask,64,64)
texture.magFilter=texture.minFilter=T.LinearFilter
texture.needsUpdate=true

function lightMaterial(){
 const material=new T.SpriteMaterial({map:texture,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false})
 material.userData.surface=27
 return material
}

export function corona(){
 const halo=new T.Sprite(lightMaterial())
 halo.visible=false
 return halo
}

export function exhaustLight(pack:T.Group){
 const tint=new T.Color(),source=new T.Vector3()
 const material=lightMaterial()
 const ports=[-1,1].map(side=>{
  const halo=new T.Sprite(material)
  halo.name='Nozzle corona'
  halo.position.set(side*nozzle.offset,nozzle.height-.16,nozzle.back)
  halo.visible=false
  pack.add(halo)
  return {halo,root:new T.Vector3(),tip:new T.Vector3()}
 })
 const state={tint,source,ports,gain:0}
 function update(accent:string,flow:number){
  const gain=state.gain=T.MathUtils.smoothstep(flow,.12,.94)
  for(const p of ports)p.halo.visible=gain>0
  if(!gain)return
  const ink=palettes[accent as keyof typeof palettes]??palettes.methane
  tint.fromArray(ink.body).multiplyScalar(.83/Math.max(...ink.body)).addScalar(.17)
  material.color.copy(tint)
  material.opacity=.58*gain
  pack.updateWorldMatrix(true,false)
  for(const {halo,root,tip} of ports){
   halo.scale.setScalar(.56+.89*gain)
   root.set(halo.position.x,nozzle.height,nozzle.back).applyMatrix4(pack.matrixWorld)
   tip.set(halo.position.x,nozzle.height-1.21*flow,nozzle.back).applyMatrix4(pack.matrixWorld)
  }
  source.set(0,nozzle.height-.13,nozzle.back-.19).applyMatrix4(pack.matrixWorld)
 }
 return Object.assign(update,{state})
}
type Exhaust=ReturnType<typeof exhaustLight>['state']

// Two scene lights, independent of the number of pilots, keep WebGL's
// lighting program stable. Their positions are valid in first person too.
export function packLights(scene:T.Scene){
 const slots=[0,1].map(()=>{
  const lamp=new T.PointLight(0xffffff,0,8.5,1.65)
  lamp.name='Flight pack spill'
  scene.add(lamp)
  return {lamp,d:Infinity}
 })
 function start(){
  for(const s of slots){s.lamp.intensity=0;s.d=Infinity}
 }
 function add(fx:Exhaust,distance:number){
  if(!fx.gain||distance>40)return
  const slot=slots[0].d>=slots[1].d?slots[0]:slots[1]
  if(distance>=slot.d)return
  slot.d=distance
  slot.lamp.position.copy(fx.source)
  slot.lamp.color.copy(fx.tint)
  slot.lamp.intensity=10.5*fx.gain*(1-T.MathUtils.smoothstep(distance,28,40))
 }
 return {start,add}
}
