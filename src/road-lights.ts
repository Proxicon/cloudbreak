import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { softCube, sides, carbon, part } from './forge'
import { headlights, braking, reversing, roofFlood } from './road-signals'
import { floodBeam, floodIntensity, throwMetres } from './floodlight'

// Coordinates in the unscaled, sprung chassis, independent of camera, wheels,
// gun traverse and the shell's current LOD. The coach and forts face local -Z.
type Lens=[number,number,number,number,number,number]
type Mount={front:Lens[],roof:Lens,red:Lens[],white:Lens,stop?:Lens,scale:number}
const mounts:Record<string,Mount>={
 Kudu:{front:[[.762,1.443,2.812,.436,.079,.035],[.954,1.356,2.813,.064,.174,.036]],
  roof:[.421,2.747,.904,.79,.14,.041],
  red:[[.86,1.356,-2.839,.27,.078,.035],[.957,1.283,-2.839,.054,.194,.037]],
  white:[.814,1.263,-2.839,.163,.057,.035],stop:[0,2.236,-2.419,.941,.028,.031],scale:1},
 Springbok:{front:[[.582,1.439,2.045,.211,.073,.036]],red:[[.623,1.408,-2.554,.321,.053,.019]],
  roof:[.381,2.313,-.122,.704,.133,.037],
  white:[.623,1.348,-2.554,.203,.033,.019],scale:1},
 Pangolin:{front:[[.68,1.464,2.973,.317,.099,.045]],red:[[.516,1.234,-3.094,.216,.071,.041]],
  roof:[.342,2.66,1.82,.63,.144,.039],
  white:[.516,1.158,-3.094,.158,.046,.041],scale:1},
 ATV:{front:[[.56,1.41,1.784,.38,.16,.045]],red:[[.63,1.22,-1.685,.26,.12,.055]],
  roof:[.35,2.269,.475,.65,.122,.036],
  white:[.396,1.22,-1.685,.133,.081,.055],scale:.85},
 Rail:{front:[[1.74,3,-10.53,1.12,.42,.24]],red:[[2.18,3.22,10.56,1.03,.24,.17]],
  roof:[1.178,6.599,-8.496,2.18,.37,.086],
  white:[2.18,2.84,10.56,.81,.18,.17],scale:1.8},
 Fortress:{front:[[21,11.7,-36.14,6.8,1.24,.64]],red:[[33.6,11.52,56.42,6.54,.88,.41]],
  roof:[4.351,18.52,-36.824,8.12,1.46,.396],
  white:[33.6,10.41,56.42,5.14,.55,.41],scale:5.2}
}
function lens(colour:number,strength=1){
 const material=new T.MeshBasicMaterial({color:colour,toneMapped:false})
 material.color.multiplyScalar(strength)
 return material
}
const off=lens(0x394349),dark=lens(0x451516),bright=lens(0xfff6dc,2),tail=lens(0xb11d16),stop=lens(0xff3521,2.4)
const cache=new Map<Lens,T.BufferGeometry>()
function bank(root:T.Object3D,name:string,lenses:Lens[],material:T.Material,oval=false){
 let geometry=cache.get(lenses[0])
 if(!geometry){
  const parts=lenses.flatMap(([x,y,z,w,h,d])=>(x?sides:[1]).map(s=>{
   const part=oval?new T.SphereGeometry(.5,16,8).toNonIndexed():new T.BufferGeometry().copy(softCube)
   return part.scale(w,h,d).translate(s*x,y,z)
  }))
  geometry=mergeGeometries(parts)
  cache.set(lenses[0],geometry)
  for(const g of parts)g.dispose()
 }
 const mesh=new T.Mesh(geometry,material)
 mesh.name=name
 root.add(mesh)
 return mesh
}
type Rig={root:T.Object3D,mount:Mount,front:T.Mesh,roof:T.Mesh,red:T.Mesh,white:T.Mesh,stop?:T.Mesh,bits:number,rank:number}
const rigs=new WeakMap<T.Object3D,Rig>()
export function fitRoadLights(root:T.Object3D,kind:string){
 const mount=mounts[kind]
 // A sealed twin bar across the cab, cage or ATV handlebar. Its two
 // broad lenses share a single reflector in the light budget.
 const [x,y,z,w,h,d]=mount.roof,sign=Math.sign(mount.front[0][2])
 part(root,carbon,softCube,0,y,z-sign*h*.75,2*x+w+1.6*d,1.55*h,1.45*h).name='Roof flood housing'
 rigs.set(root,{root,mount,front:bank(root,'Headlights',mount.front,off,kind==='Rail'),
  roof:bank(root,'Roof flood',[mount.roof],off),
  red:bank(root,'Tail and brake',mount.red,dark),white:bank(root,'Reverse',[mount.white],off),
  stop:mount.stop?bank(root,'High stop',[mount.stop],dark):undefined,bits:0,rank:0})
}
function switchLenses(rig:Rig,bits:number){
 if(bits===rig.bits)return
 rig.bits=bits
 rig.front.material=bits&headlights?bright:off
 rig.roof.material=bits&roofFlood?bright:off
 rig.red.material=bits&braking?stop:bits&headlights?tail:dark
 rig.white.material=bits&reversing?bright:off
 if(rig.stop)rig.stop.material=bits&braking?stop:dark
}

