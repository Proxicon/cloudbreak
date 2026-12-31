// Real solo controllers on disposable in-memory terrain. This deliberately
// runs without the renderer, live game profile, or production checkpoint.
import {q,listeners} from './fixture.mjs'
import assert from 'node:assert/strict'
const {profiles,drivingGravity}=await import('./qa-driving.mjs')
const {evacuate}=await import('./qa-regenerate.mjs')
const {cutterPose}=await import('./qa-cutter.mjs')
const r=q.roads,t=q.trip
const kinds=['Kudu','Springbok','Pangolin']
const row=kind=>r.fleet().find(v=>v.kind===kind)
const enter=kind=>assert(r.mount(kind),'mount '+kind)
let now=performance.now()
const frames=(n=1,dt=17)=>{while(n--)step(now+=dt)}
const tap=code=>{listeners.keydown({code,preventDefault(){}});listeners.keyup({code})}
const flush=()=>new Promise(resolve=>setImmediate(resolve))
const finish=async()=>{
  for(let i=0;i<54&&r.state().pending;i++){frames(1,250);await flush()}
  assert.equal(r.state().pending,null,'delivery timed out')
}
const valid=checkpoint=>assert.equal(q.checkpointIssue(checkpoint),'')
const checkpoint=()=>{
  const s=structuredClone(q.snapshot())
  valid(s)
  return s
}
const jump=(x,z)=>{q.jumpTo(x,q.sample(x,z),z);frames(2)}
const ground=()=>t.away?jump(6,42):jump(36,88)
let writable=true,committed=null
q.saves.save=async s=>{
  valid(s)
  if(!writable)return false
  committed=structuredClone(s)
  return true
}
function summon(kind){
  assert(r.call(kind),kind+' on '+t.planet+' · '+document.getElementById('notice').textContent)
  assert(!r.call(kind),'one outstanding call')
}
async function call(kind){
  summon(kind)
  await finish()
  assert.equal(r.state().pending,null)
  assert.equal(row(kind).place,t.planet,kind+' did not arrive')
  assert(row(kind).body)
  assert.equal(row(kind).id,'solo-'+kind)
}

