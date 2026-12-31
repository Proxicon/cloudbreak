import {q} from './fixture.mjs'
import assert from 'node:assert/strict'
const {valid}=await import('./qa-saves.mjs')
const {route}=await import('./qa-tides.mjs')
const {springs,streamZ}=await import('./qa-headwaters.mjs')
q.reset(2841)
const t=q.trip,d=()=>t.state.sea.hydro,basin=q.valley
function advance(seconds){route(d(),seconds,basin.feed)}
function load(){
 const snapshot=structuredClone(q.snapshot())
 assert(valid(snapshot))
 const water=structuredClone(snapshot.expedition.sea.hydro.streams)
 q.restore(snapshot)
 assert.deepEqual(basin.saveStreams(),water)
}
advance(400)
d().stored=2e6
for(const s of springs){
 const x=s.x-240
 q.damage(x,streamZ(x,s),96,190)
}
advance(5);load()
const cargo=[2,3,5]
t.board();t.state.cargo=cargo.slice();t.state.flight='hover';t.ship.y=1650
function travel(i){
 t.key('KeyT');t.key('Digit'+(i+1));assert.equal(t.planet,i)
}
travel(6)
const before=basin.streamStats().supplied
for(let j=0;j<30;j++)q.ocean.step(.04,new Set())
assert(basin.streamStats().supplied>before)
advance(180);load();assert.equal(t.planet,6)
const atRest=d().stored
advance(30)
assert.equal(d().stored,atRest)
travel(0);assert.deepEqual(t.state.cargo,cargo)
assert.equal(q.snapshot().world.count,3)
advance(5)
assert.equal(d().stored,atRest);assert.equal(basin.streamStats().last,0)
d().gate=2;advance(5);assert(d().stored<atRest&&d().wave[0]>0)
const saved=q.snapshot(),streams=saved.expedition.sea.hydro.streams
assert(valid(saved))
streams.cells.push(streams.cells[0],1);streams.momentum.push(0,0,0,0)
assert(!valid(saved))
console.log('Three cuts, reload during drain, away simulation, reload on Ocean World, zero refill on Home and gated release PASS')
