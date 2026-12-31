import {vehicleBurner as burner} from './vehicle-light'
import {completeAssembly} from './vehicle-assembly'
import * as T from 'three'
import {Au,Ti,carbon,joint,nickel,ice,windowBlue,panel,part,batchAssembly,layer,ring,sides} from './forge'
import type {createFortress} from './fortress'
import type {createWorld} from './world'
import {track} from './terrain-data'
import {FLOOR,CX,CZ} from './orbital'
import {falloff} from './plasma'
import {label} from './mothership'

type World=ReturnType<typeof createWorld>
export type Fort=ReturnType<typeof createFortress>
export const station=(f:Fort)=>f.toWorld(41,f.deck,-29)
export const status=['Clear land','Open water','Uneven ground','Blocked']
const colours=[0x57ff9f,0x52bdff,0xffbd3b,0xff544d]
// Use the same contact envelope for the approach outline, assist search and touchdown.
export function landingSite(w:World,x:number,z:number,yaw:number,home:boolean,obstructed:(x:number,y:number,z:number)=>boolean,altitude?:number){
 let low=Infinity,high=-Infinity,surface=-Infinity,wet=0,n=0,busy=false
 const c=Math.cos(yaw),s=Math.sin(yaw)
 for(const a of [-49,-38,-21,-3,19,35,44])for(const b of [-36,-18,0,19,38,55,73,89]){
  if(b>55&&(a!==-21||altitude!==undefined))continue
  const u=x+a*c+b*s,v=z-a*s+b*c
  const bed=altitude===undefined?w.heightAt(u,v):w.caves.floor(u,v,altitude)
  const water=altitude===undefined?w.water(u,v):w.caves.level(u,altitude,v)
  surface=Math.max(surface,water)
  busy||=home&&(u>-96&&u<52&&v>-69&&v<79||track(u,v).d<9)||obstructed(u,Math.max(bed,water),v)
  if(b>55){if(bed>high+4||bed<low-16&&water<bed)busy=true;continue}
  high=Math.max(high,bed);low=Math.min(low,bed);n++
  if(water-bed>2.1)wet++
 }
 const water=wet>=n*.8&&surface>high+1.6
 const y=water?surface-1.35:high*.7+low*.3
 busy||=w.prospect.blocksHull('Fortress',x,y,z,yaw)
 const kind=busy?3:water?1:high-low>10||wet>n*.45?2:0
 return {kind,y,top:Math.max(surface,high)}
}