q.fortress();q.park();ground()
const old=checkpoint()
assert(old.version<=8)
assert.equal(old.vehicles.length,6)
assert.equal(old.expedition.reserve.atvs.length,3)
q.restore(old)
assert(r.fleet().every(v=>!v.body))
ground()
summon('Kudu')
assert.equal(r.state().pending.stage,'approach','the on-board Kudu skips collection')
tap('KeyC');tap('KeyE')
assert(!t.pickup&&!t.state.ride,'the active delivery reserves the ship')
frames(3,250)
const mid=checkpoint()
assert(mid.garage.pending.elapsed>0)
for(const patch of [{stage:'bad'},{stage:'fetch'},{elapsed:4},{from:{x:Infinity}}]){
  const broken=structuredClone(mid)
  Object.assign(broken.garage.pending,patch)
  assert.equal(q.checkpointIssue(broken),'ground fleet')
}
q.restore(mid)
frames(12,250)
const deploying=checkpoint()
assert.equal(deploying.garage.pending.stage,'deploy')
assert.equal(row('Kudu').body,null)
assert.equal(t.ship.y,deploying.garage.pending.site.y+23)
q.restore(deploying)
await finish()
assert(row('Kudu').body,document.getElementById('notice').textContent)
const first=structuredClone(row('Kudu'))
assert.equal(committed.garage.pending,null)
ground()
summon('Kudu');tap('KeyX')
assert(!r.state().pending)
assert.equal(row('Kudu').body.x,first.body.x)
summon('Kudu')
writable=false
await finish()
assert.equal(row('Kudu').body.x,first.body.x)
writable=true
summon('Kudu')
const site=r.state().pending.site
q.jumpTo(site.x,site.y,site.z)
await finish()
assert.equal(row('Kudu').body.x,first.body.x,'caller standing at destination cancels the transfer')
ground()
summon('Kudu')
assert.equal(r.state().pending.stage,'fetch')
frames(12,250)
assert(t.ship.y>r.state().pending.site.y+45)
const fetching=checkpoint()
q.restore(fetching)
frames(7,250)
assert.equal(row('Kudu').body.x,first.body.x,'until five seconds the original row stays parked')
frames(1,250);await flush()
assert.equal(r.state().pending?.stage,'approach',document.getElementById('notice').textContent)
assert.equal(row('Kudu').body,null)
assert.equal(committed.garage.vehicles[0].place,-1)
const inbound=checkpoint()
tap('KeyX')
assert(!r.state().pending)
assert.equal(row('Kudu').place,-1,'cancel after capture leaves the Kudu safely in its bay')
q.restore(inbound)
writable=false
await finish()
assert.equal(row('Kudu').place,-1,'save refusal cannot duplicate the drop')
writable=true
q.restore(inbound)
await finish()
assert.equal(row('Kudu').id,first.id)
assert.equal(row('Kudu').place,t.planet)
assert.equal(row('Kudu').body.x,inbound.garage.pending.site.x)
console.log('Kestrel collection, approach and beam · reload, reservation and atomic handoffs PASS')
enter('Kudu')
assert(!r.call('Springbok'))
const snapshot=checkpoint()
assert.equal(snapshot.version,9)
assert.equal(snapshot.garage.rider,'Kudu')
assert.equal(snapshot.expedition.carrier.rider,-1)
for(const breakIt of [
  s=>s.garage.vehicles.push(s.garage.vehicles[0]),
  s=>s.garage.vehicles[0]=null,
  s=>s.garage.vehicles[1].id=s.garage.vehicles[0].id,
  s=>s.garage.vehicles[0].place=5,
  s=>s.garage.vehicles[0].body.kind='ATV',
  s=>s.garage.vehicles[0].body.travel[1]=Infinity,
  s=>s.garage.vehicles[0].body.contacts=-1,
  s=>s.garage.rider='Pangolin',
  s=>s.garage.pending=mid.garage.pending,
  s=>s.expedition.carrier.rider=0
]){
  const broken=structuredClone(snapshot)
  breakIt(broken)
  assert.equal(q.checkpointIssue(broken),'ground fleet')
}
const fov=q.camera.fov
for(const name of ['wheel','underside','chase','seat','ramp','deck']){
  assert(r.view(name))
  frames()
  assert(q.camera.position.toArray().every(Number.isFinite))
}
assert(!r.view('not-a-view'))
assert(r.view(null))
assert.equal(q.camera.fov,fov)
q.frameView([20,5,50,0,2,0,41])
assert.equal(q.camera.fov,41)
q.frameView(null)
assert.equal(q.camera.fov,fov)
q.restore(snapshot)
assert.equal(r.active().kind,'Kudu')
// The garage alone uses a v9 save. Running down a sapling must also keep
// the resource clock even when the driver has never equipped the cutter.
function approach(x,z){
  r.move(x,q.sample(x,z),z,0)
  q.drive(.4,0,0)
}
approach(852.76,477)
let height=0
for(let i=0;i<120&&r.active().z<497;i++){
  q.drive(.05,.25,0)
  const b=r.active()
  height=Math.max(height,b.y-q.sample(b.x,b.z))
}
assert.ok(r.active().z>=497&&r.active().boulder>=2&&height>.65)
approach(-798.79646,296)
q.drive(4,1,0)
assert.equal(r.active().trunk,1)
assert.equal(r.active().speed,0)
q.drive(2,-1,0)
assert.ok(r.active().z<296)
approach(-411.51452,850.66)
q.drive(3,1,0)
assert.equal(r.active().sapling,1)
const flattened=checkpoint()
assert.equal(flattened.version,10)
assert.ok(flattened.world.prospect.trees.some(t=>t.crushed))
q.restore(flattened)
assert.equal(q.valley.forestNear(-411.51452,862.66,.5).length,0)
assert.equal(r.active().sapling,1)
q.restore(snapshot)
assert(q.dismount())
console.log('Legacy garage, pending restore, cancellation, save refusal, occupancy, malformed rows, camera lenses PASS')

// Park on the real deck, rotate and translate the hull, then reload.
enter('Kudu')
const deck=q.deckPoint(-10,q.carrierDeck.deck,28)
r.move(deck.x,deck.y,deck.z,.3)
assert(q.dismount())
const d=row('Kudu').deck
assert(d)
const hull=q.carrierDeck.root
hull.rotation.y+=.25
hull.position.x+=6
const anchored=checkpoint(),b=anchored.garage.vehicles[0].body
assert(Math.abs(b.yaw-d.yaw-hull.rotation.y)<1e-6)
q.restore(anchored)
assert.deepEqual(row('Kudu').deck,d)
assert.equal(row('Kudu').body.x,b.x)
ground()
await call('Kudu')
assert(!row('Kudu').deck)
console.log('Deck attachment, translation, turn and release PASS')

