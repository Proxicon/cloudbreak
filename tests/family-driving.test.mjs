import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,existsSync,mkdirSync,copyFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {store} from '../server/storage.mjs'
import {garageKinds} from '../src/garage.ts'
import {fleetLink,receiveFleet} from '../src/crew-fleet.js'

function crew(count=2,seed){
  const state=firstWorld()
  if(seed!==undefined)state.planets[1]={...structuredClone(state.planets[0]),id:1,seed,hydro:undefined}
  const g=new Game(state)
  const pilots=Array.from({length:count},(_,i)=>{
    const p=g.create('Scout'+i,'#7799bb',i%2)
    g.connect(p.id)
    return p
  })
  return {g,pilots,f:g.s.fleet,w:g.world(0)}
}
function put(g,p,x=252,z=100,planet=0){
  const y=g.world(planet).floor(x,z)
  Object.assign(p,{planet,x,y,z,yaw:0,jet:false,swim:false,vy:0})
}
function act(g,p,op,args={}){
  return g.action(p.id,{op,seq:g.active.get(p.id).seq+1,seat:p.seat,
    epoch:g.s.fleet[p.seat]?.epoch,planet:p.planet,...args})
}
function step(g,n=1){for(let i=0;i<n;i++)g.step()}
const input=(g,p,args={})=>act(g,p,'input',{move:1,strafe:0,lift:0,yaw:0,pitch:0,...args})
function deploy(g,p,kind){
  act(g,p,'groundCall',{kind})
  step(g,g.s.groundCalls[p.id].until-g.s.tick)
  const v=g.s.fleet[p.id+'-'+kind]
  assert.ok(v&&!v.carrier&&!v.lock,p.groundNotice?.message)
  return v
}
function board(g,p,v){
  Object.assign(p,{planet:v.planet,x:v.x+3,y:v.y,z:v.z})
  act(g,p,'board',{target:v.id})
}
function plain(w,y=10){
  w.terrain.height=w.floor=()=>y
  w.water=w.ice=()=>-10000
}

test('a 16-pilot world has 48 personal choices without spawning any or consuming a bay',()=>{
  const {g,pilots,f}=crew(16)
  assert.throws(()=>g.create('Another','#112233',0),/full/)
  for(const p of pilots){
    const frame=g.frame(p.id)
    assert.deepEqual(frame.garage.map(o=>o.kind),garageKinds)
    assert.ok(frame.garage.every(o=>o.status==='Stored'))
    assert.ok(frame.fleet.every(o=>!garageKinds.includes(o.kind)))
    assert.equal(frame.fleet.filter(o=>o.carrier===p.id+'-Kestrel').length,4)
  }
  const [a,b]=pilots
  put(g,a);put(g,b,254)
  act(g,a,'groundCall',{kind:'Kudu'})
  act(g,b,'groundCall',{kind:'Kudu'})
  const [first,second]=[a,b].map(p=>g.s.groundCalls[p.id].site)
  assert.ok(Math.hypot(first.x-second.x,first.z-second.z)>=32)
  step(g,99)
  assert.ok(!f[a.id+'-Kudu'])
  assert.equal(g.frame(a.id).garage[0].status,'Arriving')
  step(g,1)
  assert.equal(Object.values(f).filter(v=>v.kind==='Kudu').length,2)
  for(const p of [a,b]){
    assert.equal(f[p.id+'-Kudu'].carrier,p.id+'-Kestrel')
    assert.equal(g.frame(p.id).garage[0].stage,'approach')
  }
  step(g,128)
  for(const p of [a,b]){
    const vehicle=f[p.id+'-Kudu']
    assert.equal(vehicle.owner,p.id)
    assert.equal(vehicle.carrier,null)
    assert.equal(f[p.id+'-ATV'].carrier,p.id+'-Kestrel')
    assert.equal(g.frame(p.id).garage[0].status,'Parked')
  }
})

