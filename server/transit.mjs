import {hangar,local,relative} from './operations.mjs'
import {stops,bayFloor} from '../src/transit.ts'

export function behind(g,p,ship){
  if(p.seat||!ship||ship.planet!==p.planet||ship.task||ship.air||ship.lock||ship.driver||
    ship.owner!==p.id||Math.abs(p.y-ship.y)>2.5)return
  const {x,z}=local(ship,p)
  if(Math.abs(x)>3||z<0||z>9.8)return
  return Object.values(g.s.fleet).find(v=>v.kind==='ATV'&&v.carrier===ship.id)
}

export function rampHeight(g,q,ships){
  let h=-Infinity
  for(const v of ships??Object.values(g.s.fleet)){
    if(v.kind!=='Kestrel'||v.task||v.air||v.planet!==q.planet||Math.abs(q.y-v.y)>4)continue
    const {x,z}=local(v,q)
    h=Math.max(h,v.y+bayFloor(x,z))
  }
  return h
}

export function rollOut(g,p,atv){
  const ship=g.s.fleet[atv.carrier]
  if(behind(g,p,ship)!==atv||atv.driver||atv.task||atv.lock||g.occupants(atv).length||atv.claimAt>g.s.tick||ship.claimAt>g.s.tick&&ship.last!==p.id)throw Error('Use the open rear ramp of your parked ship')
  if(g.bayBlocked(ship,atv))throw Error('Clear the rear ramp')
  atv.carrier=null
  Object.assign(atv,relative(ship,0,.78,2),{yaw:ship.yaw+Math.PI})
  g.take(p,atv);p.seat=atv.id;p.vy=0;p.jet=p.swim=false
  g.carry(atv)
}

export function canRide(ark,p){
  return !p.seat&&!p.transit&&!p.jet&&hangar(ark,p)&&Math.abs(p.y-ark.y-20)<1.5
}
export function ride(g,p,index){
  const a=g.s.fleet.meridian
  if(!canRide(a,p)||!Number.isInteger(index)||!stops[index])throw Error('Choose a hangar stop on the main floor')
  const from=local(a,p),to=stops[index],points=[from]
  if(Math.hypot(to.x-from.x,to.z-from.z)<4)throw Error('Already here')
  // The route avoids the dividers between the bays. Approach the lift from
  // the south, and pass docked fortresses through the inner service lane.
  const lane=x=>Math.round(x/300)*300
  const inner=x=>lane(x)*.72
  if(lane(from.x)!==lane(to.x)){
    if(lane(from.x))points.push({x:inner(from.x),z:from.z})
    points.push({x:inner(from.x),z:320},{x:inner(to.x),z:320})
    if(lane(to.x))points.push({x:inner(to.x),z:to.z})
  }
  points.push(to)
  let length=0
  const path=points.map(({x,z},i)=>{
    if(i)length+=Math.hypot(x-points[i-1].x,z-points[i-1].z)
    return {x,z,d:length}
  }).filter((q,i,arr)=>!i||q.d>arr[i-1].d)
  p.transit={index,path,start:g.s.tick,duration:Math.ceil(20*(1.2+length/90)),length}
  p.vy=0
}

export function shuttleStep(g,p){
  const {start,duration,path,length}=p.transit,ark=g.s.fleet.meridian
  const t=Math.min(1,(g.s.tick-start)/duration),d=Math.min(1,t*t*(3-2*t))*length
  const j=Math.max(1,path.findIndex(q=>q.d>=d)),a=path[j-1],b=path[j]
  const f=(d-a.d)/(b.d-a.d)
  const q=relative(ark,a.x+(b.x-a.x)*f,20+.48*Math.min(1,8*t,8*(1-t)),a.z+(b.z-a.z)*f)
  Object.assign(p,q,{yaw:ark.yaw+Math.atan2(a.x-b.x,a.z-b.z)})
  if(t>=1)delete p.transit
}
