import {q} from './fixture.mjs'
import {fields,slot} from '../src/asteroids.js'
import assert from 'node:assert/strict'

const t=q.trip,p=q.navigation.player
const {pad,FLOOR,CZ}=await import('./qa-orbital.mjs')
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
for(let i=0;i<120&&t.descending;i++)step(1)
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
console.log('Solo orbital boost, unscanned braking, landing, cavern walk, save, return and jet rescue passed')
