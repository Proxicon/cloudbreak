// Run with node tests/pack-contours.mjs. fixture builds fresh test modules.
import './fixture.mjs'
import * as T from 'three'
import assert from 'node:assert/strict'
const {TerrainData}=await import('./qa-terrain-data.mjs')
const {icePack}=await import('./qa-pack.mjs')
const data=new TerrainData(-40005532,new Float32Array())
const scene=new T.Scene(),hits=[]
const pack=icePack(scene,()=>data,(...args)=>hits.push(args))
const lid=scene.getObjectByName('Fractured glacial shelf')
const [pieces,spray]=scene.children.filter(o=>o.isInstancedMesh)
const x=888,z=1014
const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0))
let water=0,solid=0,maxError=0
function checkContours(){
 scene.updateMatrixWorld()
 const boxes=[]
 for(const tile of lid.children){
  assert.equal(tile.material.userData.surface,18)
  if(!tile.visible)continue
  const g=tile.geometry
  g.computeBoundingBox()
  const box=g.boundingBox
  assert(box.min.y>=-2.81&&box.max.y<85)
  assert(box.max.x-box.min.x<321&&box.max.z-box.min.z<321)
  assert(g.attributes.normal.array.every(Number.isFinite))
  if(box.distanceToPoint(new T.Vector3(x,0,z))<210)boxes.push(tile)
 }
 for(let i=-139;i<139;i+=13)for(let j=-139;j<139;j+=13){
  const u=x+i+.284,v=z+j+.715
  if(pack.save()?.floes.some(([a,b,r])=>Math.hypot(a-u,b-v)<r))continue
  ray.ray.origin.set(u,95,v)
  const top=pack.top(u,v)
  // Caps have upward-facing normals. Exclude the fluted vertical facade.
  const cap=ray.intersectObjects(boxes,false).find(h=>h.face.normal.y>.05&&h.point.y>0&&h.object.geometry.attributes.position.getY(h.face.a+1)<-2.79&&h.face.a%2===0&&h.face.b%2===0&&h.face.c%2===0)
  if(!Number.isFinite(top)){water++;assert(!cap);continue}
  assert(cap,'missing top at '+[u,v])
  const error=Math.abs(cap.point.y-top)
  assert(error<.001,'mismatch '+[u,v,top,error])
  maxError=Math.max(maxError,error);solid++
 }
}
pack.stream(x,z)
assert(pack.top(x,z)>40)
checkContours()
assert(solid>30&&water>30)
assert(pack.cut(x,z,50))
pack.tick(.04)
assert.equal(pack.top(x,z),-Infinity)
assert(pieces.count>pack.save().floes.length)
checkContours()
let crest=0,mist=0
for(let j=0;j<220;j++){
 pack.tick(.05)
 crest=Math.max(crest,scene.userData.calving[3])
 mist=Math.max(mist,spray.count)
 assert(spray.count<=384&&pieces.count<=352)
}
assert(crest>0&&mist>0&&hits.length>1)
assert.equal(spray.count,0)
assert.equal(scene.userData.calving[3],0)
const before=pack.save()
for(const n of [-1,0,1,4,12,0]){
 pack.stream(x+n*320,z)
 assert(lid.children.length<=289)
}
pack.restore(before)
pack.stream(x,z);pack.tick(0)
assert.deepEqual(pack.save(),before)
assert.equal(pieces.count,before.floes.length)
checkContours()
// Family snapshots arrive after fracture. Repeated floe corrections must
// preserve the moving towers, without replaying a completed calving.
pack.restore()
pack.stream(x,z)
pack.sync(before)
pack.tick(.25)
const columns=scene.children.filter(o=>o.isInstancedMesh&&o!==pieces&&o!==spray)
assert(columns.length>=3&&columns.every(o=>o.count>0))
const matrix=columns[0].instanceMatrix.array.slice(0,16)
pack.sync(structuredClone(before))
pack.tick(.8)
assert.notDeepEqual(columns[0].instanceMatrix.array.slice(0,16),matrix)
for(let n=0;n<100;n++)pack.tick(.05)
assert(scene.userData.calving[3]>0)
pack.sync(before);pack.tick(.05)
assert(columns.every(o=>o.count===0))
pack.dispose()
assert.equal(lid.children.length+scene.children.length,0)
assert(!scene.userData.calving)
console.log({solid,water,maxError,crest,mist,impacts:hits.length})
