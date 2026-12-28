// Wheel integration is independent of Three, the camera and the network clock.
// Metres, seconds, radians. A level vehicle's origin is on the road, +Z is the
// nose, +X is the driver's left. Rates and positions are always in world units.
import type {Prospect,RoadTree} from './prospect'

export type RoadKind = 'ATV' | 'Kudu' | 'Springbok' | 'Pangolin'
export type RoadProfile = {
  mass:number, halfWidth:number, halfLength:number, height:number,
  radius:number, track:number, axles:number[], seats:number, speed:number,
  acceleration:number, brake:number, steer:number, grip:number, travel:number,
  frequency:number, damping:number, bar:number, centre:number
}
export const profiles:Record<RoadKind,RoadProfile> = {
  ATV:{mass:460,halfWidth:1.38,halfLength:1.76,height:2.1,radius:.62,track:1.17,
    axles:[-1.12,1.12],seats:2,speed:24,acceleration:10.5,brake:13,steer:.59,grip:1.16,
    travel:.28,frequency:2.05,damping:.71,bar:3100,centre:.87},
  Kudu:{mass:2240,halfWidth:1.62,halfLength:2.90,height:2.75,radius:.73,track:1.35,
    axles:[-1.85,1.85],seats:4,speed:22,acceleration:7.6,brake:11,steer:.56,grip:1.32,
    travel:.39,frequency:1.67,damping:.8,bar:12000,centre:1.06},
  Springbok:{mass:1120,halfWidth:1.95,halfLength:2.80,height:2.55,radius:.86,track:1.60,
    axles:[-1.83,1.83],seats:2,speed:36,acceleration:13,brake:15,steer:.63,grip:1.12,
    travel:.61,frequency:1.38,damping:.68,bar:4600,centre:.88},
  Pangolin:{mass:2950,halfWidth:1.72,halfLength:3.18,height:2.60,radius:.76,track:1.41,
    axles:[-2.24,0,2.24],seats:2,speed:16,acceleration:6.8,brake:12,steer:.69,grip:1.53,
    travel:.48,frequency:1.5,damping:.86,bar:6100,centre:.81}
}
export function isRoad(kind:string):kind is RoadKind {
  return Object.hasOwn(profiles,kind)
}

export type RoadSurface = {
  floor:number, water?:number, grip?:number, roof?:number, ice?:boolean,
  wet?:number, deck?:boolean, unstable?:boolean, solid?:boolean, lava?:boolean,
  vx?:number, vy?:number, vz?:number
}
export type DrivePose = {
  pitch:number, roll:number, speed:number, spin:number, travel:number[], steer:number,
  load:number, slip:number, grounded:boolean, contacts:number, land:number, bump:number,
  wet:number, powder:boolean, rock?:number, boulder?:number, trunk?:number, sapling?:number
}
export type Drive = DrivePose & {
  kind:RoadKind, x:number, y:number, z:number, yaw:number,
  vx:number, vy:number, vz:number, turn:number, pitchRate:number, rollRate:number,
  ax:number, az:number, flight:number, quiet:number, rockMask?:number, rockQuiet?:number
}
type RockRise={
  (x:number,z:number,floor:number,radius:number,contact?:{large:boolean,wood?:boolean},previousHubBottomY?:number):number
  plate?:(x:number,z:number,radius:number,rolling?:boolean,undersideY?:number)=>number
  blocked?:(x:number,y:number,z:number,yaw:number,p:RoadProfile,previous?:Drive)=>boolean
}
export type RoadTrees=(x:number,z:number,r:number)=>RoadTree[]
export type Driver = {
  body:Drive, throttle:number, steer:number, brake:boolean, boost?:boolean,
  parked?:boolean, protected?:boolean, limit?:number,
  sample:(x:number,y:number,z:number)=>RoadSurface,
  formations?:Pick<Prospect,'blocksHull'>,
  rockRise?:RockRise, trees?:RoadTrees, flatten?:(tree:RoadTree,angle:number)=>boolean,
  clear:(x:number,y:number,z:number,yaw:number)=>boolean,
  moved?:(x:number,y:number,z:number)=>void
}
// Keep support-relative velocity out of checkpoints. A moving deck alone
// must never switch a stationary car into reverse.
const rolling=new WeakMap<Drive,number>()
export const rollingSpeed=(body:Drive)=>rolling.get(body)??0
export const wheelStep = 1/60
const homeGravity = 9.81
const maxGrade = 2.35 // rise/run, about 67 degrees
const clamp=(x:number,lo:number,hi:number)=>Math.max(lo,Math.min(x,hi))
const approach=(x:number,to:number,rate:number)=>x+clamp(to-x,-rate,rate)
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
// Relative radii follow the seven circuit times in globe.ts. Flight, swimmers
// and the water simulation deliberately don't use this vehicle tuning.
const circuits = [30,20,35,15,25,40,45]
export const drivingGravity=(planet:number)=>homeGravity*(.6+.4*(circuits[planet]??30)/30)

