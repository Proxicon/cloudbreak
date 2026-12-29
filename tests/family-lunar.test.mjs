import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {BELT,CROSSING,MOON,MOON_SEED,lunarAim} from '../src/lunar.js'
import {fields} from '../src/asteroids.js'
import {newOutposts,postPlace} from '../src/outpost.ts'
import {store,token} from '../server/storage.mjs'
import {actionSave,cursors} from '../server/action-save.mjs'

function request(g,p,op,data={}){
  const v=g.s.fleet[p.seat]
  return g.action(p.id,{op,seat:p.seat,epoch:v?.epoch,planet:p.planet,
    seq:g.active.get(p.id).seq+1,...data})
}
function controls(g,p,v,target,extra={}){
  const {yaw,pitch}=lunarAim(v.planet,v,0,0,v.lunar,target)??v
  request(g,p,'input',{yaw,pitch,move:0,strafe:0,lift:0,...extra})
}
function lock(g,p,v,target){
  const {yaw,pitch}=lunarAim(v.planet,v,0,0,v.lunar,target)
  request(g,p,'flight',{yaw,pitch})
}
function fixture(){
  const g=new Game(firstWorld()),p=g.create('Pilot','#5555aa',0)
  const rider=g.create('Rider','#ff88cc',1),home=g.create('Ground','#004422',2)
  const v=g.s.fleet[p.id+'-Kestrel']
  Object.assign(v,{x:0,z:0,y:BELT,air:true})
  for(const q of [p,rider,home]){
    g.connect(q.id)
    if(q!==home){
      Object.assign(q,{x:v.x,y:v.y,z:v.z})
      g.board(q,v)
    }
    request(g,q,'resume')
  }
  return {g,p,v,rider,home}
}
function database(t,g){
  const dir=mkdtempSync(join(tmpdir(),'cloudbreak-lunar-'))
  const db=store(dir,{admin:token(),world:g.snapshot()})
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})})
  return db
}

test('both sides of the belt share a clock but only crossing crews share a flight frame',()=>{
  const {g,p,v,rider,home}=fixture()
  assert.throws(()=>request(g,p,'warp',{planet:MOON}),/Unknown planet/)
  assert.throws(()=>request(g,rider,'flight',{yaw:0,pitch:1}),/Driver only/)
  assert.throws(()=>request(g,p,'flight',{planet:MOON,yaw:0,pitch:1}),/Planet changed/)
  lock(g,p,v,MOON)
  assert.equal(v.lunar.leg,'cross')
  const crossing=g.frame(rider.id)
  assert.deepEqual(crossing.pilots.map(q=>q.id),[p.id,rider.id])
  assert.ok(crossing.fleet.some(q=>q.id===v.id))
  assert.ok(crossing.fleet.every(q=>q.id===v.id||q.carrier===v.id))
  assert.ok(!g.frame(home.id).fleet.some(q=>q.id===v.id||q.carrier===v.id))
  for(const op of ['land','warp','exit','dock','orbitCut','drop'])
    assert.throws(()=>request(g,p,op),/guidance/)
  let steps=0
  while(v.planet===0&&steps<1300){
    controls(g,p,v,MOON)
    const y=v.y
    g.step();steps++
    if(!v.planet)assert.ok(v.y>y)
  }
  assert.ok(Math.abs(steps/20-60)<1)
  assert.equal(v.planet,MOON)
  assert.equal(g.world(MOON).terrain.seed,MOON_SEED)
  assert.deepEqual(g.frame(p.id).items,[])
  // First terrain upload can delay inputs. Ignore stale seat packets,
  // stop when their lease expires, resume on the new epoch only.
  for(let i=0;i<30;i++){
    request(g,p,'input',{epoch:v.epoch-1,planet:0,yaw:0,pitch:0,move:0,strafe:0,lift:1})
    g.step()
  }
  const waiting=v.y
  assert.equal(v.lunar.leg,'approach')
  g.step()
  assert.equal(v.y,waiting)
  for(let i=0;i<25;i++){controls(g,p,v);g.step()}
  for(let i=0;i<35;i++)g.step()
  assert.equal(v.lunar.leg,'approach')
  assert.equal(v.lunar.speed,0)
  for(let i=0;i<360&&v.lunar;i++){controls(g,p,v);g.step()}
  assert.equal(v.lunar,undefined)
  assert.equal(v.y-g.world(MOON).floor(v.x,v.z),1500)
  assert.equal(rider.planet,MOON)
  assert.equal(home.planet,0)
  assert.throws(()=>request(g,p,'warp',{planet:0}),/Home/)
  assert.throws(()=>request(g,p,'summon'),/Meridian/)
  request(g,p,'land')
  for(let i=0;i<400&&v.task;i++)g.step()
  assert.equal(v.air,false)
  request(g,rider,'exit')
  rider.stock.ilmenite=2
  request(g,rider,'rescue')
  assert.equal(rider.planet,0)
  assert.equal(rider.stock.ilmenite,2)
  Object.assign(v,{x:41625,y:1600,air:true})
  g.carry(v)
  assert.equal(lunarAim(MOON,v,0,0).hidden,true)
  lock(g,p,v,0)
  const seen=new Set()
  for(let i=0;i<2200&&v.lunar;i++){
    seen.add(v.lunar.leg)
    controls(g,p,v,0)
    g.step()
  }
  assert.deepEqual([...seen],['climb','arc','cross'])
  assert.equal(v.planet,0)
  assert.equal(v.y,BELT)
  assert.equal(v.lunar,undefined)
  assert.equal(p.seat,v.id)
  assert.equal(p.planet,0)
})

