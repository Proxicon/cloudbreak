import assert from 'node:assert/strict'
import * as T from 'three'
import {q} from './fixture.mjs'

const horizon=q.scene.children.find(m=>m.geometry?.parameters?.widthSegments===192)
assert.ok(horizon)
const grid=horizon.geometry.attributes.position

// A wide impact rebuilds both synchronous and worker tiles while the
// camera is stationary. The terrain heights and normals change, but the
// horizon must keep its draw index until a tile is revealed or removed.
function settleAt(x,z){
 q.valley.tick(x,z)
 for(let i=0;i<220&&!q.valley.settled();i++)q.valley.tick(x,z)
 assert.ok(q.valley.settled())
}
settleAt(448,448)
const geometry=horizon.geometry,mask=geometry.index,version=mask.version
const active=()=>geometry.index.array.slice(0,geometry.drawRange.count)
const before=active(),normalVersion=geometry.attributes.normal.version
q.damage(560,406,145,79)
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
