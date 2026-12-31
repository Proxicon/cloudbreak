import {q} from './fixture.mjs'
import assert from 'node:assert/strict'
import {Box3,Vector3} from 'three'
function measure(root,visible){
 root.visible=true
 root.updateWorldMatrix(true,true)
 const bounds=new Box3(),p=new Vector3(),materials=new Map()
 let calls=0,casters=0,triangles=0
 root.traverseVisible(o=>{
  if(!o.isMesh)return
  const geo=o.geometry,xyz=geo.getAttribute('position')
  const n=(geo.index?.count??xyz.count)/3
  triangles+=n;calls++;if(o.castShadow)casters++
  const m=o.material.uuid
  materials.set(m,(materials.get(m)||0)+n)
  for(let i=0;i<xyz.count;i++)bounds.expandByPoint(p.fromBufferAttribute(xyz,i).applyMatrix4(o.matrixWorld))
 })
 root.visible=visible
 return {calls,casters,triangles,bounds,materials}
}
for(const index of [2,3]){
 const {root,pose,update}=q.ocean.machines[index]
 const [detail,rest]=pose.children
 assert.equal(rest.name,'Secured on deck')
 root.position.set(76,1720,-1312);root.rotation.y=1.3
 update(42,1,0,false,0,false)
 assert(rest.visible&&!detail.visible)
 const a=measure(detail,false),b=measure(rest,true)
 console.log(root.name,{animated:a.calls,secured:b.calls,shadows:[a.casters,b.casters],triangles:b.triangles})
 assert(b.calls<a.calls*.5&&b.casters<a.casters*.5)
 assert.deepEqual(a.materials,b.materials)
 for(const edge of ['min','max'])assert(a.bounds[edge].distanceTo(b.bounds[edge])<.001)
 update(10,1.2,1,false,0,true);assert(detail.visible&&!rest.visible)
 update(10,1.45,0,false,1,false);assert(detail.visible&&!rest.visible)
 update(10,4,0,false,0,false);assert(rest.visible&&!detail.visible)
 update(680,5,0,false,0,false);assert(!rest.visible&&!detail.visible)
}
console.log('Resting silhouettes, materials, triangle counts, boarding, tools and distance PASS')
