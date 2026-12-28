import test from 'node:test'
import assert from 'node:assert/strict'
import {axleForce,createDrive,drivePose,drivingGravity,closingImpulse,profiles,springImpulse,
  stepDrives,stopCorrection,trackStep,validDrive} from '../src/driving.ts'
import {findGarageSite,garageKinds,validGarageSite} from '../src/garage.ts'
import {circuits} from '../src/globe.ts'
import {routeTiming} from './route-timing.mjs'

test('frame timing counts unique completions, keeps precision and reports unsupported GPU timings',()=>{
  const timing=routeTiming()
  for(const ms of [10,12,16.7,33])timing.frame(ms,1)
  const r=timing.report()
  assert.equal(r.late,1)
  assert.equal(r.wall.p99,33)
  assert.equal(r.gpu,null)
  timing.result(4,15)
  timing.result(4,15)
  assert.equal(timing.report().gpu.count,1)
})

const near=(a,b,e=.001)=>assert.ok(Math.abs(a-b)<=e,`${a} outside ${b} ± ${e}`)
const flat=()=>({floor:0})
const clear=()=>true
function rig(kind='ATV',sample=flat){
  return {body:createDrive(kind,0,0,0,0),sample,clear,throttle:0,steer:0,brake:false}
}
function run(d,steps,planet=0){
  for(let i=0;i<steps;i++)stepDrives([d],planet)
  return d.body
}

test('isolated springs, axle, stop and mass response match the worked examples',()=>{
  const w=1/1200+1.2**2/2000+.8**2/600,omega=2*Math.PI*1.5
  const k=omega**2/w,c=omega/w
  const bar=axleForce(.38,.44,1000,true)
  near(bar,60)
  near(axleForce(.38,.44,1000,false),0)
  for(const [gap,bias,force,impulse] of [[.12,bar,4128.4,58.22],[.06,-bar,1974.2,27.84]]){
    near(gap*k+bias,force,.5)
    near(springImpulse(-gap-bias/k,0,0,w,k,c),impulse,.02)
  }
  near(springImpulse(.1,5,0,w,k,c),0)
  near(stopCorrection(.03),.006)
  const hit=closingImpulse(4,2/1000)
  near(hit,2360)
  near(hit*2/1000-4,.72)
  near(closingImpulse(-1,.01),0)
})

test('each chassis settles across the planet and lunar radii and follows a moving deck',()=>{
  for(const [planet,minutes] of circuits.entries()){
    near(drivingGravity(planet)/9.81,.6+.4*minutes/30)
    for(const kind of Object.keys(profiles)){
      const d=rig(kind)
      d.body.y=.18
      const b=run(d,600,planet)
      assert.ok(b.grounded&&validDrive(b,kind))
      near(b.vy,0,.01)
      near(b.y,(9.81-drivingGravity(planet))/(2*Math.PI*profiles[kind].frequency)**2,.002)
      const before=b.vy
      run(d,1,planet)
      near((b.vy-before)*60,0,drivingGravity(planet)*.02)
      assert.equal(b.contacts,(1<<b.travel.length)-1)
    }
  }
  const platform=rig('ATV',()=>({floor:0,deck:true,vx:3,water:8,grip:.12}))
  platform.body.vx=3
  const b=run(platform,60,2)
  near(b.x,3)
  assert.equal(b.wet,0)
  assert.equal(b.powder,false)
})

test('a broken shelf drops a corner immediately, then the entire car falls without drive',()=>{
  const d=rig('ATV',(x,y,z)=>({floor:x>0&&z>0?-4:0}))
  const b=run(d,1)
  assert.equal(b.contacts,7)
  near(b.travel[3],-profiles.ATV.travel)
  d.throttle=1;d.steer=1
  d.sample=()=>({floor:-4})
  run(d,15)
  assert.equal(b.contacts,0)
  assert.ok(!b.grounded&&b.vy< -2)
  near(b.vx,0);near(b.vz,0);near(b.yaw,0)
  d.throttle=d.steer=0
  run(d,240)
  near(b.y,-4)
  assert.equal(b.land,1)
  assert.equal(b.contacts,15)
})

