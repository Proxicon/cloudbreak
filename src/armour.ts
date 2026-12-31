import * as T from 'three'
import {metal,Ti,Au} from './forge'

// The same indexed parts are used on every pilot. The two renderers both
// multiply linear vertex colour by material colour. Only enamel needs a
// private material, so a repaint touches one uniform, never the geometry.
export const paint=-1,glass=-2,diodes=-3,indicator=-4
export type Detail=0|1|2
type Channel='shell'|'enamel'|'visor'|'lamps'|'status'
type Ring=[y:number,rx:number,rz:number,z?:number,x?:number]
type Point=[number,number]
type Vec=[number,number,number]
const tau=2*Math.PI
const power=(x:number,e:number)=>Math.sign(x)*Math.abs(x)**e
const colour=new T.Color()
const ceramic=metal(Ti).clone()
ceramic.vertexColors=true
ceramic.color.set(0xffffff)
ceramic.metalness=.39
ceramic.roughness=.62
// Brushed, slightly worn powder coat. The pattern lives in part space,
// so scuffs follow each moving shell, including in the native renderer.
function enamelGrain(){
 const size=256,rgba=new Uint8Array(size*size*4)
 let state=74813
 const noise=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)
 for(let y=0;y<size;y++){
  const grain=14*noise()
  for(let x=0;x<size;x++){
   const p=4*(x+y*size)
   const v=Math.round(183+grain+noise()*54)
   rgba.set([v,v,v+1,255],p)
  }
 }
 for(let i=0;i<690;i++){
  const x=noise()*size,y=noise()*size,dx=noise()-.5,dy=noise()-.5
  const length=i<42?noise()*47:noise()*9
  for(let j=0;j<length;j++){
   const px=Math.floor(x+j*dx)&255,py=Math.floor(y+j*dy)&255
   const v=Math.round(30+noise()*149)
   rgba.set([v,v,v+2,255],4*(px+py*size))
  }
 }
 const tex=new T.DataTexture(rgba,size,size)
 tex.wrapS=tex.wrapT=T.RepeatWrapping
 tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter
 tex.generateMipmaps=true;tex.needsUpdate=true
 return tex
}
ceramic.map=enamelGrain()
const glassCoat=metal(Au).clone()
glassCoat.vertexColors=true
glassCoat.color.set(0xffffff)
glassCoat.roughnessMap=null
glassCoat.metalness=.37
glassCoat.roughness=.15
glassCoat.envMapIntensity=.38
const bright=new T.MeshBasicMaterial({color:new T.Color(.64,1.7,2.25),toneMapped:false})
const dark=metal(0x32515c)

class Casting {
 pos:number[]=[]
 rgb:number[]=[]
 uv:number[]=[]
 indices:number[]=[]
 vertex(x:number,y:number,z:number,c:number,shade=1){
  this.pos.push(x,y,z)
  colour.setHex(c<0?0xffffff:c)
  this.rgb.push(colour.r*shade,colour.g*shade,colour.b*shade)
  this.uv.push(1.58*(x+.68*z),1.58*(y+.29*z))
 }
 // Loops are ordered to face out. Wrap the last vertex to the first so
 // lighting stays continuous across the join, including on a polished visor.
 join(start:number,n:number,open=false){
  for(let i=0;i<n-(open?1:0);i++){
   const a=start+i,b=start+(i+1)%n
   this.indices.push(a,b,b+n,a,b+n,a+n)
  }
 }
 finish(){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
  g.setIndex(this.indices)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
 }
}