// Bound the cost of projected light while keeping all lamp faces correct.
// Pairs use the very same positions and direction on Gelatin and both Three
// backends. Never create/detach lights at dusk (Three recompiles materials).
export function createRoadLights(scene:T.Scene,native:boolean,family=false){
 const limit=native?3:family?2:1
 const data=scene.userData.roadLights=new Float32Array(60)
 const spots=Array.from({length:native?0:limit*4},(_,i)=>{
  const rear=i%4>=2
  // A grazing beam sees an extra cosine loss on level ground. A shallower
  // front falloff keeps the road beyond the bonnet visible from the seat.
  const light=new T.SpotLight(0xfff3d4,0,50,rear?.92:.36,.64,rear?2:1)
  light.name=rear?'Rear wash':'Road beam'
  scene.add(light,light.target)
  return light
 })
 const floods=Array.from({length:native?0:limit},()=>floodBeam(scene,'Road flood'))
 const front=new T.Vector3(),back=new T.Vector3(),axis=new T.Vector3(),offset=new T.Vector3(),up=new T.Vector3()
 const chosen:Rig[]=[]
 let last=new Set<Rig>(),active=new Set<Rig>()
 function start(){
  chosen.length=0
  data.fill(0)
  active.clear()
 }
 function add(root:T.Object3D,bits:number,local:boolean,distance:number){
  const rig=rigs.get(root)
  if(!rig)return
  switchLenses(rig,bits)
  if(!(bits&(headlights|braking|reversing)))return
  active.add(rig)
  last.delete(rig)
  const scale=rig.mount.scale
  if(!local&&distance>(bits&roofFlood?Math.max(throwMetres,108*scale)+75:125*scale))return
  rig.rank=local?-1:distance
  let i=0
  while(i<chosen.length&&chosen[i].rank<=rig.rank)i++
  if(i<limit){
   chosen.splice(i,0,rig)
   if(chosen.length>limit)chosen.pop()
  }
 }
 function project({root,bits,mount}:Rig,i:number){
  const {scale}=mount,head=mount.front[0],reverse=!!(bits&reversing),rear=reverse?mount.white:mount.red[0]
  const sign=Math.sign(head[2]),on=!!(bits&headlights),red=bits&braking?1:on?.10:0
  root.updateWorldMatrix(true,false)
  const matrix=root.matrixWorld
  front.set(0,head[1],head[2]).applyMatrix4(matrix)
  back.set(0,rear[1],rear[2]).applyMatrix4(matrix)
  axis.set(0,0,sign).transformDirection(matrix)
  offset.set(sign,0,0).transformDirection(matrix)
  up.crossVectors(axis,offset).normalize()
  const j=i*20
  front.toArray(data,j); data[j+3]=+on
  axis.toArray(data,j+4); data[j+7]=scale
  offset.toArray(data,j+8); data[j+11]=red
  back.toArray(data,j+12); data[j+15]=+reverse
  data[j+16]=head[0];data[j+17]=rear[0]
  if(bits&roofFlood){
   // Store the light bar centre in two spare components of RoadLamp.
   // Both renderers use the same roof position, even on a tilted deck.
   data[j+18]=mount.roof[1]-head[1]
   data[j+19]=sign*(mount.roof[2]-head[2])
  }
  if(native)return
  const flood=floods[i]
  flood.intensity=bits&roofFlood?floodIntensity:0
  if(flood.intensity){
   flood.position.copy(front).addScaledVector(up,data[j+18]).addScaledVector(axis,data[j+19])
   flood.target.position.copy(flood.position).add(axis)
   flood.distance=Math.max(throwMetres,108*scale)
  }
  for(let k=0;k<4;k++){
   const light=spots[i*4+k],aft=k>=2
   light.position.copy(aft?back:front).addScaledVector(offset,(k%2?1:-1)*(aft?rear:head)[0])
   light.target.position.copy(light.position).addScaledVector(axis,aft?-1:1).addScaledVector(up,aft?-.45:-.06)
   light.distance=(aft?10:54)*scale
   light.color.setHex(aft&&!reverse?0xff2910:0xfff3d4)
   light.intensity=aft?(reverse?135:90*red)*scale*scale:on?420*scale:0
  }
 }
 function finish(){
  for(const rig of last)switchLenses(rig,0)
  const old=last;last=active;active=old
  chosen.forEach(project)
  for(let i=chosen.length*4;i<spots.length;i++)spots[i].intensity=0
  for(let i=chosen.length;i<floods.length;i++)floods[i].intensity=0
 }
 return {start,add,finish}
}
