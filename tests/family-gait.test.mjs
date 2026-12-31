import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {bootSurface,createGait,packStride,sampleGait,stride,unpackStride} from '../src/gait.ts'
import {recordPose,samplePose} from '../src/crew-motion.js'
import {createNavigation} from '../src/navigation.ts'

function crew(){
  const game=new Game(firstWorld())
  const a=game.create('Pilot','#59afff',0),b=game.create('Rider','#faa443',1)
  game.connect(a.id);game.connect(b.id)
  let seq=0
  const act=(op,fields={})=>game.action(a.id,{seq:++seq,seat:a.seat,epoch:game.s.fleet[a.seat]?.epoch,op,...fields})
  const input=(fields={})=>act('input',{move:0,lift:0,strafe:0,yaw:0,pitch:0,planet:a.planet,...fields})
  const seen=()=>game.frame(b.id).pilots.find(p=>p.id===a.id)
  act('resume')
  return {game,a,b,act,input,seen}
}

test('local and remote jetpack samples keep the sign of accepted forward and reverse motion',()=>{
  const {game,a,act,input,seen}=crew()
  act('jet')
  let local,remote
  function advance(fields){
    input(fields);game.step()
    const tick=game.s.tick
    local=recordPose(local,game.frame(a.id).pilots.find(p=>p.id===a.id),null,tick)
    remote=recordPose(remote,seen(),null,tick)
    for(const m of [local,remote])samplePose(m,tick*50,.05)
    assert.ok(Math.abs(local.lean-remote.lean)<1e-5)
    return local.lean
  }
  assert.equal(advance({lift:1}),0)
  for(const yaw of [0,1.32,Math.PI,-1.75]){
    assert.ok(advance({move:1,yaw})>.6)
    assert.ok(advance({move:-1,yaw})<-.6)
    assert.ok(Math.abs(advance({strafe:1,yaw}))<.001)
    assert.equal(advance({lift:1,yaw}),0)
  }
  assert.equal(advance({move:-1,boost:true}),-1)
  samplePose(remote,game.s.tick*50+550,.05)
  assert.equal(remote.lean,0)
  assert.equal(game.snapshot().players[a.id].lean,undefined)
})

test('helmet aim and step progress are transient and respect seat and planet changes',()=>{
  const {game,a,act,input,seen}=crew()
  assert.throws(()=>input({torch:1}),/Invalid torch/)
  assert.throws(()=>input({pitch:Infinity}),/Invalid controls/)
  input({torch:true,pitch:4});game.step()
  const on=seen()
  assert.equal(on.torch,true)
  assert.equal(on.pitch,1.5)
  assert.equal(unpackStride(on.boots).support,'steel')
  input({planet:3,torch:false,pitch:0})
  assert.equal(seen().torch,true)
  assert.equal(seen().pitch,1.5)
  for(const key of ['torch','pitch','boots'])assert.ok(!(key in game.snapshot().players[a.id]))
  act('board',{target:'alpha'})
  assert.equal(seen().torch,undefined)
  assert.equal(seen().boots,undefined)
  game.step();act('exit');game.step()
  assert.equal(seen().torch,false)
  input({torch:true,pitch:-.4})
  game.disconnect(a.id);game.connect(a.id)
  assert.equal(seen().torch,false)
  assert.equal(seen().pitch,0)
  assert.equal(seen().boots,undefined)
})

test('carried pilots stay planted, blocked input adds no stride and recovery resets the clock',()=>{
  const {game,a,b,act,input,seen}=crew()
  game.action(b.id,{op:'board',seq:1,seat:null,target:'alpha'})
  game.action(b.id,{op:'resume',seq:2,seat:'alpha',epoch:game.s.fleet.alpha.epoch})
  const y=a.y
  game.action(b.id,{op:'input',seq:3,seat:'alpha',epoch:game.s.fleet.alpha.epoch,move:0,lift:1,strafe:0,yaw:0})
  for(let i=0;i<6;i++)game.step()
  assert.ok(a.y>y+5)
  const still=unpackStride(seen().boots)
  assert.equal(still.steps,.5)
  assert.equal(still.support,'steel')
  input({move:1});game.step()
  const start=unpackStride(seen().boots),z=a.z
  assert.ok(start.steps>.5)
  game.world(0).prospect.blocksHull=kind=>kind==='Pilot'
  input({move:1,torch:true,yaw:.45})
  for(let i=0;i<4;i++)game.step()
  assert.equal(a.z,z)
  assert.equal(unpackStride(seen().boots).steps,start.steps)
  assert.equal(seen().lookYaw,.45)
  assert.equal(a.yaw,0)
  act('rescue')
  assert.equal(seen().boots,undefined)
})