test('automatic lock needs a full second of unobstructed, fresh input and stops on steering or timeout',()=>{
  const {g,p,v}=fixture()
  request(g,p,'flight')
  for(let i=0;i<19;i++){controls(g,p,v,MOON);g.step()}
  assert.equal(v.lunar,undefined)
  controls(g,p,v,MOON,{yaw:1});g.step()
  assert.equal(v.lunarLock,undefined)
  for(let i=0;i<20;i++){controls(g,p,v,MOON);g.step()}
  assert.equal(v.lunar.leg,'cross')
  controls(g,p,v,MOON,{breakLunar:true});g.step()
  assert.ok(v.lunar.paused)
  const distance=v.y
  assert.throws(()=>request(g,p,'flight',{pitch:0,yaw:1}),/Aim/)
  g.step()
  assert.equal(v.y,distance)
  lock(g,p,v,MOON)
  for(let i=0;i<30;i++)g.step()
  assert.ok(v.lunar.paused)
  const frozen=v.y
  g.step()
  assert.equal(v.y,frozen)
  lock(g,p,v,0)
  for(let i=0;i<120&&v.lunar;i++){controls(g,p,v,0);g.step()}
  assert.equal(v.y,BELT)
  assert.equal(v.lunar,undefined)
  const b=fields(0)[0].rocks[0],{direction:d}=lunarAim(0,v,0,0)
  Object.assign(v,{x:b.x-550*d.x,y:b.y-550*d.y,z:b.z-550*d.z})
  g.carry(v)
  lock(g,p,v,MOON)
  assert.equal(v.lunar,undefined)
})

test('a transient steering gap stops the ship and a lone late command cannot restart it',()=>{
  const {g,p,v}=fixture()
  lock(g,p,v,MOON)
  for(let i=0;i<30;i++)g.step()
  assert.ok(v.lunar.paused)
  const parked=v.y
  controls(g,p,v,MOON)
  for(let i=0;i<5;i++)g.step()
  assert.equal(v.y,parked)
  controls(g,p,v,MOON)
  g.step()
  assert.ok(!v.lunar.paused&&v.y>parked)
  for(let i=0;i<30;i++)g.step()
  assert.ok(v.lunar.paused)
  request(g,p,'hold')
  request(g,p,'resume')
  for(let i=0;i<6;i++){controls(g,p,v,MOON);g.step()}
  assert.ok(v.lunar.paused)
  lock(g,p,v,MOON)
  for(let i=0;i<100;i++)g.step()
  for(let i=0;i<6;i++){controls(g,p,v,MOON);g.step()}
  assert.ok(v.lunar.paused)
})

