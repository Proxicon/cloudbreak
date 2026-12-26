import './replay.mjs'
import assert from 'node:assert/strict'
import * as T from 'three'
const {createBuilding}=await import('./qa-building.mjs')
const {range,attachDetails,details}=await import('./qa-forge.mjs')
const scene=new T.Scene(),yard=createBuilding(scene,()=>0),eye=new T.PerspectiveCamera(64,1.6,.1,500)
const player=new T.Vector3(48,0,41)
eye.position.set(48,3,41)
eye.lookAt(48,0,32)
const pieces=['ramp','lookout','lamp']
for(const type of pieces){
 for(let i=0;i<4;i++){
   yard.select(type)
   const note=yard.update(eye,true,player)
   const model=scene.getObjectByName('Build preview').children.find(g=>g.visible)
   assert(model)
   assert(yard.place(),note)
   const item=yard.snapshot()[0]
   const actual=scene.getObjectByName('Builder yard props').children.at(-1)
   assert.equal(actual.position.x,model.position.x)
   assert.equal(actual.position.z,model.position.z)
   assert.equal(actual.rotation.y,model.rotation.y)
   assert.equal(item.quarter,i)
   assert.equal(item.piece,type)
   const snap=yard.snapshot()
   yard.undo();assert.equal(yard.count(),0)
   yard.restore(snap);assert.deepEqual(yard.snapshot(),snap)
   yard.restore([])
   yard.rotate()
 }
}
console.log('Preview, placement, rotation, undo and restore for all yard pieces PASS')
const marker=new T.Group()
scene.add(marker);range(marker,100,35);attachDetails(scene)
const visible=(z,l=0)=>{eye.position.set(0,0,z);details(scene,eye,l);return marker.visible}
assert(visible(101));assert(!visible(112));assert(!visible(100));assert(visible(88))
assert(visible(30,4));assert(!visible(90,4));assert(visible(89))
console.log('Detail hysteresis on approach and retreat, protected near view and recovery PASS')
const q=globalThis.cloudbreakQA,w=q.valley
q.reset(2841)
const woodland=()=>{
  const list=[]
  w.ground.traverse(o=>{if(o.isInstancedMesh&&o.userData.positions&&o.name!=='Grass')
    for(const [i,pt] of o.userData.positions.entries())if(Math.abs(pt.x+640)<128&&Math.abs(pt.z-720)<128)
     list.push({o,i,pt})
  })
  return list
}
const visit=(x,z)=>{w.prepare(x,z);for(let i=0;i<120;i++)w.tick(x,z)}
visit(-640,720)
const all=woodland()
const tree=all.find(a=>a.pt.visible&&a.o.material.color.getHex()===0x645344)
assert(tree,'no woodland trunk in the scene')
const {x,z}=tree.pt
const count=()=>woodland().filter(a=>a.pt.x===x&&a.pt.z===z&&a.o.material.color.getHex()===0x645344)
const size=obj=>new T.Matrix4().fromArray(obj.o.instanceMatrix.array,obj.i*16).getMaxScaleOnAxis()
const before=size(tree)
w.scorch([{x,z,t:11}]);assert(size(tree)<before*.01)
w.scorch([{x,z,t:135}]);assert(size(tree)>0&&size(tree)<before)
w.scorch([]);assert.equal(size(tree),before)
visit(1080,700);visit(-640,720)
assert.equal(count().length,1);assert.equal(size(count()[0]),before)
w.crush(new T.Vector3(x,0,z),0)
assert(!count()[0].pt.visible)
visit(1080,700);visit(-640,720)
assert.equal(count().length,1);assert(!count()[0].pt.visible)
console.log('Burn, regrowth, flattening and chunk round trips preserve one tree per site PASS')

q.reset(2841)
const race=q.fordRun,atv=q.vehicles[0].root
const {radius,travel}=(await import('./qa-driving.mjs')).profiles.ATV
race.reset()
const first=race.goal()
for(const dx of [-4,4])race.update(.05,new T.Vector3(first[0]+dx,0,first[1]+23),()=>{})
assert.equal(race.goal(),first)
race.reset();q.mount(0)
const gates=[]
for(let j=0;j<8;j++){
 const target=race.goal(),[x,z]=target
 // Approach each edited gate from the west under the normal drive controller.
 w.prepare(x,z)
 atv.position.set(x-6,q.sample(x-6,z),z);atv.rotation.y=Math.PI/2
 // The ford's shallow water now drags the tyres on the approach.
 for(let i=0;i<90&&race.goal()===target;i++){
  q.drive(.04,1,0)
  race.update(.04,atv.position,()=>{})
  assert(q.vehicles[0].wheels.every((wheel,n)=>Number.isFinite(wheel.rotation.x)&&
    Math.abs(wheel.position.y-radius)<=travel+1e-6&&
    Math.abs(wheel.position.y-radius-q.roads.active().travel[n])<1e-6))
 }
 assert.notEqual(race.goal(),target,'missed gate '+j+' at '+atv.position.toArray())
 gates.push(x)
}
assert.equal(race.goal(),first)
console.log('Off-axis miss and eight powered ATV gate approaches PASS',gates)
