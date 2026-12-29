import * as T from 'three'
import {computeBounds} from '@gelatin/engine/core'
import {buildTrimeshBVH,walkBVH} from '@gelatin/engine/sim'
import {giantShape} from './giant-rock.js'
import {carveShell} from './asteroid-cuts.js'

// One unit shell for both the renderer and the boots on the dedicated server.
export function stoneGeometry(seed,lite){
  const geo=new T.IcosahedronGeometry(1,lite?2:10),p=geo.getAttribute('position')
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const h=1+.046*Math.sin(6*x+y+seed)*Math.cos(8*y-4*z)+.039*Math.sin(11*z-3*x+seed)+.021*Math.cos(22*x+27*y)
    p.setXYZ(i,x*h,y*h*.86,z*h)
  }
  return geo
}
export function giantGeometry(seed=0){
  return new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(giantShape(seed).vertices,3))
}

const up=new T.Vector3(0,1,0)
export function surfaceRotation(normal){
  const q=normal.y<-.999999?new T.Quaternion(1,0,0,0):new T.Quaternion().setFromUnitVectors(up,normal)
  return normal.spin?q.multiply(new T.Quaternion().setFromAxisAngle(up,normal.spin)):q
}

// Four variants per size class. Intersect in unit coordinates to
// avoid losing precision on the far side of a planet. Each ray can meet
// two surfaces (more in the ramp), so take the nearest hit in travel order.
const shells=new Map()
const drilled=new WeakMap()
// Family snapshots replace the array even when only the clock changed.
// Reuse the most recent shells across packets without retaining a world.
const recent=new Map()
function shell(b){
  const key=(b.size==='giant'?4:0)+b.seed%4
  if(!shells.has(key))shells.set(key,(key>=4?giantGeometry(key):stoneGeometry(key,false)).attributes.position)
  return shells.get(key)
}
export function drilledShell(b,cuts){
  let mesh=drilled.get(cuts)
  if(!mesh||mesh.count!==cuts.length){
    const key=JSON.stringify([b.seed,b.size,b.r,cuts])
    mesh=recent.get(key)
    if(!mesh){
      const {positions,exterior}=carveShell(b,shell(b),cuts)
      mesh={count:cuts.length,vertices:new T.BufferAttribute(positions,3),exterior}
      if(recent.size>=12)recent.delete(recent.keys().next().value)
      recent.set(key,mesh)
    }
    drilled.set(cuts,mesh)
  }
  return mesh
}
const a=new T.Vector3(),c=new T.Vector3(),d=new T.Vector3(),hit=new T.Vector3()
const ray=new T.Ray(),normal=new T.Vector3()
// Reuse the index across all instances of a unit shell. Cutting changes
// topology and produces a new attribute, so a refit would be incorrect.
const shellTrees=new WeakMap(),box=new T.Box3(),blockSize=16*3
function indexShell(vertices){
  const known=shellTrees.get(vertices)
  if(known)return known
  // Index runs of adjacent faces to bound rebuild cost after a drill cut.
  // One proxy per run gives the BVH its exact box and centre. Only the
  // original triangles ever participate in the contact test.
  const proxies=new Float32Array(Math.ceil(vertices.count/blockSize)*9)
  for(let i=0,j=0;i<vertices.count;i+=blockSize,j+=9){
    const {min,max,center}=computeBounds(vertices.array.subarray(i*3,(i+blockSize)*3))
    proxies.set(min,j)
    proxies.set(max,j+3)
    proxies.set(center,j+6)
  }
  const tree=buildTrimeshBVH(proxies)
  shellTrees.set(vertices,tree)
  return tree
}
function sweep(b,from,to,radial,state){
  const turn=b.size==='giant'?0:b.seed
  const cuts=state?.sites?.[b.id]?.cuts,mesh=cuts?.length?drilledShell(b,cuts):undefined
  const vertices=mesh?.vertices??shell(b)
  ray.origin.subVectors(from,b).applyAxisAngle(up,-turn).divideScalar(b.r)
  ray.direction.subVectors(to,from).applyAxisAngle(up,-turn)
  let length=ray.direction.length()/b.r
  if(length<1e-10){
    if(!radial)return
    ray.direction.copy(up)
  }else ray.direction.normalize()
  if(radial)length=1.5
  if(!vertices.count)return
  const tree=indexShell(vertices)
  let best=length*length,face=Infinity
  // Pad only the broad phase at shared edges. Keep the exact finite
  // segment, two-sided hits and original face order for ties.
  walkBVH(tree,node=>{
    box.min.fromArray(tree.bvhMin,3*node)
    box.max.fromArray(tree.bvhMax,3*node)
    box.expandByScalar(1e-7)
    if(box.containsPoint(ray.origin))return 0
    return ray.intersectBox(box,hit)?hit.distanceToSquared(ray.origin):-1
  },(start,end)=>{
    for(let k=start;k<end;k++){
      const first=tree.triOrder[k]*blockSize,last=Math.min(vertices.count,first+blockSize)
      for(let i=first;i<last;i+=3){
        a.fromBufferAttribute(vertices,i)
        c.fromBufferAttribute(vertices,i+1)
        d.fromBufferAttribute(vertices,i+2)
        if(!ray.intersectTriangle(a,c,d,false,hit))continue
        const along=hit.distanceToSquared(ray.origin)
        if(along>best||(along===best&&i>=face))continue
        best=along
        face=i
        T.Triangle.getNormal(a,c,d,normal)
        // A steep ridge or cave wall can face back toward the centre.
        // Its winding, not the radial direction, identifies the free side.
        if(b.size!=='giant'&&(!mesh||i<mesh.exterior)&&normal.dot(hit)<0)normal.negate()
      }
    }
  },()=>best+1e-10)
  if(face===Infinity)return
  const distance=Math.sqrt(best)
  const {x,y,z}=ray.at(distance,hit).applyAxisAngle(up,turn).multiplyScalar(b.r).add(b)
  normal.applyAxisAngle(up,turn)
  return {x,y,z,t:distance/length,normal:{x:normal.x,y:normal.y,z:normal.z}}
}
export const rockSweep=(b,from,to,state)=>sweep(b,from,to,false,state)
export function rockContact(b,point,state){
  const contact=sweep(b,b,point,true,state)
  if(contact)return contact
  // At an exact shared edge floating point rounding can reject both
  // triangles. Sample a tiny adjacent angle rather than dropping the lock.
  const epsilon=b.r*1e-7
  return sweep(b,b,{x:point.x+epsilon,y:point.y+epsilon,z:point.z-epsilon},true,state)
}