test('SQLite recovers the hull and cargo at their position, preserving offline seats and the helm reservation',t=>{
  const {g,p,v,rider}=fixture()
  const db=database(t,g),base=cursors(g.s)
  assert.equal(db.read().schema,6)
  db.startPlay()
  const quad=g.s.fleet[p.id+'-ATV']
  g.s.industry.yard={version:1,orders:{},holds:{[v.id]:{titaniumOre:9}}}
  lock(g,p,v,MOON)
  for(let i=0;i<110;i++){controls(g,p,v,MOON);g.step()}
  assert.ok(v.y>45000)
  assert.equal(v.y,quad.y)
  db.action(actionSave(g,base),1)
  const state=db.read()
  assert.equal(state.schema,7)
  const next=new Game(state),ship=next.s.fleet[v.id]
  assert.equal(ship.y,v.y)
  assert.equal(ship.lunar.paused,true)
  const q=next.connect(rider.id)
  request(next,q,'resume')
  assert.throws(()=>request(next,q,'take'),/reserved/)
  for(let i=0;i<300;i++)next.step()
  request(next,q,'take')
  assert.equal(ship.driver,q.id)
  assert.equal(next.connect(p.id).seat,ship.id)
  assert.equal(ship.driver,q.id)
  lock(next,q,ship,MOON)
  controls(next,q,ship,MOON);next.step()
  assert.ok(ship.y>v.y)
  next.disconnect(p.id)
  assert.equal(ship.lunar.paused,false)
  next.disconnect(q.id)
  assert.equal(ship.lunar.paused,true)
  assert.deepEqual(next.s.industry.yard.holds[ship.id],{titaniumOre:9})
  const invalid=structuredClone(next.snapshot())
  invalid.fleet[v.id].lunar.meters=CROSSING+1
  assert.throws(()=>db.action(invalid,2),/Invalid lunar/)
  assert.equal(db.read().fleet[v.id].y,v.y)
})

test('empty mining ship recall survives a restart and waits above the belt when nobody is connected',t=>{
  const {g,p,rider,v,home}=fixture(),w=g.world(MOON)
  const id=home.id+'-Miner-1'
  const miner=g.s.fleet[id]={...v,id,owner:home.id,miner:true,serial:1,driver:null,
    planet:MOON,x:0,z:0,y:w.floor(0,0),air:false,last:null}
  g.s.industry.yard={version:1,orders:{},holds:{[id]:{ilmenite:6}}}
  request(g,rider,'exit')
  Object.assign(rider,{planet:MOON,x:miner.x,y:miner.y,z:miner.z,seat:id})
  g.disconnect(rider.id)
  assert.throws(()=>request(g,home,'recall',{target:id}),/occupied/)
  g.rescue(rider)
  request(g,home,'recall',{target:id})
  for(let i=0;i<360;i++)g.step()
  assert.equal(miner.lunar.leg,'cross')
  const before=miner.lunar.meters
  request(g,home,'recall',{target:id})
  assert.equal(miner.lunar.meters,before)
  assert.deepEqual(g.frame(home.id).lunarRecall,[{id,leg:'cross',meters:before}])
  assert.equal(g.frame(p.id).lunarRecall,undefined)
  const db=database(t,g)
  const next=new Game(db.read()),ship=next.s.fleet[id]
  assert.equal(ship.lunar.meters,before)
  for(let i=0;i<1100&&ship.lunar;i++)next.step()
  assert.ok(Math.abs(next.s.tick/20-60)<10)
  assert.equal(ship.lunar,undefined)
  assert.equal(ship.planet,0)
  assert.equal(ship.y,BELT)
  assert.equal(ship.task,undefined)
  assert.equal(next.s.industry.yard.holds[id].ilmenite,6)
  const owner=next.connect(home.id)
  request(next,owner,'recall',{target:id})
  assert.equal(ship.task.kind,'recall')
  assert.equal(ship.lunar,undefined)
})

