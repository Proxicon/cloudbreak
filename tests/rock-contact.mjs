import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {rockLift} from '../src/rock-contact.ts'

const point=(x,y,z)=>new T.Vector3(x,y,z)
function close(value,expected,tolerance=1e-9){
 assert.ok(Math.abs(value-expected)<=tolerance,`${value} expected ${expected} ± ${tolerance}`)
}

// Eight distinct vertices keep the worked case in double precision.
function box(){
 const g=new T.BufferGeometry()
 const ring=y=>[-.5,y,-.25,.5,y,-.25,.5,y,.25,-.5,y,.25]
 g.setAttribute('position',new T.BufferAttribute(new Float64Array([...ring(0),...ring(.2)]),3))
 g.setIndex([0,1,2,0,2,3,4,6,5,4,7,6,0,4,5,0,5,1,1,5,6,1,6,2,2,6,7,2,7,3,3,7,4,3,4,0])
 return g
}

// Same diagonal and winding as the 4 m quads in terrainMesh.
function quad(a,b,c,d){
 const nw=point(-2,a,-2),ne=point(2,b,-2),sw=point(-2,c,2),se=point(2,d,2)
 return [[nw,sw,ne],[ne,sw,se]]
}

test('A • slope contact height includes the 5 cm embed and preserves the box',()=>{
 const g=box(),contacts=[],ground=quad(-1,1,-1,1)
 const lift=rockLift(g,0,0,0,1,ground,.05,contacts)
 close(lift,.20)
 assert.equal(contacts.length,2)
 contacts.sort((a,b)=>a.z-b.z)
 for(const [i,p] of contacts.entries()){
  close(p.x,.5);close(p.y,.20);close(p.z,i?.25:-.25)
 }
 const placed=g.clone().translate(0,lift,0)
 placed.computeBoundingBox()
 close(placed.boundingBox.min.y,.20)
 close(placed.boundingBox.max.y,.40)
 const p=placed.attributes.position
 close(T.ShapeUtils.area([0,1,2,3].map(i=>new T.Vector2(p.getX(i),p.getZ(i)))),.5)
 assert.equal(rockLift(g,0,0,0,1,ground,.05),lift)
 assert.deepEqual(g.attributes.position.array,box().attributes.position.array)
})

test('B • reference arithmetic only, one talus step and a separate yaw draw',()=>{
 const h=(u,v)=>.2*u-.5*v,step=10/20,probe=Math.max(.3,step/2)
 const grade=(h(probe,.3)-h(-probe,.3))/(2*probe)
 const k=.2-grade*step/(2+step),u=k*step,v=.3+step
 close(k,.16);close(u,.08);close(v,.8)
 close(1+h(0,.3)-h(u,v)-.44*Math.hypot(u,step),1.011202,1e-6)
 close(.3-Math.atan(k)+(.9-.5)*2.5,1.141345,1e-6)
})

test('a terrain summit under the box falls between all rock vertices',()=>{
 const [[nw,sw,ne],[,,se]]=quad(0,0,0,0),peak=point(.13,1.7,.07)
 const rim=[nw,sw,se,ne],ground=rim.map((v,i)=>[v,rim[(i+1)%4],peak])
 const contacts=[]
 close(rockLift(box(),0,0,0,1,ground,0,contacts),1.7)
 assert.equal(contacts.length,1)
 close(contacts[0].distanceTo(peak),0)
})

test('a rising diagonal ridge supports only the interior of a rock edge',()=>{
 // y = 2 + z/4 - |x+z|. The highest point under the box is at (-.25,.25).
 const ground=quad(-2.5,1.5,2.5,-1.5),contacts=[]
 close(rockLift(box(),0,0,0,1,ground,0,contacts),2.0625)
 assert.equal(contacts.length,1)
 close(contacts[0].distanceTo(point(-.25,2.0625,.25)),0)
})