test('deliveries validate intent, reserve and recheck the source and keep blocked cargo in the bay',()=>{
  // Keep the fetch corridor clear until we deliberately flood the deployment
  // site. A random outcrop can otherwise correctly stop the earlier flight.
  const {g,pilots:[a,b],w,f}=crew(2,-11)
  put(g,a);put(g,b,321)
  assert.throws(()=>act(g,a,'groundCall',{kind:'ATV'}),/current planet/)
  assert.throws(()=>act(g,a,'groundCall',{kind:'Kudu',planet:4}),/current planet/)
  assert.throws(()=>act(g,a,'groundCall',{kind:'Kudu',target:b.id+'-Kudu'}),/own vehicle/)
  a.jet=true
  assert.throws(()=>act(g,a,'groundCall',{kind:'Kudu'}),/solid/)
  a.jet=false
  const v=deploy(g,a,'Kudu')
  step(g,15)
  const source={x:v.x,z:v.z,planet:v.planet,epoch:v.epoch}
  put(g,a,325)
  act(g,a,'groundCall',{kind:'Kudu',x:-80000})
  assert.ok(Math.abs(g.s.groundCalls[a.id].site.x-a.x)<=32)
  assert.throws(()=>act(g,a,'groundCall',{kind:'Springbok'}),/delivery/)
  assert.throws(()=>act(g,b,'groundCancel'),/No vehicle/)
  assert.throws(()=>board(g,b,v),/closer/)
  act(g,a,'groundCancel')
  assert.throws(()=>act(g,a,'groundCall',{kind:'Kudu'}),/delivery/)
  step(g,12)
  act(g,a,'groundCall',{kind:'Kudu'})
  step(g,86)
  assert.ok(g.frame(a.id).events.some(e=>e.type==='groundRift'&&!e.entering&&e.vehicle===v.id))
  const {site}=g.s.groundCalls[a.id]
  put(g,b,site.x,site.z)
  step(g,14)
  assert.match(a.groundNotice.message,/blocked/)
  for(const [k,n] of Object.entries(source))assert.equal(v[k],n)
  assert.equal(g.s.groundCalls[a.id],undefined)
  const land=g.world(1)
  plain(land)
  put(g,a,401,450,1)
  act(g,a,'groundCall',{kind:'Kudu'})
  step(g,227)
  const ship=f[a.id+'-Kestrel']
  assert.equal(v.carrier,ship.id)
  assert.equal(v.lock,ship.id)
  assert.equal(ship.task.kind,'deploy')
  land.water=()=>19
  step(g)
  assert.equal(v.planet,1)
  assert.equal(v.carrier,ship.id)
  assert.equal(v.lock,undefined)
  assert.match(a.groundNotice.message,/blocked.*aboard/)
  assert.throws(()=>act(g,a,'groundCall',{kind:'Pangolin'}),/solid/)
  land.water=()=>-1000
  put(g,a,401,450,1)
  act(g,a,'groundCall',{kind:'Kudu'})
  assert.equal(ship.task.stage,'approach')
  step(g,128)
  assert.equal(v.planet,1)
  assert.equal(v.epoch,source.epoch+1)
  assert.equal(g.frame(b.id).fleet.some(o=>o.id===v.id),false)
  assert.equal(g.frame(a.id).fleet.filter(o=>o.id===v.id).length,1)
  assert.equal(Object.values(f).filter(o=>o.kind==='Kudu').length,1)
  assert.equal(f[a.id+'-ATV'].planet,ship.planet)
})

test('crew chairs survive reload, a lost pilot is held for 15 s, and nobody is recalled inside',()=>{
  const {g,pilots:[a,b,c,d,e]}=crew(5)
  put(g,a)
  const v=deploy(g,a,'Kudu')
  assert.throws(()=>board(g,b,v),/owner/)
  for(const p of [a,b,c,d])board(g,p,v)
  assert.deepEqual([a,b,c,d].map(p=>p.chair),[0,1,2,3])
  assert.throws(()=>board(g,e,v),/Full/)
  assert.throws(()=>act(g,a,'groundCall',{kind:'Pangolin'}),/solid/)
  g.disconnect(a.id)
  assert.throws(()=>act(g,b,'take'),/reserved/)
  assert.throws(()=>board(g,e,v),/Full/)
  const again=new Game(structuredClone(g.snapshot()))
  for(const p of [a,b,c,d])again.connect(p.id)
  assert.equal(again.s.fleet[v.id].driver,a.id)
  assert.deepEqual(again.frame(a.id).pilots.map(p=>p.chair),[0,1,2,3])
  again.disconnect(a.id)
  step(again,299)
  const players=again.s.players
  assert.equal(players[a.id].seat,v.id)
  assert.throws(()=>act(again,players[b.id],'take'),/reserved/)
  step(again)
  assert.equal(players[a.id].seat,null)
  act(again,players[b.id],'take')
  assert.equal(players[b.id].chair,0)
  again.connect(a.id)
  assert.throws(()=>act(again,players[a.id],'groundCall',{kind:'Kudu'}),/step out/)
  for(const p of [b,c])act(again,players[p.id],'exit')
  again.disconnect(d.id)
  assert.equal(again.frame(a.id).garage[0].status,'Reserved')
  step(again,300)
  assert.equal(again.frame(a.id).garage[0].status,'Parked')
  assert.equal(players[d.id].seat,null)
  assert.equal(again.connect(d.id).planet,0)
})

