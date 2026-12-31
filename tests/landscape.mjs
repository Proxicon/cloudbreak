import assert from 'node:assert/strict'
import * as T from 'three'
import './fixture.mjs'
const {islandGroves}=await import('../src/coast.ts')
const {ravine}=await import('../src/ravine.ts')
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
assert.equal(far.children.length,0,'coast layer must leave all distant trees to the shared forest')
for(const name of ['Riverbank rosettes','Gorge basalt']){
 const near=rich.getObjectByName(name),down=lowered.getObjectByName(name)
 assert(near && down,name)
 assert.deepEqual(near.userData.positions,down.userData.positions)
 for(let i=13;i<near.count*16;i+=16)assert(Math.abs(near.instanceMatrix.array[i]-down.instanceMatrix.array[i]-11)<.001)
}
const cell=p=>Math.floor(p.x/4)+','+Math.floor(p.z/4)
const cleared=new Set(rich.children.flatMap(batch=>batch.userData.positions.map(cell)))
assert.equal(tile(true,46,cleared).children.length,0)
assert.equal(tile(true,0).children.length,0)
const {TerrainData}=await import('../src/terrain-data.ts')
const {forestTile}=await import('../src/forest.ts')
const {treeModel,treeVariants}=await import('../src/tree-models.ts')
const home=new TerrainData(2841,new Float32Array(289*265))
// The outcrop occupies the old ridge sample. Check clearing on its wooded neighbour.
assert.equal(forestTile(home,12,-26,new Set()).length,0,'basalt outcrop should remain bare')
const roots=forestTile(home,12,-25,new Set())
assert(roots.length>0)
for(const t of roots)assert.equal(t.cell,cell(t))
assert.equal(forestTile(home,12,-25,new Set(roots.map(cell))).length,0)
for(const name of ['spruce','coconut','kapok','fanPine','oak']){
 assert(treeVariants(name)>=2)
 const models=[0,1,2].map(l=>treeModel(name,0,l))
 const tris=models.map(g=>(g.index?.count??g.attributes.position.count)/3)
 assert(tris[0]>tris[1]&&tris[1]>tris[2])
 for(const g of models){
  g.computeBoundingBox()
  assert(Math.abs(g.boundingBox.max.y-1)<.07&&Math.abs(g.boundingBox.min.y)<.07,name)
  g.dispose()
 }
}
console.log('Coast and ridge layers respect excavations, tree detail and cleared cells')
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