test('a descending steel ramp maintains the gait instead of triggering repeated landings',()=>{
  const {game,a,input,seen}=crew()
  a.x=144;a.z=29
  let last=0,reach=false
  for(let i=0;i<90;i++){
    input({move:-1});game.step()
    const foot=unpackStride(seen().boots)
    assert.equal(foot.support,'steel')
    assert.ok(foot.steps>last)
    if(foot.drop>0)reach=true
    last=foot.steps
  }
  assert.ok(reach&&a.y<9)
})

test('jump and pack braking each compress once on the displayed frame, even on duplicate packets',()=>{
  const {game,act,input,seen}=crew()
  let m,jumps=0,lands=0
  function tick(lift=0){
    input({lift});game.step()
    const pilot=seen(),at=game.s.tick*50
    m=recordPose(m,pilot,null,game.s.tick)
    m=recordPose(m,pilot,null,game.s.tick)
    for(const time of [at-25,at]){
      samplePose(m,time,.025)
      const gait=m.gait
      if(gait.jump)jumps++
      if(gait.impact){
        lands++
        assert.ok(gait.compression>0&&gait.grounded)
        assert.equal(time,at)
      }
      assert.equal(gait.step,0)
      assert.equal(gait.splash,false)
    }
  }
  tick();tick(1)
  for(let i=0;i<25;i++)tick()
  assert.equal(jumps,1);assert.equal(lands,1)
  act('jet')
  for(let i=0;i<10;i++)tick(1)
  for(let i=0;i<40;i++)tick(-1)
  assert.equal(jumps,1);assert.equal(lands,2)
  assert.equal(m.gait.compression,0)
})

test('a boot contact follows the displayed crossing and cannot repeat during extrapolation',()=>{
  const pilot={x:0,y:16,z:0,yaw:0,seat:null}
  const sample=(m,tick,steps,epoch=1)=>recordPose(m,{...pilot,z:-tick*.25,
    boots:packStride(epoch,{support:'steel',steps,bearing:0,speed:5})},null,tick)
  let m=sample(undefined,5,.92)
  samplePose(m,250,.02)
  m=sample(m,6,1.08)
  samplePose(m,265,.015);assert.equal(m.gait.step,0)
  samplePose(m,275,.01);assert.equal(m.gait.step,-1)
  for(const time of [275,300,325,350]){
    samplePose(m,time,.025);assert.equal(m.gait.step,0)
  }
  m=sample(m,7,2.07,2)
  samplePose(m,350,.025)
  assert.equal(m.gait.step,0)
  assert.equal(m.gait.impact,0)
})

test('solo navigation reports real contact, including ceilings, walls, backward travel and water entry',()=>{
  const nav=createNavigation(()=>4.2,()=>-Infinity,[],[],(x,y,z)=>z<77||y>4.6)
  let last
  const g=createGait()
  function tick(forward){
    const z=nav.player.z
    nav.walk(.02,0,forward,0,false)
    last=stride(last,nav.touching?'grass':'air',0,nav.player.z-z,0,.02)
    sampleGait(g,.02,last,nav.verticalSpeed)
  }
  for(let i=0;i<25;i++){tick(1);assert.equal(g.step,0)}
  assert.equal(g.speed,0)
  tick(-1)
  assert.ok(g.forward<-.99)
  nav.jump()
  tick(0)
  assert.ok(g.jump&&!g.grounded)
  let contacts=0
  for(let i=0;i<40;i++){
    tick(0)
    if(g.impact){contacts++;assert.equal(nav.player.y,4.2)}
  }
  assert.equal(contacts,1)
  let strokes=0
  for(let i=0;i<30;i++){
    last=stride(last,'swim',0,-.1,0,.02)
    sampleGait(g,.02,last,0)
    assert.equal(g.splash,i===0)
    assert.equal(g.step,0)
    assert.equal(g.impact,0)
    if(g.stroke)strokes++
  }
  assert.equal(strokes,1)
})

test('surface and cadence depend on support and distance, independent of display refresh',()=>{
  assert.equal(bootSurface(true,false,true,false,''),'steel')
  assert.equal(bootSurface(false,false,true,false,''),'powder')
  assert.equal(bootSurface(false,false,false,false,'Woodland'),'grass')
  assert.equal(bootSurface(false,false,false,true,'Woodland'),'step')
  assert.equal(bootSurface(false,true,false,false,'Grasslands'),'paddle')
  for(const hz of [30,60,144]){
    const g=createGait(),contacts=[]
    let s=stride(undefined,'grass',0,0,0,1/hz)
    sampleGait(g,1/hz,s,0)
    for(let i=0;i<hz*2;i++){
      s=stride(s,'grass',0,-5/hz,0,1/hz)
      sampleGait(g,1/hz,s,0)
      if(g.step)contacts.push(g.step)
    }
    assert.deepEqual(contacts,[-1,1,-1,1,-1,1])
  }
})
