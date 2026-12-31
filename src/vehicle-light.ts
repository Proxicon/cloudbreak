import * as T from 'three'
import {burner} from './burner'
import {corona} from './jet-light'
import {palettes} from '../vendor/fireyjs/presets.js'

type Port={halo:T.Sprite,power:number,reach:number,at:T.Vector3}
const sources=new WeakMap<T.Scene,Set<Port>>()

// A corona belongs to the rotating nozzle, never the stretched flame mesh.
// Register only lit jets. Consume the set after all hull poses have settled.
export function vehicleBurner(parent:T.Object3D,x:number,y:number,z:number,rear=false){
 const fire=burner(parent,x,y,z,rear)
 const halo=corona()
 halo.name='Thruster glow'
 parent.add(halo)
 const port={halo,power:0,reach:0,at:new T.Vector3()}
 return (mode:Parameters<typeof fire>[0],time:number,radius:number,length:number,accent='methane')=>{
  fire(mode,time,radius,length,accent)
  const gain=T.MathUtils.smoothstep(length/Math.max(.4,radius),.08,3)
  halo.visible=length>.015&&gain>0
  if(!halo.visible)return
  const ink=palettes[accent as keyof typeof palettes]??palettes.methane
  const shift=Math.min(radius*1.55,length*.29)
  halo.position.set(x,y-(rear?0:shift),z+(rear?shift:0))
  halo.scale.setScalar(radius*(6.2+2.3*gain))
  halo.material.color.fromArray(ink.body).multiplyScalar(.84/Math.max(...ink.body)).addScalar(.16)
  halo.material.opacity=.65*gain
  port.power=42*gain*radius**1.65
  port.reach=radius*14+3
  let root=parent
  while(root.parent)root=root.parent
  if(root instanceof T.Scene)sources.get(root)?.add(port)
 }
}

export function thrusterLights(scene:T.Scene){
 const set=new Set<Port>()
 sources.set(scene,set)
 // Keep light counts fixed for Three. Pick a spread of sources to avoid
 // spending every light on the closest side of one hull.
 const lamps=Array.from({length:4},()=>{
  const lamp=new T.PointLight(0xffffff,0,1,1.65)
  lamp.name='Thruster spill'
  scene.add(lamp)
  return lamp
 })
 const live:Port[]=[]
 return (eye:T.Vector3)=>{
  live.length=0
  for(const p of set){
   let o:T.Object3D|null=p.halo
   while(o&&o.visible&&o!==scene)o=o.parent
   if(o!==scene)continue
   p.halo.getWorldPosition(p.at)
   if(p.at.distanceToSquared(eye)<(55+p.reach*3)**2)live.push(p)
  }
  set.clear()
  for(let i=0;i<lamps.length;i++){
   const lamp=lamps[i]
   lamp.intensity=0
   let best=-1,score=0
   for(let j=0;j<live.length;j++){
    const p=live[j]
    let s=p.power/(12+eye.distanceToSquared(p.at))
    for(let k=0;k<i;k++)s*=.2+.8*Math.min(1,lamps[k].position.distanceToSquared(p.at)*5/(p.reach*p.reach))
    if(s>score){score=s;best=j}
   }
   if(best<0)continue
   const [p]=live.splice(best,1)
   lamp.position.copy(p.at)
   lamp.color.copy(p.halo.material.color)
   lamp.distance=p.reach
   lamp.intensity=p.power*(1-T.MathUtils.smoothstep(eye.distanceTo(p.at),40+p.reach*2,55+p.reach*3))
  }
 }
}
