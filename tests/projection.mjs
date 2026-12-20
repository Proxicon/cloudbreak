import assert from 'node:assert/strict'
import * as T from 'three'
import {q} from './fixture.mjs'
const {flightProjection}=await import('./qa-projection.mjs')
const {distantCanopy}=await import('./qa-canopy.mjs')
const {TerrainData,key}=await import('./qa-terrain-data.mjs')
const horizon=q.scene.children.find(m=>m.geometry?.parameters?.widthSegments===192)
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
function fill(x,z){
 for(let i=0;i<160;i++)trees.step(x,z,data,cleared)
 assert.ok(scene.children.length>0&&scene.children.length<=169)
}
fill(1430,-3120)
const find=(x,z)=>scene.children.some(m=>{
 const roots=m.geometry.attributes.uv
 for(let i=0;i<roots.count;i+=7)if(roots.getX(i)===x&&roots.getY(i)===z)return true
 return false
})
const root=scene.children[0].geometry.attributes.uv
const x=root.getX(0),z=root.getY(0)
assert.ok(find(x,z))
cleared.add(key(Math.floor(x/4),Math.floor(z/4)))
trees.invalidate(x,z)
fill(1430,-3120)
assert.equal(find(x,z),false)
fill(2200,3520)
fill(1430,-3120)
assert.equal(find(x,z),false)
trees.reset();assert.equal(scene.children.length,0)
trees.step(0,0,new TerrainData(-1,data.home),cleared)
assert.equal(scene.children.length,0)
trees.dispose()
console.log('Distant crown invalidation, travel, bounds, disposal and off-world exclusion pass')
