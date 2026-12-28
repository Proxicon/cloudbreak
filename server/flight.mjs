// All quantities in seconds and metres, on the family world's fixed clock.
const dt=1/20
import {transit} from '../src/orbital-flight.js'
import {thrust} from '../src/drive.js'

export function flightMotion(v,drive,cruise,deck,excavating=false){
  let climb=thrust(v,drive,cruise,excavating)
  let speed=v.velocity
  if(cruise&&!drive.lift&&v.y>1000){
    const travel=transit(v.planet,v,dt,speed,v.pitch,v.orbit,deck,drive.boost,drive.move<0)
    speed=travel.speed
    v.orbit=travel.amount
    climb=dt*speed*Math.sin(v.pitch)
  }else v.orbit=0
  return {climb,forward:speed*Math.cos(v.pitch)}
}

// Brake at a height determined by closing speed. Lift cancels the landing.
// A step or ordinary jump must never start the automatic pack.
export function flare(p,q,drive,floor,water,vertical=drive.lift*(drive.boost?43:20)){
  const wet=water>floor+1.1,base=wet?water:floor,h=p.y-base
  const speed=p.jet?-vertical:-(p.vy||0)
  if(vertical>0&&p.flare){p.jet=true;p.flare=0;p.vy=0;return false}
  if(!p.flare){
    if(speed<9||h>1.5+speed*speed/150)return false
    p.flare=1
  }
  p.jet=true
  if(p.flare===1){
    p.vy=-Math.min(Math.max(3,speed,-(p.vy||0)),Math.sqrt(150*Math.max(0,h-.85)))
    q.y=Math.max(base+Math.min(h,.85),p.y+dt*p.vy)
    if(q.y<=base+.88){p.flare=2;p.vy=0}
  }else if(p.flare<9){
    p.flare++
    q.y=Math.max(base,p.y)
  }else{
    p.vy=Math.max(-4,(p.vy||0)-dt*12)
    q.y=p.y+dt*p.vy
  }
  if(q.y<=base+.01){
    q.y=wet?base-.85:base
    p.flare=0;p.jet=false;p.swim=wet;p.vy=0
  }
  return true
}