test('an owner can move while their Kestrel flies back and picks a clear local berth',()=>{
  const {g,home}=fixture(),w=g.world(MOON),ship=g.s.fleet[home.id+'-Kestrel']
  Object.assign(ship,{planet:MOON,x:0,y:w.floor(0,0),z:0,air:false})
  g.carry(ship)
  request(g,home,'recall')
  const earlier=home.x
  for(let i=0;i<1300&&ship.lunar;i++){
    if(i<12)request(g,home,'input',{move:0,lift:0,strafe:1,yaw:0,pitch:0})
    g.step()
  }
  assert.ok(Math.abs(home.x-earlier)>1)
  assert.equal(ship.planet,0)
  assert.equal(ship.lunarRecall,undefined)
  assert.equal(ship.task?.kind,'recall')
  for(let i=0;i<260&&ship.task;i++)g.step()
  assert.equal(ship.task,undefined)
  assert.equal(ship.air,false)
  assert.ok(Math.hypot(ship.x-home.x,ship.z-home.z)<125)
  assert.ok(Math.abs(g.s.tick/20-60)<5)
})

// Install real linked parts in a disposable authoritative world. Keep the
// station owner distinct from the visitor at the controls.
function outpost(f,x=0,z=0,pads=1){
  const {g,p,home}=f,w=g.world(MOON),s=g.s
  const modules=w.p.modules??=[],state=s.industry.outposts=newOutposts()
  s.schema=9
  const station=(k,u,r)=>{
    const base='base-'+s.nextId++
    s.industry.bases[base]={id:base,owner:home.id,planet:MOON,shared:false,build:false}
    const m={x:u,z,y:w.floor(u,z),k,r,hp:170,open:false,material:'stone',lunar:true,owner:home.id,base,uid:'part-'+s.nextId++}
    modules.push(m)
    postPlace({state,modules,actor:home.id,planet:MOON,pos:m},m)
    return m
  }
  const beacon=station(13,x,0)
  const decks=Array.from({length:pads},(_,i)=>station(14,x+(i?-64:48),i?3:1))
  const site=state.sites[0]
  site.name='Silver Gorge'
  site.access='invited'
  site.grants[p.id]=['visit']
  state.selected[p.id]=site.id
  return {site,beacon,decks,state}
}
function above(g,v,x=0,z=0){
  Object.assign(v,{planet:MOON,x,z,y:g.world(MOON).floor(x,z)+1500,air:true})
  g.carry(v)
}
function crossEnd(g,p,v){
  v.lunar.meters=CROSSING-.1
  v.y=BELT+v.lunar.meters
  g.carry(v)
  controls(g,p,v);g.step()
  assert.equal(v.planet,MOON)
}

test('an authorised far-side flight arcs above the Moon with a passenger and the original cargo',()=>{
  const f=fixture(),{g,p,v,rider,home}=f
  const {beacon}=outpost(f,41625,0,0)
  g.disconnect(home.id)
  g.s.industry.yard={version:1,orders:{},holds:{[v.id]:{ilmenite:100,ironOre:40}}}
  lock(g,p,v,MOON)
  assert.equal(v.lunar.beacon,beacon.uid)
  const wire=g.frame(p.id)
  assert.equal(wire.beaconName,'Silver Gorge')
  assert.equal(g.frame(rider.id,wire.fleet).beaconName,undefined)
  assert.equal(wire.fleet.find(o=>o.id===v.id).lunar.beacon,true)
  crossEnd(g,p,v)
  let arc=0
  for(let i=0;v.lunar&&i<1200;i++){
    if(v.lunar.leg==='arc'){arc++;assert.equal(v.y,11000)}
    controls(g,p,v);g.step()
    assert.equal(rider.planet,MOON)
    assert.equal(rider.x,v.x)
    assert.equal(rider.z,v.z)
    assert.equal(g.s.schema,9)
  }
  assert.ok(arc>600)
  assert.equal(v.lunar,undefined)
  assert.deepEqual([v.x,v.y,v.z],[beacon.x,beacon.y+1500,beacon.z])
  assert.deepEqual(g.s.industry.yard.holds[v.id],{ilmenite:100,ironOre:40})
})

