import './replay.mjs'
import assert from 'node:assert/strict'
const {valid}=await import('./qa-saves.mjs')
const {riverX,damZ}=await import('./qa-terrain-data.mjs')
const {newSea,route,breach}=await import('./qa-tides.mjs')
const q=globalThis.cloudbreakQA,t=q.trip,o=q.ocean,press=k=>o.action(k,'explore',0)
const frame=(count=1,keys=[])=>{for(let i=0;i<count;i++){o.step(.05,new Set(keys));o.render(.05,true,true,true)}}
q.reset(2841)
function boardFort(x,z){
 q.relocateFortress(x,z,0);q.park()
 q.jumpTo(...q.deckPoint(-41,16,31).toArray())
}
boardFort(165,10);press('KeyH');frame(35)
assert.equal(t.state.sea.craft[0].place,-2)
console.log('Dry launch blocked, still in cradle')
boardFort(riverX(650)+98,620);press('KeyH');frame(35)
assert.equal(t.state.sea.pilot,0)
const boat=t.state.sea.craft[0],water=q.tideWater(boat.x,boat.z)
assert(water-q.sample(boat.x,boat.z)>.8)
console.log('Actual launch over side into clear water',boat)
const start=boat.z
frame(8,['KeyW']);assert(boat.z>start)
frame(18,['KeyS']);assert(boat.z<start)
press('KeyP')
const where={...boat}
q.relocateFortress(230,40,.25);q.park()
q.restore(structuredClone(q.snapshot()))
assert.equal(t.state.sea.craft[0].z,where.z)
console.log('Throttle, reverse, carrier move and reload PASS')
q.reset(2841)
let last=0
for(let i=1;i<=3;i++){
 const d=newSea().hydro;d.gate=i;d.gateTime=30;route(d,1)
 const flow=d.wave.reduce((a,b)=>a+b,0);assert(flow>last);last=flow
}
const free=newSea().hydro;breach(free);route(free,10)
const pump=structuredClone(free);pump.pump=12;route(free,1);route(pump,1)
assert(pump.exited>free.exited);assert(pump.wave[12]<free.wave[12])
console.log('Sluices increase discharge, local pump lowers connected reach PASS')
press('Tab');press('Digit2');frame(26,['KeyQ'])
const depth=q.state().at[1];assert(depth<15);frame(30)
assert.equal(q.state().at[1],depth)
const dive=structuredClone(q.snapshot());assert(valid(dive));q.restore(dive)
assert.equal(t.state.sea.pilot,1);assert.equal(q.state().at[1],depth)
frame(40,['Space']);assert(q.state().at[1]>20)
console.log('Depth hold, save, restore, surface PASS')
q.reset(2841)
const warp=i=>{if(!t.state.ride)t.board();t.ship.y=1650;t.state.flight='hover';t.key('KeyT');t.key('Digit'+(i+1));assert.equal(t.planet,i)}
warp(6)
let s=t.state.sea
const spot=t.finds[17].position
const v=s.craft[1];Object.assign(v,{x:spot.x,y:.6,z:spot.z,place:6})
press('Tab');press('Digit2');frame(130)
assert.equal(o.life.collect,-1);assert(!o.life.held)
v.y=spot.y+5;q.jumpTo(v.x,v.y,v.z);frame(2)
assert(o.life.held);const paused=structuredClone(q.snapshot());assert(valid(paused))
q.restore(paused);frame(4);assert(!o.life.held);assert.equal(o.life.collect,2)
t.state.cargo=[0,1,2];press('KeyE');assert.equal(t.state.cargo.length,3);assert(t.finds[17].visible)
frame(400);assert.equal(o.life.collect,2);assert(!o.life.held)
t.state.cargo=[];press('KeyE');assert.deepEqual(t.state.cargo,[17]);assert(!t.finds[17].visible)
press('KeyP');warp(0);warp(6);assert(!t.finds[17].visible)
t.state.sea.craft[1].place=-1;warp(0);warp(6);assert(!t.finds[17].visible)
console.log('Surface exclusion, hold, restart, grace expiry, full cargo, parked/fresh anti-duplication PASS')