export function createDrive(kind:RoadKind,x:number,y:number,z:number,yaw:number):Drive {
  const wheels=profiles[kind].axles.length*2
  return {kind,x,y,z,yaw,vx:0,vy:0,vz:0,turn:0,pitchRate:0,rollRate:0,ax:0,az:0,
    flight:0,quiet:0,wet:0,powder:false,pitch:0,roll:0,speed:0,spin:0,travel:Array(wheels).fill(0),
    steer:0,load:0,slip:0,grounded:true,contacts:(1<<wheels)-1,land:0,bump:0}
}
export function validDrive(value:unknown,kind:RoadKind):value is Drive {
  if(!value||typeof value!=='object'||!isRoad(kind))return false
  const d=value as Drive, spec=profiles[kind], count=spec.axles.length*2
  const finite=(v:number,max:number)=>Number.isFinite(v)&&Math.abs(v)<=max
  return d.kind===kind&&[d.x,d.y,d.z].every(v=>finite(v,300000))&&finite(d.yaw,100000)&&
    [d.speed,d.vx,d.vy,d.vz,d.ax,d.az].every(v=>finite(v,200))&&
    [d.pitchRate,d.rollRate,d.turn,d.spin].every(v=>finite(v,20))&&
    [d.pitch,d.roll,d.steer].every(v=>finite(v,1.6))&&
    [d.land,d.bump].every(v=>Number.isSafeInteger(v)&&v>=0)&&
    [d.rock,d.boulder,d.trunk,d.sapling].every(v=>v===undefined||Number.isSafeInteger(v)&&v>=0)&&
    (d.rockMask===undefined||Number.isInteger(d.rockMask)&&d.rockMask>=0&&d.rockMask<(1<<count))&&
    (d.rockQuiet===undefined||finite(d.rockQuiet,1)&&d.rockQuiet>=0)&&
    [d.load,d.slip,d.quiet,d.wet].every(v=>finite(v,1.001)&&v>=0)&&finite(d.flight,60)&&d.flight>=0&&
    typeof d.powder==='boolean'&&typeof d.grounded==='boolean'&&Number.isInteger(d.contacts)&&d.contacts>=0&&d.contacts<(1<<count)&&
    Array.isArray(d.travel)&&d.travel.length===count&&d.travel.every(v=>finite(v,spec.travel+.001))
}
const round=(n:number)=>Math.round(n*1000)/1000
export function drivePose(d:Drive):DrivePose {
  return {pitch:round(d.pitch),roll:round(d.roll),speed:round(d.speed),spin:round(d.spin),
    travel:d.travel.map(round),steer:round(d.steer),load:round(d.load),slip:round(d.slip),
    contacts:d.contacts,grounded:d.grounded,land:d.land,bump:d.bump,rock:d.rock??0,
    boulder:d.boulder??0,trunk:d.trunk??0,sapling:d.sapling??0,wet:round(d.wet),powder:d.powder}
}

// Signed separation of the trunk circle from the oriented bumper, including
// the rounded corners. Negative separation also orders escape from old saves.
function treeGap(t:RoadTree,p:RoadProfile,x:number,y:number,z:number,yaw:number){
  if(t.y>=y+p.height||t.y+t.height<=y)return Infinity
  const dx=t.x-x,dz=t.z-z,c=Math.cos(yaw),s=Math.sin(yaw)
  const u=Math.abs(dx*c-dz*s)-p.halfWidth,v=Math.abs(dx*s+dz*c)-p.halfLength
  return (u>0&&v>0?Math.hypot(u,v):Math.max(u,v))-t.r
}

export function roadSiteFree(p:RoadProfile,x:number,y:number,z:number,yaw:number,
  trees:RoadTrees,rocks:RockRise){
  return !rocks.blocked?.(x,y,z,yaw,p)&&
    !trees(x,z,Math.hypot(p.halfWidth,p.halfLength)).some(t=>treeGap(t,p,x,y,z,yaw)<0)
}

function clearPath(d:Driver,x:number,y:number,z:number,yaw:number){
  const b=d.body
  return !d.formations?.blocksHull(b.kind,x,y,z,yaw,b)&&d.clear(x,y,z,yaw)
}