test('a shared public fleet keeps private garage status and each socket history separate',()=>{
  const {g,pilots:[a,b]}=crew()
  const first=fleetLink(),second=fleetLink()
  put(g,a)
  const car=deploy(g,a,'Springbok')
  const frame=g.frame(a.id)
  first(frame,true)
  board(g,a,car)
  step(g)
  const own=g.frame(a.id),other=g.frame(b.id,own.fleet)
  const wire=own.fleet.map(v=>JSON.stringify(v))
  first(own,false,wire)
  second(other,true,wire)
  assert.equal(own.fleet,undefined)
  assert.equal(own.garage[1].status,'Occupied')
  assert.equal(other.garage[1].status,'Stored')
  assert.equal(other.pilots.find(q=>q.id===a.id).groundNotice,undefined)
  assert.ok(receiveFleet(own,frame))
  assert.deepEqual(own.fleet,other.fleet)
  assert.equal(other.fleet.find(v=>v.id===car.id).driver,a.id)
  assert.equal(frame.fleet.find(v=>v.id===car.id).driver,null)
})

test('the last passenger leaving cannot cancel the disconnected pilot hold',()=>{
  const {g,pilots:[a,b]}=crew()
  put(g,a)
  const v=deploy(g,a,'Kudu')
  board(g,a,v);board(g,b,v)
  act(g,a,'exit')
  act(g,b,'take')
  board(g,a,v)
  g.disconnect(b.id)
  act(g,a,'exit')
  assert.equal(v.claimAt,g.s.tick+300)
  assert.throws(()=>board(g,a,v),/owner|reserved/)
  assert.equal(g.connect(b.id).chair,0)
  assert.equal(v.driver,b.id)
})

test('the server owns steering, wheel poses and brake hold across stale controls and reload',()=>{
  const {g,pilots:[a,b],w}=crew()
  plain(w)
  put(g,a)
  const v=deploy(g,a,'Pangolin')
  board(g,a,v);board(g,b,v)
  act(g,a,'resume');act(g,b,'resume')
  for(const p of [b,a]){
    const args=p===b?{}:{planet:2}
    input(g,p,args)
    step(g)
  }
  assert.equal(v.z,93)
  input(g,a,{epoch:v.epoch-1})
  step(g)
  assert.equal(v.z,93)
  assert.equal(g.frame(a.id).applied,undefined)
  assert.equal(g.frame(b.id).applied,undefined)
  assert.throws(()=>input(g,a,{strafe:Infinity}),/controls/)
  for(let i=0;i<25;i++){
    input(g,a,{strafe:.42,yaw:1.5})
    step(g)
  }
  assert.deepEqual(g.frame(a.id).applied,{seq:g.active.get(a.id).seq,tick:g.s.tick})
  assert.ok(v.x>252&&v.z<92&&v.yaw<-.1)
  assert.equal(b.x,v.x)
  assert.equal(b.yaw,v.yaw)
  const remote=g.frame(b.id).fleet.find(o=>o.id===v.id)
  assert.equal(remote.road,undefined)
  assert.equal(remote.drive.travel.length,6)
  assert.ok(remote.drive.speed>2)
  const snapshot=structuredClone(g.snapshot())
  const again=new Game(snapshot)
  assert.equal(again.connect(a.id).seat,v.id)
  assert.equal(again.s.fleet[v.id].road.spin,v.road.spin)
  step(g,7)
  const stopped={x:v.x,z:v.z,yaw:v.yaw}
  step(g,4)
  for(const [k,n] of Object.entries(stopped))assert.equal(v[k],n)
  assert.equal(v.road.speed,0)
  for(let i=0;i<16;i++){input(g,a);step(g)}
  assert.ok(v.road.speed>2)
  for(let i=0;i<14;i++){input(g,a,{brake:true});step(g)}
  assert.equal(v.road.speed,0)
  act(g,a,'hold')
  input(g,a)
  step(g,5)
  assert.equal(v.road.speed,0)
  assert.throws(()=>act(g,a,'retrieve'),/riders/i)
  assert.throws(()=>act(g,a,'rampLoad'),/ATV/)
})

