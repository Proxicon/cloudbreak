import * as T from 'three'
import {planet,type TerrainData} from './terrain-data'
import {apron,coarseMesh,previewMesh,direction,patch,patchRows,type Level} from './globe-patch'
import {radii} from './globe'
import type {IceState} from './pack'
import {orbitalMaterial} from './orbital-material.js'

type Patch=ReturnType<typeof patch>
type Task={tile:number,n:number,generation:number,revision:number}
type Slot={worker?:Worker,snapshot:number,task?:Task,rows?:ReturnType<typeof patchRows>,ready?:Patch}

function texture(levels:Level[]){
 const {data,width,height}=levels[0]
 const tex=new T.DataTexture(data,width,height)
 tex.mipmaps=levels
 tex.generateMipmaps=false
 tex.minFilter=T.LinearMipmapLinearFilter
 tex.magFilter=T.LinearFilter
 tex.userData.orbitalTile=true
 tex.needsUpdate=true
 return tex
}

// All 96 tiles share their grid layout. Pin vertices inserted on a boundary
// to the coarse edge chord so either neighbour can arrive first without cracks.
const grids=new Map<number,{indices:Uint16Array,uv:Float32Array}>()
function grid(n:number){
 let grid=grids.get(n)
 if(!grid){
  const indices=new Uint16Array(n*n*6),uv=new Float32Array((n+1)*(n+1)*2)
  for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){
   const k=y*(n+1)+x
   uv[2*k]=apron+(1-2*apron)*x/n
   uv[2*k+1]=apron+(1-2*apron)*y/n
   if(y<n&&x<n)indices.set([k,k+1,k+n+1,k+1,k+n+2,k+n+1],6*(y*n+x))
  }
  grid={indices,uv};grids.set(n,grid)
 }
 return grid
}
const boundaries=(n:number)=>[[0,1],[n*(n+1),1],[0,n+1],[n,n+1]]
function geometry({meshN:n,positions}:Patch){
 const g=new T.BufferGeometry(),{uv,indices}=grid(n),s=n/coarseMesh
 if(s>1)for(const [start,step] of boundaries(n)){
  for(let i=0;i<n;i+=s){
   const a=3*(start+i*step),b=a+3*s*step
   for(let j=1;j<s;j++)for(let c=0;c<3;c++){
    positions[a+3*j*step+c]=T.MathUtils.lerp(positions[a+c],positions[b+c],j/s)
   }
  }
 }
 g.setAttribute('position',new T.BufferAttribute(positions,3))
 g.setAttribute('uv',new T.BufferAttribute(uv,2))
 g.setIndex(new T.BufferAttribute(indices,1))
 g.computeBoundingSphere()
 return g
}

// Start a finer mesh exactly on the old triangles. Interpolation is in
// position space only. Texture coordinates never move between levels.
function subdivide(previous:T.BufferGeometry,n:number){
 const base=previous.getAttribute('position'),m=Math.sqrt(base.count)-1
 const result=new Float32Array(3*(n+1)*(n+1))
 for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
  const x=i*m/n,y=j*m/n,a=Math.min(m-1,Math.floor(x)),b=Math.min(m-1,Math.floor(y))
  const u=x-a,v=y-b,k=a+b*(m+1),p=3*(i+j*(n+1))
  for(let c=0;c<3;c++){
   const h=base.array[3*k+c],right=base.array[3*(k+1)+c],below=base.array[3*(k+m+1)+c],far=base.array[3*(k+m+2)+c]
   result[p+c]=u+v<=1?h+(right-h)*u+(below-h)*v:far+(right-far)*(1-v)+(below-far)*(1-u)
  }
 }
 return result
}

