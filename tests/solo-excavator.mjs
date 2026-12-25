import {q} from './fixture.mjs'
import assert from 'node:assert/strict'
const {cutterPose}=await import('./qa-cutter.mjs')

// The undisturbed hillside sits far above the walking surface. Query
// actual solo navigation, including building props, after a vehicle pass.
const x=410,y=38,z=-130
assert.ok(q.bed(x,z)>y+22)
for(let i=0;i<2;i++)q.valley.excavate(cutterPose('Kestrel',{x,y:y+6,z},0,0))
q.jumpTo(x,y,z,0,-.24)
assert.equal(q.floor(x,z,y),y)
const drill=()=>q.valley.excavate(cutterPose('Pilot',q.navigation.player,0,-.24))
assert.equal(drill(),'cut')
assert.ok(q.floor(x,z-7,y)<y-.2)
assert.equal(q.floor(x+8,z-7,y),y)
for(let i=0;i<70;i++){
  if(i%4===0)drill()
  q.navigation.walk(.05,0,1,0,false)
}
const end=q.navigation.player.clone()
assert.ok(end.z<z-20&&end.y<y-3,'walk down the new cut')
q.restore(structuredClone(q.snapshot()))
assert.equal(q.floor(end.x,end.z,end.y),end.y)
console.log('Solo walkway from Kestrel floor',y,'to',end.toArray())
