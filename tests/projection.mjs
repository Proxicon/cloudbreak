import assert from 'node:assert/strict'
import * as T from 'three'
import {terrainFixture} from './fixture.mjs'
const {flightProjection}=await import('../src/projection.ts')
const {distantCanopy}=await import('../src/canopy.ts')
const {treeBatches}=await import('../src/forest-view.ts')
const {TerrainData,key}=await import('../src/terrain-data.ts')
const terrain=await terrainFixture()
const horizon=terrain.scene.children.find(m=>m.geometry?.parameters?.widthSegments===192)
assert.ok(horizon)
const grid=horizon.geometry.attributes.position
let previous=0,maximum=0
for(let y=55;y<=3550;y++){
 const [radius,scale,angle,high]=flightProjection(y)
 assert.ok(scale<=1 && scale>0 && high>=0 && high<=1)
 if(y<650)assert.equal(scale,1)
 assert.ok(angle>previous && angle-previous<.003 || y===55)
 previous=angle
 const visible=(angle+.062)*radius
 maximum=Math.max(maximum,visible)
 assert.ok(visible+640<Math.abs(grid.getX(0)))
 assert.ok(visible+640<Math.abs(grid.getZ(0)))
 const edgeDistance=scale*radius*Math.sin(angle)
 const down=y+scale*radius*(1-Math.cos(angle))
 assert.ok(Math.abs(Math.atan2(down,edgeDistance)-angle)<1e-8)
}
console.log('Projected tangent and rendered border verified to ceiling, maximum arc',maximum)
const scene=new T.Scene(),trees=distantCanopy(scene,false)
const data=new TerrainData(2841,new Float32Array(289*265)),cleared=new Set()
const camera=new T.PerspectiveCamera(65,1,.1,3000),frustum=new T.Frustum()
function fill(x,z,land=data){
 for(let i=0;i<95;i++)trees.step(x,z,land,cleared)
 const y=land.height(x,z)
 camera.position.set(x,y+72,z+62)
 camera.lookAt(x,y,z)
 camera.updateMatrixWorld()
 frustum.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
 trees.draw(camera,frustum,cleared,0,false,false,[],false)
 const s=scene.userData.forestStats
 assert.ok(s.tiles>0&&s.tiles<=797&&s.queued<=709)
}
fill(1538,-3231)
const find=(x,z,r=1,land=data)=>{
 const roots=[]
 trees.nearby(x,z,r,land,cleared,t=>{roots.push(t);return false})
 return roots
}
const root=find(1538,-3231,110)[0]
assert.ok(root&&scene.children.some(o=>o.name.startsWith('Forest / ')))
const {x,z}=root
assert.deepEqual(find(x,z),[root])
// A cold camera cut must never drop a tree while its finer mesh is queued.
const grove=new T.Scene(),staged=treeBatches(grove,false)
const forms=['oak','beech','birch','larch','spruce','fir']
for(let frame=0;frame<=forms.length;frame++){
 staged.begin(0,false,false)
 const levels=forms.map(species=>staged.add({...root,species},0,0,new T.Color(),0))
 staged.end()
 assert.equal(grove.children.filter(m=>m.name.startsWith('Forest / ')).reduce((n,m)=>n+m.count,0),forms.length)
 if(frame===0)assert.ok(levels.filter(level=>level===0).length<=3)
 if(frame===forms.length)assert.ok(levels.every(level=>level===0))
}
staged.dispose()
assert.equal(grove.children.length,0)
trees.reserve([{x,z,r:3}])
assert.deepEqual(find(x,z),[])
trees.reserve([])
assert.deepEqual(find(x,z),[root])
trees.scorch([{x,z,t:10}])
assert.equal(trees.recovery(root),0)
trees.scorch([])
assert.equal(trees.recovery(root),1)
cleared.add(key(Math.floor(x/4),Math.floor(z/4)))
trees.invalidate(x,z)
fill(1538,-3231)
assert.deepEqual(find(x,z),[])
fill(2200,3520)
fill(1538,-3231)
assert.deepEqual(find(x,z),[])
trees.reset()
const island=new TerrainData(-106,data.home)
fill(1012,1805,island)
assert.equal(find(1012,1805,1,island)[0]?.species,'coconut')
assert.ok(scene.userData.forestStats.play+scene.userData.forestStats.coarse>0)
trees.reset();assert.equal(scene.children.length,0)
trees.step(0,0,new TerrainData(-1,data.home),cleared)
assert.equal(scene.children.length,0)
trees.dispose()
console.log('Distant crown invalidation, travel, bounds, disposal, island trees and barren planet exclusion pass')