export function liftHardware(scene:T.Scene,fort:Fort){
 return completeAssembly(liftAssembly(scene,fort))
}
export function* liftAssembly(scene:T.Scene,fort:Fort){
 const room=layer(fort.root,'Flight room • starboard')
 room.position.copy(fort.root.worldToLocal(station(fort)))
 // Open aft and inboard. The outboard glazing frames the launch.
 panel(room,carbon,0,4.4,0,8.7,.46,8.6,.22)
 panel(room,Au,0,4.13,0,8.65,.13,8.58)
 for(const side of sides){
  panel(room,Ti,3.82*side,2.1,-3.52,.46,4.4,.51,.16)
  panel(room,Ti,3.82,2.1,3.62*side,.47,4.4,.56,.16)
 }
 panel(room,windowBlue,3.84,2.3,0,.1,3.15,7)
 panel(room,windowBlue,0,2.3,-3.69,7.3,3.2,.14)
 panel(room,nickel,0,.53,-2.8,6.8,1,1.5)
 for(let j=-1;j<=1;j++){
  panel(room,joint,2.2*j,1.24,-2.5,2.1,.15,1.45).rotation.x=.45
  for(let i=0;i<5;i++)part(room,i===2?Au:ice,new T.BoxGeometry(),j*2.2-.68+.32*i,1.4,-2.53,.18,.075,.67,true).rotation.x=.45
 }
 part(room,ice,new T.BoxGeometry(),0,4,4.28,7,.21,.14,true)
 ring(room,ice,.1,2.68,-3.34,.81,1,true)
 const signs=layer(room)
 label(signs,'FLIGHT   /   01',0,3.61,4.28,7)
 label(signs,'FLIGHT   /   01',0,3.6,-4.3,7,true)
 // The passage between the workshop and the tower is three metres wide.
 // Trace it in the unscaled chassis frame, starting at the top of the rear ramp.
 const aisle=16.07*fort.scaleX-room.position.x,step=new T.BoxGeometry()
 const line=(x:number,z:number,dx:number,dz:number)=>{
  const n=Math.ceil(Math.hypot(dx,dz)/3.4)
  for(let j=0;j<n;j++){
   const u=(j+.5)/n
   part(room,ice,step,x+u*dx,.074,z+u*dz,.19,.07,1.86,true).rotation.y=Math.atan2(dx,dz)
  }
 }
 line(-25*fort.scaleX-room.position.x,47,41.07*fort.scaleX,0)
 line(aisle,47,0,-47)
 line(aisle,0,-aisle-1,0)
 yield* batchAssembly(room)
 yield
 const ports:Array<ReturnType<typeof burner>>=[]
 const engines=layer(fort.root,'Retractable fusion bells')
 const jets=layer(fort.root,'Booster exhaust')
 for(const k of sides)for(const z of [-22,12,43]){
  const x=k*32-3
  const geo=new T.LatheGeometry([[8,0],[8.8,.6],[6.7,4],[5.1,7.1],[5.4,9],[4,9],[4,5.8],[7.5,.1],[8,0]].map(([r,y])=>new T.Vector2(r,y)),40)
  part(engines,nickel,geo,x,0,z)
  for(const [r,y] of [[8.4,.8],[7.45,2.9],[5,7]])ring(engines,Au,x,y,z,r).rotation.x=Math.PI/2
  part(engines,joint,new T.CylinderGeometry(5,5,.6,32),x,4,z)
  ports.push(burner(jets,x,0,z))
  yield
 }
 yield* batchAssembly(engines)
 const wash=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:falloff(true),color:0xdee5ea,transparent:true,opacity:.68,depthWrite:false,side:T.DoubleSide}),144)
 wash.frustumCulled=false;scene.add(wash)
 const mark=layer(scene,'Landing support')
 const hologram=new T.MeshBasicMaterial({transparent:true,opacity:.74,depthWrite:false,side:T.DoubleSide})
 for(const k of sides){
  for(const [x,z,w,d] of [[-3+47*k,10,2,92],[-3,10+46*k,95,2],[-21+5*k,72,1,34]]){
   const edge=new T.Mesh(new T.BoxGeometry(w,.55,d),hologram);edge.position.set(x,0,z);mark.add(edge)
  }
 }
 const obj=new T.Object3D(),eye=new T.Vector3()
 let life=0
 return (camera:T.PerspectiveCamera,dt:number,time:number,power:number,visible:boolean,water:boolean,surface:number,landing?:ReturnType<typeof landingSite>,accent='methane')=>{
  const p=fort.root.position
  life=T.MathUtils.damp(life,power,5,dt)
  // Fully retracted bells sit behind the armoured underside.
  engines.visible=life>.015
  engines.position.y=1.9-life*8.1
  jets.position.y=engines.position.y
  jets.visible=life>.04
  if(jets.visible)ports.forEach((fire,i)=>fire(p.y>1700?'vacuum':'methalox',time+i,7,life*36,accent))
  mark.visible=!!landing&&visible
  if(landing){
   mark.position.set(p.x,landing.top+1.6,p.z);mark.rotation.y=fort.root.rotation.y;hologram.color.setHex(colours[landing.kind])
  }
  const wake=!jets.visible&&water&&Math.abs(fort.speed())>.7
  wash.visible=visible&&(wake||jets.visible&&p.y-surface<160)
  if(!wash.visible)return
  wash.material.color.setHex(water?0xb7f0ff:0xd1bda4)
  wash.position.copy(p);wash.rotation.y=fort.root.rotation.y
  eye.copy(camera.position).sub(p).applyQuaternion(wash.quaternion.clone().invert())
  const face=wash.quaternion.clone().invert().multiply(camera.quaternion)
  for(let i=0;i<144;i++){
   const u=(time*(wake?.51:.74)+i*.61803)%1,a=i*2.4,r=16+u*62
   const x=(i%2?1:-1)*36
   obj.position.set(x+(wake?Math.sign(x)*u*18:r*Math.cos(a)),
    surface-p.y+(wake?.8+Math.sin(u*5.5)*1.8:u*12),
    wake?54+u*65:((i%3)-1)*31+10+r*Math.sin(a))
   // Wide downwash billboards can envelop the pod windows in a low
   // hover. Keep the dust near the ground as the observer approaches.
   const scale=(wake?19:48)*Math.sin(u*Math.PI)*
     (wake?1:T.MathUtils.smoothstep(eye.distanceTo(obj.position),24,92))
   obj.quaternion.copy(face);obj.rotateZ(wake?.12*Math.sin(i):a+u*2.3)
   obj.scale.set(scale,wake?.38*scale:.91*scale,1);obj.updateMatrix();wash.setMatrixAt(i,obj.matrix)
  }
  wash.instanceMatrix.needsUpdate=true
 }
}

// Conservative clearance at the sloping hull and through the moving door.
export function hullContact(v:T.Vector3,large:boolean,open:number){
 const z=v.z-CZ,y=v.y-FLOOR
 const r=large?68:17,h=large?65:8
 const x=Math.abs(v.x-CX)
 if(y+h< -78||y>285||z>458+r||z< -1590-r||x>642+r)return false
 if(z<65){
   if(x>425+r)return z> -1160-r&&z<380+r&&y<123&&y+h> -65
   return y<245
 }
 if(x>450+r)return z<412+r&&y<121&&y+h> -65
 const offset=v.x-CX,lane=Math.round(offset/300),u=Math.abs(offset-lane*300)
 if(large&&lane<0||y<0||y+h>127||z<72+r||u>146-r)return true
 if(z>427-r&&u+r>open*100)return true
 if(lane===0&&!large&&offset+r>90&&y+h>65&&z>200)return true
 return false
}
