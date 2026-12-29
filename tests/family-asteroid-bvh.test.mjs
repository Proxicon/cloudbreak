import assert from 'node:assert/strict'
import test from 'node:test'
import {Ray,Triangle,Vector3} from 'three'
import {drilledShell,giantGeometry,rockSweep,stoneGeometry} from '../src/asteroid-contact.js'
import {fields,sequence} from '../src/asteroids.js'

// Oracle in shell coordinates. Iterate in mesh order, without an index.
function exhaustive(body,{vertices,exterior=Infinity},from,to){
  const up=new Vector3(0,1,0),yaw=body.size==='giant'?0:body.seed
  const origin=new Vector3().subVectors(from,body).applyAxisAngle(up,-yaw).divideScalar(body.r)
  const delta=new Vector3().subVectors(to,from).applyAxisAngle(up,-yaw)
  const length=delta.length()/body.r
  const ray=new Ray(origin,delta.normalize()),p=new Vector3(),tri=new Triangle()
  let best=Infinity,normal
  for(let i=0;i<vertices.count;i+=3){
    tri.setFromAttributeAndIndices(vertices,i,i+1,i+2)
    if(!ray.intersectTriangle(tri.a,tri.b,tri.c,false,p))continue
    const d=p.distanceToSquared(origin)
    if(d>=best||d>length*length)continue
    best=d
    normal=tri.getNormal(new Vector3())
    if(body.size!=='giant'&&i<exterior&&normal.dot(p)<0)normal.negate()
  }
  if(!normal)return
  const {x,y,z}=ray.at(Math.sqrt(best),p).applyAxisAngle(up,yaw).multiplyScalar(body.r).add(body)
  normal.applyAxisAngle(up,yaw)
  return {x,y,z,t:Math.sqrt(best)/length,normal:{x:normal.x,y:normal.y,z:normal.z}}
}

test('indexed orbital contacts match every swept hit, miss, depth and face normal',()=>{
  const random=sequence(2841)
  for(const body of fields(0)[0].rocks.slice(0,2)){
    const {x,y,z,r}=body
    const geometry=body.size==='giant'?giantGeometry(body.seed):stoneGeometry(body.seed%4,false)
    const cuts=[],state={sites:{[body.id]:{cuts}}}
    const sample=scale=>({x:x+(random()-.5)*r*scale,y:y+(random()-.5)*r*scale,z:z+(random()-.5)*r*scale})
    for(let edit=0;edit<3;edit++){
      if(edit)cuts.push([0,edit-1,0])
      const mesh=edit?drilledShell(body,cuts):{vertices:geometry.attributes.position}
      const check=(from,to)=>assert.deepEqual(rockSweep(body,from,to,state),exhaustive(body,mesh,from,to))
      for(let i=0;i<48;i++)check(sample(3),sample(i%2?1:3))
      // A parallel slab, the centre seam and a shot from within a cut.
      for(const dx of [0,2,2*r]){
        const a={x:x+dx,y:y+2*r,z:z+dx},b={...a,y:y+2}
        check(a,b)
        check(b,a)
      }
      assert.equal(rockSweep(body,body,body,state),undefined)
    }
  }
})

test('exact shared vertices at either endpoint keep their original face priority',()=>{
  // Powers of two keep the local vertex coordinates exact in both directions.
  const b={size:'giant',seed:0,x:0,y:0,z:0,r:128}
  const vertices=giantGeometry(b.seed).attributes.position
  let contacts=0
  for(let i=0;i<vertices.count;i+=499){
    const p=new Vector3().fromBufferAttribute(vertices,i).multiplyScalar(b.r)
    const q=p.clone()
    q.y+=p.y<0?-1:1
    for(const [from,to] of [[p,q],[q,p]]){
      const expected=exhaustive(b,{vertices},from,to)
      if(expected)contacts++
      assert.deepEqual(rockSweep(b,from,to),expected)
    }
  }
  assert.ok(contacts>0)
})
