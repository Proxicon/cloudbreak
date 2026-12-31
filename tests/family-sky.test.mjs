import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {store} from '../server/storage.mjs'
import {packCaves,unpackCaves} from '../server/cave-runs.mjs'
import {hourAt,adjustSky,morning,windTime} from '../src/sky-clock.js'

test('clock crosses midnight continuously, spends 90 minutes in daylight and pauses without drift',()=>{
  const noon=adjustSky(morning,0,'hour',12)
  const day=120*1200
  assert.ok(Math.abs(hourAt(noon,day)-12)<.00001)
  assert.ok(Math.abs(hourAt(noon,day*3/8)-18)<.00001)
  assert.ok(hourAt(noon,day/2-1)>23.99&&hourAt(noon,day/2+1)<.01)
  const frozen=adjustSky(noon,5000,'paused',true)
  assert.equal(hourAt(frozen,day),hourAt(noon,5000))
  const slow=adjustSky(frozen,day,'cycle',240)
  const live=adjustSky(slow,day*2,'paused',false)
  assert.equal(hourAt(live,day*2),frozen.hour)
  assert.ok(hourAt(live,day*2+100)>frozen.hour)
})

test('wind travel survives a late join, a stopped sun and changes in speed',()=>{
  const stopped=adjustSky(morning,200,'wind',0)
  assert.equal(windTime(stopped,500),10)
  const dark=adjustSky(stopped,500,'hour',0)
  const fast=adjustSky(dark,700,'wind',2)
  assert.equal(windTime(fast,800),20)
  assert.equal(windTime(structuredClone(fast),800),20)
})

test('manual flight samples the shared storm while the passenger and ground pilot remain steady',()=>{
  const state=firstWorld(),game=new Game(state)
  const players=['Alpha','Bravo','Delta'].map((name,i)=>game.create(name,'#88ccdd',i))
  const ship=state.fleet[players[0].id+'-Kestrel']
  Object.assign(ship,{x:660,z:-780,y:64,air:true})
  for(const p of players){
    game.connect(p.id);Object.assign(p,{x:660,z:-780,y:64})
  }
  const [pilot,guest,walker]=players
  game.board(pilot,ship);game.board(guest,ship)
  state.tick=3000
  game.action(pilot.id,{op:'resume',seq:1,seat:ship.id,epoch:ship.epoch})
  game.action(pilot.id,{op:'input',seq:2,move:0,lift:0,strafe:0,pitch:0,yaw:0,seat:ship.id,epoch:ship.epoch})
  game.step()
  const drift=Math.hypot(ship.x-660,ship.z+780)
  assert.ok(drift>0&&drift<.12,JSON.stringify({drift}))
  assert.equal(guest.seat,ship.id)
  assert.ok(Math.hypot(walker.x-660,walker.z+780)<.00001)
  assert.deepEqual(game.frame(pilot.id).sky,game.frame(guest.id).sky)
})

test('shared planet controls work from any seat, validate input and survive reload',()=>{
  const s=firstWorld()
  s.planets[2]={...structuredClone(s.planets[0]),id:2,seed:-40005532,hydro:undefined}
  const g=new Game(s),p=g.create('Test','#cccccc',0),q=g.create('Guest','#33ffee',1)
  g.connect(p.id);g.connect(q.id)
  const ship=s.fleet[p.id+'-Kestrel']
  Object.assign(p,{x:ship.x,y:ship.y,z:ship.z})
  g.board(p,ship)
  let seq=0
  function sky(who,key,value,planet=0){
    return g.action(who.id,{op:'sky',seq:++seq,seat:who.seat,epoch:s.fleet[who.seat]?.epoch,planet,key,value})
  }
  assert.throws(()=>sky(q,'hour',0,2),/Planet/)
  assert.throws(()=>sky(q,'cycle',0),/Unknown/)
  assert.throws(()=>sky(q,'__proto__',true),/Unknown/)
  assert.throws(()=>sky(q,'wind',Infinity),/Unknown/)
  sky(p,'hour',0);sky(q,'paused',true)
  assert.equal(g.frame(q.id).sky.hour,0)
  assert.equal(g.frame(p.id).sky.paused,true)
  assert.equal(g.world(2).p.sky.paused,false)
  assert.deepEqual(new Game(structuredClone(g.snapshot())).world(0).p.sky,g.frame(p.id).sky)
})

