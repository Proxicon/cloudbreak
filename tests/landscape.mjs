import assert from 'node:assert/strict'
import * as T from 'three'
import './fixture.mjs'
const {islandGroves}=await import('./qa-coast.mjs')
const {ravine}=await import('./qa-ravine.mjs')
const grow=islandGroves()
function tile(fine,level,cleared=new Set()){
 const group=new T.Group()
 assert(grow(group,12,-26,fine,()=>level,cleared))
 for(const batch of group.children){
   assert(batch.count>0 && batch.count<=batch.instanceMatrix.count)
   assert.equal(batch.userData.positions.length,batch.count)
   assert(batch.instanceMatrix.array.every(Number.isFinite))
   assert(batch.geometry.attributes.position.array.every(Number.isFinite))
 }
 return group
}
const rich=tile(true,46),far=tile(false,46),lowered=tile(true,35)
for(const name of ['Island palms','Ridge forest','Riverbank rosettes','Gorge basalt']){
 const near=rich.getObjectByName(name),down=lowered.getObjectByName(name)
 assert(near && down,name)
 assert.deepEqual(near.userData.positions,down.userData.positions)
 if(name==='Island palms'||name==='Ridge forest'){
   const low=far.getObjectByName(name)
   assert.deepEqual(near.userData.positions,low.userData.positions)
   assert(low.geometry.attributes.position.count<near.geometry.attributes.position.count)
 }
 for(let i=13;i<near.count*16;i+=16)assert(Math.abs(near.instanceMatrix.array[i]-down.instanceMatrix.array[i]-11)<.001)
}
const cell=p=>Math.floor(p.x/4)+','+Math.floor(p.z/4)
const cleared=new Set(rich.children.flatMap(batch=>batch.userData.positions.map(cell)))
assert.equal(tile(true,46,cleared).children.length,0)
assert.equal(tile(true,0).children.length,0)
console.log('Near and far tree roots match, scenery follows excavations and respects cleared cells')
const group=new T.Group(),river=ravine(group,new T.MeshBasicMaterial())
const curtains=group.getObjectByName('Beacon • falling ribbons').geometry
const origin=4096*8192+4096
function flow(edges,sample,x=0){
 river.refresh({edges,sample,active:[],depth:[],nx:10},0,x,0)
 return curtains.drawRange.count
}
const east=[origin,origin+1,12,.6],south=[origin,origin+8192,12,.4]
const step=(x,z)=>x===0&&z===0?34:22
const one=flow(east,step)
assert(one>0 && river.spray.count>0)
assert.equal(flow([...east,...south],step),2*one)
assert(curtains.attributes.position.array.every(Number.isFinite))
assert.equal(flow(east,()=>34),0)
assert.equal(flow(south,step,400),0)
assert.equal(flow(south,step),one)
assert.equal(flow([],step),0)
assert.equal(river.spray.count,0)
console.log('Separate waterfalls appear on flowing drops only and clear after diversion or drainage')
