import {crust} from './relief.js'
import * as T from 'three'
import {sampleThermalColor} from '../vendor/fireyjs/thermal.js'
import type {TerrainData} from './terrain-data'
import type {Basalt} from './basalt.js'

// Inferno's existing ember plains are the reservoir. The local survey
// uses the same 4 m intervals as the cave cut, never the swimming layer.
const datum=16,reach=112,width=reach*2+1
type Span={x:number,z:number,floor:number,roof:number,source:boolean,head:number,links:Span[]}
type Columns=(x:number,z:number)=>ReadonlySet<number>|undefined

export function openings(x:number,z:number,bed:number,natural:number,cuts?:ReadonlySet<number>){
 const spans:Span[]=[]
 function add(floor:number,roof:number){
  if(floor>=datum||floor>=roof)return
  const source=roof===Infinity&&natural<datum
  spans.push({x,z,floor,roof,source,head:source?datum:floor,links:[]})
 }
 let surface=bed
 if(cuts)for(const y of cuts){
  if(y*4>=bed||cuts.has(y-1))continue
  let top=y+1
  while(cuts.has(top))top++
  if(top*4>=bed)surface=y*4
  else add(y*4,top*4)
 }
 add(surface,Infinity)
 return spans
}

export function linkLava(a:Span[],b:Span[]){
 for(const u of a)for(const v of b){
  if(Math.min(u.roof,v.roof,datum)<=Math.max(u.floor,v.floor))continue
  u.links.push(v);v.links.push(u)
 }
}

function* scan(data:TerrainData,cuts:Columns,cx:number,cz:number,rock:Basalt){
 const cells=new Map<number,Span[]>(), spans:Span[]=[]
 // The close survey and its previous frame cannot cover the moving
 // phase mesh. Keep the natural lake above a sealed underground room.
 const open=new Set<number>()
 for(const s of rock.layers)if(!s.source&&s.high===Infinity&&Math.abs(s.x-4*cx)<240&&Math.abs(s.z-4*cz)<240)
  open.add(Math.floor(s.x/4)*160001+Math.floor(s.z/4))
 // Reuse one row of terrain samples. Each cell centre lies on the
 // shared diagonal of two terrain triangles.
 let row=Array.from({length:width+1},(_,i)=>data.vertex(cx+i-reach,cz-reach))
 for(let j=0;j<width;j++){
  const next=Array.from({length:width+1},(_,i)=>data.vertex(cx+i-reach,cz+j+1-reach))
  for(let i=0;i<width;i++){
   const gx=cx+i-reach,gz=cz+j-reach,k=gx*160001+gz
   const x=gx*4+2,z=gz*4+2
   const bed=(row[i+1]+next[i])*.5,col=cuts(gx,gz)
   if(bed>=datum&&!col)continue
   const here=openings(x,z,bed,data.raw(x,z),col)
   if(!here.length)continue
   for(const s of here){
    if(s.source&&open.has(k))s.head=s.floor
    spans.push(s)
   }
   linkLava(here,cells.get(k-1)??[])
   linkLava(here,cells.get(k-160001)??[])
   cells.set(k,here)
  }
  row=next
  yield
 }
 return spans
}

