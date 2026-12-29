import * as T from 'three'
import {box as iceBlock,clip,split,unit} from '../vendor/wateryjs/src/ice/convex.js'
import {edgeResponse} from '../vendor/wateryjs/src/ice/fracture.js'
import {radii} from './globe'
import {noise,hash as mixHash,smooth,planet,type TerrainData} from './terrain-data'

type Cut=[number,number,number]
type Floe=[number,number,number,number,number]
export type IceState={version:1,cuts:Cut[],floes:Floe[],waves:Cut[]}
export const freshIce=():IceState=>({version:1,cuts:[],floes:[],waves:[]})
const cell=8, bottom=-2.8, tile=320
const packZone=(id:number,z:number)=>id===2||id===0&&Math.abs(z)>=1.28*radii[0]
const hash=(x:number,z:number)=>Math.abs(Math.sin(x*18.78+z*11.73)*4589)%1
type Node={x:number,z:number,d:number,y:number,index?:number}
const lerp=T.MathUtils.lerp

// Distances in metres. Broad wind-opened channels divide the pack. Only
// tensioned boundaries inside it open into narrower, branching leads.
function node(data:TerrainData,cuts:Cut[],x:number,z:number):Node{
 const seed=data.seed
 const u=x*.87+z*.493,v=z*.87-x*.493
 const ax=u+76*(noise(x/165,z/165,seed+21)-.5)+21*(noise(u/39,v/39,seed+34)-.5)
 const az=v+84*(noise(x/178,z/178,seed+22)-.5)+16*(noise(u/46,v/46,seed+20)-.5)
 const basin=noise(ax/490,az/490,seed+80)
 const strain=noise(ax/201,az/169,seed+211)
 const drift=noise(u/75,v/52,seed+60)
 const grit=noise(x/13,z/17,seed+1)
 const scale=382,i=Math.floor(ax/scale),j=Math.floor(az/scale)
 let closest=Infinity,second=Infinity
 for(let a=i-1;a<=i+1;a++)for(let b=j-1;b<=j+1;b++){
  const dx=(a+.12+.76*mixHash(a,b,seed+9))*scale-ax
  const dz=(b+.12+.76*mixHash(a,b,seed+53))*scale-az
  const r=dx*dx+dz*dz
  if(r<closest){second=closest;closest=r}else if(r<second)second=r
 }
 const edge=(Math.sqrt(second)-Math.sqrt(closest))*.5
 const opening=(basin-.37)*340+(strain-.5)*96+(drift-.5)*40
 let d=Math.min(opening,edge-8-(strain-.48)*66-(basin-.5)*17)+(grit-.5)*10
 if(!packZone(planet(seed),z))d=-80
 // The shelf terminates against the real coast. Keep the ice front high
 // on its seaward side and taper it under ground where it meets rock.
 const bed=data.vertex(x/4,z/4)
 d=Math.min(d,(.6-Math.max(bed,data.raw(x,z)))*2)
 for(const [a,b,r] of cuts){
  if(Math.abs(x-a)<=r+160&&Math.abs(z-b)<=r+160)d=Math.min(d,Math.hypot(a-x,b-z)-r)
 }
 const flow=noise(ax/309,az/274,seed+317)
 const glacier=smooth(.51,.77,flow)*smooth(-40,8,opening)*smooth(0,21,-bed)
 const seam=noise((ax+.27*az)/16,az/65,seed+24)
 const height=1.22+.32*drift+.2*grit+smooth(.6,.83,strain)*smooth(49,0,Math.abs(edge))*(1+2*grit)
 const y=height+glacier*(15+22*drift+11*grit+16*seam-14*smooth(.65,.9,seam))
 return {x,z,d,y}
}
function face(a:Node,b:Node,c:Node,u:number,v:number){
 if(a.d+(b.d-a.d)*u+(c.d-a.d)*v<=0)return -Infinity
 return a.y+(b.y-a.y)*u+(c.y-a.y)*v
}
// Floes drift at most another .75 radii over their lifetime (advanceIce).
// Bin that whole path once. The bins hold the live poses in save order.
// Fractures and snapshot corrections replace the array, retiring the index.
const driftBins=new WeakMap<Floe[],{count:number,bins:Map<number,Floe[]>|null}>()
const bin=(x:number,z:number)=>x*10000000+z
function floeAt(floes:Floe[],x:number,z:number){
 let candidates=floes
 if(floes.length>32){
  let index=driftBins.get(floes)
  if(!index||index.count!==floes.length){
   const bins=new Map<number,Floe[]>()
   index={count:floes.length,bins}
   for(const f of floes){
    // Older saves may contain oversized fragments. Fall back to a scan.
    if(f[2]>32||f[3]<0){index.bins=null;break}
    const extent=f[2]*1.75
    for(let u=Math.floor((f[0]-extent)/32);u<=Math.floor((f[0]+extent)/32);u++)
    for(let v=Math.floor((f[1]-extent)/32);v<=Math.floor((f[1]+extent)/32);v++){
     const key=bin(u,v),list=bins.get(key)
     if(list)list.push(f);else bins.set(key,[f])
    }
   }
   driftBins.set(floes,index)
  }
  if(index.bins){
   const list=index.bins.get(bin(Math.floor(x/32),Math.floor(z/32)))
   if(!list)return
   candidates=list
  }
 }
 for(const f of candidates)if((f[0]-x)**2+(f[1]-z)**2<f[2]**2)return f
}
// At contact distances the triangles here are exactly those clipped by meshTile.
function shelfTop(data:TerrainData,state:IceState,x:number,z:number,nodes?:Map<number,Node>){
 const a=Math.floor(x/cell)*cell,b=Math.floor(z/cell)*cell
 const u=(x-a)/cell,v=(z-b)/cell
 // Neighbouring snow cells share fixed shelf vertices.
 const sample=(x:number,z:number)=>{
  if(!nodes)return node(data,state.cuts,x,z)
  const key=x*1000000+z
  let value=nodes.get(key)
  if(!value){value=node(data,state.cuts,x,z);nodes.set(key,value)}
  return value
 }
 const l=sample(a+cell,b),r=sample(a,b+cell)
 return u+v<=1?face(sample(a,b),l,r,u,v):face(sample(a+cell,b+cell),r,l,1-u,1-v)
}
export function iceTop(data:TerrainData,state:IceState,x:number,z:number,water?:(x:number,z:number)=>number,nodes?:Map<number,Node>){
 if(!packZone(planet(data.seed),z))return -Infinity
 const f=floeAt(state.floes,x,z)
 return f?(water?.(f[0],f[1])??.6)+.8+.14*Math.sin(f[3]*2):shelfTop(data,state,x,z,nodes)
}
function between(a:Node,b:Node,t:number):Node{
 return {x:lerp(a.x,b.x,t),z:lerp(a.z,b.z,t),y:lerp(a.y,b.y,t),d:lerp(a.d,b.d,t)}
}

