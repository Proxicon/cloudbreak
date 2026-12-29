import assert from 'node:assert/strict'
import {q,listeners} from './fixture.mjs'

const {trip:t,industry:yard}=q
const down=(code,timeStamp=10,repeat=false)=>listeners.keydown({code,timeStamp,repeat,preventDefault(){}})
const up=(code,timeStamp=50)=>listeners.keyup({code,timeStamp})
const tap=code=>{down(code);up(code)}
const hold=()=>{down('KeyC');up('KeyC',560)}
const flush=()=>new Promise(resolve=>setImmediate(resolve))
const checkpoint=()=>{
  const save=structuredClone(q.snapshot())
  assert.equal(q.checkpointIssue(save),'')
  return save
}
const arrive=()=>{
  for(let i=0;i<500&&t.pickup;i++)t.step(.04,new Set())
  assert.equal(t.pickup,null)
  assert.equal(t.state.flight,'park')
}

q.fortress()
q.park()
q.jumpTo(252,q.sample(252,100),100)
assert.deepEqual(yard.fleet(),[{id:'Kestrel',name:'Kestrel'}])
await yard.recall('Miner-1',assert.fail)
assert.equal(yard.miner,false)
hold()
tap('ArrowRight')
tap('KeyE')
assert.equal(t.pickup,null,'unbuilt miner cannot call the Kestrel')
tap('Escape')
assert.equal(q.state().paused,false)
yard.spawnMiner()
yard.spawnMiner()
yard.hold.copperOre=5
yard.gear.range=true
t.state.cargo=[2]
const original=checkpoint()
hold()
tap('ArrowRight')
tap('Escape')
assert.equal(t.pickup,null)
assert.equal(q.state().paused,false)
assert.equal(yard.miner,false)

// A failed hull exchange restores both the ship's pose and the former hold.
const save=q.saves.save
q.saves.save=async()=>false
hold()
tap('ArrowRight')
tap('KeyE')
await flush()
assert.equal(t.pickup,null)
assert.equal(yard.writing,false)
assert.deepEqual(checkpoint().industry,original.industry)
assert.deepEqual(t.state.cargo,[2])
assert.deepEqual(t.ship.toArray(),original.expedition.ship)
q.saves.save=save

// Submit with C still held, including a repeated arrow and E. Releasing C
// after confirming must never issue a second request or board the player.
down('KeyC')
down('ArrowRight',480)
down('ArrowRight',520,true)
up('ArrowRight',580)
assert.equal(t.pickup,null)
down('KeyE',620)
down('KeyE',690,true)
up('KeyE',720)
up('KeyC',760)
await flush()
assert.ok(t.pickup,document.getElementById('notice').textContent)
assert.equal(t.state.ride,'')
assert.equal(yard.miner,true)
assert.equal(t.shipName(),'Miner')
assert.deepEqual(yard.hold,{})
assert.deepEqual(yard.gear,{})
assert.deepEqual(t.state.cargo,[])
const inbound=checkpoint()
assert.equal(inbound.industry.yard.active,1)
assert.deepEqual(inbound.industry.yard.ships[0].relics,[2])
q.restore(inbound)
assert.ok(t.pickup)
hold()
tap('KeyE')
await flush()
assert.equal(checkpoint().industry.yard.active,1,'cannot swap during an approach')
arrive()
yard.hold.ironOre=4
t.state.cargo=[4]
hold()
for(let i=0;i<4;i++)tap('ArrowLeft')
tap('KeyE')
await flush()
assert.equal(checkpoint().industry.yard.active,2,'left wraps past the three ground vehicles to the last built miner')
arrive()
hold()
tap('KeyE')
await flush()
assert.equal(yard.miner,false)
assert.equal(t.shipName(),'Kestrel')
assert.deepEqual(t.state.cargo,[2])
assert.deepEqual(yard.hold,{copperOre:5})
assert.equal(yard.gear.range,true)
assert.deepEqual(checkpoint().industry.yard.ships[1],{gear:{},hold:{ironOre:4},relics:[4]})
arrive()
tap('KeyC')
assert.ok(t.pickup,'quick C calls the current ship')

// A deck cancellation returns a dispatched reserve ship to Meridian.
arrive()
q.park()
hold()
tap('ArrowRight')
tap('KeyE')
await flush()
assert.equal(yard.miner,true)
assert.ok(t.state.sky.dispatch?.bay)
checkpoint()
tap('KeyX')
assert.equal(t.state.sky.shipBay,true)
assert.equal(t.state.sky.dispatch,null)
checkpoint()

q.jumpTo(252,q.sample(252,100),100)
hold()
tap('ArrowRight')
tap('KeyE')
assert.ok(t.pickup,'the same miner can return from its berth')
assert.equal(t.state.sky.shipBay,false)
arrive()

// Ground calls use the Kestrel even when the active hull is a miner.
// A failed exchange must leave the former hull, manifest and bay intact.
let clock=performance.now()
const frame=()=>step(clock+=100)
q.jumpTo(252,q.sample(252,100),100)
frame();frame()
const parkedMiner=checkpoint()
const requestKudu=()=>{
  hold()
  for(let i=0;i<3;i++)tap('ArrowLeft')
  tap('KeyE')
}
q.saves.save=async()=>false
requestKudu()
await flush()
assert.equal(q.roads.state().pending,null)
assert.deepEqual(t.ship.toArray(),parkedMiner.expedition.ship)
assert.deepEqual(checkpoint().industry,parkedMiner.industry)
assert.equal(yard.miner,true)
q.saves.save=save
requestKudu()
await flush()
assert.equal(q.roads.state().pending?.kind,'Kudu',document.getElementById('notice').textContent)
assert.equal(q.roads.state().pending.stage,'approach')
assert.equal(yard.miner,false)
assert.deepEqual(yard.hold,{copperOre:5})
assert.deepEqual(t.state.cargo,[2])
const ground=checkpoint()
assert.deepEqual(ground.industry.yard.ships[1],{gear:{},hold:{ironOre:4},relics:[4]})
tap('KeyX')
assert.equal(q.roads.state().pending,null)
const legacy=structuredClone(ground)
delete legacy.garage.pending.from
delete legacy.garage.pending.stage
assert.equal(q.checkpointIssue(legacy),'')
q.restore(legacy)
frame()
assert.equal(q.roads.state().pending?.stage,'approach','an old rift save resumes through Kestrel dispatch')
q.restore(parkedMiner)
assert.equal(yard.miner,true)
assert.equal(q.roads.state().pending,null)
console.log('Solo wrist · miner to ground delivery, exchange rollback and legacy rift save PASS')

q.jumpTo(5300,30000,36)
tap('KeyJ')
assert.equal(t.state.sea.pilot,4)
hold()
tap('KeyE')
await flush()
assert.equal(t.orbitalPickup?.hover,true)
assert.equal(t.state.sea.pilot,4,'confirming the call does not remove the jetpack')
assert.equal(yard.miner,false)
assert.deepEqual(yard.hold,{copperOre:5})
checkpoint()
tap('KeyX')
assert.equal(t.orbitalPickup,undefined)
console.log('Solo wrist · input, dispatch, private holds, failed save, reload, deck and orbital cancellation PASS')
