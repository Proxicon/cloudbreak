import * as T from 'three'
import type {PlanetFluids} from './planet-fluids.js'
import {sampleThermalColor} from '../vendor/fireyjs/thermal.js'

// Keep the authoritative deposits separate from the existing distant sea
// and lava fields. One reusable buffer per material, independent of tile count.
export function phaseView(scene:T.Scene,ground?:(x:number,z:number,y:number)=>number,water?:T.Material){
 function layer<M extends T.Material>(name:string,material:M){
  const mesh=new T.Mesh(new T.BufferGeometry(),material)
  mesh.name=name;mesh.visible=false;mesh.frustumCulled=false;mesh.receiveShadow=true
  scene.add(mesh)
  let count=0
  function point(x:number,y:number,z:number,r:number,g:number,b:number){
   const attr=mesh.geometry.attributes
   attr.position.setXYZ(count,x,y,z)
   attr.color.setXYZ(count,r,g,b)
   attr.uv.setXY(count,(x+y*.33)/23,(z+y*.78)/23)
   count++
  }
  function start(size:number){
   count=0
   if(!size)return
   if((mesh.geometry.attributes.position?.count??0)>=size)return
   mesh.geometry.dispose();mesh.geometry=new T.BufferGeometry()
   const capacity=Math.max(256,Math.ceil(size*1.3))
   for(const attr of ['position','color','normal','uv']){
    const n=attr==='uv'?2:3
    mesh.geometry.setAttribute(attr,new T.BufferAttribute(new Float32Array(capacity*n),n))
   }
  }
  function face(x:number,z:number,y:number,bottom:number,r:number,g:number,b:number,corner?:(x:number,z:number)=>number,drop?:(u:number,v:number)=>number){
   for(const [u,v] of [[1,0],[0,1],[-1,0],[0,-1]]){
    const a=x+2*(u+v),c=z+2*(v-u),d=x+2*(u-v),e=z+2*(v+u)
    const h=corner?.(a,c)??y,k=corner?.(d,e)??y
    point(x,y,z,r,g,b);point(d,k,e,r*.9,g*.9,b*.9);point(a,h,c,r*.9,g*.9,b*.9)
    const foot=drop?drop(u,v):bottom
    if(foot>=Math.min(h,k))continue
    const red=drop?r*.65:.036,green=drop?g*.65:.029,blue=drop?b*.65:.028
    point(a,h,c,r,g,b);point(d,k,e,r,g,b);point(a,foot,c,red,green,blue)
    point(d,k,e,r,g,b);point(d,foot,e,red,green,blue);point(a,foot,c,red,green,blue)
   }
  }
  function finish(){
   mesh.visible=count>0
   if(!count)return
   mesh.geometry.userData.liveVertices=count
   mesh.geometry.setDrawRange(0,count)
   if(!(material instanceof T.MeshBasicMaterial))mesh.geometry.computeVertexNormals()
   for(const v of Object.values(mesh.geometry.attributes))v.needsUpdate=true
  }
  return {mesh,face,start,finish,get count(){return count},dispose(){scene.remove(mesh);mesh.geometry.dispose();if(material!==water)material.dispose()}}
 }
 const stone=layer('Cooled basalt',new T.MeshStandardMaterial({vertexColors:true,roughness:.84,side:T.DoubleSide}))
 stone.mesh.castShadow=true
 // Share mineral relief but keep basalt's projected UVs separate from
 // the per-vertex daylight coefficients of an excavated rock shell.
 stone.mesh.material.userData.surface=34
 const liquid=layer('Molten channels',new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
 liquid.mesh.material.userData.surface=28
 // A breach can expose the surface solver and a cave pool side by side.
 // Share the animated normals and water lighting across the seam.
 const pools=layer('Runoff and trapped pools',water??new T.MeshStandardMaterial({vertexColors:true,roughness:.33,side:T.DoubleSide}))
 if(!water)pools.mesh.material.userData.surface=2
 let prior:PlanetFluids|undefined,version=-1,cx=0,cz=0
 const ink=[0,0,0]
 type Channel=PlanetFluids['rock']['layers'][number]
 type Offset={u:number,v:number}
 type Stream=Offset & {cell:Channel,start:number,end:number,neighbours:Stream[],du:number,dv:number}
 type Corner=Offset & {low:number,high:number,tiles:Stream[],r:number,g:number,b:number}
 let streams=new Map<string,Stream>()
 const corners:Corner[]=[],vertices:(Stream|Corner)[]=[]
 let elapsed=0,stoneVersion=-1,texture:T.Texture|null=null

 // The fans do not share vertex indices. Give every copy of a corner
 // the same displacement, keeping overlapping floors on separate sheets.
 function joinSurface(){
  corners.length=vertices.length=0
  const byPosition=new Map<number,Corner[]>()
  const {position,color}=liquid.mesh.geometry.attributes
  for(const tile of streams.values()){
   const s=tile.cell
   for(let i=tile.start;i<tile.end;i++){
    const x=position.getX(i),z=position.getZ(i)
    if(x===s.x&&z===s.z){vertices[i]=tile;continue}
    const key=x*200001+z
    let column=byPosition.get(key)
    if(!column){column=[];byPosition.set(key,column)}
    let corner=column.find(c=>c.low<s.high&&c.high>s.low)
    if(!corner){
     corner={low:s.low,high:s.high,u:0,v:0,tiles:[],r:0,g:0,b:0}
     column.push(corner);corners.push(corner)
    }
    if(corner.tiles.at(-1)!==tile){
     corner.low=Math.max(corner.low,s.low);corner.high=Math.min(corner.high,s.high)
     // First occurrence on each fan is on the top face. Keep the
     // darker vertices of a vertical spill out of the surface tint.
     corner.r+=color.getX(i);corner.g+=color.getY(i);corner.b+=color.getZ(i)
     corner.tiles.push(tile)
    }
    vertices[i]=corner
   }
  }
  for(const tile of streams.values()){
   for(let i=tile.start;i<tile.end;i++){
    const corner=vertices[i]
    if(!('tiles' in corner)||corner.tiles.length===1)continue
    const n=corner.tiles.length
    if(position.getY(i)>=tile.cell.low)color.setXYZ(i,corner.r/n,corner.g/n,corner.b/n)
   }
   for(const s of tile.cell.links){
    const neighbour=streams.get(layerKey(s))
    if(neighbour)tile.neighbours.push(neighbour)
   }
  }
 }
 function layerKey(s:Channel){return s.x+' '+s.z+' '+s.low}
 // Integrate unwrapped coordinates so a repeat boundary never averages
 // 0.99 and 0.01 to half a texture. Relax shear between wet neighbours
 // before sampling the shared edges. The solver's velocities are untouched.
 function animate(dt:number){
  elapsed+=dt
  if(!streams.size)return
  const {position,uv}=liquid.mesh.geometry.attributes
  const blend=1-Math.exp(-10*dt)
  for(const tile of streams.values()){
   const s=tile.cell,speed=Math.hypot(s.u,s.v)
   const k=Math.min(1,3/Math.max(.01,speed))*dt/23
   let du=0,dv=0
   for(const other of tile.neighbours){du+=other.u-tile.u;dv+=other.v-tile.v}
   const weight=blend/(1+tile.neighbours.length)
   const eddy=.024*Math.max(0,1-speed/.25)
   tile.du=du*weight-s.u*k+eddy*(Math.sin(elapsed*.84+s.z*.03)-Math.sin((elapsed-dt)*.84+s.z*.03))
   tile.dv=dv*weight-s.v*k+eddy*(Math.cos(elapsed*.74+s.x*.03)-Math.cos((elapsed-dt)*.74+s.x*.03))
  }
  for(const tile of streams.values()){tile.u+=tile.du;tile.v+=tile.dv}
  for(const corner of corners){
   let u=0,v=0
   for(const t of corner.tiles){u+=t.u;v+=t.v}
   corner.u=u/corner.tiles.length;corner.v=v/corner.tiles.length
  }
  for(const tile of streams.values()){
   // Subtract the same whole repeats across a fan, never per vertex.
   const a=Math.trunc(tile.u),b=Math.trunc(tile.v)
   for(let i=tile.start;i<tile.end;i++){
    const y=position.getY(i),p=vertices[i]
    uv.setXY(i,(position.getX(i)+y*.33)/23+p.u-a,(position.getZ(i)+y*.78)/23+p.v-b)
   }
  }
  uv.needsUpdate=true
 }
 function update(state:PlanetFluids,x:number,z:number,crust:T.Texture|null,dt=0,patch?:{x:number,z:number,range:number}){
  if(crust&&texture!==crust){
   texture=crust
   liquid.mesh.material.map?.dispose()
   const map=crust.clone()
   map.offset.set(0,0);map.needsUpdate=true
   liquid.mesh.material.map=map;liquid.mesh.material.needsUpdate=true
  }
  const revision=state.revision+state.rock.revision
  const moved=state!==prior||(patch?cx!==patch.x||cz!==patch.z:Math.abs(cx-x)>=48||Math.abs(cz-z)>=48)
  if(!moved&&revision===version){animate(dt);return}
  const rebuild=moved||stoneVersion!==state.rock.stoneRevision
  const previous=state===prior?streams:undefined
  prior=state;version=revision
  if(moved){cx=patch?.x??x;cz=patch?.z??z}
  const range=patch?.range??360
  const rock=state.rock.layers.filter(s=>Math.abs(cx-s.x)<range&&Math.abs(cz-s.z)<range&&!s.source)
  // One continuous depression in a cut lake. Keep the original rim
  // at the reservoir level and all copies of an inside corner together,
  // even where the centre samples differ by several metres.
  const basin=new Map<number,{sum:number,count:number,rim:boolean}>()
  for(const s of rock)if(s.vent&&s.depth>0){
   for(const a of [s.x-2,s.x+2])for(const b of [s.z-2,s.z+2]){
    const k=a*200001+b
    let edge=basin.get(k)
    if(!edge){edge={sum:0,count:0,rim:false};basin.set(k,edge)}
    edge.sum+=s.low+s.rock+s.depth;edge.count++
    for(const other of s.links)if(other.source&&Math.abs(other.x-a)<=2&&Math.abs(other.z-b)<=2)edge.rim=true
   }
  }
  if(rebuild){stone.start(rock.length*36);stoneVersion=state.rock.stoneRevision}
  streams=new Map();liquid.start(rock.length*36)
  for(const s of rock){
   const y=s.low+s.rock
   // Preserve the centre and the collision lip. The edge contracts
   // slightly as it cools. Keep the crust below any remaining melt.
   // Sample just inside this cell. A shallow front on a ramp can be
   // thinner than the rise from the centre to the upstream corner.
   function bed(a:number,b:number){
    if(!ground)return y
    const h=ground(a+(s.x-a)*.001,b+(s.z-b)*.001,s.low)
    return Math.abs(h-s.low)<=2?h+s.rock:y
   }
   const edge=(a:number,b:number)=>bed(a,b)-Math.min(s.rock*.25,.075)*(1+.55*Math.sin(a*2.13+b*3.47))
   if(rebuild&&s.rock>0)stone.face(s.x,s.z,y,s.low,.058,.041,.054,edge)
   if(s.depth>(s.rock?.003:.0001)){
    sampleThermalColor('basalt',s.heat,0,ink)
    const top=Math.min(s.high-.012,y+s.depth)
    // A film over cooling basalt reveals the dark crust underneath.
    const glow=s.rock?.05+.95*T.MathUtils.smoothstep(s.depth,.004,.11):1
    const start=liquid.count
    liquid.face(s.x,s.z,top,top,glow*ink[0],glow*ink[1]*.22,glow*ink[2]*.064,(a,b)=>{
     if(s.vent){
      const edge=basin.get(a*200001+b)!
      return edge.rim?16:edge.sum/edge.count
     }
     let sum=top,n=1,diagonal:Channel|undefined
     for(const other of s.links){
      if(Math.abs(other.x-a)>2||Math.abs(other.z-b)>2||!other.source&&!other.depth)continue
      sum+=other.source?16:other.low+other.rock+other.depth;n++
      if(!diagonal)diagonal=other.links.find((d:Channel)=>d.x===2*a-s.x&&d.z===2*b-s.z&&
       (d.source||d.depth>0)&&d.low<s.high&&d.high>s.low)
     }
     if(diagonal){sum+=diagonal.source?16:diagonal.low+diagonal.rock+diagonal.depth;n++}
     const lip=s.depth<.4?bed(a,b):y
     return Math.min(s.high-.01,Math.max(lip+.002,T.MathUtils.clamp(sum/n,top-.18,top+.18)))
    },(u,v)=>{
     const n=s.links.find((q:Channel)=>q.x===s.x+4*u&&q.z===s.z+4*v&&(q.depth>.0001||q.source))
     if(!n||s.vent&&n.vent)return Infinity
     const downstream=Math.min(n.high-.012,n.source?16:n.low+n.rock+n.depth)
     if(top-downstream<.34)return Infinity
     return Math.max(n.low+n.rock,downstream-.18)
    })
    // Preserve motion when a packet reconstructs a layer. A newly wet
    // patch inherits the phase at its inlet instead of restarting at zero.
    const key=layerKey(s)
    let last=previous?.get(key)
    if(!last)for(const other of s.links){
     last=previous?.get(layerKey(other))??streams.get(layerKey(other))
     if(last)break
    }
    streams.set(key,{cell:s,start,end:liquid.count,u:last?.u??0,v:last?.v??0,du:0,dv:0,neighbours:[]})
   }
  }
  if(rebuild)stone.finish()
  liquid.finish();joinSurface();animate(dt)
  // The sea grid already carries the height of every submerged column.
  // A thin wetting film on Frostfall should not become a 4 m water
  // surface. Keep the full measured depth for pressure and contact.
  const frost=state.id===2
  const runoff=(c:{lid:boolean,bed:number,h:number})=>
    (frost?c.h>=.02:c.h>.0001)&&(state.inland||!water&&!frost||!c.lid&&c.bed>=.6)
  const wet=[]
  for(const c of state.water.values())if(runoff(c)&&Math.abs(x-c.x)<256&&Math.abs(z-c.z)<256)wet.push(c)
  // A shared corner above this pool can expose both side triangles.
  // Each of the four edges then needs nine vertices including the top.
  pools.start(wet.length*36)
  // Pin the centre to the physical depth but meet at a shared corner.
  // Adjacent wet squares on different ledges can be metres apart in
  // height. Only blend Frostfall neighbours whose water columns overlap.
  let bed=0,head=0
  function corner(x:number,z:number){
   let sum=0,count=0
   for(const i of [-2,2])for(const j of [-2,2]){
    const c=state.lookup(x+i,z+j)
    if(c&&runoff(c)&&(!frost||c.bed<head&&c.bed+c.h>bed)){sum+=c.bed+c.h;count++}
   }
   return sum/Math.max(count,1)+.003
  }
  for(const c of wet){
   bed=c.bed;head=bed+c.h
   const y=head+.003,f=Math.min(.6,c.foam)
   pools.face(c.x,c.z,y,y,.036+f,.26+f,.36+f,corner)
  }
  pools.finish()
 }
 return {update,dispose(){stone.dispose();liquid.mesh.material.map?.dispose();liquid.dispose();pools.dispose()}}
}

// The weather sampler changes every six seconds, but a local update or a
// newly streamed mesh can still need fresh coverage during that interval.
const coatings=new WeakMap<T.BufferGeometry,{state:PlanetFluids,interval:number,revision:number}>()
export function snowTint(g:T.BufferGeometry,state:PlanetFluids,time:number){
 const interval=Math.floor(time/6),revision=state.snowRevision??state.revision
 const previous=coatings.get(g)
 if(previous?.state===state&&previous.interval===interval&&previous.revision===revision)return
 coatings.set(g,{state,interval,revision})
 const {position:p,color,normal}=g.attributes
 // Preserve the substrate for thaw. Terrain passes snowDepth through its
 // UV stream. The ice sheet uses colour directly and needs no UV buffer.
 const base=g.userData.substrate??=color.array.slice()
 if(!g.attributes.snowDepth)g.setAttribute('snowDepth',new T.BufferAttribute(new Float32Array(p.count),1))
 const layer=g.attributes.snowDepth
 let changed=false
 for(let i=0;i<p.count;i++){
  const slope=T.MathUtils.smoothstep(normal.getY(i),.4,.95)
  if(!slope)continue
  const x=p.getX(i),z=p.getZ(i)
  const cover=(state.cover(x-1,z-1,time)+state.cover(x+1,z-1,time)+state.cover(x-1,z+1,time)+state.cover(x+1,z+1,time))*.25
  const w=Math.fround(cover*slope*.86)
  if(w===layer.getX(i))continue
  changed=true;layer.setX(i,w)
  color.setXYZ(i,base[3*i]*(1-w)+w*.76,base[3*i+1]*(1-w)+w*.81,base[3*i+2]*(1-w)+w*.86)
 }
 if(changed)layer.needsUpdate=color.needsUpdate=true
}

export function coastTint(g:T.BufferGeometry,state:PlanetFluids){
 const {position:p,color}=g.attributes
 const base=g.userData.substrate??=color.array.slice()
 if(!g.attributes.coast)g.setAttribute('coast',new T.BufferAttribute(new Float32Array(p.count).fill(1),1))
 const layer=g.attributes.coast
 let changed=false
 for(let i=0;i<p.count;i++){
  const c=state.lookup(p.getX(i),p.getZ(i))
  const wet=c?Math.fround(-1-c.wet):1
  if(layer.getX(i)===wet)continue
  changed=true;layer.setX(i,wet)
  const f=c?1-.35*c.wet:1
  color.setXYZ(i,f*base[3*i],f*base[3*i+1],f*base[3*i+2])
 }
 if(changed)layer.needsUpdate=color.needsUpdate=true
}
