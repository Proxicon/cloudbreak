import {q} from './fixture.mjs'
import assert from 'node:assert/strict'
q.reset(2841)
const t=q.trip,keys=new Set(),step=(n)=>{for(let i=0;i<n;i++)t.step(.04,keys)}
t.board()
t.travel(2)
const v=q.valley
const z=650
let x=10
while(x<8000&&(v.ice.top(x,z)<1||v.bedAt(x,z)>-60))x+=5
assert(x<8000)
const bed=v.bedAt(x,z),lid=v.ice.top(x,z)
console.log({x,z,bed,lid})
assert.equal(v.caves.floor(x,z,10),lid)
assert.equal(v.caves.floor(x,z,-5),bed)
assert.equal(v.caves.roof(x,-7,z),-2.8)
assert.equal(v.caves.solid(x,.5,z),true)
t.ship.set(x,75,z)
Object.assign(t.state,{deep:true,flight:'hover',dock:-1})
t.drop()
assert.equal(t.state.charges.length,1)
step(28)
assert(t.state.charges[0]?.entered)
assert.equal(v.ice.top(x,z),-Infinity)
assert.equal(v.bedAt(x,z),bed)
const piercing=q.snapshot()
assert.equal(q.checkpointIssue(piercing),'')
q.restore(structuredClone(piercing))
step(45)
assert.equal(t.state.charges.length,0)
assert(v.bedAt(x,z)<bed-120)
const result=q.snapshot()
assert.equal(result.expedition.visit.count,1)
assert.equal(result.expedition.visit.ice.waves.length,1)
assert.equal(q.checkpointIssue(result),'')
const bad=structuredClone(result)
bad.expedition.visit.ice.cuts[0][2]=NaN
assert(q.checkpointIssue(bad))
q.restore(result)
v.ice.tick(2)
assert.equal(v.snapshot().ice.waves.length,0)
assert.equal(v.snapshot().ice.cuts[0][2],86)
assert(v.snapshot().ice.floes.length>0)
t.travel(0)
assert.equal(v.ice.save(),undefined)
t.travel(2)
assert.equal(v.snapshot().count,1)
assert.equal(v.ice.top(x,z),-Infinity)
assert.equal(v.caves.roof(x,-7,z),Infinity)
const original=v.bedAt(x,z)
t.ship.set(x,80,z)
t.state.deep=true
t.drop()
t.travel(1)
step(165)
assert.equal(t.state.charges.length,0)
t.travel(2)
assert.equal(v.snapshot().count,2)
assert.equal(v.snapshot().ice.waves.length,0)
assert(v.bedAt(x,z)<original-120)
let u=x+250
while(u<10000&&(v.ice.top(u,z)<1||v.bedAt(u,z)>-40))u+=5
assert(u<10000)
const substrate=v.bedAt(u,z)
t.ship.set(u,100,z)
t.state.deep=false
t.drop()
step(50)
assert.equal(v.ice.top(u,z),-Infinity)
assert.equal(v.bedAt(u,z),substrate)
assert.equal(v.snapshot().count,2)
t.travel(0)
for(const id of [1,3,4,5]){
 t.travel(id)
 assert.equal(v.ice.top(x,z),-Infinity)
 assert(v.water(x,z)<-900)
}
t.travel(0)
assert.equal(v.ice.top(0,500),-Infinity)
let pole=-69000
while(pole>-78000&&!Number.isFinite(v.ice.top(-146000,pole)))pole-=15
assert(pole>-78000)
console.log('Ice physics, pressure, travel, save, dry planets and Home cap PASS',pole)