test('an identical jump lasts longer on Lumina, and asymmetric landings recover',()=>{
  function jump(planet){
    const d=rig('Springbok',(x,y,z)=>({floor:x*.13}))
    d.body.vy=7
    let t=0,tilt=0
    while(!d.body.land&&t<200){tilt=Math.max(tilt,Math.abs(run(d,1,planet).roll));t++}
    assert.ok(t<200)
    for(let i=0;i<18;i++)tilt=Math.max(tilt,Math.abs(run(d,1,planet).roll))
    assert.ok(tilt>.02)
    d.brake=true
    run(d,300,planet)
    assert.ok(validDrive(d.body,'Springbok'))
    near(d.body.roll,-Math.atan(.13),.018)
    return t
  }
  assert.ok(jump(3)>jump(0)&&jump(0)>jump(6))
})

test('four headings, steering on the move, reversing through zero and following grades',()=>{
  for(const kind of Object.keys(profiles)){
    for(const yaw of [0,Math.PI/2,-Math.PI/2,Math.PI]){
      const d=rig(kind)
      d.body.yaw=yaw
      d.steer=1
      run(d,20)
      near(Math.cos(d.body.yaw),Math.cos(yaw))
      d.steer=0;run(d,30)
      d.throttle=1
      const b=run(d,80)
      assert.ok(b.z*Math.cos(yaw)+b.x*Math.sin(yaw)>4)
      near(b.x*Math.cos(yaw)-b.z*Math.sin(yaw),0)
      d.steer=1
      run(d,25)
      assert.ok(Math.sin(b.yaw-yaw)<0)
      d.steer=0;d.throttle=-1
      let slow=Infinity
      for(let i=0;i<230;i++)slow=Math.min(slow,Math.abs(run(d,1).speed))
      assert.ok(slow<.16&&b.speed< -2)
    }
    const d=rig(kind,(x,y,z)=>({floor:z*.3}))
    d.throttle=1
    const b=run(d,200)
    assert.ok(b.z>19&&b.pitch>.2&&b.land===0)
    near(b.y,b.z*.3,.12)
    near(b.vy,.3*b.speed,.45)
    d.brake=true
    run(d,240)
    near(b.speed,0)
  }
})

test('a stranded chassis regains traction on grades and sharp crests in both directions',()=>{
  for(const kind of garageKinds)for(const planet of circuits.keys())for(const sign of [-1,1]){
    for(const crest of [false,true]){
      const d=rig(kind,(x,y,z)=>({floor:crest?-.93*Math.abs(z):1.3*z*sign+.16*x}))
      d.parked=true
      const b=run(d,90,planet)
      near(b.z,0)
      d.parked=false
      d.throttle=sign
      run(d,360,planet)
      assert.ok(b.z*sign>12&&Math.abs(b.x)<2,kind+' stranded on planet '+planet)
      assert.ok(validDrive(b,kind))
      assert.equal(b.bump,0)
    }
  }
})

test('low range cannot scale a vertical face or pass under a low ceiling',()=>{
  for(const kind of garageKinds)for(const wall of [false,true]){
    const d=rig(kind,(x,y,z)=>({floor:wall&&z>5?6:0,roof:!wall&&z>5?2:Infinity}))
    d.throttle=1;d.boost=true
    const b=run(d,180)
    assert.ok(b.z>2&&b.z<=5)
    assert.ok(b.bump)
    d.throttle=-1
    run(d,180)
    assert.ok(b.z<0)
  }
})