export function orbitalSurface(scene:T.Scene){
 const surface=new T.Group()
 surface.name='Planet • orbital terrain';surface.visible=false;scene.add(surface)
 scene.userData.orbitalSurface=surface
 const fixed=surface.userData.fixedBasis=new T.Quaternion()
 const basis=new T.Matrix4(),axis=new T.Vector3(),view=new T.Vector3(),ray=new T.Vector3()
 const pairs=new Map<string,{tile:number,edge:number}>()
 const neighbours=Array.from({length:96},()=>new Int8Array(4))
 for(const [tile,row] of neighbours.entries()){
  for(const [edge,[u,v]] of [[.5,0],[.5,1],[0,.5],[1,.5]].entries()){
   const key=direction(tile,u,v).join(),other=pairs.get(key)
   if(other){row[edge]=other.tile;neighbours[other.tile][other.edge]=tile}
   else pairs.set(key,{tile,edge})
  }
 }
 const roots=Array.from({length:96},(_,tile)=>{
  const mat=new T.MeshStandardMaterial({transparent:true,depthWrite:false,fog:false,roughness:.96})
  mat.userData.surface=17
  orbitalMaterial(mat,scene)
  const node=new T.Mesh(new T.BufferGeometry(),mat)
  node.renderOrder=3;node.visible=false;surface.add(node)
  const normal=new T.Vector3().fromArray(direction(tile,.5,.5)).normalize()
  let extent=0
  for(const u of [0,1])for(const v of [0,1]){
   extent=Math.max(extent,normal.angleTo(new T.Vector3().fromArray(direction(tile,u,v))))
  }
  return {node,normal,extent,n:0,revision:0,installed:-1,seen:0,edgeProgress:0,
   border:[] as {start:number,step:number,line:Float32Array,last:number}[],
   blend:undefined as {since:number,start?:Float32Array,target?:Float32Array,preview:boolean}|undefined}
 })
 type Root=typeof roots[number]
 function finish(r:Root){
  const mat=r.node.material,o=mat.userData
  if(o.previousAlbedo!==mat.map)o.previousAlbedo?.dispose()
  if(o.previousRelief!==o.orbitalRelief)o.previousRelief?.dispose()
  o.previousAlbedo=mat.map;o.previousRelief=o.orbitalRelief;o.orbitalBlend=1
  r.blend=undefined
 }
 function clear(r:Root){
  finish(r)
  const mat=r.node.material,o=mat.userData
  mat.map?.dispose();mat.map=null
  o.orbitalRelief?.dispose()
  o.previousAlbedo=o.previousRelief=o.orbitalRelief=undefined
  r.node.visible=false
  r.node.geometry.dispose()
  r.node.geometry=new T.BufferGeometry()
  r.n=0;r.installed=-1;r.border=[];r.edgeProgress=0
 }
 function animate(r:Root,now:number){
  if(!r.blend)return
  const {since,start,target}=r.blend,t=T.MathUtils.smoothstep(now-since,0,220)
  r.node.material.userData.orbitalBlend=t
  if(r.blend.preview)r.edgeProgress=t
  if(start&&target){
   const attr=r.node.geometry.getAttribute('position')
   for(let i=0;i<target.length;i++)attr.array[i]=start[i]+t*(target[i]-start[i])
   attr.needsUpdate=true
   // The write also reset the edge, including on the last animation frame.
   // Reapply any lower-resolution neighbour's chord before rendering.
   for(const edge of r.border)edge.last=NaN
  }
  if(t===1)finish(r)
 }
 function install(p:Patch,now:number,revision=roots[p.tile].revision){
  const r=roots[p.tile],mat=r.node.material,o=mat.userData
  const previous=mat.map,relief=o.orbitalRelief
  mat.map=texture(p.albedo);o.orbitalRelief=texture(p.normals)
  o.previousAlbedo=previous??mat.map
  o.previousRelief=relief??o.orbitalRelief
  o.orbitalBlend=previous?0:1
  if(previous)r.blend={since:now,preview:r.n===previewMesh}
  else r.edgeProgress=p.n===previewMesh?0:1
  if(r.installed!==r.revision||r.node.geometry.getAttribute('position')?.count!==(p.meshN+1)**2){
   const g=geometry(p)
   if(p.meshN>=coarseMesh){
    r.border=boundaries(p.meshN).map(([start,step])=>{
     const line=new Float32Array(3*(p.meshN+1))
     for(let i=0;i<=p.meshN;i++)for(let c=0;c<3;c++)line[3*i+c]=p.positions[3*(start+step*i)+c]
     return {start,step,line,last:1}
    })
   }
   if(r.blend){
    r.blend.start=subdivide(r.node.geometry,p.meshN)
    r.blend.target=p.positions.slice()
   }
   r.node.geometry.dispose()
   r.node.geometry=g
  }
  r.n=p.n;r.installed=revision
  animate(r,now)
 }

 // While a neighbour still has the sparse arrival mesh, pin the adjacent
 // side to that chord. Release both sides at the slower blend rate.
 function stitch(r:Root,tile:number){
  for(const [index,edge] of r.border.entries()){
   const adjacent=roots[neighbours[tile][index]]
   const t=Math.min(r.edgeProgress,adjacent.n?adjacent.edgeProgress:1)
   if(edge.last===t)continue
   edge.last=t
   const pos=r.node.geometry.getAttribute('position')
   const {line,start,step}=edge,n=line.length/3-1,s=n/previewMesh
   for(let i=0;i<n;i+=s)for(let j=1;j<s;j++)for(let c=0;c<3;c++){
    const a=3*i+c,b=a+3*s
    const chord=T.MathUtils.lerp(line[a],line[b],j/s)
    pos.array[3*(start+(i+j)*step)+c]=T.MathUtils.lerp(chord,line[a+3*j],t)
   }
   pos.needsUpdate=true
  }
 }
 let current:TerrainData|undefined,generation=0,snapshot=0,iceCount=0,disposed=false
 let lastCut:IceState['cuts'][number]|undefined
 const slots:Slot[]=[]
 function createSlot(){
  const slot:Slot={snapshot:-1}
  const failed=()=>{
   slot.worker?.terminate()
   slot.worker=slot.task=slot.ready=undefined
  }
  try{
   const worker=slot.worker=new Worker(new URL('./globe-worker.ts',import.meta.url),{type:'module'})
   worker.onmessage=({data})=>{
    const t=slot.task
    if(!disposed&&t&&t.generation===data.generation&&t.revision===data.revision&&
       t.tile===data.tile&&t.n===data.n)slot.ready=data
   }
   worker.onerror=failed;worker.onmessageerror=failed
  }catch{failed()}
  return slot
 }
 function done(slot:Slot,now:number){
  const {task,ready}=slot
  if(!task||!ready)return
  const r=roots[task.tile]
  // Long cuts can keep changing the same tile faster than a worker can
  // finish it. Present monotonically newer snapshots, then queue the delta.
  if(task.generation===generation&&(task.revision===r.revision||task.revision>r.installed)){
   install(ready,now,task.revision)
  }
  slot.task=slot.ready=slot.rows=undefined
 }
 function invalidate(x?:number,z?:number,radius=0){
  if(!current)return
  snapshot++
  if(x===undefined||z===undefined){
   for(const r of roots)r.revision++
   return
  }
  const R=radii[planet(current.seed)],lon=x/R,lat=z/R
  const centre=ray.set(Math.sin(lon)*Math.cos(lat),Math.cos(lon)*Math.cos(lat),Math.sin(lat))
  // Include the slope halo and texture gutter, also across wrap/pole seams.
  for(const r of roots)if(r.normal.dot(centre)>=Math.cos(Math.min(Math.PI,r.extent+radius/R+.045)))r.revision++
 }
 function draw(data:TerrainData,h:number,alpha:number,ice?:IceState,remote=false){
  if(disposed)return
  const now=performance.now(),R=radii[planet(data.seed)]
  if(current!==data){
   generation++;snapshot++
   // A full ice or mountain tile can take longer than the flight between
   // worlds. Do not let cancelled work occupy all the new world's workers.
   for(const [i,s] of slots.entries()){
    if(s.rows)s.rows=s.task=s.ready=undefined
    else if(s.worker&&s.task&&s.task.n>=192&&!s.ready){
     s.worker.terminate()
     slots[i]=createSlot()
    }
   }
   if(current?.seed===data.seed){
    for(const r of roots)r.revision++
   }else for(const r of roots)if(r.n)clear(r)
   current=data
  }else if(ice&&(iceCount!==ice.cuts.length||lastCut!==ice.cuts.at(-1))){
   // A larger cut can subsume a previous hole without changing the count.
   if(iceCount>ice.cuts.length||iceCount&&ice.cuts[iceCount-1]!==lastCut)invalidate()
   else for(let i=iceCount;i<ice.cuts.length;i++)invalidate(...ice.cuts[i])
  }
  iceCount=ice?.cuts.length??0
  lastCut=ice?.cuts.at(-1)
  if(!slots.length){
   slots.push(createSlot())
   const cores=globalThis.navigator?.hardwareConcurrency??0
   if(slots[0].worker&&cores>=6)slots.push(createSlot())
   if(slots[0].worker&&cores>=12)slots.push(createSlot())
  }
  for(const slot of slots)done(slot,now)
  const camera=scene.userData.orbitCamera as T.Camera|undefined
  if(camera&&!remote)camera.getWorldDirection(view)
  const horizon=Math.acos(R/(R+Math.max(h,6000)))+(remote?.18:.102)
  const tasks:{tile:number,n:number,score:number}[]=[]
  let area=0
  for(const [tile,r] of roots.entries()){
   animate(r,now)
   const dot=r.normal.dot(axis),visible=dot>=Math.cos(horizon+r.extent)
   r.node.visible=visible&&surface.visible
   r.node.material.opacity=alpha
   area+=r.n*r.n
   if(!visible)continue
   r.seen=now
   if(!r.n&&surface.visible)install(patch(data,tile,previewMesh,ice),now)
   if(r.blend||slots.some(s=>s.task?.tile===tile))continue
   const focus=camera&&!remote?view.dot(ray.copy(r.normal).multiplyScalar(R).applyQuaternion(fixed)
    .add(surface.position).sub(camera.position).normalize()):dot
   // The centre of the projected disc benefits from a sharp first pass.
   // Do not make the pilot wait for every root (including the far limb)
   // to cycle through the intervening resolutions before drawing it.
   const near=R/(R+h)>.46
   const want=!surface.visible?48:near&&dot>.89?384:dot>.72?192:dot>.32?96:48
   if(r.installed===r.revision&&r.n>=want)continue
   const stale=r.n&&r.installed!==r.revision
   const preview=r.n<24,polar=planet(data.seed)===2
   const first=dot>.72&&!polar?96:dot>.35?48:24
   const n=preview?Math.min(want,first):stale?r.n:r.n*2
   const score=(stale?9:preview?5:n<=96?3:n<=192?2:1)+dot*2+focus
   tasks.push({tile,n,score})
  }
  // Keep detail for a return flight, but bound GPU and CPU map storage on
  // long trips. Only discard tiles that have passed behind the horizon.
  if(area>3000000){
   for(const r of roots.filter(r=>r.n&&r.seen<now).sort((a,b)=>a.seen-b.seen)){
    area-=r.n*r.n;clear(r)
    if(area<=2700000)break
   }
  }
  for(const [tile,r] of roots.entries())if(r.node.visible)stitch(r,tile)
  tasks.sort((a,b)=>b.score-a.score)
  const deadline=performance.now()+1.8
  for(const slot of slots){
   if(!slot.task&&tasks.length){
    const {tile,n}=tasks.shift()!,task=slot.task={tile,n,generation,revision:roots[tile].revision}
    if(slot.worker){
     try{
      if(slot.snapshot!==snapshot){
       slot.worker.postMessage({home:data.home,geology:data.geology,seed:data.seed,edits:data.edits,ice})
       slot.snapshot=snapshot
      }
      slot.worker.postMessage(task)
     }catch{slot.worker.terminate();slot.worker=undefined}
    }
    if(!slot.worker)slot.rows=patchRows(data,tile,n,ice)
   }
   if(slot.rows)while(performance.now()<deadline){
    const step=slot.rows.next()
    if(step.done){slot.ready=step.value;break}
   }
  }
 }
 return {invalidate,
  dispose(){
   if(disposed)return
   disposed=true
   for(const s of slots)s.worker?.terminate()
   slots.length=0
   current=undefined
   if(scene.userData.orbitalSurface===surface)delete scene.userData.orbitalSurface
   scene.remove(surface)
   for(const r of roots){clear(r);r.node.material.dispose()}
   surface.clear()
   roots.length=0
  },
  remote(home:TerrainData){
   surface.visible=true
   fixed.identity()
   axis.set(0,1,0)
   draw(home,150000,1,undefined,true)
  },
  update(p:T.Vector3,data:TerrainData,_home:TerrainData,ice?:IceState){
   const id=planet(data.seed)
   surface.visible=p.y>3100&&id!==7
   if(id===7||p.y<=40)return
   const R=radii[id],lon=p.x/R,lat=p.z/R
   const a=Math.sin(lon),b=Math.cos(lon),c=Math.sin(lat),d=Math.cos(lat)
   basis.set(b,-a,0,0,a*d,b*d,c,0,-a*c,-b*c,d,0,0,0,0,1)
   surface.quaternion.setFromRotationMatrix(basis)
   fixed.copy(surface.quaternion)
   surface.position.set(p.x,-R,p.z)
   axis.set(a*d,b*d,c)
   draw(data,p.y,scene.userData.awaitHorizon?1:T.MathUtils.smoothstep(p.y,3250,5750),ice)
  }}
}
