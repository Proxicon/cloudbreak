// The hand-off from an ice strike to an underwater charge must survive
// both a family checkpoint and the last pilot leaving the planet.
import assert from 'node:assert/strict'
import {flightReplay} from './replay.mjs'
const replay=flightReplay(),{travel,send,ship,advance,reload}=replay
const frost=()=>replay.game.world(2)
const charge=()=>replay.game.s.bombs[0]
const clear=()=>!charge()
const z=650
travel(2)
let x=10
while(x<8000&&(frost().ice(x,z)<1||frost().terrain.height(x,z)>-60))x+=5
assert.ok(x<8000)
const bed=()=>frost().terrain.height(x,z),before=bed()
assert.equal(frost().floor(x,z),frost().ice(x,z))
assert.ok(frost().water(x,z)>before+.5)

function drop(mode,x,z){
  Object.assign(ship(),{x,z,y:120,air:true})
  replay.game.carry(ship())
  send('arm',{mode})
  send('drop')
  assert.equal(charge().mode,mode)
  assert.equal(charge().planet,2)
}
drop('seabed',x,z)
advance(()=>charge()?.sub,100)
assert.equal(frost().ice(x,z),-Infinity)
assert.equal(bed(),before,'the lid breaks before the charge reaches the seabed')
const submerged=structuredClone(charge())
reload()
assert.deepEqual(charge(),submerged)
advance(clear,600)
assert.ok(bed()<before-20)
assert.equal(frost().p.changes.length,1)
assert.ok(replay.game.events.some(e=>e.type==='depth'&&e.planet===2))
const lowered=bed()
reload()
assert.equal(bed(),lowered)
assert.equal(frost().ice(x,z),-Infinity)

drop('seabed',x,z)
travel(1)
advance(clear,600)
assert.equal(frost().p.changes.length,2)
assert.ok(bed()<lowered-20)
assert.equal(replay.game.world(1).p.changes.length,0)
travel(2)

// A surface charge calves a shelf without digging the rock beneath it.
// Check the delayed fracture after a restart, including the drifting ice.
const u=888,v=1014,substrate=frost().terrain.height(u,v)
assert.ok(frost().ice(u,v)>40)
drop('surface',u,v)
advance(clear,100)
assert.equal(frost().terrain.height(u,v),substrate)
assert.equal(frost().p.ice.waves.length,1)
const pending=structuredClone(frost().p.ice)
reload()
assert.deepEqual(frost().p.ice,pending)
advance(()=>!frost().p.ice.waves.length,40)
assert.ok(frost().p.ice.cuts.some(([, ,radius])=>radius===86))
assert.ok(frost().p.ice.floes.length>0)
const after=structuredClone(frost().p.ice)
travel(0)
assert.equal(replay.game.world(0).ice(0,500),-Infinity)
travel(2)
assert.deepEqual(frost().p.ice,after)
for(const id of [1,3,4,5]){
  travel(id)
  assert.equal(replay.game.world(id).ice(x,z),-Infinity)
}
console.log('Family ice penetration, pressure wave, calving, travel and mid-flight reload PASS')