// A separate sheet follows natural reservoirs right through the visible
// terrain chunks. Draw it just below the moving solver so it cannot cover
// a draining channel or put a lid over an excavated tunnel.
function* reservoirs(data:TerrainData,cx:number,cz:number){
 const p:number[]=[],uv:number[]=[],colors:number[]=[],ink=[0,0,0]
 const step=12,edge=90
 for(let j=-edge;j<edge;j++){
  const z=cz+j*step
  for(let i=-edge;i<edge;i++){
   const x=cx+i*step
   // The 4 m near survey has guaranteed coverage here, even at the
   // farthest movement threshold. Don't cap a newly drained passage.
   if(Math.abs(x+6-cx)<316&&Math.abs(z+6-cz)<316)continue
   if(data.raw(x+6,z+6)>=datum)continue
   const h=datum-.18
   for(const [dx,dz] of [[0,0],[0,1],[1,0],[1,0],[0,1],[1,1]]){
    const u=x+step*dx,v=z+step*dz
    sampleThermalColor('basalt',.825+.032*(Math.sin(.15*u+.083*v)+.56*Math.sin(.21*v-.071*u)),0,ink)
    p.push(u,h,v);colors.push(ink[0],ink[1]*.22,ink[2]*.064)
    uv.push((u+.33*h)/23,(v+.78*h)/23)
   }
  }
  yield
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(p,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 return g
}

export function magma(scene:T.Scene){
 const stone=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true})
 stone.userData.surface=23
 const lakes=new T.Mesh(new T.BufferGeometry(),stone)
 lakes.name='Inferno • outlying reservoirs'
 lakes.visible=false;lakes.frustumCulled=false;scene.add(lakes)
 let distant:ReturnType<typeof reservoirs>|undefined
 let lx=Infinity,lz=Infinity
 const sheet=new T.Mesh(new T.BufferGeometry(),stone)
 sheet.name='Inferno • magma channels'
 const smoke=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),
  new T.MeshBasicMaterial({color:0x544447,transparent:true,opacity:.21,depthWrite:false}),32)
 smoke.name='Volcanic ash';smoke.frustumCulled=false
 scene.add(sheet,smoke);smoke.visible=sheet.visible=false
 let cx=Infinity,cz=Infinity,rev=-1,seed=0,clock=0,topology=-1
 let survey:ReturnType<typeof rebuild>|undefined
 // Scanning the columns and emitting their triangles share one frame
 // budget. Keep displaying the previous complete mesh until both finish.
 function* rebuild(data:TerrainData,cuts:Columns,cx:number,cz:number,rock:Basalt){
  const spans=yield* scan(data,cuts,cx,cz,rock)
  yield* draw(spans)
 }
 const puff=new T.Object3D()
 const top=(s:Span)=>Math.min(s.head,s.roof-.05)
 let p=new Float32Array(0),c=new Float32Array(0),uv=new Float32Array(0)
 function* draw(spans:Span[]){
  if(!stone.map){
   const tex=new T.DataTexture(crust(256),256,256)
   tex.wrapS=tex.wrapT=T.RepeatWrapping
   tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter
   tex.generateMipmaps=true;tex.needsUpdate=true
   stone.map=tex;stone.needsUpdate=true
  }
  let count=0
  const ink=[0,0,0]
  // Two sides may share a top, but the vertical lip still needs its own
  // vertices. Grow only when the next span could overflow the staging area.
  function reserve(size:number){
   if(p.length>=size*3)return
   const capacity=Math.ceil(size*1.25)
   const positions=new Float32Array(capacity*3),colours=new Float32Array(capacity*3),coords=new Float32Array(capacity*2)
   if(count){positions.set(p);colours.set(c);coords.set(uv)}
   p=positions;c=colours;uv=coords
  }
  reserve(spans.length*12)
  function vertex(x:number,y:number,z:number,hot:boolean){
   const fracture=Math.sin(.15*x+.083*z)+.56*Math.sin(.21*z-.071*x)
   sampleThermalColor('basalt',(hot?.89:.825)+.032*fracture,0,ink)
   const a=count*3,b=count*2
   p[a]=x;p[a+1]=y;p[a+2]=z
   c[a]=ink[0];c[a+1]=ink[1]*.22;c[a+2]=ink[2]*.064
   uv[b]=(x+.33*y)/23;uv[b+1]=(z+.78*y)/23
   count++
  }
  for(let i=0;i<spans.length;i++){
   if(!(i%128))yield
   const s=spans[i]
   if(s.head<=s.floor)continue
   reserve(count+36)
   const h=top(s),{x,z}=s,hot=s.head<datum
   // Hide the clipped edge just inside the adjacent bank.
   for(const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]){
    const next=s.links.find(n=>n.x===x+4*dx&&n.z===z+4*dz&&n.floor<h&&n.roof>h-.1)
    const r=2
    const ax=x+dx*r-r*dz,az=z+dz*r+r*dx,bx=x+dx*r+r*dz,bz=z+dz*r-r*dx
    const a=h,b=h
    vertex(x,h,z,hot);vertex(ax,a,az,hot);vertex(bx,b,bz,hot)
    if(!next||next.head>next.floor)continue
    const low=next.floor
    vertex(ax,a,az,true);vertex(bx,b,bz,true);vertex(ax,low,az,true)
    vertex(bx,b,bz,true);vertex(bx,low,bz,true);vertex(ax,low,az,true)
   }
  }
  const g=sheet.geometry
  if(!count){sheet.visible=false;return}
  if(!g.attributes.position||g.attributes.position.count<count){
   g.dispose()
   sheet.geometry=new T.BufferGeometry()
   for(const name of ['position','color'])sheet.geometry.setAttribute(name,new T.BufferAttribute(new Float32Array(Math.ceil(count*1.25)*3),3))
  }
  if(!sheet.geometry.attributes.uv)sheet.geometry.setAttribute('uv',new T.BufferAttribute(new Float32Array(Math.ceil(count*1.25)*2),2))
  for(const [name,src] of [['position',p],['color',c],['uv',uv]] as const){
   const attr=sheet.geometry.getAttribute(name)
   attr.array.set(src.subarray(0,count*attr.itemSize));attr.needsUpdate=true
  }
  sheet.geometry.userData.liveVertices=count
  sheet.geometry.setDrawRange(0,count);sheet.frustumCulled=false;sheet.visible=count>0
 }
 function reset(){
  lakes.visible=false;distant=undefined;lx=lz=Infinity
  survey=undefined;rev=topology=-1;cx=Infinity
  p=new Float32Array(0);c=new Float32Array(0);uv=new Float32Array(0)
  sheet.visible=smoke.visible=false
 }
 function step(data:TerrainData,cuts:Columns,x:number,z:number,revision:number,dt:number,rock:Basalt){
  if(seed!==data.seed){reset();seed=data.seed}
  clock+=dt
  if(stone.map)stone.map.offset.set((.031*clock)%1,(.014*clock)%1)
  if(!distant&&(Math.abs(x-lx)>48||Math.abs(z-lz)>48)){
   lx=Math.round(x/12)*12;lz=Math.round(z/12)*12
   distant=reservoirs(data,lx,lz)
  }
  if(distant){
   const start=performance.now()
   do{
    const result=distant.next()
    if(result.done){
     lakes.geometry.dispose();lakes.geometry=result.value;lakes.visible=!!result.value.attributes.position.count
     distant=undefined;break
    }
   }while(performance.now()-start<1.4)
  }
  if(!survey&&(rev!==revision||topology!==rock.topology||Math.abs(x-4*cx)>48||Math.abs(z-4*cz)>48)){
   cx=Math.floor(x/4);cz=Math.floor(z/4);rev=revision;topology=rock.topology
   survey=rebuild(data,cuts,cx,cz,rock)
  }
  if(survey){
   const start=performance.now()
   do{
    const result=survey.next()
    if(result.done){
     survey=undefined
     break
    }
   }while(performance.now()-start<3.3)
  }
  const active=rock.layers.filter(s=>s.depth>.014&&Math.abs(x-s.x)<220&&Math.abs(z-s.z)<220)
  smoke.visible=active.length>0
  if(!smoke.visible)return
  smoke.count=Math.min(32,active.length*4)
  for(let i=0;i<smoke.count;i++){
   const s=active[(i*17)%active.length],age=(clock*.37+i*.618)%1
   puff.position.set(s.x+age*6,s.low+s.rock+s.depth+age*7,s.z+Math.sin(i*73+clock)*age*2)
   puff.scale.setScalar(2.15*Math.sin(age*Math.PI))
   puff.updateMatrix();smoke.setMatrixAt(i,puff.matrix)
  }
  smoke.instanceMatrix.needsUpdate=true
 }
 return {step,reset,crust:()=>stone.map,dispose(){
  scene.remove(lakes);lakes.geometry.dispose()
  scene.remove(sheet,smoke);sheet.geometry.dispose();stone.map?.dispose();stone.dispose()
  smoke.geometry.dispose();smoke.material.dispose();smoke.dispose()
 }}
}