// Called for an otherwise valid move, including a vehicle pushed by a
// neighbour. Sweep the corners as the steering turns. A trunk can stop a
// bumper well before the centre reaches the tree. Only flatten saplings on
// the portion actually travelled, even if there's a solid tree just beyond.
function sweepObstacles(d:Driver,x:number,z:number,yaw:number){
  const b=d.body,p=profiles[b.kind],dx=x-b.x,dz=z-b.z,da=wrap(yaw-b.yaw)
  const reach=Math.hypot(p.halfWidth,p.halfLength),distance=Math.hypot(dx,dz)
  const trees=d.trees?.(b.x,b.z,reach+distance)
  const blocked=d.rockRise?.blocked
  if(!trees?.length&&!blocked)return
  const steps=Math.max(1,Math.ceil((distance+reach*Math.abs(da))/(trees?.length ? .12 : .38)))
  let stop:'boulder'|'trunk'|undefined
  let fraction=1
  const hit=(s:number)=>{
    const u=b.x+dx*s,v=b.z+dz*s,a=b.yaw+da*s
    if(blocked?.(u,b.y,v,a,p,b))return 'boulder'
    if(trees)for(const t of trees){
      if(t.small)continue
      const gap=treeGap(t,p,u,b.y,v,a)
      if(gap<0&&gap<treeGap(t,p,b.x,b.y,b.z,b.yaw)-1e-8)return 'trunk'
    }
  }
  for(let i=1;i<=steps;i++){
    stop=hit(i/steps)
    if(!stop)continue
    let hi=i/steps
    fraction=(i-1)/steps
    for(let j=0;j<7;j++){
      const s=(hi+fraction)/2
      if(hit(s))hi=s
      else fraction=s
    }
    break
  }
  if(trees&&d.flatten&&distance*fraction>0){
    for(const t of trees){
      if(!t.small)continue
      for(let i=1;i<=steps;i++){
        const s=fraction*i/steps
        if(treeGap(t,p,b.x+dx*s,b.y,b.z+dz*s,b.yaw+da*s)>=0)continue
        if(d.flatten(t,Math.atan2(dx,dz)))b.sapling=(b.sapling??0)+1
        break
      }
    }
  }
  if(!stop)return
  b.x+=fraction*dx;b.z+=fraction*dz;b.yaw=wrap(b.yaw+fraction*da)
  if(!b.quiet)b[stop]=(b[stop]??0)+1
  b.quiet=.36
  b.vx=b.vz=b.speed=b.turn=0
  return true
}

// A soft support impulse at a tyre may only lift the chassis. The accumulated
// value is local to this step so an excavated contact cannot keep pushing.
export function springImpulse(error:number,velocity:number,previous:number,inverseMass:number,
  k:number,c:number,dt=wheelStep) {
  const resistance=c+k*dt
  if(resistance<=0)return 0
  const soft=1/(dt*resistance)
  return Math.max(0, previous-(velocity+error*k/resistance+soft*previous)/(inverseMass+soft))
}
export const axleForce=(left:number,right:number,bar:number,both:boolean)=>both?(right-left)*bar:0
export const stopCorrection=(penetration:number)=>Math.max(0,penetration)*.2

type Foot = {x:number,z:number,gap:number,y:number,bottom:number,vertical:number,grip:number,touch:boolean,large:boolean,wood?:boolean,
  bias:number,push:number,stop:number,weight:number}
const feet:Foot[]=Array.from({length:6},()=>({x:0,z:0,gap:0,y:0,bottom:0,vertical:0,grip:0,touch:false,large:false,
  bias:0,push:0,stop:0,weight:0}))

// At full bump, lift and rotate the body about its loaded corners. Project
// only the excess over suspension travel. This is a position constraint,
// not a vertical kick proportional to how fast a tyre hit a steep shoulder.
function rockStops(b:Drive,p:RoadProfile,count:number,plate:NonNullable<RockRise['plate']>,
  previousY:number,previousSlope:number){
  const pitchMass=3/(p.halfLength**2+p.centre**2),rollMass=3/(p.halfWidth**2+p.centre**2)
  const s=Math.sin(b.yaw),c=Math.cos(b.yaw),end=p.axles.at(-1)!
  const start=b.y
  function lift(x:number,z:number,depth:number){
    if(depth<=0)return
    const h=depth/(1+pitchMass*z*z+rollMass*x*x)
    b.y+=h
    b.pitch=clamp(b.pitch+h*pitchMass*z,-1.15,1.15)
    b.roll=clamp(b.roll-h*rollMass*x,-1.06,1.06)
  }
  // A stone between the tracks can touch the skid plate even if the
  // leading wheels straddle its tip. The nose and tail slope upwards.
  let pivot:number|undefined,deepest=-.005
  for(let i=-2;i<=2;i++){
    const z=i*end*.5,w=z*Math.cos(b.pitch)
    const clearance=p.radius*(.84+.08*i*i)
    const y=plate(b.x+w*s,b.z+w*c,p.radius,false,previousY+z*previousSlope+clearance)
    const depth=y-(b.y+z*Math.sin(b.pitch)+clearance)
    if(depth>deepest){deepest=depth;pivot=z}
    lift(0,z,depth)
  }
  // A fast axle can move 75 cm in one step. Refit the tread at the final
  // position, including the sideways motion of the hub as the body rolls.
  for(let pass=0;pass<3;pass++){
    let changed=false
    const cp=Math.cos(b.pitch),sp=Math.sin(b.pitch),cr=Math.cos(b.roll),sr=Math.sin(b.roll)
    for(let j=0;j<count;j++){
      const i=pass%2?count-j-1:j,{x,z}=feet[i],hub=p.radius+b.travel[i]
      const u=x*cr+hub*sr,v=z*cp+(x*sr-hub*cr)*sp
      const top=plate(b.x+u*c+v*s,b.z-u*s+v*c,p.radius,true,feet[i].bottom)
      if(!Number.isFinite(top))continue
      const gap=(top+p.radius-b.y-z*sp+x*sr*cp)/Math.max(.6,cr*cp)-p.radius
      const travel=clamp(gap,-p.travel,p.travel)
      if(gap>p.travel+.001||Math.abs(travel-b.travel[i])>.01)changed=true
      b.travel[i]=travel
      lift(x,z,gap-p.travel)
    }
    if(!changed)break
  }
  if(b.y>start)b.vy=Math.max(0,b.vy)
  return pivot
}

