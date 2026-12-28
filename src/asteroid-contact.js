import * as T from 'three'
import {slot,cap,bottom,ramp} from './asteroids.js'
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
export function giantGeometry(){
  const a=[],step=2*Math.PI/76
  function tri(p,q,r){a.push(...p,...q,...r)}
  function quad(p,q,r,s){tri(p,q,r);tri(p,r,s)}
  const ring=(rho,y,i)=>[rho*Math.cos(step*i),y,rho*Math.sin(step*i)]
  const rings=[[0,bottom(0)]]
  for(let j=1;j<=14;j++){
    const r=Math.sin(Math.PI*.5*j/14)
    rings.push([r,bottom(r)])
  }
  for(let i=0;i<=6;i++)rings.push([1-i*.05,cap(1-i*.05)])
  for(let i=0;i<76;i++)for(let j=1;j<rings.length;j++){
    const prev=rings[j-1],now=rings[j]
    quad(ring(...prev,i),ring(...prev,i+1),ring(...now,i+1),ring(...now,i))
  }
  const {top,bed,back,lip,entry,half,roof}=slot
  // Tile the flat shelf around the open end of the ramp. Cut a genuine
  // aperture, with a solid ceiling only beyond the threshold.
  const outline=Array.from({length:76},(_,i)=>new T.Vector2(Math.cos(step*i)*.7,Math.sin(step*i)*.7))
  const hole=[[lip,-half],[entry,-half],[entry,half],[lip,half]].map(p=>new T.Vector2(...p))
  const points=[...outline,...hole].map(v=>[v.x,top,v.y])
  const split=(a,b,c,n)=>{
    if(!n){tri(a,c,b);return}
    const mid=(p,q)=>p.map((v,i)=>(v+q[i])/2)
    const d=mid(a,b),e=mid(b,c),f=mid(c,a)
    split(a,d,f,n-1);split(d,b,e,n-1);split(f,e,c,n-1);split(d,e,f,n-1)
  }
  for(const [i,j,k] of T.ShapeUtils.triangulateShape(outline,[hole]))split(points[i],points[j],points[k],3)
  const span=(x,y,u,v)=>quad([x,y,-half],[x,y,half],[u,v,half],[u,v,-half])
  span(back,bed,lip,bed);span(lip,bed,entry,ramp(entry))
  span(back,roof,lip,roof);span(back,bed,back,roof);span(lip,roof,lip,top)
  for(const z of [-half,half]){
    quad([back,bed,z],[lip,bed,z],[lip,roof,z],[back,roof,z])
    tri([lip,bed,z],[entry,top,z],[lip,top,z])
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(a,3))
  return geo
}

const up=new T.Vector3(0,1,0)
export function surfaceRotation(normal){
  const q=normal.y<-.999999?new T.Quaternion(1,0,0,0):new T.Quaternion().setFromUnitVectors(up,normal)
  return normal.spin?q.multiply(new T.Quaternion().setFromAxisAngle(up,normal.spin)):q
}

// At most five immutable near meshes. Intersect in unit coordinates to
// avoid losing precision on the far side of a planet. Each ray can meet
// two surfaces (more in the ramp), so take the nearest hit in travel order.
const shells=new Map()
const drilled=new WeakMap()
// Family snapshots replace the array even when only the clock changed.
// Reuse the most recent shells across packets without retaining a world.
const recent=new Map()
function shell(b){
  const key=b.size==='giant'?4:b.seed%4
  if(!shells.has(key))shells.set(key,(key===4?giantGeometry():stoneGeometry(key,false)).attributes.position)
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
  let best=Infinity
  for(let i=0;i<vertices.count;i+=3){
    a.fromBufferAttribute(vertices,i)
    c.fromBufferAttribute(vertices,i+1)
    d.fromBufferAttribute(vertices,i+2)
    if(!ray.intersectTriangle(a,c,d,false,hit))continue
    const along=hit.distanceToSquared(ray.origin)
    if(along>length*length||along>=best)continue
    best=along
    T.Triangle.getNormal(a,c,d,normal)
    if((!mesh||i<mesh.exterior)&&normal.dot(hit)<0)normal.negate()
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
