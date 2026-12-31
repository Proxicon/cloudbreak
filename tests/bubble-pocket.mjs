// Real solo controllers, an ordinary Home inlet and a disposable checkpoint.
import {q} from './fixture.mjs'
import assert from 'node:assert/strict'
const {cutterPose}=await import('./qa-cutter.mjs')
const t=q.trip,w=q.valley,o=q.ocean,x=10002,z=3762
const action=k=>o.action(k,'explore',0)
const actor=()=>t.state.sea.craft[1]
let seconds=0
function step(n,key){
  for(let i=0;i<n;i++){
    w.fluids().step(.04,seconds+=.04,12,1)
    w.caves.flow(.04,w.exchange)
    o.step(.04,new Set(key?[key]:[]))
  }
}
function cut(){
  o.look(0,-4)
  assert.equal(o.aim.pitch,1.5)
  assert.equal(w.excavate(cutterPose('Bubble',actor(),o.aim.yaw,o.aim.pitch)),'cut')
}
q.reset(2841)
const rows=[]
for(let i=2499;i<=2501;i++)for(let k=937;k<=960;k++)for(let j=-6;j<-2;j++)rows.push([i,j,k,.6])
w.extendCaves(rows)
Object.assign(t.state,{ride:'',flight:'hover',dock:-1})
t.ship.set(x+25,23,z)
Object.assign(actor(),{place:0,x,y:-12,z,yaw:0})
t.state.sea.pilot=1
o.reset()
cut()
step(100,'Space')
assert.equal(actor().y,-8)
assert.equal(w.sampleWater(x,-10,z).height,-8)
assert.ok(w.sampleWater(x,-6,z).height< -6)
action('KeyC')
assert.ok(!o.phase)
action('KeyE')
assert.equal(t.state.sea.pilot,-1)
const p=q.navigation.player
assert.ok(Math.abs(p.x-x)>=6&&Math.abs(p.y+8)<.01)
assert.ok(w.caves.level(p.x,p.y,p.z)<=p.y)
const save=structuredClone(q.snapshot())
assert.equal(q.checkpointIssue(save),'')
q.restore(save)
step(100)
assert.equal(w.caves.level(x,-10,z),-8)
action('KeyE')
assert.equal(t.state.sea.pilot,1)
cut()
step(350,'Space')
assert.equal(w.caves.roof(x,actor().y,z),Infinity)
assert.ok(Math.abs(actor().y-.6)<.1)
action('KeyC')
assert.ok(o.phase)
step(350)
assert.equal(actor().place,-1)
assert.equal(t.state.ride,'ship')
assert.equal(q.checkpointIssue(q.snapshot()),'')
console.log('Bubble kept a dry ledge through restore, vented and returned to Kestrel through the new opening')