test('Kestrel spools up and reserves orbital acceleration for pitched cruise, pilot and passenger skydive, steer and land',t=>{
  const g=new Game(firstWorld()),s=g.s,p=g.create('Pilot','#fffaaa',0),q=g.create('Guest','#33ffee',1)
  const ship=s.fleet[p.id+'-Kestrel']
  Object.assign(ship,{x:1800,z:900})
  const floor=ship.y=g.ground(ship)
  for(const rider of [p,q]){
    g.connect(rider.id)
    Object.assign(rider,{x:ship.x,y:ship.y,z:ship.z})
    g.board(rider,ship)
  }
  let seq=0
  const input=(pilot,op,args={})=>g.action(pilot.id,{seq:++seq,op,seat:pilot.seat,epoch:s.fleet[pilot.seat]?.epoch,...args})
  input(p,'resume')
  function fly(lift,pitch=0){
    input(p,'input',{lift,move:0,strafe:0,pitch,yaw:0,boost:true})
    const y=ship.y
    s.tick++;g.motion(null,ship,g.active.get(p.id))
    return ship.y-y
  }
  for(let i=0;i<18;i++)assert.equal(fly(1),0)
  assert.ok(ship.spool>.8&&!ship.air)
  for(let i=0;i<100;i++)assert.ok(fly(1)<=1.201)
  assert.ok(ship.air&&ship.y>floor+40)
  ship.y=2200
  for(let i=0;i<80;i++)assert.ok(Math.abs(fly(-1))<=1.201)
  assert.ok(ship.y<2180&&!ship.orbit)
  ship.y=710
  input(p,'flight')
  for(let i=0;i<10;i++){fly(0,1.42);assert.equal(ship.orbit,0)}
  let boosted=false,ticks=0
  while(ship.y<18000&&ticks++<680){
    const y=ship.y,delta=fly(0,1.42)
    if(y<=1000)assert.equal(ship.orbit,0)
    if(y>3000&&delta>90)boosted=true
    if(Math.abs(y-18000)<100)assert.ok(delta<21)
  }
  t.diagnostic('Cruise transit '+ticks/20+' seconds')
  assert.ok(boosted&&ship.y>=18000)
  assert.ok(fly(1,1.42)<=1.201&&!ship.orbit)
  assert.ok(Math.abs(fly(-1,1.42))<=1.201&&!ship.orbit)
  input(p,'flight')
  input(q,'exit')
  assert.ok(ship.driver===p.id&&!q.jet)
  input(p,'exit')
  assert.ok(!p.jet&&p.y>=18000)
  for(let i=0;i<22;i++)g.step()
  assert.ok(g.frame(p.id).pilots.find(r=>r.id===q.id).vy< -7)
  input(q,'jet');assert.ok(q.jet&&q.vy===0)
  input(p,'input',{lift:0,move:1,strafe:0,pitch:0,yaw:0})
  const z=p.z
  ticks=22
  const phases=new Set()
  while(p.y>g.ground(p)+.01&&!p.swim&&ticks++<3400){
    s.tick++;g.motion(p,null,g.active.get(p.id))
    if(p.flare)phases.add(p.flare)
  }
  assert.ok(phases.has(1)&&phases.has(3)&&phases.has(9)&&!p.jet)
  t.diagnostic('Skydive '+ticks/20+' seconds')
  assert.ok(ticks>=2400&&ticks<=3000&&p.z<z)
  assert.equal(p.vy,0)
})

