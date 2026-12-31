import {Quaternion,Vector3} from 'three'
import {distance,findRock,nearby,present,slot} from './asteroids.js'
import {rockContact,rockSweep,surfaceRotation} from './asteroid-contact.js'
import {giantHeights} from './giant-rock.js'

const offset=(p,n,d)=>({x:p.x+n.x*d,y:p.y+n.y*d,z:p.z+n.z*d})
const dot=(a,b,n)=>(b.x-a.x)*n.x+(b.y-a.y)*n.y+(b.z-a.z)*n.z
const free=(p,jet=true,vy=0)=>({x:p.x,y:p.y,z:p.z,jet,vy,bootSurface:undefined})

// Leave room for the helmet when the suit returns to world-up under a rock.
export function releaseBoot(from,surface){
  return free(offset(from,surface,.8+Math.max(0,-surface.y)*1.9))
}

// The cave, natural clearings and gentle path around the entrance use
// ordinary gravity and jumps. Measure the path's actual grade so the
// steep shoulders beyond it can still take a magnetic step.
function deck(b,p){
  if(b.size!=='giant'||p.y<=b.y)return false
  const u=(p.x-b.x)/b.r,v=(p.z-b.z)/b.r
  if(u>=slot.back&&u<=slot.entry&&Math.abs(v)<=slot.half)return true
  const h=giantHeights(b,u,v)[1]
  if(!Number.isFinite(h))return false
  if(Math.abs(h-slot.top)<=1e-6)return true
  if(u<-.58||u>slot.entry+.06||Math.abs(v)>.24)return false
  const delta=.8/b.r
  for(const d of [-delta,delta]){
    if(!(Math.abs(giantHeights(b,u+d,v)[1]-h)<=delta*.6&&
         Math.abs(giantHeights(b,u,v+d)[1]-h)<=delta*.6))return false
  }
  return true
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
  function support(at){
    const hit=rockSweep(b,offset(at,surface,.62),offset(at,surface,-1.05),state)
    if(hit&&new Vector3().copy(hit.normal).dot(surface)>=0)return hit
  }
  let next=support(q)
  if(!next&&!cut){
    next=rockContact(b,q,state)
    if(next&&distance(next,q)>2)next=undefined
  }
  // A cut can remove the floor during a step. A missed foot probe also
  // occurs when the destination is inside a solid side wall. Sweep the
  // body before releasing the boots, then fall from the last clear point
  // if the original floor has gone too.
  if(cut&&(move||strafe)){
    for(const height of [.26,1.7]){
      const start=offset(p,surface,height),end=offset(next??q,next?.normal??surface,height)
      const wall=rockSweep(b,start,end,state)
      if(wall&&dot(start,end,wall.normal)<0){
        const floor=support(p)
        return floor?stand(b,floor,floor.normal,drive,surface):free(p,surface.y<.6,surface.y<.6?0:-1)
      }
    }
  }
  if(!next)return free(q,surface.y<.6,surface.y<.6?0:-1)
  if(!cut&&next.normal.y>.78&&deck(b,next))return free(next,false)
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
    const walking=!cut&&deck(b,from)
    if(walking&&deck(b,to))continue
    exterior=true
    for(const h of [0,.9,1.75]){
      const a={x:from.x,y:from.y+h,z:from.z},c={x:to.x,y:to.y+h,z:to.z}
      const hit=rockSweep(b,a,c,state)
      if(!hit||dot(a,c,hit.normal)>=0||hit.t>=(contact?.t??Infinity))continue
      host=b
      contact=hit
    }
    // Stepping downhill off a clearing can miss the shell entirely.
    // Probe just below the next foot, never radially through the cave.
    if(!contact&&walking&&!drive.jet&&to.y<=from.y&&from.y-to.y<.1){
      const rim=rockSweep(b,{...to,y:from.y+.62},{...to,y:from.y-1.05},state)
      if(rim&&rim.normal.y>0)return stand(b,rim,rim.normal,drive)
    }
  }
  if(contact)return stand(host,contact,contact.normal,drive)
  if(exterior)return free(to,!!drive.jet,drive.jet?0:drive.vy??(to.y-from.y)/Math.max(.001,dt))
}
