import * as T from 'three'
import {clamp,damZ,riverX,shore} from './terrain-data'

// These contours are shared by the placement preview and the pilot. Positive Z
// points aft. The pod checks include both sides of Bubble's pressure hull.
export const footprints=[
 [[0,-9],[1,-8],[2.46,-5.7],[3.32,-2],[3.5,2],[3.19,6.3],[2.65,9]],
 [[0,-7],[1.96,-5.3],[3.29,-4.63],[3.75,-2.45],[3.75,1],[3.69,4.91],[1.29,5.68],[.41,7]]
].map(stations=>stations.flatMap(([r,z])=>r?[[r,z],[-r,z],[0,z]]:[[0,z]]))
export function outline(id:number,x:number,z:number,yaw:number,clear:(x:number,z:number,u:number,v:number)=>boolean){
 const c=Math.cos(yaw),s=Math.sin(yaw)
 for(const [u,v] of footprints[id])if(!clear(x+u*c+v*s,z+v*c-u*s,u,v))return false
 return true
}
// Include the turn of the bow, even when pivoting in place or crossing north.
export function sweep(id:number,p:T.Vector3,angle:number,x:number,z:number,yaw:number,
 clear:(x:number,z:number,u:number,v:number)=>boolean){
 const turn=Math.atan2(Math.sin(yaw-angle),Math.cos(yaw-angle))
 const travel=Math.hypot(x-p.x,z-p.z)+Math.abs(turn)*(id===0?9.5:8)
 const steps=Math.max(1,Math.ceil(travel/1.45))
 for(let i=1;i<=steps;i++){
  const f=i/steps
  if(!outline(id,p.x+(x-p.x)*f,p.z+(z-p.z)*f,angle+turn*f,clear))return false
 }
 return true
}
import {createOceanSpectrum} from '../vendor/wateryjs/src/offshore/spectrum.js'
import {createCoastalForcing} from '../vendor/wateryjs/src/offshore/forcing.js'

import {oceanField} from './tide-field.js'
const sea=createOceanSpectrum({n:32})
const forcing={spectrum:sea,direction:[.28,-.96],stationStep:12,maxModes:20}
export const breakers=createCoastalForcing(forcing)
let atlas:ReturnType<typeof oceanField>|undefined
export function amplitude(place:number,x:number,z:number){
 if(place===6)return 1
 if(place===2||!place&&Math.abs(z)>67000)return .65
 if(place)return 0
 const beach=z-shore(x)
 return T.MathUtils.lerp(.076*T.MathUtils.smoothstep(Math.abs(z-damZ),42,160),1+.16*Math.exp(-((beach-32)**2)/520),T.MathUtils.smoothstep(beach,-13,31))
}
export function homeSwell(x:number,z:number,t:number){
 return amplitude(0,x,z)*crest(x,z,t,0)
}
export function shorePhase(x:number,z:number,t:number){
 return (z-.87*shore(x))*.259+x*.017+1.63*t+1.12*Math.sin(.051*x+.011*z-.18*t)+.46*Math.sin(.097*x-.023*z+.29*t)
}
export function crest(x:number,z:number,t:number,place=0){
 const h=(atlas??=oceanField(sea)).height(x,z,t)
 if(place!==0||Math.abs(x)>9216)return h
 const beach=z-shore(x)
 if(beach>114||beach< -48)return h
 const phase=shorePhase(x,z,t)
 const band=(1-T.MathUtils.smoothstep(beach,44,114))*T.MathUtils.smoothstep(beach,-48,-6)
 return T.MathUtils.lerp(h,.59*Math.sin(phase)-.161*Math.cos(phase*2)+.28*h,band)
}
export function afloat(visual:T.Group,q:T.Vector3,yaw:number,id:number,place:number,t:number,dt:number,water:number,stow:boolean,wave?:(x:number,z:number)=>number,sample?:(x:number,z:number)=>number,tracked=false){
 if(stow){visual.position.y=visual.rotation.x=visual.rotation.z=0;return}
 const a=amplitude(place,q.x,q.z)*(1-T.MathUtils.smoothstep(water-q.y,.15,3.4))
 const s=Math.sin(yaw),c=Math.cos(yaw),l=id?5.7:7.2
 const at=(u:number,v:number)=>{
  const x=q.x+u*c+v*s,z=q.z+v*c-u*s
  if(sample){
   const top=sample(x,z)
   // The family server already moves the root with the centre sample.
   if(Math.abs(top-water)>4)return 0
   return (top-(tracked?q.y:water))*(1-T.MathUtils.smoothstep(water-q.y,.15,3.4))
  }
  return a*crest(x,z,t,place)+(wave?.(x,z)??0)
 }
 const bow=at(0,-l),aft=at(0,l),port=at(-3,0),starboard=at(3,0)
 const ease=(v:number,next:number)=>T.MathUtils.damp(v,next,7,dt)
 visual.position.y=ease(visual.position.y,(bow+aft+port+starboard)/4)
 visual.rotation.x=ease(visual.rotation.x,Math.atan2(bow-aft,2*l))
 visual.rotation.z=ease(visual.rotation.z,Math.atan2(starboard-port,6))
}

