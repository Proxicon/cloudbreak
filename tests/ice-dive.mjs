import {q} from './fixture.mjs'
import assert from 'node:assert/strict'
const t=q.trip,v=q.valley,o=q.ocean,press=k=>o.action(k,'explore',0)
q.reset(2841)
t.board()
t.travel(2)
const z=650
let x=0
while(x<8000&&(!Number.isFinite(v.ice.top(x,z))||v.bedAt(x,z)>-60))x+=10
assert(x<8000)
Object.assign(t.state,{ride:'',flight:'hover',dock:-1})
t.ship.set(x,80,z)
const sea=t.state.sea,b=sea.craft[1]
Object.assign(b,{place:2,x,y:-14,z,yaw:0})
sea.pilot=1
o.reset()
const step=(n,key)=>{for(let i=0;i<n;i++)o.step(.04,new Set([key]))}
step(48,'Space')
assert(b.y<=-4.8)
press('KeyC')
assert(!o.phase)
console.log('Blocked through solid ceiling',b.y)
v.ice.cut(x,z,86)
step(42,'Space')
assert(b.y>-.5,JSON.stringify(b))
step(31,'KeyQ')
assert(b.y<-7)
console.log('Resurfaced, then dived through the opening',b.y)
press('KeyY')
assert.equal(sea.pilot,-1)
assert.equal(t.state.ride,'ship')
assert.equal(q.checkpointIssue(q.snapshot()),'')
console.log('Bubble under ice, pickup, dive and Y rescue PASS')