test('a partial patch supports an overhang, a missing patch cannot invent ground',()=>{
 const g=box(),[left,right]=quad(-1,1,-1,1)
 close(rockLift(g,0,0,0,1,[left],0),.125)
 assert.ok(Number.isNaN(rockLift(g,1,1,0,1,[left],0)))
 assert.ok(Number.isNaN(rockLift(g,0,0,0,1,[],0)))
 close(rockLift(g,-1,-1,0,1,[left],.05),-.30)
 close(rockLift(g,1,1,Math.PI/2,1,[right],.05),.575)
})

test('winding, duplicate seams and empty or collapsed faces leave no stale hits',()=>{
 const g=box(),[left,right]=quad(-1,1,-1,1),contacts=[]
 const collapsed=[left[0],left[1],left[1]]
 close(rockLift(g,0,0,0,1,[right,right.slice().reverse(),collapsed,left],0,contacts),.25)
 assert.equal(contacts.length,2)
 assert.ok(Number.isNaN(rockLift(g,0,0,0,1,[collapsed],0,contacts)))
 assert.deepEqual(contacts,[])
})

// Independent check with Three.js rays. Sample a dense barycentric lattice on
// every rock face, then test each claimed contact against the actual surfaces.
const ray=new T.Ray(point(),point(0,-1,0)),hit=point()
function surface(faces,x,z){
 ray.origin.set(x,100,z)
 let height=-Infinity
 for(const triangle of faces){
  if(ray.intersectTriangle(...triangle,false,hit))height=Math.max(height,hit.y)
 }
 assert.ok(Number.isFinite(height),'sample inside the ground patch')
 return height
}

test('yaw and distance fade match brute force and dense rays on planes and broken slopes',()=>{
 const g=new T.OctahedronGeometry(1).scale(1,.7,.83).rotateX(.42)
 g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i))
 const patch=quad(.5,1.6,1.3,-.8),before=g.attributes.position.array.slice()
 const ridge=new T.Plane(point(1,0,1).normalize(),0)
 for(const [x,z,yaw] of [[-.6,-.6,.37],[.23,-.05,-.98],[.06,.02,2.4]]){
  for(const scale of [.125,.55,1.4]){
   const embed=scale*.08,contacts=[]
   const lift=rockLift(g,x,z,yaw,scale,patch,embed,contacts)
   const placed=g.clone().scale(scale,scale,scale).rotateY(yaw).translate(x,lift,z)
   const positions=placed.attributes.position,faces=[]
   for(let i=0;i<g.index.count;i+=3){
    faces.push([0,1,2].map(k=>point().fromBufferAttribute(positions,g.index.getX(i+k))))
   }
   // Only one crease crosses this quad. Try every vertex and every edge
   // against its vertical plane, regardless of winding or height.
   let correction=-Infinity
   for(const f of faces)for(let i=0;i<3;i++){
    const line=new T.Line3(f[i],f[(i+1)%3])
    for(const p of [line.start,ridge.intersectLine(line,point())]){
     if(p)correction=Math.max(correction,surface(patch,p.x,p.z)-embed-p.y)
    }
   }
   close(correction,0,1e-6)
   assert.ok(contacts.length)
   for(const p of contacts){
    close(surface(patch,p.x,p.z)-embed,p.y,1e-6)
    // A vertical ray can just miss a silhouette after float32 rounding.
    const distance=faces.map(f=>new T.Triangle(...f).closestPointToPoint(p,point()).distanceTo(p))
    close(Math.min(...distance),0,1e-6)
   }
   const p=point(),n=64
   for(const [a,b,c] of faces)for(let i=0;i<=n;i++)for(let j=0;j<=n-i;j++){
    p.copy(a).multiplyScalar(1-(i+j)/n).addScaledVector(b,i/n).addScaledVector(c,j/n)
    assert.ok(p.y+embed+1e-6>=surface(patch,p.x,p.z),'penetration beyond embed')
   }
   assert.equal(rockLift(g,x,z,yaw,scale,patch,embed),lift)
   assert.deepEqual(g.attributes.position.array,before)
  }
 }
})