// Keep the sampled shelf while its tile is resident. Additional cuts only
// reduce its signed distances. Recompute terrain noise on a bed edit or
// a change in sampling density, never for a moving fragment.
function tileField(data:TerrainData,state:IceState,x:number,z:number,step:number){
 const cuts=state.cuts.filter(([u,v,r])=>Math.abs(u-x-tile/2)<r+tile&&Math.abs(v-z-tile/2)<r+tile)
 const field:Node[]=[]
 for(let b=0;b<=tile;b+=step)for(let a=0;a<=tile;a+=step)field.push(node(data,cuts,x+a,z+b))
 return field
}
function carve(field:Node[],step:number,cuts:Cut[]){
 const {x,z}=field[0],stride=tile/step+1
 let changed=false
 for(const [u,v,r] of cuts){
  if(Math.abs(u-x-tile/2)>=r+tile||Math.abs(v-z-tile/2)>=r+tile)continue
  const lo=Math.max(0,Math.ceil((u-r-160-x)/step)),hi=Math.min(stride-1,Math.floor((u+r+160-x)/step))
  const start=Math.max(0,Math.ceil((v-r-160-z)/step)),end=Math.min(stride-1,Math.floor((v+r+160-z)/step))
  for(let j=start;j<=end;j++)for(let i=lo;i<=hi;i++){
   const n=field[i+j*stride]
   if(n.d<=-r)continue
   const d=Math.hypot(u-n.x,v-n.z)-r
   if(d<n.d){n.d=d;changed=true}
  }
 }
 return changed
}
function meshTile(data:TerrainData,field:Node[],step:number,edges:number){
 const frostfall=planet(data.seed)===2
 const p:number[]=[],c:number[]=[],indices:number[]=[]
 const {x,z}=field[0]
 const grid:Node[]=[],stride=tile/step+1
 function sample(a:number,b:number){return field[a/step+b/step*stride]}
 for(let b=0;b<=tile;b+=step)for(let a=0;a<=tile;a+=step){
  // A fine tile takes its extra boundary vertex from the coarser chord.
  sample(a,b).index=undefined
  const joinX=(a===0&&edges&1||a===tile&&edges&2)&&b%(2*step)
  const joinZ=(b===0&&edges&4||b===tile&&edges&8)&&a%(2*step)
  grid.push(joinX?between(sample(a,b-step),sample(a,b+step),.5):
    joinZ?between(sample(a-step,b),sample(a+step,b),.5):sample(a,b))
 }
 function point(n:Node){
  if(n.index!==undefined)return n.index
  n.index=p.length/3
  p.push(n.x,n.y,n.z,n.x,bottom,n.z)
  const t=.53+.39*noise(n.x/58,n.z/58,data.seed)
  if(frostfall)c.push(.16+.61*t,.21+.62*t,.25+.63*t,.055,.19,.29)
  else c.push(.82*t,.97*t,1.08*t,.024,.19,.43)
  return n.index
 }
 function tri(a:Node,b:Node,c:Node){
  const i=point(a),j=point(b),k=point(c)
  indices.push(i,j,k,i+1,k+1,j+1)
 }
 function wall(a:Node,b:Node){
  // Separate the normals at the rim and the keel. The cap stays snowy
  // while facets on the freshly exposed wall can catch glancing light.
  // Break the silhouette in vertical tiers. All sections sharing a rim
  // endpoint use the same profile so no slivers open between neighbours.
  const levels=step<=16?[1,.86,.63,.34,.13,0]:[1,0]
  for(let j=1;j<levels.length;j++){
   const k=p.length/3
   for(const n of [a,b])for(const t of [levels[j-1],levels[j]]){
    const h=lerp(bottom,n.y,t)
    const width=4*t*(1-t)*Math.min(4.5,n.y*.14)*smooth(0,18,Math.min(n.x-x,x+tile-n.x,n.z-z,z+tile-n.z))
    const u=noise(n.x/14+h*.031,n.z/13,419)-.5
    const v=noise(n.z/15+h*.048,n.x/16,221)-.5
    p.push(n.x+width*u,h,n.z+width*v)
    const tone=.67+.36*u+.21*v+.23*t
    if(frostfall)c.push((.11+.50*t)*tone,(.29+.43*t)*tone,(.43+.36*t)*tone)
    else c.push((.016+.57*t)*tone,(.2+.8*t)*tone,(.56+.71*t)*tone)
   }
   indices.push(k,k+1,k+2,k+2,k+1,k+3)
  }
 }
 function clip(a:Node,b:Node,c:Node){
  const f=a.d>0,g=b.d>0,h=c.d>0
  if(f===g&&g===h){if(f)tri(a,b,c);return}
  // Rotate the odd corner to the front without reversing the winding.
  if(f===g){const t=a;a=c;c=b;b=t}
  else if(f===h){const t=a;a=b;b=c;c=t}
  const l=between(a,b,a.d/(a.d-b.d)),r=between(a,c,a.d/(a.d-c.d))
  if(a.d>0){tri(a,l,r);wall(l,r)}
  else{tri(l,b,c);tri(l,c,r);wall(r,l)}
 }
 for(let j=0;j<stride-1;j++)for(let i=0;i<stride-1;i++){
  const a=i+j*stride
  clip(grid[a],grid[a+stride],grid[a+1])
  clip(grid[a+1],grid[a+stride],grid[a+stride+1])
 }
 const g=new T.BufferGeometry()
 g.setIndex(indices)
 g.setAttribute('position',new T.Float32BufferAttribute(p,3))
 g.setAttribute('color',new T.Float32BufferAttribute(c,3))
 g.computeVertexNormals();g.computeBoundingSphere()
 return g
}
export function fracture(state:IceState,x:number,z:number,radius:number){
 const r=Math.max(13,radius)
 if(state.cuts.some(([a,b,s])=>Math.hypot(a-x,b-z)+r<=s)&&!state.floes.some(([a,b,s])=>Math.hypot(a-x,b-z)<r+s))return false
 state.cuts=state.cuts.filter(([a,b,s])=>Math.hypot(a-x,b-z)+s>r)
 state.cuts.push([x,z,r])
 state.floes=state.floes.filter(([a,b,s])=>Math.hypot(a-x,b-z)>r+s)
 for(let i=0;i<Math.min(14,r/7);i++){
   const angle=i*2.4+hash(x,z)*6, d=r*(.35+.48*hash(i,z))
   state.floes.push([x+d*Math.cos(angle),z+d*Math.sin(angle),Math.min(r*.13,1.2+hash(i,x)**2*6),0,angle])
 }
 return true
}
type IceEvent=(x:number,z:number,r:number)=>void
export function advanceIce(state:IceState,dt:number,splash?:IceEvent,opened?:IceEvent){
 for(let i=state.waves.length-1;i>=0;i--){
   const a=state.waves[i]
   if((a[2]-=dt)>0)continue
   state.waves.splice(i,1)
   if(fracture(state,a[0],a[1],86))opened?.(a[0],a[1],86)
   splash?.(a[0],a[1],86)
 }
 for(const f of state.floes){
   const age=f[3],step=f[2]*.75*(Math.exp(-age)-Math.exp(-age-dt))
   f[0]+=Math.cos(f[4])*step;f[1]+=Math.sin(f[4])*step;f[3]+=dt
   if(age<.68&&f[3]>=.68)splash?.(f[0],f[1],f[2])
 }
}
export function icePack(scene:T.Scene,get:()=>TerrainData,splash:IceEvent,water?:(x:number,z:number)=>number,opened?:IceEvent){
 let state=freshIce(),cx=Infinity,cz=Infinity
 const nodes=new Map<number,Node>()
 function shelfNodes(){
  if(nodes.size>32768)nodes.clear()
  return nodes
 }
 const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.36,side:T.DoubleSide})
 const ice=new T.Group(),cache=new Map<string,{mesh:T.Mesh,step:number,edges:number,field:Node[]}>()
 mat.userData.surface=18
 ice.name='Fractured glacial shelf'
 // A fractured prism with a sloping cap, undercut keel and uneven faces.
 const outline=[[1,0],[.61,.57],[.13,.77],[-.82,.52],[-.95,-.22],[-.24,-.83],[.69,-.54]]
 const verts:number[]=[],idx:number[]=[],sides=outline.length
 for(const [level,width] of [[-1,.83],[.37,1],[1,.86]]){
  for(const [x,z] of outline)verts.push(x*width+.13*level,level+.13*x-.08*z+.18*(hash(x,z)-.5),z*width)
 }
 for(let k=0;k<sides;k++){
  const l=(k+1)%sides
  for(const start of [0,sides]){
   const a=k+start,b=l+start
   idx.push(a,a+sides,b,b,a+sides,b+sides)
  }
  if(k&&l)idx.push(0,k,l,2*sides,2*sides+l,2*sides+k)
 }
 const hull=new T.BufferGeometry()
 hull.setAttribute('position',new T.Float32BufferAttribute(verts,3))
 hull.setIndex(idx)
 const chunk=hull.toNonIndexed()
 hull.dispose();chunk.computeVertexNormals()
 const frost=new T.MeshStandardMaterial({color:0xc7ecff,roughness:.31})
 frost.userData.surface=18
 // Split a chamfered tower into matching irregular pieces. Reuse the cut
 // geometry across the entire shelf, then separate the caps as they tip.
 let tower=iceBlock(-1,-1,-1,1,1,1)
 for(let i=0;i<6;i++){
  const a=i*Math.PI/3+.44
  tower=clip(tower,unit(Math.cos(a),.22*hash(i,2),Math.sin(a)),1.04)
 }
 tower=clip(tower,unit(.43,1,.27),.82)
 tower=clip(tower,unit(-.63,.76,-.42),.91)
 tower=clip(tower,unit(.32,-.26,-.79),.93)
 const [base,cap]=split(tower,unit(.19,1,-.14),.38)
 const columns=[base,...split(cap,unit(1,.24,.39),-.14)].map(faces=>{
  const xyz:number[]=[]
  for(const {pts} of faces)for(let i=3;i+5<pts.length;i+=3)
   xyz.push(...pts.slice(0,3),...pts.slice(i,i+6))
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.computeVertexNormals()
  const mesh=new T.InstancedMesh(g,frost,72)
  mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;mesh.castShadow=mesh.receiveShadow=true
  return mesh
 })
 const wake=new T.Mesh(new T.RingGeometry(.94,1,80),new T.MeshBasicMaterial({color:0xc7f6ff,transparent:true,depthWrite:false,side:T.DoubleSide}))
 wake.rotation.x=-Math.PI/2;wake.visible=false
 const shards=new T.InstancedMesh(chunk,frost,352)
 shards.count=0;shards.visible=false;shards.frustumCulled=false;shards.castShadow=true
 const spray=new T.InstancedMesh(new T.IcosahedronGeometry(1),new T.MeshBasicMaterial({color:0xe9fcff,transparent:true,opacity:.57,depthWrite:false}),384)
 spray.material.userData.surface=19; spray.count=0;spray.visible=false;spray.frustumCulled=false;spray.renderOrder=4
 scene.add(ice,shards,spray,...columns,wake)
 const pose=new T.Object3D()
 const surge=new Float32Array(4)
 scene.userData.calving=surge
 const slabs:{x:number,z:number,y:number,r:number,t:number,a:number,impact:number}[]=[]
 function forget(k:string){
  const entry=cache.get(k)!
  ice.remove(entry.mesh);entry.mesh.geometry.dispose();cache.delete(k)
 }
 function clear(){
  nodes.clear()
  for(const k of cache.keys())forget(k)
  surge.fill(0);slabs.length=0;wake.visible=false
  for(const mesh of columns){mesh.count=0;mesh.visible=false}
  shards.visible=spray.visible=false
  shards.count=spray.count=0;cx=cz=Infinity
 }
 function stream(x:number,z:number){
  const data=get(),id=planet(data.seed)
  if(!packZone(id,z)&&!(id===0&&Math.abs(z)>1.28*radii[0]-2400)){
   if(cache.size)clear()
   return
  }
  const a=Math.floor(x/tile),b=Math.floor(z/tile)
  if(a===cx&&b===cz)return
  cx=a;cz=b
  const wanted=new Set<string>()
  function spacing(i:number,j:number){
   const d=Math.max(Math.abs(i),Math.abs(j))
   return d<=1?cell:d===2?16:d<=4?32:64
  }
  for(let i=-8;i<=8;i++)for(let j=-8;j<=8;j++){
   const u=(a+i)*tile,v=(b+j)*tile
   if(!packZone(id,v)&&!packZone(id,v+tile))continue
   const key=u+','+v,step=spacing(i,j)
   const edges=+(spacing(i-1,j)>step)+2*+(spacing(i+1,j)>step)+4*+(spacing(i,j-1)>step)+8*+(spacing(i,j+1)>step)
   wanted.add(key)
   const old=cache.get(key)
   if(old&&old.step===step&&old.edges===edges)continue
   if(old)forget(key)
   const field=tileField(data,state,u,v,step)
   const mesh=new T.Mesh(meshTile(data,field,step,edges),mat)
   mesh.castShadow=step===cell;mesh.receiveShadow=true
   mesh.visible=!!mesh.geometry.index!.count
   ice.add(mesh);cache.set(key,{mesh,step,edges,field})
  }
  for(const k of cache.keys())if(!wanted.has(k))forget(k)
 }
 function recut(changes:Cut[]){
  nodes.clear()
  for(const {mesh,field,step,edges} of cache.values()){
   if(!carve(field,step,changes))continue
   mesh.geometry.dispose()
   mesh.geometry=meshTile(get(),field,step,edges)
   mesh.visible=!!mesh.geometry.index!.count
  }
 }
 function invalidate(x:number,z:number,r:number){
  nodes.clear()
  if(!Number.isFinite(cx))return
  const a=cx*tile,b=cz*tile
  let dirty=false
  for(const [k,{field}] of cache){
   const {x:u,z:v}=field[0]
   if(Math.abs(x-u-tile/2)<=tile/2+r+128&&Math.abs(z-v-tile/2)<=tile/2+r+128){
    forget(k);dirty=true
   }
  }
  if(dirty){cx=Infinity;stream(a,b)}
 }
 const top=(x:number,z:number)=>iceTop(get(),state,x,z,water,shelfNodes())
 const shelf=(x:number,z:number)=>packZone(planet(get().seed),z)?shelfTop(get(),state,x,z,shelfNodes()):-Infinity
 function calve(x:number,z:number,r:number){
  if(r<13)return
  // Detach pillars only where the previous lid actually reached above
  // the water. The large pieces overturn, then the saved brash drifts on.
  const width=Math.min(10,r*.22)
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
   const u=x+(i*1.71+.5*hash(i,j))*width,v=z+(j*1.5+.55*hash(j,i))*width
   if(Math.hypot(u-x,v-z)>r*.93)continue
   const y=top(u,v)
   if(y<4||get().height(u,v)>.6)continue
   const a=Math.atan2(v-z,u-x)+.48*(hash(u,v)-.5)
   const size=Math.min(y*.67,width*(.56+.56*hash(v,u)))
   slabs.push({x:u,z:v,y:y*(.81+.23*hash(u,v)),r:size,t:-.46*hash(v,z),a,impact:Math.sqrt(y/9.81)*.79})
   if(slabs.length>72)slabs.shift()
  }
 }
 function tick(dt:number){
   if(surge[3]>0&&(surge[2]+=dt)>7)surge[3]=0
   for(const [x,z,delay] of state.waves)if(delay<=dt)calve(x,z,86)
   advanceIce(state,dt,(x,z,r)=>{if(r===86)recut([[x,z,r]]);splash(x,z,r)},opened)
   let count=0,mist=0,pillars=0
   for(let i=slabs.length-1;i>=0;i--){
    const s=slabs[i],t=Math.max(0,s.t+=dt),f=t/s.impact,age=t-s.impact
    if(age>1.75){slabs.splice(i,1);continue}
    const dx=Math.cos(s.a),dz=Math.sin(s.a)
    const d=s.r*1.25*Math.min(1,f*f),x=s.x+d*dx,z=s.z+d*dz
    if(age<1.55&&count<352){
     const tear=Math.min(1,Math.max(0,f-.35))
     for(let j=0;j<columns.length;j++){
       const offset=(j===1?-1:j===2?1:0)*tear
       pose.position.set(x+dx*s.r*offset,s.y*.45-4.905*t*t+j*tear,z+dz*s.r*offset)
       pose.rotation.set(.39*offset,-s.a,-Math.min(1.63,f*f*.94)+.48*offset,'YXZ')
       pose.scale.set(s.r,s.y*.54,s.r*.92);pose.updateMatrix();columns[j].setMatrixAt(pillars,pose.matrix)
     }
     // Small shoulder splinters shear away before the heavier tower.
     const chip=s.r*.24
     pose.position.set(x+dx*(s.r+t*3),s.y*.74-4.905*t*t,z+dz*(s.r+t*3))
     pose.rotation.set(s.a,t*2.2,t*.9)
     pose.scale.set(chip,chip*1.65,chip);pose.updateMatrix();shards.setMatrixAt(count++,pose.matrix)
     pillars++
    }
    if(age>=0&&age<dt){
     if(surge[3]===0||surge[2]>1.8||s.r>surge[3]*3.5)surge.set([x,z,0,Math.min(3.7,s.r/3.5)])
     if(i%4===0)splash(x,z,Math.min(9,s.r))
    }
    if(age<0)continue
    // A short fan of broken brash follows the larger caps into the sea.
    for(let j=0;j<4&&count<224;j++){
      const a=s.a+j*2.4,d=s.r*(.55+hash(j,s.z))+age*6
      const size=(.6+s.r*.23)*(.48+hash(s.x,j))*(1-age/1.75)
      pose.position.set(x+Math.cos(a)*d,.7+age*(3+5*hash(j,s.x)-4.905*age),z+Math.sin(a)*d)
      pose.rotation.set(age*3+a,a,age*1.7)
      pose.scale.set(size,.71*size,size*.85);pose.updateMatrix();shards.setMatrixAt(count++,pose.matrix)
    }
    for(let j=0;j<19&&mist<384;j++){
     const a=j*2.4+s.a,h=hash(j,s.x),v=4+h*Math.min(12,s.y*.31)
     const y=.65+age*(v-8*age)
     if(y<.6)continue
     const d=s.r*.65+age*(1+hash(s.z,j)*8)
     pose.position.set(x+Math.cos(a)*d,y,z+Math.sin(a)*d)
     pose.rotation.set(0,a,.3-age*.4)
     const w=(.25+.25*s.r)*(1-age/1.75)*(.5+h)
     pose.scale.set(w,w*(1.8-age*.65),w);pose.updateMatrix();spray.setMatrixAt(mist++,pose.matrix)
    }
   }
   for(const mesh of columns){
     mesh.count=pillars;mesh.visible=pillars>0
     if(pillars)mesh.instanceMatrix.needsUpdate=true
   }
   wake.visible=surge[3]>0
   if(wake.visible){
     wake.position.set(surge[0],.78,surge[1])
     wake.scale.setScalar(1+15*surge[2])
     wake.material.opacity=.55*(1-surge[2]/7)
   }
   spray.count=mist;spray.visible=mist>0
   if(mist)spray.instanceMatrix.needsUpdate=true
   for(const [x,z,r,t,a] of state.floes){
     if(Math.abs(x-cx*tile)>1100||Math.abs(z-cz*tile)>1100||count===352)continue
     const response=edgeResponse(t+1.1,{force:1.5})
     pose.position.set(x,(water?.(x,z)??.6)-1.15+Math.sin(t*2)*.14+Math.exp(-t*2)*r*(1-response.drop*16),z)
     pose.rotation.set(.09*Math.sin(t+a),a,response.pitch*3+.07*Math.sin(t))
     pose.scale.set(r,1.98,r*.94);pose.updateMatrix();shards.setMatrixAt(count++,pose.matrix)
   }
   shards.count=count;shards.visible=count>0
   if(count)shards.instanceMatrix.needsUpdate=true
 }
 function cut(x:number,z:number,r:number){
   if(!packZone(planet(get().seed),z))return false
   calve(x,z,r)
   if(!fracture(state,x,z,r))return false
   recut([[x,z,Math.max(13,r)]]);opened?.(x,z,Math.max(13,r));splash(x,z,r);return true
 }
 // Authoritative snapshots already contain the hole. Sample the intact
 // surface first. A periodic floe correction must not reset an active fall.
 function sync(next:IceState){
   const known=new Set(state.cuts.map(cut=>cut.join(',')))
   const added=next.cuts.filter(cut=>!known.has(cut.join(',')))
   for(const [x,z,r] of added){
     calve(x,z,r)
     fracture(state,x,z,r)
     nodes.clear()
     splash(x,z,r)
   }
   state=structuredClone(next)
   state.waves=[] // Only the server commits delayed pressure fractures.
   if(added.length)recut(added)
 }
 return {coat(fn:(g:T.BufferGeometry)=>void){for(const c of cache.values())if(c.step===cell&&c.mesh.visible)fn(c.mesh.geometry)},stream,tick,cut,top,shelf,sync,bottom,invalidate,solid:(x:number,y:number,z:number)=>y>=bottom&&y<=top(x,z),
   pressure(x:number,z:number,depth:number){if(packZone(planet(get().seed),z))state.waves.push([x,z,Math.max(.18,depth/112)])},
   floe:(x:number,z:number)=>!!floeAt(state.floes,x,z),
   save:()=>state.cuts.length||state.waves.length?structuredClone(state):undefined,
   restore(v?:IceState){clear();state=v?structuredClone(v):freshIce()},
   dispose(){clear()
     for(const mesh of [...columns,wake]){scene.remove(mesh);mesh.geometry.dispose()}
     for(const mesh of columns)mesh.dispose()
     wake.material.dispose();delete scene.userData.calving;scene.remove(ice,shards,spray);mat.dispose();shards.dispose();frost.dispose();chunk.dispose();spray.dispose();spray.material.dispose();spray.geometry.dispose()}}
}
