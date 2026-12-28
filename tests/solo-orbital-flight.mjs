import {q} from './fixture.mjs'
import {distance,fields,slot,newBelt} from '../src/asteroids.js'
import {rockContact,rockSweep,surfaceRotation} from '../src/asteroid-contact.js'
import {emitter,spawnRock} from '../src/space-mining.js'
import {localOrbit} from '../src/orbit-play.js'
import assert from 'node:assert/strict'

const t=q.trip,p=q.navigation.player
const {pad,FLOOR,CX,CZ,KEEL}=await import('./qa-orbital.mjs')
const b=fields(0)[0].rocks[0],top=b.y+b.r*slot.top,bed=b.y+b.r*slot.bed
const x=k=>b.x+k*b.r
const step=(n,...keys)=>{
  const pressed=new Set(keys)
  for(let i=0;i<n;i++){t.step(.04,pressed);q.syncBay()}
}
function walk(x,z){
  for(let i=0;i<680&&Math.hypot(p.x-x,p.z-z)>.32;i++){
    q.navigation.walk(.036,Math.atan2(p.x-x,p.z-z),1,0,true)
    assert.ok(p.y>bed-.05,'fell through the giant')
  }
  assert.ok(Math.hypot(p.x-x,p.z-z)<.4,'obstructed at '+p.toArray())
}
function reload(){
  const save=structuredClone(q.snapshot())
  assert.equal(q.checkpointIssue(save),'')
  q.restore(save)
  step(2)
}
q.reset(2841)
t.board()
t.ship.set(b.x-34,top+250,b.z+6500)
Object.assign(t.state,{flight:'cruise',pitch:0,yaw:0,view:0,velocity:390})
step(59,'ShiftLeft')
assert.ok(t.state.sky.afterburner>.9,'startup boost '+t.state.sky.afterburner)
for(let i=0;i<300&&t.ship.z>b.z+1100;i++)step(1,'ShiftLeft')
assert.ok(t.ship.z<b.z+1100)
assert.equal(t.state.sky.afterburner,0)
const z=t.ship.z
step(4,'ShiftLeft')
assert.ok(Math.abs(z-t.ship.z-16.8)<.1)
t.key('KeyF')
t.ship.z=b.z
t.key('KeyL')
assert.ok(t.descending)
assert.equal(t.asteroidRoute.id,b.id)
for(let i=0;i<160&&t.descending;i++)step(1)
assert.equal(t.state.flight,'park')
assert.equal(t.ship.y,top)
t.key('KeyE')
assert.equal(t.state.ride,'')
assert.equal(p.y,top)
walk(x(.69),b.z+32)
walk(x(.69),b.z)
walk(x(.1),b.z)
assert.equal(p.y,bed)
reload()
assert.equal(p.y,bed)
walk(x(.69),b.z)
walk(x(.69),b.z+32)
walk(t.ship.x+5,b.z+8)
assert.equal(p.y,top)
t.key('KeyE')
assert.equal(t.state.ride,'ship')
t.key('KeyE')
// The same jet controls apply both below the clouds and in free space.
for(const height of [155,30000]){
  q.jumpTo(4620,height,-2150)
  assert.ok(q.ocean.action('KeyJ','explore',0,Math.PI/4))
  const initial=p.clone()
  const fly=(...keys)=>{for(let i=0;i<10;i++)q.ocean.step(.04,new Set(keys))}
  fly('KeyW')
  assert.ok(Math.abs(p.y-initial.y-8/Math.sqrt(2))<.01)
  assert.ok(Math.abs(p.z-initial.z+8/Math.sqrt(2))<.01)
  fly('KeyS')
  assert.ok(p.distanceTo(initial)<.01)
  fly('KeyD')
  assert.ok(Math.abs(p.y-initial.y)<.01&&Math.abs(p.x-initial.x-8)<.01)
  q.ocean.look(0,Math.PI/2)
  fly('KeyW','ShiftLeft')
  assert.ok(Math.abs(initial.y-p.y-17.2/Math.sqrt(2))<.01)
  const dipped=p.y
  fly('KeyW','Space','ShiftLeft')
  assert.ok(p.y>dipped+13,'manual climb overrides downward sight')
  assert.ok(q.ocean.action('KeyJ','explore',0))
}
// A call from the shelf parks nearby, never at the caller's feet.
q.jumpTo(x(-.51),top,b.z)
assert.ok(t.key('KeyC'))
assert.equal(t.orbitalPickup?.hover,false)
step(150)
assert.equal(t.orbitalPickup,undefined)
assert.equal(t.state.flight,'park')
assert.ok(t.boardingRange()&&p.distanceTo(t.ship)>20)
assert.ok(t.key('KeyE'))
assert.equal(t.state.ride,'ship')
t.key('KeyE')
// Walk straight across the underside of each rock class. The held ascent
// must not bounce the pilot away. J gives the helmet clearance to lift off.
for(const host of [b,fields(0)[0].rocks[1],fields(0)[0].rocks[4]]){
  const sea=()=>t.state.sea
  const beneath=rockContact(host,{...host,x:host.x+.4,z:host.z+.86,y:host.y-host.r*1.2})
  q.jumpTo(beneath.x,beneath.y-11,beneath.z)
  assert.ok(q.ocean.action('KeyJ','explore',0))
  for(let i=0;i<20&&sea().pilot===4;i++)q.ocean.step(.04,new Set(['Space']))
  const n=sea().bootSurface
  assert.equal(n?.id,host.id,'attached beneath '+host.id+' at '+p.toArray())
  assert.ok(n.y<0&&distance(n,beneath.normal)<.001)
  assert.equal(sea().pilot,-1)
  assert.ok(p.distanceTo(beneath)<.05)
  const expected=p.clone().set(0,1.55,0).applyQuaternion(surfaceRotation(n)).add(p)
  assert.ok(expected.distanceTo(emitter({...p,bootSurface:n},true))<.005)
  const before=p.clone()
  for(let i=0;i<15;i++)q.navigation.walk(.04,0,1,0,false)
  assert.equal(sea().bootSurface?.id,host.id)
  assert.ok(q.navigation.touching&&p.distanceTo(before)>2)
  if(host===b){
    const invalid=structuredClone(q.snapshot())
    invalid.expedition.sea.bootSurface.id='other'
    assert.ok(q.checkpointIssue(invalid))
    const normal={...sea().bootSurface}
    reload()
    assert.deepEqual(sea().bootSurface,normal)
    assert.ok(q.ocean.action('KeyC','explore',0))
    assert.equal(t.orbitalPickup?.hover,true)
    step(100)
    assert.equal(t.state.flight,'hover')
    assert.ok(t.ship.y<p.y&&t.boardingRange())
  }
  assert.ok(q.ocean.action('KeyJ','explore',0))
  assert.equal(sea().pilot,4)
  assert.equal(sea().bootSurface,undefined)
  q.ocean.action('KeyJ','explore',0)
}
// A horizontal jet approach must hit the far wall, not the ship hull
// ellipsoid or the cap above it. Space hops back into flight.
const wall=[0,.9,1.75].map(h=>{
  const eye={x:b.x,y:b.y+1.9+h,z:b.z+b.r*1.2}
  return rockSweep(b,eye,{...eye,z:b.z})
}).sort((a,b)=>b.z-a.z)[0]
q.jumpTo(b.x,b.y,wall.z+12)
assert.ok(q.ocean.action('KeyJ','explore',0))
for(let i=0;i<60&&t.state.sea.pilot===4;i++)q.ocean.step(.04,new Set(['KeyW']))
assert.equal(t.state.sea.bootSurface?.id,b.id)
assert.ok(wall.normal.z>0&&p.distanceTo(wall)<.001)
assert.ok(distance(t.state.sea.bootSurface,wall.normal)<.001)
q.navigation.jump()
q.navigation.walk(.04,0,0,0,false)
assert.equal(t.state.sea.pilot,4)
assert.equal(t.state.sea.bootSurface,undefined)
q.ocean.action('KeyJ','explore',0)
// Test hand controls in jet flight on an isolated host. A quick press
// survives mouse-up before the next tick, a held press bores further.
const belt=t.state.sky.asteroids??=newBelt()
const host=spawnRock(belt,0,{x:5300,y:30000,z:0},'small')
q.jumpTo(host.x+1.5,host.y-1.9,36)
q.ocean.action('KeyJ','explore',0)
const hand=localOrbit(q.scene,q.camera,t,q.industry,p,()=> 'Pilot',()=>true,()=>{},q.fortressObj)
q.camera.position.copy(p);q.camera.position.y+=1.55;q.camera.rotation.set(0,0,0)
const iron=()=>q.industry.stock.ironOre||0,start=iron()
function drill(n){for(let i=0;i<n;i++)hand.step(.05)}
assert.ok(hand.click());hand.release();drill(32)
assert.equal(iron(),start+1)
assert.ok(hand.click());drill(6)
assert.equal(iron(),start+3)
hand.release();drill(25)
assert.equal(iron(),start+3)
assert.equal(belt.sites[host.id].cuts.length,3)
assert.ok(q.ocean.action('KeyC','explore',0))
assert.equal(t.orbitalPickup?.hover,true)
step(4)
assert.ok(q.ocean.action('KeyX','explore',0))
assert.equal(t.orbitalPickup,undefined)
assert.ok(q.ocean.action('KeyC','explore',0))
step(4)
reload()
assert.equal(t.orbitalPickup,undefined)
assert.equal(t.state.summon,null)
assert.equal(t.state.flight,'hover')
assert.equal(t.state.sky.asteroids.sites[host.id].cuts.length,3)
assert.equal(iron(),start+3)
assert.ok(q.ocean.action('KeyC','explore',Math.PI))
step(90)
assert.ok(t.boardingRange()&&p.distanceTo(t.ship)>20)
assert.equal(t.state.sea.pilot,4)
assert.ok(q.ocean.action('KeyE','explore',0))
assert.equal(t.state.sea.pilot,-1)
assert.equal(t.state.ride,'ship')
t.state.ride=''
q.jumpTo(x(-1.03),top,b.z)
for(let i=0;i<25;i++)q.navigation.walk(.04,0,0,0,false)
assert.ok(p.y<top-5)
assert.ok(q.ocean.action('KeyJ','explore',0))
for(let i=0;i<28;i++)q.ocean.step(.04,new Set(['Space']))
assert.ok(p.y>top)
q.ocean.action('KeyY','explore',0)
assert.equal(t.state.ride,'ship')
step(32,'Space')
assert.ok(t.ship.y>top+5)
t.key('KeyM')
step(13)
reload()
step(220)
assert.ok(t.state.sky.shipBay)
assert.equal(t.state.flight,'park')
assert.equal(t.state.sky.afterburner,0)
// A level cruise across the pole must continue on the opposite chart.
t.state.sky.shipBay=false
Object.assign(t.state,{flight:'cruise',view:0,yaw:0,pitch:0,velocity:390})
t.ship.set(450,35000,-83249)
step(1,'ShiftLeft')
const z0=t.ship.z
step(1,'ShiftLeft')
assert.ok(t.ship.z>z0&&Math.abs(t.state.yaw-Math.PI)<.00001)
reload()
assert.ok(t.ship.z>z0)
// Use the current outboard cyan berth, including the sliding door and
// last 30 metres of manual strafe. Braking near Meridian stays precise.
Object.assign(t.state,{flight:'hover',view:0,yaw:0,pitch:0,velocity:0})
t.ship.set(pad[0]-34,FLOOR+29,CZ+557)
step(48)
assert.equal(t.ark.door,1)
step(130,'KeyW')
step(26)
step(19,'KeyD')
step(24,'KeyQ')
assert.ok(t.state.sky.shipBay&&t.state.flight==='park'&&t.ship.equals(t.ship.clone().fromArray(pad)),
  'manual approach ended at '+t.ship.toArray())
