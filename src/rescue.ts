import * as T from 'three'
import type {State} from './expedition'
import type {createWorld} from './world'
import {track} from './terrain-data'
const V=T.Vector3
export function recovery(scene:T.Scene,w:ReturnType<typeof createWorld>,ship:T.Vector3,blocked:(p:T.Vector3)=>boolean,notify:(s:string)=>void){
 const beam=new T.Mesh(new T.CylinderGeometry(1.15,2.8,1,32,1,true),new T.MeshBasicMaterial({color:0x68ffcb,transparent:true,opacity:.32,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending}))
 beam.visible=false;scene.add(beam)
 const marker=new T.Mesh(new T.TorusGeometry(3,.16,6,36),new T.MeshBasicMaterial({color:0x73ffcb}))
 marker.rotation.x=Math.PI/2;marker.visible=false;scene.add(marker)
 function dry(p:T.Vector3){
  if(Math.abs(p.x)>9180||Math.abs(p.z)>8410||blocked(p)||track(p.x,p.z).d<14)return false
  for(let dx=-2;dx<=2;dx+=2)for(let dz=-2;dz<=2;dz+=2){
   const x=p.x+dx,z=p.z+dz,y=w.heightAt(x,z)
   if(w.water(x,z)>y-.03||Math.abs(y-p.y)>.65)return false
  }
  return true
 }
 function nearest(at:T.Vector3){
  for(let r=5;r<=4000;r+=Math.max(3,r*.09))for(let i=0;i<32;i++){
    const x=at.x+r*Math.sin(i*Math.PI/16),z=at.z+r*Math.cos(i*Math.PI/16)
    const p=new V(x,w.heightAt(x,z)+.07,z)
    if(dry(p))return p
  }
 }
 function step(s:State,dt:number,root?:T.Object3D){
  const job=s.rescue
  beam.visible=marker.visible=false
  if(!job||!root)return
  const at=root.position
  const shift=(p:T.Vector3,v:T.Vector3,speed:number)=>{const d=v.distanceTo(p);p.lerp(v,Math.min(1,dt*speed/Math.max(.001,d)));return d<.1}
  if(job.stage===0){
    const to=new V(at.x,Math.max(w.water(at.x,at.z),at.y)+14,at.z)
    if(Math.hypot(at.x-ship.x,at.z-ship.z)>3)to.y=Math.max(115,w.heightAt(ship.x,ship.z)+46)
    if(shift(ship,to,Math.max(98,to.distanceTo(ship)*1.8))&&to.y<100)job.stage=1
  }else if(job.stage===1){
    if(shift(at,ship.clone().add(new V(0,-5,0)),6)){
      if(!s.carrier.stowed){
       s.sea.atvs[job.slot]=0;s.carrier.slot=job.slot;s.carrier.stowed=true;s.rescue=null;notify('ATV secured • Y to board');return
      }
      job.stage=2
    }
  }else{
    let target=job.drop?new V().fromArray(job.drop):undefined
    if(!target||!dry(target)){
     target=nearest(at);job.stage=2
     if(!target){notify('Holding ATV • searching for dry ground');return}
     job.drop=target.toArray()
    }
    marker.visible=true;marker.position.copy(target);marker.position.y+=.4
    if(job.stage===2){
     const goal=target.clone();goal.y=Math.max(target.y+15,w.heightAt(ship.x,ship.z)+14)
     if(shift(ship,goal,34))job.stage=3
     at.copy(ship);at.y-=5
    }else if(shift(at,target,8)){
     s.rescue=null;notify('ATV on dry ground • Y to board');return
    }
  }
  beam.visible=job.stage>0;beam.scale.y=Math.max(0,ship.y-at.y)
  beam.position.lerpVectors(ship,at,.5)
 }
 return {step,nearest}
}
