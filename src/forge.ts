import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import {fleetReflection} from './reflection.js'

function brushed(){
 const brush=new Uint8Array(128*128*4)
 for(let i=0;i<128*128;i++){
  const y=i>>7,x=i&127,v=199+Math.round(Math.sin(y*139.32)*26+Math.cos(y*71.5+x*.23)*10+Math.sin(i*32.71)*8)
  brush.set([v,v,v,255],i*4)
 }
 const texture=new T.DataTexture(brush,128,128)
 texture.wrapS=texture.wrapT=T.RepeatWrapping
 texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter
 texture.generateMipmaps=true;texture.needsUpdate=true
 return texture
}
const texture=brushed()
export const Ti=0xb8c3cc, Au=0xe2b873, carbon=0x202737, joint=0x101521, nickel=0x596578, windowBlue=0x12354a, ice=0x87f9ff
export const alloy = new Set([Ti,Au,carbon,joint,nickel,windowBlue])
const cache=new Map<number,T.MeshStandardMaterial>()
export function metal(c:number){
 let m=cache.get(c)
 if(!m){
  const glass=c===windowBlue
  m=new T.MeshStandardMaterial({color:c,roughness:glass?.12:c===Au?.32:c===joint?.67:c===carbon?.46:.38,
   metalness:glass?.43:c===joint?.29:.72,envMap:fleetReflection.cube,envMapIntensity:glass?.68:c===joint?.32:1,
   roughnessMap:glass?null:texture})
  cache.set(c,m)
 }
 return m
}
export const softCube=new RoundedBoxGeometry(1,1,1,1,.095)
export const halfTurn=Math.PI/2
export const sides=[-1,1]
const box=new T.BoxGeometry(),round=new T.SphereGeometry(1,24,14),hoop=new T.TorusGeometry(1,.055,6,32)
const lights=new Map<number,T.MeshBasicMaterial>()
export function part(root:T.Object3D,c:number,geo:T.BufferGeometry,x=0,y=0,z=0,w=1,h=1,d=1,bright=false){
 if(bright&&!lights.has(c))lights.set(c,new T.MeshBasicMaterial({color:c,toneMapped:false}))
 const o=new T.Mesh(geo,bright?lights.get(c)!:metal(c))
 o.position.set(x,y,z);o.scale.set(w,h,d);o.receiveShadow=!bright;o.castShadow=!bright
 root.add(o)
 return o
}
// Mirrored panels and successive vehicles share immutable geometry. Limit
// retained shapes for assemblies with procedurally varying dimensions.
const panels=new Map<string,T.BufferGeometry>()
export function panel(p:T.Object3D,c:number,x:number,y:number,z:number,w:number,h:number,d:number,r=.12){
 if(r<=0)return part(p,c,box,x,y,z,w,h,d)
 const bevel=Math.min(r,Math.min(w,h,d)*.43)
 const key=w+','+h+','+d+','+bevel
 let geometry=panels.get(key)
 if(!geometry){
  geometry=new RoundedBoxGeometry(w,h,d,1,bevel)
  if(panels.size>=384)panels.delete(panels.keys().next().value!)
  panels.set(key,geometry)
 }
 return part(p,c,geometry,x,y,z)
}
export function oval(p:T.Object3D,c:number,x:number,y:number,z:number,w:number,h:number,d:number,lit=false){
 return part(p,c,round,x,y,z,w,h,d,lit)
}
export function ring(p:T.Object3D,c:number,x:number,y:number,z:number,r:number,depth=1,lit=false){
 return part(p,c,hoop,x,y,z,r,r,r*depth,lit)
}
export type XYZ=[number,number,number]
export function line(g:T.Object3D,c:number,points:XYZ[],r:number,lit=false,smooth=true){
 const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
 return part(g,c,new T.TubeGeometry(curve,smooth?Math.max(8,points.length*3):points.length-1,r,6,false),0,0,0,1,1,1,lit)
}
export function layer(g:T.Object3D,name=''){
 const child=new T.Group();child.name=name;g.add(child);return child
}
// Cross sections run from bow to stern. The exponent controls the shoulder radius.
type Section=[z:number,y:number,rx:number,ry:number,x?:number]
export function loft(g:T.Object3D,c:number,sections:Section[],exponent=.78,n=32,lit=false){
 const a:number[]=[],uv:number[]=[],faces:number[]=[]
 const shape=(x:number)=>Math.sign(x)*Math.abs(x)**exponent
 for(const [i,[z,y,w,h,x=0]] of sections.entries()){
  for(let j=0;j<n;j++){
   const t=j*Math.PI*2/n
   a.push(x+w*shape(Math.cos(t)),y+h*shape(Math.sin(t)),z)
   uv.push(.5+Math.cos(t)*.5,(z-sections[0][0])*.27)
   const k=i*n+j,l=i*n+(j+1)%n
   if(i)faces.push(k-n,l-n,k,k,l-n,l)
  }
 }
 // Split caps keep the side normals smooth at a hard edge.
 for(const end of [0,sections.length-1]){
  const off=a.length/3
  for(let j=0;j<n;j++){const k=end*n+j;a.push(a[k*3],a[k*3+1],a[k*3+2]);uv.push(uv[k*2],uv[k*2+1])}
  for(let j=1;j<n-1;j++)end?faces.push(off,off+j,off+j+1):faces.push(off,off+j+1,off+j)
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(a,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 geo.setIndex(faces);geo.computeVertexNormals()
 return part(g,c,geo,0,0,0,1,1,1,lit)
}
// Bake only the fixed meshes directly under a named assembly. Dynamic pivots stay intact.
export function batch(g:T.Object3D,cast=true){
 const parts=batchAssembly(g,cast)
 while(!parts.next().done){/* Finish every group for synchronous callers. */}
}
export function* batchAssembly(g:T.Object3D,cast=true){
 const set=new Map<T.Material,T.BufferGeometry[]>()
 let vertices=0
 for(const o of [...g.children]){
  if(!(o instanceof T.Mesh)||o instanceof T.InstancedMesh||Array.isArray(o.material)||o.children.length)continue
  if(o.matrixAutoUpdate)o.updateMatrix()
  // Cloning a RoundedBoxGeometry runs its constructor and discards the
  // newly generated vertices. The batch only needs independent attributes.
  const geo:T.BufferGeometry=o.geometry.index?o.geometry.toNonIndexed():new T.BufferGeometry().copy(o.geometry)
  geo.applyMatrix4(o.matrix)
  if(!set.has(o.material))set.set(o.material,[])
  set.get(o.material)!.push(geo)
  g.remove(o)
  // A nacelle or a complete parked Titan contains many thousands of
  // vertices. Let a landing yield between transforms, before merging.
  vertices+=geo.attributes.position.count
  if(vertices>=16384){vertices=0;yield}
 }
 for(const [material,geos] of set){
  const merged=mergeGeometries(geos)
  const mesh=new T.Mesh(merged,material)
  mesh.castShadow=cast&&!(material instanceof T.MeshBasicMaterial)
  mesh.receiveShadow=!(material instanceof T.MeshBasicMaterial)
  g.add(mesh)
  for(const geo of geos)geo.dispose()
  if(merged.attributes.position.count>=16384)yield
 }
}
const eye=new T.Vector3(),point=new T.Vector3()
type Range={o:T.Object3D,d:number,protect:number}
const levels=new WeakMap<T.Scene,Range[]>()
export function range(o:T.Object3D,d:number,protect=35){
 // Register while building the scene or in attachDetails() once it is assembled.
 o.userData.detailRange=[d,protect]
}
export function attachDetails(scene:T.Scene){
 const groups:Range[]=[]
 scene.traverse(o=>{const r=o.userData.detailRange;if(r)groups.push({o,d:r[0],protect:r[1]})})
 levels.set(scene,groups)
}
export function details(scene:T.Scene,camera:T.PerspectiveCamera,level:number){
 camera.getWorldPosition(eye)
 const zoom=.625/Math.tan(camera.fov*Math.PI/360)
 for(const {o,d,protect} of levels.get(scene)??[]){
  // A hidden parent suppresses the entire assembly. The object's own
  // visibility must still be tested so a returning camera can reveal it.
  let parent=o.parent
  while(parent?.visible)parent=parent.parent
  if(parent)continue
  o.getWorldPosition(point)
  const cutoff=Math.max(protect,d*zoom*(1-.13*level))*(o.visible?1.08:.96)
  o.visible=point.distanceToSquared(eye)<cutoff*cutoff
 }
}