reload()
assert.ok(t.state.sky.shipBay)
// Once outside, neither a fast free fall nor a powered descent should
// pass through the carrier. The normal E exit still uses the deck inside.
t.key('KeyE')
assert.equal(p.y,FLOOR)
assert.ok(t.ark.inHall())
q.jumpTo(CX,FLOOR+1550,CZ-930)
let fastest=0
for(let i=0;i<280;i++){
  q.navigation.walk(.05,0,0,0,false)
  fastest=Math.min(fastest,q.navigation.verticalSpeed)
  if(q.navigation.grounded)break
}
assert.ok(fastest<-160)
assert.equal(p.y,KEEL+294)
assert.ok(q.navigation.grounded&&!t.ark.inHall())
const roofStart=p.clone()
for(let i=0;i<50;i++)q.navigation.walk(.04,0,1,0,true)
assert.ok(roofStart.distanceTo(p)>20)
assert.equal(p.y,KEEL+294)
assert.ok(q.ocean.action('KeyJ','explore',0))
for(let i=0;i<10;i++)q.ocean.step(.05,new Set(['Space','ShiftLeft']))
assert.ok(p.y>roofStart.y+22)
for(let i=0;i<20&&t.state.sea.pilot===4;i++)q.ocean.step(.05,new Set(['KeyQ','ShiftLeft']))
assert.equal(p.y,KEEL+294)
assert.equal(t.state.sea.pilot,-1)
reload()
assert.equal(p.y,KEEL+294)
q.jumpTo(CX-300,FLOOR+200,CZ+250)
assert.ok(q.ocean.action('KeyJ','explore',0))
for(let i=0;i<48&&t.state.sea.pilot===4;i++)q.ocean.step(.05,new Set(['KeyQ','ShiftLeft']))
assert.equal(t.state.sea.pilot,-1)
assert.ok(p.y>=KEEL+180.5&&!t.ark.inHall())
assert.ok(t.inPickupZone())
assert.ok(q.ocean.action('KeyC','explore',0))
assert.equal(t.orbitalPickup?.hover,true)
step(100)
assert.ok(t.boardingRange()&&t.ship.y>p.y&&!t.ark.nearHull(t.ship))
q.jumpTo(CX-300,FLOOR,CZ+250)
assert.ok(t.ark.inHall())
assert.equal(t.inPickupZone(),false)
assert.equal(q.navigation.surface(p.x,p.z,p.y),FLOOR)
// An airborne pilot approaching the bay from outside stays under the
// roof when climbing inside. No jump to the upper armour or through it.
t.state.sea.pilot=4
p.y=FLOOR+116
for(let i=0;i<22;i++)q.ocean.step(.05,new Set(['Space','ShiftLeft']))
assert.equal(p.y,KEEL+149.5-1.75)
// The Home giant is 104 m from field centre at the bottom of this shaft.
// Start on the level deck and let real suit gravity follow the new cuts.
t.state.sea.pilot=-1
q.jumpTo(b.x-82,top,b.z+2)
const prior=iron()
function lookDown(){
  q.camera.position.copy(p);q.camera.position.y+=1.69
  q.camera.rotation.set(-Math.PI/2,0,0)
}
lookDown()
assert.ok(hand.click())
for(let i=1;i<=18;i++){
  q.navigation.walk(.05,0,0,0,false)
  lookDown()
  hand.step(.05)
  assert.equal(iron(),prior+Math.floor(i/3))
}
hand.release()
for(let i=0;i<48;i++)q.navigation.walk(.05,0,0,0,false)
for(let i=0;i<20;i++)q.navigation.walk(.05,0,0,1,true)
assert.equal(t.state.sea.bootSurface?.id,b.id)
assert.ok(Math.abs(p.y-26264)<.001&&p.x<b.x-80.25&&p.x>b.x-81)
reload()
assert.ok(Math.abs(p.y-26264)<.001&&t.state.sea.bootSurface?.id===b.id)
assert.equal(iron(),prior+6)
console.log('Solo boost, braking, landing, magnetic walking, hand boring, pickup, jet pitch, roof and hangar, save and return passed')