test('a weighted contact nudges a driven vehicle, never a parked one or a different level',()=>{
  const {g,f,w,pilots:[a,b]}=crew()
  plain(w)
  const car=(p,x,z)=>{
    const v=f[p.id+'-ATV']
    Object.assign(v,{carrier:null,x,y:10,z,yaw:0})
    board(g,p,v)
    act(g,p,'resume')
    return v
  }
  const back=car(a,320,130),front=car(b,320,117)
  let peak=0
  for(let i=0;i<38;i++){
    input(g,a);input(g,b,{move:0})
    step(g)
    peak=Math.max(peak,front.road.speed)
  }
  assert.ok(peak>0&&peak<10)
  assert.ok(back.road.bump&&front.road.bump)
  assert.ok(front.z<117)
  assert.equal(a.seat,back.id)
  assert.equal(b.seat,front.id)
  act(g,b,'exit')
  put(g,b,340)
  const parked=front.z
  for(let i=0;i<20;i++){input(g,a);step(g)}
  assert.equal(front.z,parked)
  assert.ok(back.z-front.z>3)
  // A second floor over the same footprint does not act as a wall.
  Object.assign(front,{y:40,z:back.z-2})
  delete front.road
  const count=back.road.bump
  for(let i=0;i<20;i++){input(g,a);step(g)}
  assert.ok(back.z<front.z)
  assert.equal(back.road.bump,count)
  assert.equal(a.gate,undefined)
})

test('parking still follows an excavated floor, new arrivals reject moving ice and exposed lava',()=>{
  const {g,w,pilots:[a]}=crew()
  plain(w)
  put(g,a)
  const v=deploy(g,a,'Springbok')
  step(g,20)
  assert.ok(v.road.grounded)
  w.floor=w.terrain.height=()=>4
  w.p.revision++
  step(g,2)
  assert.ok(!v.road.grounded&&v.y<10)
  step(g,50)
  assert.ok(v.road.grounded&&Math.abs(v.y-4)<.1)
  const ice=g.world(2)
  plain(ice)
  ice.ice=()=>10
  ice.p.ice.floes.push([300,300,50,0,0])
  put(g,a,300,300,2)
  assert.throws(()=>act(g,a,'groundCall',{kind:'Pangolin'}),/solid/)
  const hot=g.world(4)
  plain(hot)
  hot.terrain.raw=()=>8
  put(g,a,300,300,4)
  assert.throws(()=>act(g,a,'groundCall',{kind:'Pangolin'}),/solid/)
})

test('a buggy cannot drive through the Kestrel nose but can escape an old overlapping position',()=>{
  const {g,f,w,pilots:[a,b]}=crew()
  plain(w)
  put(g,b)
  const car=deploy(g,b,'Springbok'),ship=f[a.id+'-Kestrel']
  Object.assign(ship,{x:300,y:10,z:160,yaw:0,air:false})
  Object.assign(car,{x:300,y:10,z:139,yaw:Math.PI})
  board(g,b,car)
  act(g,b,'resume')
  for(let i=0;i<55;i++){input(g,b);step(g)}
  assert.ok(car.road.bump>0)
  assert.ok(car.z<ship.z-8.79)
  car.z=ship.z+4
  g.carry(car)
  for(let i=0;i<35;i++){input(g,b);step(g)}
  assert.ok(car.z>ship.z+13)
})