test('loss during a paused crossing waits for F, diverts without a reset, and loss on approach stops',()=>{
  const f=fixture(),{g,p,v}=f,{site,beacon}=outpost(f,1450)
  lock(g,p,v,MOON)
  for(let i=0;i<25;i++){controls(g,p,v);g.step()}
  request(g,p,'flight')
  const meters=v.lunar.meters
  site.grants[p.id]=[]
  g.step()
  assert.equal(v.lunar.meters,meters)
  assert.ok(v.lunar.paused)
  lock(g,p,v,MOON)
  controls(g,p,v);g.step()
  assert.ok(v.lunar.meters>meters)
  assert.equal(v.lunar.beacon,undefined)
  assert.match(p.groundNotice.message,/usual Moon/)
  site.grants[p.id]=['visit']
  crossEnd(g,p,v)
  assert.equal(v.lunar.leg,'approach')
  assert.equal(v.x,0)
  // A fresh flight receives the restored destination.
  const other=fixture(),b=outpost(other,beacon.x)
  lock(other.g,other.p,other.v,MOON)
  crossEnd(other.g,other.p,other.v)
  for(let i=0;i<120&&other.v.lunar.leg==='arc';i++){controls(other.g,other.p,other.v);other.g.step()}
  assert.equal(other.v.lunar.leg,'approach')
  const y=other.v.y
  b.beacon.hp=0
  controls(other.g,other.p,other.v);other.g.step()
  assert.equal(other.v.y,y)
  assert.equal(other.v.air,true)
  assert.equal(other.v.lunar,undefined)
  assert.match(other.p.groundNotice.message,/unavailable/)
})

test('a pad is reserved once, can be cancelled or blocked, and a parked ship stays put after restart',t=>{
  const f=fixture(),{g,p,v,home,rider}=f,{site,decks}=outpost(f)
  const [pad]=decks
  above(g,v)
  const miner={...g.s.fleet[home.id+'-Kestrel'],id:home.id+'-Miner-1',serial:1,miner:true}
  g.s.fleet[miner.id]=miner
  above(g,miner,120)
  Object.assign(home,{planet:MOON,x:miner.x,y:miner.y,z:miner.z})
  g.board(home,miner)
  assert.throws(()=>request(g,rider,'land'),/Driver only/)
  request(g,p,'land',{pad:'bogus',x:8000})
  assert.equal(v.task.pad,pad.uid)
  request(g,home,'land')
  assert.equal(miner.task,undefined)
  assert.match(home.groundNotice.message,/occupied/)
  request(g,p,'cancel')
  request(g,home,'land')
  assert.equal(miner.task.pad,pad.uid)
  g.disconnect(home.id)
  assert.equal(miner.task,undefined)
  request(g,p,'land')
  const restart=new Game(structuredClone(g.snapshot()))
  assert.equal(restart.s.fleet[v.id].task,undefined)
  assert.equal(restart.s.fleet[v.id].air,true)
  const walker=g.create('Walker','#7788cc',0)
  g.connect(walker.id)
  Object.assign(walker,{planet:MOON,x:pad.x+19,y:pad.y+.18,z:pad.z})
  g.step()
  assert.equal(v.task,undefined)
  assert.match(p.groundNotice.message,/occupied/)
  g.disconnect(walker.id)
  request(g,p,'land')
  site.grants[p.id]=[]
  g.step()
  assert.equal(v.task,undefined)
  assert.match(p.groundNotice.message,/unavailable/)
  site.grants[p.id]=['visit']
  request(g,p,'land')
  for(let i=0;i<400&&v.task;i++)g.step()
  assert.equal(v.pad,pad.uid)
  assert.equal(v.air,false)
  assert.deepEqual([v.x,v.y,v.z,v.yaw],[pad.x,pad.y+.18,pad.z,Math.PI/2])
  assert.equal(rider.y,v.y)
  const db=database(t,g)
  const loaded=new Game(db.read()),parked=loaded.s.fleet[v.id]
  loaded.step()
  assert.equal(parked.pad,pad.uid)
  assert.equal(parked.y,pad.y+.18)
  const invalid=structuredClone(loaded.snapshot())
  invalid.fleet[v.id].pad='part-999999'
  assert.throws(()=>new Game(invalid),/lunar checkpoint/)
  site.grants[p.id]=[]
  // Save every tick of spool and takeoff, including the first movement
  // below the flight solver's 35 cm airborne threshold.
  const base=cursors(g.s)
  db.startPlay()
  for(let i=0;i<45&&!v.air;i++){
    controls(g,p,v,0,{lift:1});g.step()
    db.action(actionSave(g,base),i+1)
    if(v.y!==pad.y+.18)assert.equal(v.pad,undefined)
  }
  assert.equal(v.air,true)
  assert.equal(v.pad,undefined)
})