function friction(s:RoadSurface,planet:number){
  if(s.deck)return 1
  const snow=clamp(s.grip??1,.1,1)
  const bare=s.ice ? .43 : planet===1 ? .87 : planet===4 ? .94 : 1
  // Powder on ice approaches the measured snow grip rather than applying
  // snow drag a second time. Damp ground loses only a little cornering grip.
  return (s.ice?bare+(.53-bare)*clamp((1-snow)/.47,0,1):bare*snow)*(1-.19*clamp(s.wet??0,0,1))
}

// Resolve the sprung body in heave, pitch and roll. A wheel further from the
// centre turns the chassis more for the same vertical impulse.
function driveOne(driver:Driver,planet:number){
  const b=driver.body,p=profiles[b.kind],dt=wheelStep,g=drivingGravity(planet)
  const n=p.axles.length,count=n*2,end=p.axles[n-1],freq=2*Math.PI*p.frequency
  const im=1/p.mass,ip=3*im/(p.halfLength**2+p.centre**2),ir=3*im/(p.halfWidth**2+p.centre**2)
  const k=p.mass*freq**2/count,c=2*p.mass*p.damping*freq/count,sag=homeGravity/freq**2
  const sy=Math.sin(b.yaw),cy=Math.cos(b.yaw),sp=Math.sin(b.pitch),cp=Math.cos(b.pitch)
  const sr=Math.sin(b.roll),cr=Math.cos(b.roll)
  const mid=driver.sample(b.x,b.y,b.z)
  if(!Number.isFinite(mid.floor)){b.vx=b.vz=b.speed=0;return}
  const depth=mid.deck||mid.ice?0:Math.max(0,(mid.water??-Infinity)-mid.floor)
  b.wet=clamp(depth,0,1)
  b.powder=!mid.deck&&(mid.grip??1)<.99
  let contacts=0,touches=0,stones=0,large=0,wood=0,ceiling=mid.roof??Infinity
  let terrain=!mid.deck&&!mid.ice&&!Number.isFinite(mid.roof)
  let highest=mid.floor-.28,groundVX=0,groundVZ=0
  for(let i=0;i<count;i++){
    const f=feet[i],x=i<n?-p.track:p.track,z=p.axles[i%n]
    const tx=x*cr,tz=z*cp+x*sr*sp
    const h=z*sp-x*sr*cp
    const wx=b.x+cy*tx+sy*tz,wz=b.z-sy*tx+cy*tz
    const s=driver.sample(wx,b.y+h,wz)
    const bare=!s.deck&&!s.ice&&!s.lava&&!Number.isFinite(s.roof)&&Number.isFinite(s.floor)
    terrain&&=bare
    // Keep the physical bed for water, headroom and grade. A boulder
    // changes the individual hub loads, not the slope of the whole road.
    f.large=f.wood=false
    const hub=p.radius+b.travel[i]
    f.bottom=b.y+h+hub*cr*cp-p.radius
    let stone=bare&&driver.rockRise?driver.rockRise(wx,wz,s.floor,p.radius,f,f.bottom):0
    f.x=x;f.z=z;f.y=s.floor;f.gap=s.floor+stone-(b.y+h)
    if(f.large&&driver.rockRise){
      // Follow the tilted suspension axis to the hub used by poseGround.
      // Rolling a tall tyre up the face moves the patch back towards the axle.
      const dx=hub*sr,dz=-hub*cr*sp
      const u=wx+dx*cy+dz*sy,v=wz-dx*sy+dz*cy
      const road=driver.sample(u,b.y+h,v)
      if(!road.deck&&!road.ice&&!road.lava&&!Number.isFinite(road.roof)&&Number.isFinite(road.floor)){
        stone=driver.rockRise(u,v,road.floor,p.radius,f,f.bottom)
        f.gap=(road.floor+stone-b.y-h+p.radius)/Math.max(.6,cr*cp)-p.radius
      }
    }
    f.touch=Number.isFinite(f.gap)&&f.gap>=-p.travel&&(f.large||f.gap<p.travel+1.25)
    f.vertical=s.vy??0
    // Feed the rising shoulder into the damper, limiting rebound speed on
    // sharp edges. The position solver handles the rest at full compression.
    if(f.large&&f.touch&&!driver.parked)
      f.vertical+=clamp((f.gap-b.travel[i])*.45/dt,0,2.4)
    f.grip=friction(s,planet)
    f.bias=f.push=f.stop=0
    f.weight=im+ip*z*z+ir*x*x
    b.travel[i]=f.touch?clamp(f.gap,-p.travel,p.travel):-p.travel
    if(!f.touch)continue
    if(stone>.075)stones|=1<<i
    if(f.wood&&stone>.075)wood|=1<<i
    else if(f.large&&stone>.075)large|=1<<i
    ceiling=Math.min(ceiling,s.roof??Infinity)
    groundVX+=s.vx??0;groundVZ+=s.vz??0
    contacts|=1<<i
    touches++
    if(!f.large)highest=Math.max(highest,s.floor+stone-h-p.travel)
  }
  // Estimate the ground plane even if an axle is at full droop. A missing
  // corner produces large diagonal twist, so only trust intact pairs there.
  // Roll also moves a tyre along the heading when the nose is pitched.
  const continuous=terrain&&Math.abs(feet[0].y+feet[count-1].y-feet[n].y-feet[n-1].y)<2
  let fore=0,side=0,forePairs=0,sidePairs=0
  for(let i=0;i<count;i+=n){
    const rear=feet[i],front=feet[i+n-1]
    const slope=(front.y-rear.y)/(2*end*cp)
    if(continuous&&Math.abs(slope)<=maxGrade||rear.touch&&front.touch){fore+=slope;forePairs++}
  }
  const grade=forePairs?clamp(fore/forePairs,-maxGrade,maxGrade):0
  for(let i=0;i<n;i++){
    const l=feet[i],r=feet[i+n]
    const slope=((r.y-l.y)/(2*p.track)-grade*sr*sp)/cr
    if(continuous&&Math.abs(slope)<=maxGrade||l.touch&&r.touch){side+=slope;sidePairs++}
  }
  const cross=sidePairs?clamp(side/sidePairs,-maxGrade,maxGrade):0
  if(touches){groundVX/=touches;groundVZ/=touches}
  const forward=(b.vx-groundVX)*sy+(b.vz-groundVZ)*cy
  const lateral=(b.vx-groundVX)*cy-(b.vz-groundVZ)*sy
  b.rockQuiet=Math.max(0,(b.rockQuiet??0)-dt)
  if((stones&~(b.rockMask??0))&&!b.rockQuiet&&Math.hypot(forward,lateral)>.55&&!driver.parked){
    if(wood&~(b.rockMask??0))b.trunk=(b.trunk??0)+1
    else if(large&~(b.rockMask??0))b.boulder=(b.boulder??0)+1
    else b.rock=(b.rock??0)+1
    b.rockQuiet=.18
  }
  b.rockMask=stones
  // The road moves up relative to each damper as the tyres climb. Using only
  // vertical velocity would compress the suspension continuously uphill.
  const rise=clamp(forward*grade+lateral*cross,-65,Math.max(10,Math.abs(forward)*.9))
  for(let i=0;i<n;i++){
    const l=feet[i],r=feet[i+n]
    const shift=axleForce(-l.gap,-r.gap,p.bar,l.touch&&r.touch)/k
    l.bias=shift;r.bias=-shift
  }
  const landingSpeed=rise-b.vy
  b.vy=Math.max(-65,b.vy-g*dt)
  b.pitchRate+=(b.az*p.centre*ip*p.mass)*dt
  b.rollRate-=(b.ax*p.centre*ir*p.mass)*dt
  for(let pass=0;pass<5;pass++){
    for(let j=0;j<count;j++){
      const f=feet[pass%2?count-j-1:j]
      if(!f.touch)continue
      const velocity=b.vy+f.z*b.pitchRate-f.x*b.rollRate-f.vertical-rise
      const push=springImpulse(-Math.min(f.gap,p.travel)-sag-f.bias,velocity,f.push,f.weight,k,c)
      let impulse=push-f.push
      f.push=push
      if(f.gap>p.travel){
        const stop=Math.max(0,f.stop-velocity/f.weight-impulse)
        impulse+=stop-f.stop;f.stop=stop
      }
      b.vy+=impulse*im
      b.pitchRate+=impulse*f.z*ip
      b.rollRate-=impulse*f.x*ir
    }
  }
  let grip=0,support=0
  for(let i=0;i<count;i++){
    const f=feet[i],normal=(f.push+f.stop)*im/dt
    support+=normal;grip+=normal*f.grip
  }
  b.contacts=contacts
  b.grounded=touches>0&&support>.05
  if(b.grounded){
    if(b.flight>.1&&landingSpeed>1.8)b.land++
    b.flight=0
  }else b.flight=Math.min(60,b.flight+dt)
  const soft=1/Math.sqrt(1+grade*grade+cross*cross)
  // Low range trades road speed for torque on steep, dry grades. Keep
  // coasting, ice, free flight and braking governed by the contact solver.
  const incline=terrain?clamp((Math.hypot(grade,cross)-.32)*1.55,0,1):0
  const traction=Math.min(grip,g*1.45)*p.grip*soft
  b.steer=approach(b.steer,-clamp(driver.steer,-1,1)*p.steer/(1+Math.abs(b.speed)*.033),dt*2.35)
  const braking=driver.brake||!!driver.parked
  const gas=braking?0:clamp(driver.throttle,-1,1)
  const top=gas<0?Math.min(10,p.speed*.52):p.speed*(driver.boost?1.25:1)
  const crawl=top-incline*Math.max(0,top-6)*.95
  const target=clamp(gas*top,-crawl,crawl)/(1+depth*1.7)
  const slowing=braking||gas*forward<0
  const accel=slowing?p.brake:gas?p.acceleration:1.6
  const wanted=clamp((target-forward)/dt,-accel,accel)
  const corner=clamp(Math.abs(b.steer*forward)/(p.steer*7),0,1)
  const available=traction*(1-(slowing ? .12 : .38)*corner)*(gas?1+.85*incline:1)
  const pull=clamp(wanted,-available,available)
  const yawTarget=forward*Math.tan(b.steer)/(2*end)*(b.kind==='Pangolin'?1.55:1)
  const maxSide=traction*Math.sqrt(Math.max(.18,1-.76*(pull/Math.max(.1,traction))**2))
  const yawLimit=Math.min(1.65,maxSide*(b.kind==='Springbok'?1.24:1.09)/Math.max(1,Math.abs(forward)))
  const turnRate=clamp(yawTarget,-yawLimit,yawLimit)
  b.turn=approach(b.turn,b.grounded?turnRate:0,(b.grounded?5:.7)*dt)
  const down=b.grounded?g*soft*soft:0
  // On a traverse the tyres counter gravity before the car starts sliding.
  // A turn, ice or an unloaded axle can still exhaust their lateral grip.
  const sweep=clamp(forward*b.turn-lateral*8+down*cross,-maxSide,maxSide)
  const hold=braking&&b.grounded&&Math.abs(forward)<.36&&Math.abs(lateral)<.6
  const drag=b.grounded?clamp(depth*2,0,5):0
  let v=forward+dt*(pull-down*grade-drag*forward)
  let u=lateral+dt*(sweep-down*cross-drag*lateral)
  // Rolling up a large face consumes forward momentum. Keep enough torque
  // in low range for a stationary crawler to pull itself over the shoulder.
  if(large&&b.grounded){
    const loss=Math.min(Math.max(0,Math.abs(v)-2),dt*(2+Math.abs(v)*.8))
    v=approach(v,0,loss)
  }
  if(hold||driver.parked){u=v=b.turn=0}
  const limit=Math.max(0,Math.min(driver.limit??Infinity,p.speed*1.36))
  const scale=Math.min(1,limit/Math.max(.0001,Math.hypot(v,u)))
  v*=scale;u*=scale
  b.ax=b.grounded?sweep-down*cross:0;b.az=b.grounded?pull:0
  b.load+=dt*5*(clamp(Math.abs(gas)*(.29+.55*Math.abs(pull)/p.acceleration+.43*Math.max(0,grade*gas)+.3*depth),0,1)-b.load)
  b.slip=b.grounded?clamp(Math.max(Math.abs(lateral)*.23,(Math.abs(wanted)-traction)*.055),0,1):0
  b.vx=u*cy+v*sy+groundVX;b.vz=v*cy-u*sy+groundVZ
  b.spin=wrap(b.spin+(v+(b.grounded?b.slip*gas*3:gas*5))*dt/p.radius)
  b.quiet=Math.max(0,b.quiet-dt)
  const newYaw=wrap(b.yaw+dt*b.turn)
  const x=b.x+dt*b.vx,z=b.z+dt*b.vz
  if(!driver.parked&&(b.vx||b.vz||b.turn)){
    // Keep the obstacle sweep below half a metre, even under boost. A
    // dislodged vehicle can back out through progressively shallower water.
    const distance=Math.hypot(x-b.x,z-b.z)
    const slices=Math.max(1,Math.ceil(distance/.48))
    let clear=true,bed=mid.floor
    const run=distance/slices,step=Math.max(.52,p.radius*.98)
    for(let i=1;i<=slices;i++){
      const nx=b.x+(x-b.x)*i/slices,nz=b.z+(z-b.z)*i/slices
      const next=driver.sample(nx,b.y,nz)
      const water=next.deck||next.ice?0:(next.water??-Infinity)-next.floor
      const ny=Math.max(b.y,next.floor)
      // Measure the actual step from the preceding patch of road. The
      // chassis can lag behind that road on a climb or during compression.
      const ledge=next.floor-b.y>=step&&next.floor-bed>=Math.max(step,run*maxGrade)
      if(!Number.isFinite(next.floor)||ledge||
          (water>1.5&&b.grounded&&water>=depth)||(next.roof??Infinity)-ny<p.height-.02||
          !clearPath(driver,nx,ny,nz,newYaw)){
        clear=false
        break
      }
      bed=next.floor
    }
    if(clear){
      if(!sweepObstacles(driver,x,z,newYaw)){b.x=x;b.z=z;b.yaw=newYaw}
      driver.moved?.(b.x,b.y,b.z)
    }else{
      if(Math.hypot(u,v)>3&&!b.quiet){b.bump++;b.quiet=.36}
      b.vx=b.vz=b.turn=0
    }
  }
  b.speed=b.vx*Math.sin(b.yaw)+b.vz*Math.cos(b.yaw)
  rolling.set(b,b.speed-groundVX*Math.sin(b.yaw)-groundVZ*Math.cos(b.yaw))
  // Limit attitude and damp rotation in flight. Keep compression correction
  // separate from velocity to avoid injecting energy on a hard landing.
  b.pitchRate=clamp(b.pitchRate,-3,3);b.rollRate=clamp(b.rollRate,-3,3)
  // With the skid plate on the ground, both uphill wheels can be above
  // their compression stops and both downhill wheels out of reach. Rock
  // the chassis back onto its tyres. No motor force while unsupported.
  if(terrain&&forePairs&&sidePairs&&b.y<=mid.floor+.24&&b.vy<=rise+2){
    // On a sharp crest the average grade can be level with every tyre
    // hanging free. Tip towards the requested axle instead of balancing
    // indefinitely on the centre. A missing floor cannot act as a pivot.
    let pitch=Math.atan(grade)
    if(!touches&&gas&&b.y<=mid.floor-.24&&continuous){
      const i=gas>0?n-1:0,drop=mid.floor-(feet[i].y+feet[i+n].y)/2
      if(drop>p.travel&&drop<end*cp*maxGrade)pitch=-Math.sign(gas)*Math.atan2(drop,end*cp)
    }
    const roll=-Math.atan(cross*Math.cos(pitch))
    const align=b.grounded?incline*.16:.34
    b.pitchRate+=align*(clamp(8*(pitch-b.pitch),-2.7,2.7)-b.pitchRate)
    b.rollRate+=align*(clamp(8*(roll-b.roll),-2.7,2.7)-b.rollRate)
  }else if(!b.grounded){
    b.pitchRate+=(clamp(-b.pitch*4,-1,1)-b.pitchRate)*dt*1.4
    b.rollRate+=(-b.roll*3-b.rollRate)*dt*1.6
  }
  b.pitch=clamp(b.pitch+b.pitchRate*dt,-1.15,1.15)
  b.roll=clamp(b.roll+b.rollRate*dt,-1.06,1.06)
  b.vy=clamp(b.vy,-65,Math.max(10,Math.abs(v)*.9))
  const previousY=b.y
  b.y+=b.vy*dt
  const plate=terrain&&!mid.lava?driver.rockRise?.plate:undefined
  const pivot=plate&&rockStops(b,p,count,plate,previousY,sp)
  if(pivot!==undefined&&b.vy<=0){
    // The skid plate can balance on a narrow crest with every spring at
    // full droop. Settle on the free axle before asking it for traction.
    if(b.flight>.1&&landingSpeed>1.8)b.land++
    b.flight=0;b.grounded=true
    if(gas&&support<g*.2&&Math.abs(b.speed)<1.5){
      const towards=pivot?Math.sign(pivot):-Math.sign(gas)
      b.pitchRate=approach(b.pitchRate,towards*.68,dt*5)
      // Two longitudinal contacts may pin the plate. Let the nearer
      // side settle as well so a hanging tyre can reach the shoulder.
      if(touches){
        let closest=feet[0]
        for(let i=1;i<count;i++)if(feet[i].gap>closest.gap)closest=feet[i]
        b.rollRate=approach(b.rollRate,Math.sign(closest.x)*.48,dt*3)
      }
    }
  }
  if(b.y<highest){
    b.y+=Math.max(stopCorrection(highest-b.y),highest-b.y-.004)
    b.vy=Math.max(0,b.vy)
  }
  if(b.y>ceiling-p.height){
    b.y=Math.max(mid.floor,ceiling-p.height);b.vy=Math.min(0,b.vy)
  }
  // Even with the bumper stopped, a climbing tyre or a rebounding spring
  // can raise the roof into an overhanging pier beyond the wheel probes.
  // Limit only this lift so the driver can still reverse out.
  if(b.y>previousY&&driver.formations?.blocksHull(b.kind,b.x,b.y,b.z,b.yaw,{x:b.x,y:previousY,z:b.z})){
    b.y=previousY;b.vy=0
  }
}

