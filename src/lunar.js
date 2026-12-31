import {radii} from './planet-scale.js'
import {asteroidHit,fields} from './asteroids.js'
import {clearance} from './orbital-flight.js'

// Open space uses metres measured along the belt-to-approach corridor.
// These are ship coordinates, independent of clocks, saved presets and cameras.
export const MOON=7, MOON_SEED=-7707, BELT=44000, CROSSING=118000, APPROACH=11000
const home=radii[0], moon=radii[MOON], top=2035
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
const ray=(yaw,pitch)=>({x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)})
const angles=d=>({yaw:Math.atan2(-d.x,-d.z),pitch:Math.asin(clamp(d.y,-1,1))})
// Dot the sub-Home point with local east, up and south. At the antipode
// prefer due north so a one-second lock always gives a deterministic course.
function bearing(at){
  const lat=at.z/moon,lon=at.x/moon
  const x=-Math.sin(lon),z=-Math.cos(lon)*Math.sin(lat),y=Math.cos(lon)*Math.cos(lat)
  return {x,y,z,yaw:Math.hypot(x,z)<1e-7?0:Math.atan2(-x,-z),angle:Math.acos(clamp(y,-1,1))}
}
const outward=ray(-.32,1.02)
/** @param {{leg:string,to:number,meters?:number}|null} [route] */
export function lunarAim(planet,at,yaw,pitch,route=null,target=planet===MOON?0:(route?.to??MOON)){
  if(planet!==0&&planet!==MOON)return null
  let distance,direction,hidden=false,marker
  if(route?.leg==='cross'){
    const going=target===MOON
    distance=going?CROSSING-route.meters+APPROACH:BELT+route.meters
    const t=clamp(route.meters/10000,0,1)
    direction=going?outward:ray(Math.PI-.32,-1.55+.53*t*t*(3-2*t))
  }else if(planet===MOON){
    if(target!==0)return null
    const b=bearing(at),d=home+BELT+CROSSING+APPROACH+moon,r=moon+at.y
    const len=Math.hypot(b.x*d,b.y*d-r,b.z*d)
    direction={x:b.x*d/len,y:(b.y*d-r)/len,z:b.z*d/len}
    distance=len-home
    hidden=direction.y < -Math.sqrt(Math.max(0,1-(moon/Math.max(moon,r))**2))
    if(hidden)marker=ray(b.yaw,.24)
  }else{
    direction=outward
    distance=APPROACH+CROSSING+Math.max(0,BELT-at.y)
  }
  const R=target===MOON?moon:home,radius=Math.asin(R/(distance+R))
  const view=ray(yaw,pitch),d=marker??direction
  const dot=d.x*view.x+d.y*view.y+d.z*view.z
  return {direction,marker,hidden,distance,radius,to:target,on:dot>=Math.cos(hidden?.065:radius),
    centered:dot>=Math.cos(Math.min(.081,radius)),...angles(d)}
}
export function lunarSight(planet,at,aim,height,state){
  if(!aim)return false
  const d=aim.marker??aim.direction
  const point=t=>({x:at.x+t*d.x,y:at.y+t*d.y,z:at.z+t*d.z})
  if(at.y<3000){
    for(let t=3;t<3600;t=t*1.22+2){
      const p=point(t)
      if(p.y+t*t/(2*(planet===MOON?moon:home))<height(planet,p.x,p.z))return false
    }
  }
  return planet!==0||at.y>BELT||!asteroidHit(planet,at,point(Math.min(52000,aim.distance)),0,state)
}
/** @typedef {{leg:string,to:number,paused:boolean,meters:number,speed:number,x:number,z:number,beacon?:string}} Flight */
/** @param {Flight|null} [route] @param {{id:string}} [selected] @returns {Flight} */
export function beginLunar(planet,at,to,route=null,selected=undefined){
  const cross=planet===0&&at.y>=BELT
  const flight=route?.leg==='cross'?{...route,to,speed:0,paused:false}:
    {leg:cross?'cross':'climb',to,meters:planet===MOON?CROSSING:clamp(at.y-BELT,0,CROSSING),
      x:planet===0?at.x:0,z:planet===0?at.z:0,speed:0,paused:false}
  // Pausing retains the original lock, even if a pilot later changes the
  // menu selection. Reversing toward Home releases it.
  const beacon=route?.to===to?route.beacon:selected?.id
  if(to===MOON&&beacon)flight.beacon=beacon
  else delete flight.beacon
  return flight
}
export function validLunar(r){
  return !!r&&[0,MOON].includes(r.to)&&['climb','arc','cross','approach'].includes(r.leg)&&
    (r.beacon===undefined||r.to===MOON&&typeof r.beacon==='string'&&r.beacon.length>0&&r.beacon.length<=128)&&
    (r.leg!=='arc'||r.to===0||!!r.beacon)&&(r.leg!=='approach'||r.to===MOON)&&
    [r.x,r.z,r.meters,r.speed].every(Number.isFinite)&&Math.abs(r.x)<=260000&&Math.abs(r.z)<=260000&&
    r.meters>=0&&r.meters<=CROSSING&&r.speed>=0&&r.speed<=top&&typeof r.paused==='boolean'
}
// Rotate the normal along the shortest great circle, including from the exact
// antipode. The next step uses the new tangent, avoiding a date-line reversal.
function along(at,b,step){
  const lat=at.z/moon,lon=at.x/moon,a=step/(moon+at.y),e=-Math.sin(b.yaw),s=-Math.cos(b.yaw)
  const c=Math.cos(lat),l=Math.sin(lat),u=Math.sin(a),v=Math.cos(a)
  return {x:moon*wrap(lon+Math.atan2(e*u,c*v-l*s*u)),z:moon*Math.asin(clamp(l*v+c*s*u,-1,1))}
}
// The target is resolved from local or authoritative industry state on each
// tick. Never use a client's coordinates or a saved approach point.
function siteBearing(at,site){
  const a=at.z/moon,b=site.z/moon,d=(site.x-at.x)/moon
  const x=Math.cos(b)*Math.sin(d),z=Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(d)
  const y=Math.sin(a)*Math.sin(b)+Math.cos(a)*Math.cos(b)*Math.cos(d)
  const horizontal=Math.hypot(x,z)
  return {angle:Math.atan2(horizontal,y),yaw:horizontal<1e-10?0:Math.atan2(-x,-z)}
}
/** @param {{id:string,x:number,z:number}} [site] */
export function lunarStep(r,planet,at,dt,height,blocked,site=undefined){
  let {x,y,z}=at,done=false,stop=false
  let {yaw,pitch}=lunarAim(planet,at,0,0,r)??{yaw:0,pitch:0}
  if(r.paused)return {x,y,z,planet,yaw,pitch,boost:0,blocked:false,done:false}
  const diverted=!!r.beacon&&site?.id!==r.beacon
  if(diverted){
    if(planet===MOON){
      r.speed=0
      return {x,y,z,planet,yaw:at.yaw??yaw,pitch,boost:0,blocked:true,diverted,done:true}
    }
    delete r.beacon
  }
  const speed=Math.min(top,r.speed+dt*820)
  r.speed=speed
  if(r.leg==='climb'){
    const outbound=r.to===MOON,limit=outbound?BELT:APPROACH
    const gap=outbound?clearance(at,fields(0)):Infinity
    const lane=clamp((gap-300)/2300,0,1)
    const deck=outbound?clamp((Math.abs(y-18000)-80)/1350,0,1):1
    r.speed=Math.min(speed,105+1930*Math.min(lane*lane*(3-2*lane),deck))
    const step=Math.min(Math.max(0,limit-y),dt*r.speed)
    y+=step
    if(outbound){
      x+=step*outward.x/outward.y
      z+=step*outward.z/outward.y
      r.x=x;r.z=z
    }
    if(y>=limit){
      if(!outbound&&bearing(at).angle>.95)r.leg='arc'
      else r.leg='cross'
    }
  }else if(r.leg==='arc'&&r.to===MOON){
    // Cross at orbital altitude, even for a site just beyond a pole or on
    // the opposite longitude. Use the site's own chart for the final descent.
    const b=siteBearing(at,site),d=b.angle*(moon+y)
    r.speed=Math.min(speed,Math.sqrt(2*740*d)+30)
    // Start and finish looking down the descent column. Nearby beacons
    // only need a slight tilt instead of an immediate in-place yaw turn.
    const edge=Math.min(d,bearing(at).angle*(moon+y))
    const t=clamp(edge/2800,0,1),turn=t*t*(3-2*t)
    yaw=b.yaw*turn;pitch=-1.55+.91*turn
    if(d<=r.speed*dt){
      x=site.x;z=site.z;r.leg='approach'
    }else{
      const pos=along(at,b,r.speed*dt)
      x=pos.x;z=pos.z
    }
  }else if(r.leg==='arc'){
    const b=bearing(at)
    yaw=b.yaw;pitch=.09
    const d=Math.max(0,b.angle-.94)*(moon+y)
    const pos=along(at,b,Math.min(speed*dt,d))
    x=pos.x;z=pos.z
    if(d<=speed*dt)r.leg='cross'
  }else if(r.leg==='cross'){
    const out=r.to===MOON,left=out?CROSSING-r.meters:r.meters
    r.speed=Math.min(speed,Math.sqrt(2*740*left)+120)
    r.meters=clamp(r.meters+Math.min(left,r.speed*dt)*(out?1:-1),0,CROSSING)
    planet=0;x=r.x;z=r.z;y=BELT+r.meters
    if(out&&r.meters===CROSSING){
      planet=MOON;x=z=0;y=APPROACH;r.leg=r.beacon?'arc':'approach'
      yaw=0;pitch=-1.55
    }else if(!out&&r.meters===0)done=true
  }else{
    const goal=height(MOON,x,z)+1500
    const gap=Math.max(0,y-goal)
    r.speed=Math.min(speed,1450,Math.sqrt(2*210*gap)+4)
    y=Math.max(goal,y-r.speed*dt)
    yaw=0;pitch=-.61-.94*clamp((y-goal)/(APPROACH-goal),0,1)
    done=y<=goal
  }
  if(r.leg==='cross'&&planet===MOON){
    planet=0;x=r.x;z=r.z;y=BELT+CROSSING
    yaw=Math.PI-.32;pitch=-1.02
  }
  if(planet===0&&y===BELT&&r.to===MOON)r.meters=0
  if(Math.abs(y-at.y)<1000&&blocked?.(planet,at,{x,y,z},yaw)){
    stop=true;done=true;x=at.x;y=at.y;z=at.z
  }
  if(done)r.speed=0
  return {x,y,z,planet,yaw,pitch,boost:r.speed/top,done,diverted,blocked:stop}
}