test('loose stone strikes follow loaded wheels and never repeat on a parked tyre',()=>{
  const d=rig('Kudu'),b=d.body
  d.rockRise=(x,z)=>x>0&&z>3?.26:0
  d.throttle=1
  for(let i=0;i<120&&!b.rock;i++)run(d,1)
  assert.equal(b.rock,1)
  assert.ok(b.travel[3]>b.travel[1]+.15)
  const replay={...d,body:JSON.parse(JSON.stringify(b))}
  run(d,90);run(replay,90)
  assert.deepEqual(b,replay.body)
  assert.equal(drivePose(b).rock,2)
  d.parked=true
  run(d,120)
  assert.equal(b.rock,2)
  assert.equal(validDrive({...b,rockMask:16},b.kind),false)
  assert.equal(validDrive({...b,rock:-1},b.kind),false)
  assert.equal(validDrive({...b,rockQuiet:Infinity},b.kind),false)
  for(const s of [{deck:true},{ice:true},{roof:3},{lava:true}]){
    const a=rig('Kudu',()=>({floor:0,...s}))
    a.rockRise=()=>assert.fail('rock under other surface')
    run(a,10)
  }
})

test('snow, ice, rain, dust and wading affect tyres once, never a deck or the air',()=>{
  function stopping(extra,planet=0){
    const d=rig('Kudu',()=>({floor:0,...extra}))
    d.body.vz=16;d.brake=true
    return run(d,350,planet).z
  }
  const dry=stopping({})
  assert.ok(stopping({wet:1})>dry)
  assert.ok(stopping({ice:true},2)>stopping({grip:.68},2))
  assert.ok(stopping({},1)>dry)
  near(stopping({deck:true,grip:.2,water:8,wet:1}),dry)
  const d=rig('ATV',(x,y,z)=>({floor:0,water:z<12?1.2:1.51}))
  d.throttle=1
  const b=run(d,330)
  assert.ok(b.z>=11.9&&b.z<12&&b.speed===0)
  d.throttle=-1
  run(d,80)
  assert.ok(b.z<10)
})

test('independent middle axle, stable serialization and three substeps per 20 Hz tick',()=>{
  const d=rig('Pangolin',(x,y,z)=>({floor:Math.abs(z)<1?0:-2}))
  assert.equal(run(d,1).contacts,18)
  d.sample=flat;d.throttle=1;d.steer=.25
  run(d,80)
  const replay={...d,body:JSON.parse(JSON.stringify(d.body))}
  for(let i=0;i<40;i++)run(d,3)
  run(replay,120)
  assert.deepEqual(d.body,replay.body)
  const q=drivePose(d.body)
  assert.equal(q.travel.length,6)
  assert.ok(!validDrive({...d.body,contacts:64},'Pangolin'))
  assert.ok(!validDrive({...d.body,travel:[0,NaN]},'Pangolin'))
  assert.ok(!validDrive({...d.body,yaw:Infinity},'Pangolin'))
})

test('bumps are once per encounter, weight dependent and separated by floor',()=>{
  function hit(kind,parked=false,y=0){
    const a=rig('Kudu'),b=rig(kind,()=>({floor:y}))
    a.body.vz=6;b.parked=parked;b.body.y=y
    const start=b.body.z=profiles.Kudu.halfLength+profiles[kind].halfLength+.02
    let path
    a.moved=(x,y,z)=>path=z
    stepDrives([a,b],0)
    if(!y)assert.ok(path>a.body.z)
    return {a,b,start}
  }
  const light=hit('ATV'),heavy=hit('Pangolin'),parked=hit('ATV',true)
  assert.ok(light.b.body.vz>heavy.b.body.vz)
  near(parked.b.body.z,parked.start)
  near(parked.a.body.vz,0)
  for(let i=0;i<20;i++)stepDrives([light.a,light.b],0)
  assert.equal(light.b.body.bump,1)
  assert.equal(light.a.body.bump,1)
  assert.equal(hit('ATV',false,8).a.body.bump,0)
})