test('a second deck handles overflow and a padless beacon leaves space for a normal landing',()=>{
  const f=fixture(),{g,p,v,home}=f,{decks}=outpost(f,0,0,2)
  above(g,v)
  const other=g.s.fleet[home.id+'-Kestrel']
  Object.assign(other,{x:decks[0].x,y:decks[0].y+.18,z:decks[0].z,air:false,planet:MOON})
  request(g,p,'land')
  assert.equal(v.task.pad,decks[1].uid)
  request(g,p,'cancel')
  const b=fixture()
  outpost(b,0,0,0)
  above(b.g,b.v)
  request(b.g,b.p,'land')
  assert.ok(b.v.task)
  assert.ok(Math.hypot(b.v.task.to.x,b.v.task.to.z)>20)
  for(let i=0;i<400&&b.v.task;i++)b.g.step()
  assert.equal(b.v.air,false)
  assert.equal(b.v.pad,undefined)
})

test('a loaded tanker follows a beacon landing, while a parked tank or flooded deck diverts it',()=>{
  const f=fixture(),{g,p,v}=f,{decks}=outpost(f,0,0,2)
  const [first,second]=decks,w=g.world(MOON)
  above(g,v)
  const attached={id:'tanker-'+g.s.nextId++,ship:v.id,waterL:50000,open:false}
  const parked={id:'tanker-'+g.s.nextId++,planet:MOON,x:first.x+10,y:first.y,z:first.z,yaw:0,
    feet:[0,0,0,0],open:false,waterL:5000}
  g.s.tankers.push(attached,parked)
  request(g,p,'land')
  assert.equal(v.task.pad,second.uid)
  request(g,p,'cancel')
  parked.x+=200
  assert.equal(w.exchange(first.x,first.z,-16),-16)
  request(g,p,'land')
  assert.equal(v.task.pad,second.uid)
  for(let i=0;i<400&&v.task;i++)g.step()
  assert.equal(v.pad,second.uid)
  assert.equal(attached.ship,v.id)
  assert.equal(attached.waterL,50000)
  assert.equal(parked.waterL,5000)
})

test('a visitor can recall a parked ship off a revoked pad to clear ground nearby',()=>{
  const f=fixture(),{g,p,v,rider}=f,{decks,site}=outpost(f)
  above(g,v)
  request(g,p,'land')
  for(let i=0;i<400&&v.task;i++)g.step()
  assert.equal(v.pad,decks[0].uid)
  request(g,rider,'exit')
  request(g,p,'exit')
  site.grants[p.id]=[]
  Object.assign(p,{x:126,y:g.world(MOON).floor(126,0),z:0})
  request(g,p,'recall')
  assert.equal(v.task.kind,'recall')
  assert.equal(v.task.jump,undefined)
  const goal=v.task.to
  for(let i=0;i<400&&v.task;i++)g.step()
  assert.equal(v.pad,undefined)
  assert.equal(v.air,false)
  assert.deepEqual([v.x,v.y,v.z],[goal.x,goal.y,goal.z])
})

test('a pad just across lunar longitude wrap is a short local approach',()=>{
  const f=fixture(),{g,p,v}=f,{beacon,decks}=outpost(f,41592)
  const [pad]=decks
  pad.x-=83250
  pad.y=g.world(MOON).floor(pad.x,pad.z)
  above(g,v,beacon.x)
  const walker=g.create('Walker','#7788cc',0)
  g.connect(walker.id)
  Object.assign(walker,{planet:MOON,x:pad.x+83250-16,y:pad.y+.18,z:0})
  request(g,p,'land')
  assert.equal(v.task,undefined)
  g.disconnect(walker.id)
  request(g,p,'land')
  assert.equal(v.task?.pad,pad.uid)
  assert.ok(v.task.duration<200)
  for(let i=0;i<200&&v.task;i++){
    g.step()
    assert.ok(Math.abs(v.x)>41500)
  }
  assert.equal(v.pad,pad.uid)
  assert.equal(v.x,pad.x)
})