export class Armour {
 readonly parts=new Map<Channel,Casting>()
 readonly detail:Detail
 readonly sides:number
 constructor(detail:Detail){this.detail=detail;this.sides=[8,12,24][detail]}
 get fine(){return this.detail===2}
 get mid(){return this.detail>0}
 private get(c:number){
  const key=c===paint?'enamel':c===glass?'visor':c===diodes?'lamps':c===indicator?'status':'shell'
  let mesh=this.parts.get(key)
  if(!mesh){mesh=new Casting();this.parts.set(key,mesh)}
  return mesh
 }
 // Shaped transverse sections running from the sole towards the crown.
 // Optional height weighting dips the front rim without flattening the back.
 form(c:number,rows:Ring[],e=.78,dip=0,n=this.sides){
  const m=this.get(c)
  const [y0,,,z0,x0]=rows[0], [y1,,,z1,x1]=rows[rows.length-1]
  const bottom=m.pos.length/3
  m.vertex(x0??0,y0,z0??0,c,.61)
  for(const [k,[y,w,d,z=0,x=0]] of rows.entries()){
   const start=m.pos.length/3
   for(let j=0;j<n;j++){
    const a=tau*j/n,s=power(Math.sin(a),e),f=power(Math.cos(a),e)
    const edge=k===0?.68:k===rows.length-1?.89:1
    m.vertex(x+w*s,y-dip*f*f*(f>0?1:.24),z+d*f,c,edge*(.97+.03*f))
   }
   if(k)m.join(start-n,n)
  }
  const top=m.pos.length/3
  m.vertex(x1??0,y1,z1??0,c)
  for(let j=0;j<n;j++){
   const i=(j+1)%n
   m.indices.push(bottom,bottom+1+i,bottom+1+j,top,top-n+j,top-n+i)
  }
 }
 // Contoured plates have a rolled edge, a dark return and a slightly
 // convex face. The mounting angle follows the flanks of the armour.
 plate(c:number,x:number,y:number,z:number,outline:Point[],depth:number,angle=0,rise=.004){
  const m=this.get(c),si=Math.sin(angle),co=Math.cos(angle),n=outline.length
  let winding=0
  for(let i=0;i<n;i++){
   const [u,v]=outline[i],[a,b]=outline[(i+1)%n]
   winding+=u*b-v*a
  }
  const points=winding>0?outline:[...outline].reverse()
  const start=m.pos.length/3
  const bevel=this.fine&&depth>=.014?[[.93,-.5,.44],[1,-.29,.7],[1,.23,.86],[.94,.5,1],[.66,.52,1]]:[[1,-.5,.53],[.93,.5,1]]
  for(const [k,[scale,d,shade]] of bevel.entries()){
   const off=m.pos.length/3
   for(const [u,v] of points){
    const h=depth*d+rise*(1-scale)
    m.vertex(x+u*co*scale+h*si,y+v*scale,z-u*si*scale+h*co,c,shade)
   }
   if(k)m.join(off-n,n)
  }
  const front=m.pos.length/3
  m.vertex(x+(depth*.52+rise)*si,y,z+(depth*.52+rise)*co,c)
  for(let j=0;j<n;j++){
   const k=(j+1)%n
   m.indices.push(front,front-n+j,front-n+k)
   if(j>0&&k)m.indices.push(start,start+k,start+j)
  }
 }
 hatch(c:number,x:number,y:number,z:number,w:number,h:number,d:number,angle=0,r=.22){
  const a=w/2,b=h/2,t=Math.min(a,b)*r
  this.plate(c,x,y,z,[[-a+t,-b],[a-t,-b],[a,-b+t],[a,b-t],[a-t,b],[-a+t,b],[-a,b-t],[-a,-b+t]],d,angle,0)
 }
 disc(c:number,x:number,y:number,z:number,r:number,d:number,angle=0,n=10){
  const points:Point[]=Array.from({length:n},(_,i)=>[r*Math.cos(tau*i/n),r*Math.sin(tau*i/n)])
  this.plate(c,x,y,z,points,d,angle,0)
 }
 hose(c:number,points:Vec[],r:number,steps=10,radial=6){
  const m=this.get(c),curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
  const g=new T.TubeGeometry(curve,steps,r,radial)
  const p=g.attributes.position,o=m.pos.length/3
  for(let i=0;i<p.count;i++)m.vertex(p.getX(i),p.getY(i),p.getZ(i),c)
  for(const j of g.index!.array)m.indices.push(o+j)
  g.dispose()
 }
 // Warp the gold shield around the cheeks. Colour bands are the dark
 // horizon and warm overhead strip reflected by the plated sun filter.
 shield(c:number,rx:number,depth:number,width:number,height:number){
  const m=this.get(c),n=this.sides+1
  const bands=this.mid?[-1,-.89,-.58,-.38,-.29,-.25,-.19,-.04,.42,.71,.91,1]:[-1,-.5,0,.55,1]
  const amber=[0x1b0f09,0x3a1907,0x6d330a,0x89450c,0xb87220,0xf2a542,0x572405,0x251706,0x3c1b0b,0x75340b,0xb76b1f,0x371a07]
  for(const [k,v] of bands.entries()){
   const start=m.pos.length/3
   for(let j=0;j<n;j++){
    const u=j/(n-1)*2-1,a=width*u,f=Math.sqrt(1-.145*v*v)
    const h=height*(1-.67*Math.pow(Math.abs(u),4))
    const ink=c===glass?amber[Math.round(k*11/(bands.length-1))]:c
    const rim=Math.pow(Math.abs(u),4)
    m.vertex(rx*f*Math.sin(a),v*h+.009*u*u,.048+depth*f*Math.cos(a),ink,(1-.7*rim)*(1+.54*Math.exp(-((u+.42)**2)*130)))
   }
   if(k)m.join(start-n,n,true)
  }
 }
}

type Shapes=Partial<Record<Channel,T.BufferGeometry>>
const library=new Map<string,Shapes[]>()
export function foundry(){
 const enamel=ceramic.clone(),lamps:T.Mesh[]=[],levels:Array<{mesh:T.Mesh,shapes:Shapes[],key:Channel}>=[]
 let detail:Detail=2
 function mount(parent:T.Object3D,name:string,build:(a:Armour)=>void){
  let shapes=library.get(name)
  if(!shapes){
   shapes=([0,1,2] as Detail[]).map(d=>{
    const a=new Armour(d);build(a)
    const entry:Shapes={}
    for(const [key,m] of a.parts)entry[key]=m.finish()
    return entry
   })
   library.set(name,shapes)
  }
  for(const key of Object.keys(shapes[2]) as Channel[]){
   const mat={shell:ceramic,enamel,visor:glassCoat,lamps:dark,status:dark}[key]
   const mesh=new T.Mesh(shapes[2][key],mat)
   mesh.name=name+' · '+key
   const luminous=key==='lamps'||key==='status'
   mesh.castShadow=mesh.receiveShadow=!luminous
   if(luminous)lamps.push(mesh)
   parent.add(mesh)
   levels.push({mesh,shapes,key})
  }
 }
 function update(distance:number,on:boolean){
  const next:Detail=distance<(detail===2?12:10)?2:distance<(detail===0?33:39)?1:0
  if(next!==detail){
   for(const {mesh,shapes,key} of levels){
    const g=shapes[next][key]
    mesh.visible=!!g
    if(g)mesh.geometry=g
   }
   detail=next
  }
  for(const mesh of lamps)mesh.material=on?bright:dark
 }
 return {mount,update,enamel}
}
