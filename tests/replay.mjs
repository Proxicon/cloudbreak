import {q,listeners} from './fixture.mjs'
import * as T from 'three'
import assert from 'node:assert/strict'
const f=q.fortressObj
let now=performance.now()
const frames=n=>{while(n--)step(now+=16.67)}
const down=code=>listeners.keydown({code,preventDefault(){}})
const up=code=>listeners.keyup({code})
q.fortress()
frames(2)
down('KeyG');frames(90)
assert(f.ramp()&&f.rampProgress()>.95)
const atv=q.vehicles[4].root
q.scene.add(atv);atv.position.copy(f.toWorld(-25,1.5,64))
down('KeyW');frames(80);assert(f.ramp());assert.equal(f.speed(),0)
f.complex.vehicles[0].root.parent.add(atv);atv.position.copy(q.vehicles[4].start)
frames(20);assert(!f.ramp());assert.equal(f.speed(),0)
frames(160);assert(f.speed()>10);assert(f.effectsStats().prints>0)
console.log('ramp, occupancy, drive and tracks',f.effectsStats())
up('KeyW');q.park();f.recover();frames(60)
q.mount(4);down('KeyA');down('KeyW');frames(12);assert(atv.rotation.y>0)
up('KeyA');up('KeyW');down('KeyR');down('KeyD');down('KeyW');frames(12);assert(atv.rotation.y<0)
up('KeyD');up('KeyW');down('KeyR');down('KeyG')
assert(f.toggleRamp());frames(90)
// Include the descent and touchdown. The tyres have no drive while airborne.
down('KeyW');frames(280);up('KeyW')
console.log('ATV exit',atv.position.toArray(),q.state().mode)
assert(atv.position.z>85)
assert(q.roads.active().land>0)
down("Space");frames(170);up("Space")
assert(Math.abs(q.state().speed)<.2,'hold on the brake before reversing')
down("KeyS");frames(580);up("KeyS")
console.log("ATV return",atv.position.toArray())
assert(atv.position.y>15&&atv.position.z<29)
q.effects.launch(new T.Vector3(20,45,0),new T.Vector3(230,9,-160),true,290)
frames(77);console.log(q.effects.stats());assert(q.effects.stats().billows>0)
frames(420);assert.equal(q.effects.stats().billows,0)
for(const h of [0,6,12,18,21]){q.setTime(h);frames(3)}
for(const [x,z] of [[690,65],[970,570],[-900,-510]]){q.jumpTo(x,60,z);frames(150)}
q.scene.traverse(o=>{if(o.isInstancedMesh){assert(o.count<=o.instanceMatrix.count);assert(o.instanceMatrix.array.every(Number.isFinite))}})
const race=q.fordRun
race.reset()
for(let i=0;i<8;i++){
 const [x,z]=race.goal()
 race.update(.1,new T.Vector3(x-1,0,z),console.log)
 race.update(.1,new T.Vector3(x+1,0,z),console.log)
}
assert.equal(race.goal()[0],253)


q.reset(2841);frames(150)
const before=q.snapshot()
delete before.fortress.deck
before.player=[191.4,before.fortress.position[1]+20,4]
for(let i=3;i<6;i++)before.vehicles[i].position[0]/=.84
q.restore(before);frames(3)
assert(new T.Vector3(...q.state().at).distanceTo(f.console())<.3)
for(let i=3;i<6;i++)assert(Math.abs(q.vehicles[i].root.position.x-q.vehicles[i].start.x)<.001)
down("KeyE");frames(10)
assert.equal(q.state().mode,"fortress")
for(const input of ["KeyW","KeyS","KeyA","KeyD"]){
 f.park()
 down("KeyG");frames(95);assert(f.ramp())
 const yaw=f.root.rotation.y
 down(input);frames(32);assert.equal(f.speed(),0);assert.equal(f.root.rotation.y,yaw)
 frames(65)
 assert.equal(f.rampProgress(),0)
 assert(input==="KeyW"?f.speed()>0:input==="KeyS"?f.speed()<0:input==="KeyA"?yaw<f.root.rotation.y:yaw>f.root.rotation.y)
 up(input)
}
q.relocateFortress(660,65,Math.PI/2);frames(150)
down('KeyS');frames(120);up('KeyS')
console.log('river',f.effectsStats())
assert(f.effectsStats().marks>0)
for(const quality of ['low','balanced','high']){
 q.effects.setOptions({quality,reducedFlash:true,volume:0})
 for(let i=0;i<15;i++){q.effects.burst(new T.Vector3(628,12,25));frames(4)}
  const stats=q.effects.stats()
 console.log(quality,stats)
 const [dust,chips,puffs]=({low:[40,30,6],balanced:[78,66,18],high:[104,92,32]})[quality]
 assert(stats.smoke<=dust&&stats.sparks<=chips&&stats.billows<=puffs)
 frames(430);assert.equal(q.effects.stats().sparks,0);assert.equal(q.effects.stats().smoke,0)
}
console.log("Save migration, console, all drive inputs, water, repeated effects PASS")