test('swept bumpers stop at the trunk in either direction and can back away',()=>{
  for(const kind of Object.keys(profiles))for(const sign of [-1,1]){
    const d=rig(kind),b=d.body,p=profiles[kind]
    const trunk={x:0,y:0,z:sign*8,r:.2,height:14}
    d.trees=()=>[trunk]
    d.throttle=sign;d.boost=true;b.vz=sign*p.speed
    run(d,120)
    near(sign*b.z,8-p.halfLength-trunk.r,.002)
    near(b.speed,0)
    assert.equal(b.trunk,1)
    assert.equal(b.bump,0)
    const saved=JSON.parse(JSON.stringify(b))
    d.body=saved
    run(d,30)
    assert.equal(saved.trunk,1)
    d.throttle=-sign
    run(d,120)
    assert.ok(saved.z*sign<0)
    d.throttle=sign
    for(let i=0;i<780&&saved.trunk<2;i++)run(d,1)
    assert.equal(drivePose(saved).trunk,2)
    for(const field of ['trunk','sapling','boulder'])for(const value of [-1,1.1,Infinity,null])
      assert.ok(!validDrive({...saved,[field]:value},kind))
  }
})

test('only the travelled arc can hit a sapling and old overlaps allow retreat',()=>{
  const d=rig('Springbok'),b=d.body,p=profiles.Springbok
  b.yaw=Math.PI/2;b.vx=42;d.throttle=1;d.boost=true
  const oak={x:p.halfLength+.6,y:0,z:0,r:.31,height:12}
  const shoot={...oak,x:oak.x+.01,r:.11,small:true}
  let angle
  d.trees=()=>angle===undefined?[shoot,oak]:[oak]
  d.flatten=(_,a)=>{angle=a;return true}
  run(d,10)
  assert.equal(b.trunk,1)
  assert.equal(angle,undefined)
  // The oak above the road no longer shields the small tree.
  oak.y=4
  run(d,20)
  near(angle,Math.PI/2)
  assert.equal(b.sapling,1)
  const before=b.x
  d.trees=()=>[{...oak,x:before+.5,y:0}]
  d.throttle=-1;b.vx=0
  run(d,60)
  assert.ok(b.x<before-2)
  const pass=rig('ATV')
  pass.trees=()=>[{...oak,x:profiles.ATV.halfWidth+oak.r+.02,y:0,z:4}]
  pass.throttle=1
  assert.ok(run(pass,120).z>10)
})

test('garage sites require safe doors, tyres, a roof gap and occupancy at arrival',()=>{
  const p={x:5,y:0,z:3,yaw:0}
  for(const kind of garageKinds){
    const site=findGarageSite(kind,p,flat,clear)
    assert.deepEqual(site,{...p,z:10})
    for(const flag of [{unstable:true,ice:true},{water:.5},{deck:true},{lava:true},{roof:2.85},{solid:true}]){
      assert.equal(validGarageSite(kind,site,(x,y,z)=>({floor:0,...(x>6&&z>11?flag:{})}),clear),false)
    }
    assert.equal(validGarageSite(kind,site,flat,()=>false),false)
    assert.equal(findGarageSite(kind,p,()=>({floor:120}),clear),null)
    assert.equal(findGarageSite(kind,p,()=>({floor:0,water:8}),clear),null)
    assert.equal(findGarageSite(kind,p,()=>({floor:0,ice:true,water:.4}),clear).z,10)
  }
})

test('tracked momentum builds more slowly uphill and takes longer to stop on snow',()=>{
  const drive=(v,t,s,g)=>trackStep(v,t,false,s,g,.05,18,6)
  assert.ok(drive(0,1,.35,1)<drive(0,1,0,1))
  assert.ok(drive(14,0,0,.5)>drive(14,0,0,1))
  near(drive(0,0,-.5,1),0)
  assert.ok(drive(8,-1,0,1)>0)
})
