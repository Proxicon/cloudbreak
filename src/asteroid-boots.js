import {Quaternion,Vector3} from 'three'
import {distance,findRock,nearby,present,slot} from './asteroids.js'
import {rockContact,rockSweep,surfaceRotation} from './asteroid-contact.js'

const offset=(p,n,d)=>({x:p.x+n.x*d,y:p.y+n.y*d,z:p.z+n.z*d})
const dot=(a,b,n)=>(b.x-a.x)*n.x+(b.y-a.y)*n.y+(b.z-a.z)*n.z
const free=(p,jet=true,vy=0)=>({x:p.x,y:p.y,z:p.z,jet,vy,bootSurface:undefined})

// Leave room for the helmet when the suit returns to world-up under a rock.
export function releaseBoot(from,surface){
  return free(offset(from,surface,.8+Math.max(0,-surface.y)*1.9))
}

// The level shelf and its ramp already have supporting floors, a ceiling,
// ship boarding and ordinary jumps. Use magnetic boots on the exterior.
function deck(b,p){
  return b.size==='giant'&&p.y>b.y&&Math.hypot(p.x-b.x,p.z-b.z)<.699*b.r
}
function stand(b,p,n,drive,previous){
  const bootSurface={id:b.id,x:n.x,y:n.y,z:n.z}
  // Parallel transport the suit's forward axis between triangles. A fresh
  // world-up rotation every step would reverse W at the underside pole.
  if(previous){
    const turn=new Quaternion().setFromUnitVectors(new Vector3().copy(previous),n)
    const tangent=surfaceRotation(n).invert().multiply(turn).multiply(surfaceRotation(previous))
    bootSurface.spin=2*Math.atan2(tangent.y,tangent.w)
  }else if(n.spin)bootSurface.spin=n.spin
  if(drive.lift>0)bootSurface.up=true
  if(b.progress<1)bootSurface.centre={x:b.x,y:b.y,z:b.z}
  return {x:p.x,y:p.y,z:p.z,bootSurface,jet:false,vy:0}
}

function walk(planet,state,from,surface,drive,dt){
  const b=findRock(planet,surface.id,state)
  if(!b||!present(b,state)||drive.jet||drive.lift>0&&!surface.up)return releaseBoot(from,surface)
  const origin=surface.centre
  const p=origin?{x:from.x+b.x-origin.x,y:from.y+b.y-origin.y,z:from.z+b.z-origin.z}:from
  const cut=state?.sites?.[b.id]?.cuts?.length
  const {yaw=0,move=0,strafe=0}=drive
  if(!cut&&!move&&!strafe)return stand(b,p,surface,drive)
  const c=Math.cos(yaw),s=Math.sin(yaw)
  const rate=dt*(drive.boost?8.25:5)/Math.max(1,Math.hypot(move,strafe))
  const delta=new Vector3(c*strafe-s*move,0,-s*strafe-c*move).applyQuaternion(surfaceRotation(surface))
  const q=offset(p,delta,rate)
  // A short foot probe preserves the actual stance through small changes
  // of slope, including the tunnel floor. Never use a radial snap to the
  // outer shell when a pilot has just drilled out the floor beneath them.
  let next=rockSweep(b,offset(q,surface,.62),offset(q,surface,-1.05),state)
  if(next&&new Vector3().copy(next.normal).dot(surface)<0)next=undefined
  if(!next&&!cut){
    next=rockContact(b,q,state)
    if(next&&distance(next,q)>2)next=undefined
  }
  if(!next)return free(q,surface.y<.6,surface.y<.6?0:-1)
  if(!cut&&deck(b,next)&&next.normal.y>.99)return free({...next,y:b.y+b.r*slot.top},false)
  // Stop the pilot's torso at a wall even when the floor continues.
  if(cut&&(move||strafe)){
    for(const height of [.26,1.7]){
      const start=offset(p,surface,height),end=offset(next,next.normal,height)
      const wall=rockSweep(b,start,end,state)
      if(wall&&dot(start,end,wall.normal)<0)return stand(b,p,surface,drive)
    }
  }
  return stand(b,next,next.normal,drive,surface)
}

// Both simulations supply the raw, unclamped flight step. Undefined leaves
// the ordinary deck, cavern or open-sky solver in charge. Near an irregular
// mesh even a miss matters: the coarser hull ellipsoid may cover empty air.
export function bootStep(planet,state,from,to,surface,drive,dt){
  if(surface)return walk(planet,state,from,surface,drive,dt)
  const span=distance(from,to)
  if(span>512)return // chart seam
  let host,contact,exterior=false
  for(const b of nearby(planet,from,span+3,state)){
    const cut=state?.sites?.[b.id]?.cuts?.length
    if(!cut&&deck(b,from)&&deck(b,to))continue
    exterior=true
    for(const h of [0,.9,1.75]){
      const a={x:from.x,y:from.y+h,z:from.z},c={x:to.x,y:to.y+h,z:to.z}
      const hit=rockSweep(b,a,c,state)
      if(!hit||dot(a,c,hit.normal)>=0||hit.t>=(contact?.t??Infinity))continue
      host=b
      contact=hit
    }
    // Walking off the flat deck onto the rim starts in tangential motion,
    // so a sweep alone may never cross the shell.
    if(!contact&&!cut&&deck(b,from)&&!deck(b,to)&&!drive.jet&&Math.abs(from.y-b.y-b.r*slot.top)<.1){
      const rim=rockContact(b,to,state)
      if(rim&&distance(to,rim)<2)return stand(b,rim,rim.normal,drive)
    }
  }
  if(contact)return stand(host,contact,contact.normal,drive)
  if(exterior)return free(to,!!drive.jet,drive.jet?0:drive.vy??(to.y-from.y)/Math.max(.001,dt))
}