test('over 240k voids keep growing and reload with exact head and delta indices',()=>{
  const s=firstWorld(),rows=s.planets[0].caves=[]
  for(let x=260;x<320;x++)for(let z=80;z<130;z++)for(let y=-150;y< -70;y++)
    rows.push([x,y,z,y===-150?-598.125:-10000])
  const g=new Game(s),w=g.world(0),start=w.cells.size
  assert.ok(start>=240000)
  assert.ok(w.drill({x:1100,y:-401,z:320,yaw:0,pitch:0,power:43}))
  assert.ok(w.cells.size>start)
  assert.deepEqual(unpackCaves(packCaves(rows,start)),rows.slice(start))
  const dir=mkdtempSync(join(tmpdir(),'family-runs-'))
  const db=store(dir,{admin:'test',world:firstWorld()})
  try{
    db.save(g.snapshot())
    assert.deepEqual(db.read().planets[0].caves,rows)
  }finally{db.close();rmSync(dir,{recursive:true})}
})

test('Home to Frostfall recall stages both rings, resumes mid-jump and lands with cargo',()=>{
  const s=firstWorld()
  s.planets[2]={...structuredClone(s.planets[0]),id:2,seed:-40005532,hydro:undefined}
  const g=new Game(s),p=g.create('Pilot','#ffffaa',0),guest=g.create('Guest','#ddddff',1)
  g.connect(p.id);g.connect(guest.id)
  const ship=s.fleet[p.id+'-Kestrel'],w=g.world(2)
  Object.assign(p,{planet:2,x:10,z:650,y:Math.max(w.floor(10,650),w.water(10,650))})
  g.action(p.id,{op:'recall',planet:2,seat:null,seq:1})
  assert.equal(ship.planet,0)
  assert.equal(g.frame(guest.id).events.find(e=>e.type==='recallRift').entering,false)
  assert.throws(()=>g.recall(p,ship,w),/occupied/)
  const next=new Game(structuredClone(g.snapshot()))
  next.connect(p.id);next.connect(guest.id)
  const pilot=next.s.players[p.id],v=next.s.fleet[ship.id]
  for(let i=0;i<14;i++)next.step()
  assert.equal(v.planet,2)
  assert.equal(v.y-v.task.to.y,1000)
  assert.ok(!next.frame(guest.id).fleet.some(o=>o.id===v.id))
  assert.equal(next.frame(p.id).events.filter(e=>e.type==='recallRift'&&e.entering).length,1)
  assert.equal(next.frame(guest.id).events.length,0)
  for(let i=0;i<65;i++)next.step()
  assert.ok(v.y>v.task.to.y&&v.y<v.task.jump.y)
  const landing=new Game(structuredClone(next.snapshot()))
  landing.connect(pilot.id)
  for(let i=0;i<85;i++)landing.step()
  const landed=landing.s.fleet[ship.id]
  assert.ok(!landed.task&&!landed.air&&landed.recalled)
  assert.equal(landing.frame(p.id).boardable[0],landed.id)
  assert.equal(Object.values(landing.s.fleet).filter(c=>c.carrier===ship.id&&c.planet===2&&c.y===landed.y).length,4)
  landing.board(landing.s.players[p.id],landed)
  assert.equal(landed.driver,p.id)
})

test('rescue into Meridian reserves the bay and keeps the arrival below the roof',()=>{
  const g=new Game(firstWorld()),s=g.s,p=g.create('Pilot','#ffffaa',0)
  const a=s.fleet.meridian,v=s.fleet[p.id+'-Kestrel']
  Object.assign(p,{x:a.x+230,z:a.z+310,y:a.y+20})
  g.connect(p.id)
  g.recall(p,v,g.world(0))
  assert.equal(v.task.dock,a.id)
  assert.ok(v.task.jump.y<a.y+100)
  for(let i=0;i<90;i++)g.step()
  assert.equal(v.docked,a.id)
  assert.equal(v.y,a.y+20)
  assert.equal(g.frame(p.id).boardable[0],v.id)
})