// A real cave excavated through the hillside, with untouched rock above.
for(let i=0;i<2;i++)q.valley.excavate(cutterPose('Kestrel',{x:410,y:44,z:-130},0,0))
q.jumpTo(410,38,-130)
const room=r.sample(410,38,-130)
assert.equal(room.floor,38)
assert(room.roof<q.sample(410,-130)&&room.roof>room.floor+2.8)
enter('Kudu')
r.move(410,38,-130,Math.PI)
q.drive(.55,1,0)
assert(r.active().z< -130.2&&r.active().y<room.roof-2.7)
ground()
console.log('Excavated cave floor and clearance PASS')

// Reuse one ID per model on every world. The existing expedition fixture
// shortcut changes only the travel command, then the normal frame loop runs.
const worlds=[2841,2842,2855,2842,2848,2842,2841]
for(const planet of [0,1,2,3,4,5,6]){
  if(planet){
    // Pick reproducible landing areas for this route. Restore the ordinary
    // random source on its first use, before any procedural scene effects.
    const random=Math.random
    Math.random=()=>{Math.random=random;return (worlds[planet]-.5)/1e7}
    try{t.travel(planet)}finally{Math.random=random}
    assert.equal(q.valley.seed(),-worlds[planet]*10-planet)
  }
  assert.equal(t.planet,planet)
  ground()
  for(const [index,kind] of ['ATV',...kinds].entries()){
    const x=planet?-5+index*11:245,z=planet?42:69+index*10
    if(kind==='ATV'){
      t.state.sea.atvs[0]=planet
      q.mount(0)
      q.syncBay()
    }else{
      await call(kind)
      enter(kind)
    }
    const yaw=planet?0:Math.PI/2
    r.move(x,q.sample(x,z),z,yaw)
    q.drive(.65,1,0)
    assert(r.active().speed>1,kind+' drive on '+planet)
    const height=q.sample(x,z)
    r.move(x,height+3,z,yaw)
    q.drive(1/60,0,0)
    assert(Math.abs(r.active().vy+drivingGravity(planet)/60)<1e-6)
    q.drive(1.4,0,0)
    const b=r.active()
    assert(b.grounded&&b.land===1,kind+' landing on '+planet)
    assert(b.travel.every(s=>Math.abs(s)<=profiles[kind].travel))
    checkpoint()
    ground()
  }
  if(planet===2){
    const c=q.fluids().ensure(2,2)
    c.pack=.02
    assert(r.sample(c.x,c.bed,c.z).grip<.6)
    c.pack=0
    assert.equal(r.sample(c.x,c.bed,c.z).grip,1)
    const z=650
    let x=10
    while(x<8000&&(q.ice.top(x,z)<1||q.bedAt(x,z)>-60))x+=5
    assert(x<8000)
    const lid=q.ice.top(x,z)
    const intact=r.sample(x,lid,z)
    assert(intact.ice&&!intact.unstable)
    q.jumpTo(x,lid,z)
    assert(r.call('Kudu'),'call on stable ice')
    r.cancel()
    enter('Kudu')
    r.move(x,lid,z,0)
    assert(q.ice.cut(x,z,28))
    assert(!r.sample(x,lid,z).ice)
    q.drive(.35,0,0)
    assert(r.active().y<lid-.1,'fall through fractured ice')
    // Recover the test rig from the deep pressure cut via the QA locator.
    r.move(6,q.sample(6,42),42,0)
    q.drive(1,0,0)
    ground()
  }
  if(planet===4){
    const rock=q.fluids().rock
    const layer=rock.add(2,2,4,12,false,.8,0,.59)
    rock.injected+=.8*16
    assert(layer.depth>0)
    const raw=q.fluids().land
    let x=0
    while(x<5000&&raw.raw(x,60)>=15)x+=4
    assert(x<5000)
    const y=q.sample(x,60)
    assert(r.sample(x,y,60).lava)
    q.jumpTo(x,y,60)
    assert(!r.call('Springbok'),'no recall from molten ground')
    ground()
  }
  if(planet===6){
    let x=100
    while(x<5000&&q.bedAt(x,80)>-5)x+=10
    assert(x<5000)
    q.jumpTo(x,q.bedAt(x,80),80)
    assert(!r.call('Pangolin'),'no submerged call')
    ground()
  }
  const current=checkpoint()
  assert.deepEqual(current.garage.vehicles.map(v=>[v.id,v.place]),kinds.map(k=>['solo-'+k,planet]))
  console.log('World',planet,'all four drive, fall, land and save PASS')
}
t.travel(0)
ground()
const back=checkpoint()
const evac=evacuate(back,6,q.valley.homeData())
assert(evac.garage.vehicles.every(v=>!v.body&&v.place===-1))
assert(back.garage.vehicles.every(v=>v.body&&v.place===6))
console.log('Cross-world recall, snow, ice fracture, lava, ocean and regeneration PASS')
