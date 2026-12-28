import * as T from 'three'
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
const triangle=new T.Triangle(a,c,d),plane=new T.Plane(),closest=new T.Vector3()
// Every foot, helmet and beam probe shares this immutable position buffer.
// Most of a giant's facets lie outside a single step, even in a long bore.
const boxes=new WeakMap()
function bounds(vertices){
  let bounds=boxes.get(vertices)
  if(!bounds){
    const p=vertices.array
    bounds=new Float32Array(vertices.count*2)
    for(let i=0,j=0;i<p.length;i+=9,j+=6)for(let k=0;k<3;k++){
      bounds[j+k]=Math.min(p[i+k],p[i+k+3],p[i+k+6])
      bounds[j+k+3]=Math.max(p[i+k],p[i+k+3],p[i+k+6])
    }
    boxes.set(vertices,bounds)
  }
  return bounds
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
  const box=bounds(vertices),o=ray.origin,end=ray.at(length,hit)
  const margin=mesh?2e-5/b.r:1e-8
  const x0=Math.min(o.x,end.x)-margin,x1=Math.max(o.x,end.x)+margin
  const y0=Math.min(o.y,end.y)-margin,y1=Math.max(o.y,end.y)+margin
  const z0=Math.min(o.z,end.z)-margin,z1=Math.max(o.z,end.z)+margin
  let best=Infinity
  for(let i=0,j=0;i<vertices.count;i+=3,j+=6){
    if(box[j]>x1||box[j+3]<x0||box[j+1]>y1||box[j+4]<y0||box[j+2]>z1||box[j+5]<z0)continue
    a.fromBufferAttribute(vertices,i)
    c.fromBufferAttribute(vertices,i+1)
    d.fromBufferAttribute(vertices,i+2)
    if(!ray.intersectTriangle(a,c,d,false,hit)){
      // A 4 m cut edge at an exact metre coordinate can round a few
      // microns away in the unit Float32 mesh. Keep its floor closed.
      if(!mesh)continue
      triangle.getPlane(plane)
      if(Math.abs(ray.direction.dot(plane.normal))<1e-9||!ray.intersectPlane(plane,hit))continue
      if(triangle.closestPointToPoint(hit,closest).distanceToSquared(hit)>margin*margin)continue
    }
    const along=hit.distanceToSquared(ray.origin)
    if(along>length*length||along>=best)continue
    best=along
    T.Triangle.getNormal(a,c,d,normal)
    // A steep ridge or cave wall can face back toward the centre.
    // Its winding, not the radial direction, identifies the free side.
    if(b.size!=='giant'&&(!mesh||i<mesh.exterior)&&normal.dot(hit)<0)normal.negate()
  }
  if(best===Infinity)return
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