export function trail(scene:T.Scene,water:(x:number,z:number)=>number,bed:(x:number,z:number)=>number,flow?:(x:number,y:number,z:number)=>{u:number,v:number},surface?:(x:number,z:number)=>number){
 const samples=54
 const foam=new T.InstancedMesh(new T.SphereGeometry(1,7,4),
  new T.MeshBasicMaterial({color:0xbffff9,opacity:.64,transparent:true,depthWrite:false}),samples*8)
 foam.name='Trailing foam';foam.frustumCulled=false;foam.renderOrder=3;foam.count=0;scene.add(foam)
 const dot=new T.Object3D(),last=new T.Vector3()
 const list=Array.from({length:samples},()=>({x:0,y:0,z:0,yaw:0,t:-9,strength:0,sub:false,reverse:false}))
 let cursor=0,previous=-1,world=-1,age=0
 function clear(){for(const a of list)a.t=-9;foam.count=0;cursor=age=0}
 function step(place:number,id:number,p:T.Vector3,yaw:number,speed:number,t:number,dt:number,low:boolean){
  if(id!==previous||place!==world||last.distanceToSquared(p)>60*60){clear();previous=id;world=place;last.copy(p)}
  if(id<0||id>1)return
  age+=dt
  const power=clamp(Math.abs(speed)/28,0,1)
  if(power>.04&&age>.044&&last.distanceToSquared(p)>.12){
   Object.assign(list[cursor++%samples],{x:p.x,y:p.y,z:p.z,yaw,t,strength:power,sub:id===1&&p.y<water(p.x,p.z)-1,reverse:speed<0})
   last.copy(p);age=0
  }
  let n=0
  for(const a of list){
   const age=t-a.t
   if(age>=2.6||age<0)continue
   const drift=flow?.(a.x,a.y,a.z)
   if(drift){a.x+=drift.u*dt;a.z+=drift.v*dt}
   const r=(1-age/2.6)*(.2+.8*a.strength),s=Math.sin(a.yaw),c=Math.cos(a.yaw)
   for(let j=0;j<(low?2:4);j++)for(const k of [-1,1]){
    const v=(a.reverse?-1:1)*(j%2?(id?4.75:8.3):-5.3)+j*.36
    const u=k*((j%2?1.58:2.4)+age*(2.2+2.4*a.strength)+Math.sin(17*a.t+j*4)*.39)
    const x=a.x+u*c+v*s,z=a.z+v*c-u*s
    const y=a.sub?a.y+age*1.8:(surface?.(x,z)??water(x,z)+amplitude(place,x,z)*crest(x,z,t,place))+.1
    if(y<bed(x,z)||!place&&Math.abs(z+2750)<17&&Math.abs(x-riverX(-2750))>5&&Math.abs(x-riverX(-2750))<11)continue
    dot.position.set(x,y,z);dot.rotation.y=a.yaw+k*.34
    if(a.sub)dot.scale.setScalar(r*.21)
    else dot.scale.set(.54*r,.12*r,1.38*r)
    dot.updateMatrix();foam.setMatrixAt(n++,dot.matrix)
   }
  }
  foam.count=n;foam.visible=n>0;if(n)foam.instanceMatrix.needsUpdate=true
 }
 return {step,clear,foam}
}
