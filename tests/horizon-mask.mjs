import assert from 'node:assert/strict'
import * as T from 'three'
import {terrainFixture} from './fixture.mjs'

const {scene,world}=await terrainFixture()
const horizon=scene.children.find(m=>m.geometry?.parameters?.widthSegments===192)
assert.ok(horizon)
const grid=horizon.geometry.attributes.position

// A wide impact rebuilds both synchronous and worker tiles while the
// camera is stationary. The terrain heights and normals change, but the
// horizon must keep its draw index until a tile is revealed or removed.
function settleAt(x,z){
 world.tick(x,z)
 for(let i=0;i<220&&!world.settled();i++)world.tick(x,z)
 assert.ok(world.settled())
}
settleAt(448,448)
const geometry=horizon.geometry,mask=geometry.index,version=mask.version
const active=()=>geometry.index.array.slice(0,geometry.drawRange.count)
const before=active(),normalVersion=geometry.attributes.normal.version
world.deform(new T.Vector3(560,0,406),145,79,true)
settleAt(448,448)
assert.equal(geometry.index,mask)
assert.equal(mask.version,version)
assert.deepEqual(active(),before)
assert.ok(geometry.attributes.normal.version>normalVersion)
const reference=new T.PlaneGeometry(6144,6144,192,192)
reference.setAttribute('position',grid)
reference.computeVertexNormals()
assert.deepEqual(geometry.attributes.normal.array,reference.attributes.normal.array)
reference.dispose()
settleAt(320,448)
assert.ok(mask.version>version)
assert.notDeepEqual(active(),before)
console.log('Terrain edits preserve the horizon mask and relight the full grid, crossing a tile remasks it')