export function closingImpulse(closing:number,inverseMass:number,rebound=.18){
  return inverseMass>0?Math.max(0,closing)*(1+rebound)/inverseMass:0
}

// Oriented horizontal footprints at overlapping heights. Resolve a pair once,
// in stable fleet order. Do not impart motion to parked or secured vehicles.
function bump(a:Driver,b:Driver){
  const u=a.body,v=b.body,p=profiles[u.kind],q=profiles[v.kind]
  const dx=v.x-u.x,dz=v.z-u.z
  if(a.parked&&b.parked||Math.abs(dx)>8||Math.abs(dz)>8||u.y+p.height<=v.y||v.y+q.height<=u.y)return
  const s=Math.sin(u.yaw),c=Math.cos(u.yaw),t=Math.sin(v.yaw),d=Math.cos(v.yaw)
  let nx=0,nz=0,overlap=Infinity
  for(let i=0;i<4;i++){
    const x=i===0?s:i===1?c:i===2?t:d,z=i===0?c:i===1?-s:i===2?d:-t
    const r=p.halfWidth*Math.abs(x*c-z*s)+p.halfLength*Math.abs(x*s+z*c)
    const h=q.halfWidth*Math.abs(x*d-z*t)+q.halfLength*Math.abs(x*t+z*d)
    const gap=x*dx+z*dz,depth=r+h-Math.abs(gap)
    if(depth<=0)return
    if(depth<overlap){overlap=depth;nx=gap<0?-x:x;nz=gap<0?-z:z}
  }
  const ma=a.parked?0:1/p.mass,mb=b.parked?0:1/q.mass
  const va=u.vx*nx+u.vz*nz,vb=v.vx*nx+v.vz*nz
  const restricted=a.protected||b.protected||!ma||!mb
  const hit=closingImpulse(va-vb,ma+mb,restricted?0:.12)
  for(const A of [true,false]){
    const entry=A?a:b,m=A?ma:mb
    if(!m)continue
    const body=entry.body,sign=A?-1:1
    const shift=sign*Math.min(.65,Math.max(0,overlap-.006))*m/(ma+mb)
    const x=body.x+shift*nx,z=body.z+shift*nz
    if(shift&&clearPath(entry,x,body.y,z,body.yaw)&&!sweepObstacles(entry,x,z,body.yaw)){
      body.x=x;body.z=z
    }
    if(!hit)continue
    const inward=Math.max(0,-sign*(A?va:vb))
    const change=restricted?inward:Math.min(inward+4.2,hit*m)
    body.vx+=sign*change*nx;body.vz+=sign*change*nz
    body.speed=body.vx*Math.sin(body.yaw)+body.vz*Math.cos(body.yaw)
    if(va-vb>1.25&&!body.quiet){body.bump++;body.quiet=.42}
    if(!restricted){
      const offset=nx*(A?s:t)+nz*(A?c:d)
      body.turn=clamp(body.turn+sign*offset*(nx*dz-nz*dx)*Math.min(change,5)*.055,-1.65,1.65)
    }
  }
}

export function stepDrives(entries:Driver[],planet:number){
  for(const d of entries)driveOne(d,planet)
  for(let i=0;i<entries.length;i++)for(let j=0;j<i;j++)bump(entries[j],entries[i])
}

// Grade is rise per metre of forward travel. The tracks can hold a slope and
// pivot independently without applying pitch or roll to a walkable deck.
export function trackStep(speed:number,throttle:number,brake:boolean,grade:number,grip:number,
  dt:number,maxSpeed:number,reverseSpeed:number){
  const f=clamp(grip,.2,1),slope=clamp(grade,-.65,.65)
  if(brake||!throttle&&Math.abs(speed)<.02){
    return approach(speed,0,dt*Math.max(3.5,10*f+Math.sign(speed)*slope*7))
  }
  const max=throttle<0?reverseSpeed:maxSpeed
  const target=throttle*max*clamp(1-.95*slope*Math.sign(throttle),.38,1.14)
  const climbing=Math.sign(throttle||speed)*slope
  const rate=throttle?Math.max(1,Math.min(7,max*.48)*f-4.6*climbing):Math.max(.75,3*f+climbing*4)
  return approach(speed,target,dt*rate)
}