test('Kestrel ramp deployment and loading protect nearby road vehicles',()=>{
  const {g,f,w,pilots:[a,b]}=crew()
  plain(w)
  put(g,b)
  const car=deploy(g,b,'Springbok'),ship=f[a.id+'-Kestrel'],quad=f[a.id+'-ATV']
  Object.assign(ship,{x:300,y:10,z:150,yaw:0,air:false})
  put(g,a,300,155)
  Object.assign(car,{x:304,y:10,z:157})
  assert.throws(()=>act(g,a,'unloadATV'),/ramp/)
  assert.equal(quad.carrier,ship.id)
  car.x=330
  act(g,a,'unloadATV')
  assert.equal(a.seat,quad.id)
  assert.equal(quad.carrier,null)
  Object.assign(quad,{z:158})
  car.x=304
  assert.throws(()=>act(g,a,'rampLoad'),/ramp/)
  assert.equal(a.seat,quad.id)
  car.x=330
  act(g,a,'rampLoad')
  assert.equal(a.seat,ship.id)
  assert.equal(quad.carrier,ship.id)
})

test('a garage vehicle and crew ride the level deck once during uphill travel and lift',()=>{
  const {g,f,w,pilots:[a,b]}=crew()
  put(g,b,252)
  const car=deploy(g,b,'Pangolin'),fort=f.alpha
  Object.assign(a,{x:fort.x+1.2,y:fort.y+16,z:fort.z+34})
  act(g,a,'board',{target:fort.id})
  Object.assign(car,{x:fort.x-21,y:fort.y+3,z:fort.z+52,yaw:0})
  delete car.road
  board(g,b,car)
  assert.throws(()=>act(g,a,'ramp'),/Clear/)
  car.z=fort.z+50
  w.terrain.height=w.floor=(_x,z)=>.13*(10-z)
  w.water=()=>-10000
  act(g,a,'resume')
  let speed=0
  for(let i=0;i<80;i++){
    input(g,a,{yaw:1.5})
    step(g)
    if(i===5)speed=fort.trackSpeed
  }
  assert.ok(speed>.1&&speed<fort.trackSpeed&&fort.trackSpeed<9)
  assert.equal(fort.yaw,0)
  assert.ok(fort.y>0)
  assert.ok(Math.abs(car.z-fort.z-50)<.01)
  assert.ok(Math.abs(car.y-fort.y-3)<.15)
  for(let i=0;i<10;i++){input(g,a,{move:0,lift:1});step(g)}
  assert.ok(fort.air)
  assert.equal(fort.trackSpeed,0)
  assert.ok(Math.abs(car.y-fort.y-3)<.15)
  assert.equal(b.y,car.y)
  assert.equal(b.z,car.z)
})

test('schema 3 rollback is retained, pending calls resume once, invalid ownership or contacts fail closed',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'cloudbreak-ground-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const old=firstWorld()
  old.schema=3
  const init=store(dir,{admin:'test',world:old})
  init.close()
  const server=await run(dir,0,'http://127.0.0.1',{dist:'dist'})
  const g=server.game,a=g.create('Scout','#7799bb',0)
  try{
    g.connect(a.id)
    put(g,a)
    act(g,a,'groundCall',{kind:'Kudu'})
    step(g,15)
  }finally{await server.close()}
  const backup=join(dir,'before-ground-fleet.sqlite')
  assert.ok(existsSync(backup))
  const dest=join(dir,'restored')
  mkdirSync(dest)
  copyFileSync(backup,join(dest,'family.sqlite'))
  const prior=store(dest)
  try{assert.equal(prior.read().schema,3);assert.equal(prior.read().id,old.id)}finally{prior.close()}
  const db=store(dir)
  try{
    const restarted=new Game(db.read())
    assert.equal(restarted.s.schema,6)
    assert.equal(restarted.s.groundCalls[a.id].kind,'Kudu')
    step(restarted,restarted.s.groundCalls[a.id].until-restarted.s.tick+2)
    const key=a.id+'-Kudu'
    assert.ok(restarted.s.fleet[key].road)
    assert.equal(restarted.s.groundCalls[a.id],undefined)
    db.save(restarted.snapshot())
    for(const change of [
      v=>v.owner='missing',
      v=>v.road.travel=[1,2,3],
      v=>v.road.vx=Infinity,
      v=>v.road.contacts=-1,
      v=>v.road.kind='Pangolin',
      v=>v.road.x+=4
    ]){
      const state=db.read()
      change(state.fleet[key])
      assert.throws(()=>db.save(state),/ground fleet/)
    }
    assert.equal(db.read().fleet[key].owner,a.id)
  }finally{db.close()}
})
