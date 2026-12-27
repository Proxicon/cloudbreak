// Uses the same fixture and moving pivots as play. Run serially with replay.
import {q} from './fixture.mjs'
import * as T from 'three'
import assert from 'node:assert/strict'
const {thrusterLights}=await import('./qa-vehicle-light.mjs')
const {fleet}=await import('./qa-fleet.mjs')
const {liftHardware}=await import('./qa-launch.mjs')
const {thrust}=await import('./qa-thrust.mjs')

const scene=new T.Scene(),eye=new T.Vector3(),flush=thrusterLights(scene)
function check(count,lights){
 flush(eye)
 const jets=[],lamps=[]
 scene.traverseVisible(o=>{
  if(o.name==='Thruster glow')jets.push(o)
  if(o.isPointLight&&o.intensity>0)lamps.push(o)
 })
 assert.equal(jets.length,count)
 assert.equal(lamps.length,lights)
 for(const lamp of lamps)assert.ok(jets.some(o=>
  lamp.position.distanceTo(o.getWorldPosition(new T.Vector3()))<1e-6&&lamp.color.equals(o.material.color)))
 return jets
}
const ship=new T.Group()
scene.add(ship)
ship.position.set(0,34,0)
const wash=thrust(scene,ship,q.valley)
const fly=colour=>wash(.24,true,true,85,true,undefined,0,false,0,colour)
fly('gas')
const a=check(8,4)
assert.equal(a.filter(j=>j.position.z>8).length,2)
const colour=a[0].material.color.clone()
ship.rotation.set(.12,1.3,-.36)
fly('flame')
assert.ok(!check(8,4)[0].material.color.equals(colour))
wash.hide();check(0,0)
for(const external of [false,true]){
 for(const mech of fleet(scene,[2,3],external)){
  const pose=(t,air)=>mech.update(1,t,1,air,2,true,false,'methane')
  pose(.4,true)
  const jets=check(2,2)
  assert.ok(jets.every(p=>Math.abs(p.parent.rotation.z)>.04&&p.position.y< -2.61))
  for(let i=1;i<24;i++)pose(.4+i*.08,false)
  check(0,0)
 }
}
const root=new T.Group(),camera=new T.PerspectiveCamera()
scene.add(root)
const hardware=liftHardware(scene,{root,deck:15,scaleX:1,toWorld:(...v)=>new T.Vector3(...v),speed:()=>0})
hardware(camera,1,1,1,true,false,0,undefined,'flame')
check(6,4)
hardware(camera,1,2,0,true,false,0)
check(0,0)
assert.equal(q.valley.fires.records.length,0)
console.log('Kestrel, both Titan models and fortress glow, aim, palette, stow and shutdown PASS')
