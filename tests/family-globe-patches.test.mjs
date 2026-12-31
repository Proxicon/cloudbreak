import './fixture.mjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as T from 'three'

const {TerrainData}=await import('../src/terrain-data.ts')
const {radii}=await import('../src/globe.ts')
const {patch,patchRows,apron,direction,previewMesh}=await import('../src/globe-patch.ts')
const {orbitalSurface}=await import('../src/planet-lod.ts')
const {lunarChart,lunarSegments}=await import('../src/lunar-map.ts')
const {lunarView}=await import('../src/lunar-view.ts')
const {APPROACH,BELT,CROSSING}=await import('../src/lunar.js')

const terrain=(seed=2841)=>new TerrainData(seed,new Float32Array(289*265))
const point=(p,i,j)=>new T.Vector3().fromArray(p.positions,3*(i+j*(p.meshN+1)))

test('the arrival mesh, relief and filtered maps agree with the edited sea floor',()=>{
 const d=terrain(),R=radii[0],tile=42
 const [a,b,c]=direction(tile,.5,.5)
 const x=4*Math.round(R*Math.atan2(a,b)/4),z=4*Math.round(R*Math.asin(c/Math.hypot(a,b,c))/4)
 d.deform(x,z,1,1,[x,z,140,140])
 const before=patch(d,tile,48)
 assert(Math.abs(point(before,24,24).length()-R-140)<.01)
 d.deform(x,z,128,360)
 assert(d.vertex(x/4,z/4)<.6)
 const coarse=patch(d,tile,previewMesh),fine=patch(d,tile,48)
 for(let j=0;j<=previewMesh;j++)for(let i=0;i<=previewMesh;i++){
  assert.deepEqual(point(coarse,i,j),point(fine,i*8,j*8))
 }
 assert(Math.abs(point(fine,24,24).length()-R-.6)<.01)
 for(const maps of [fine.albedo,fine.normals]){
  assert.deepEqual(maps.map(m=>m.width),[64,32,16,8,4,2,1])
  for(const {width,height,data} of maps)assert.equal(data.length,width*height*4)
 }
 const sample=4*(32*64+32)+3
 assert(fine.albedo[0].data[sample]>before.albedo[0].data[sample])
 assert.equal(fine.normals[0].data[sample],0)
})

test('the worker and incremental CPU path share tile edges and texture borders',()=>{
 const d=terrain(-1),tile=37,n=48
 const rows=patchRows(d,tile,n)
 let next,slices=0
 do{next=rows.next();slices++}while(!next.done)
 assert(slices>2*n)
 const p=next.value,q=patch(d,tile+1,n)
 assert.deepEqual(p,patch(d,tile,n))
 for(let j=0;j<=n;j++)assert.deepEqual(point(p,n,j),point(q,0,j))
 const w=p.albedo[0].width,margin=w*apron
 for(let j=margin;j<w-margin;j++){
  const left=4*(j*w+w-margin),right=4*(j*w+margin)
  assert.deepEqual(p.albedo[0].data.slice(left,left+4),q.albedo[0].data.slice(right,right+4))
 }
})

test('arrival, an asynchronous planet swap, and remote Home retain complete coverage',t=>{
 const previous=globalThis.Worker,pending=[]
 t.after(()=>{if(previous)globalThis.Worker=previous;else delete globalThis.Worker})
 globalThis.Worker=class {
  postMessage(m){
   if(m.home){
    this.land=new TerrainData(m.seed,m.home,m.geology)
    this.land.edits=m.edits
   }else{
    const land=this.land
    pending.push({task:m,finish:()=>this.onmessage({data:{...m,...patch(land,m.tile,m.n)}})})
   }
  }
  terminate(){}
 }
 const scene=new T.Scene(),view=orbitalSurface(scene),group=scene.userData.orbitalSurface
 const home=terrain(),ash=terrain(-1),moon=terrain(-7707),at=new T.Vector3(340,44000,-550)
 view.update(at,home,home)
 const visible=group.children.filter(r=>r.visible)
 assert(visible.length>=4)
 for(const mesh of visible){
  const {map,userData:u}=mesh.material,uv=mesh.geometry.getAttribute('uv')
  assert.equal(uv.getX(0),apron)
  assert.equal(uv.getY(uv.count-1),1-apron)
  assert.equal(map.minFilter,T.LinearMipmapLinearFilter)
  assert.equal(map.mipmaps.length,u.orbitalRelief.mipmaps.length)
  assert.equal(u.previousAlbedo,map)
  assert.equal(u.orbitalBlend,1)
 }
 const first=pending.shift()
 assert(first.task.n>=96)
 view.update(at,ash,home)
 const node=group.children[first.task.tile],base=node.material.map
 first.finish()
 view.update(at,ash,home)
 assert.equal(node.material.map,base,'a late result for Home must not overwrite another world')
 const fresh=pending.find(p=>p.task.generation!==first.task.generation)
 assert(fresh)
 fresh.finish()
 view.update(at,ash,home)
 const current=group.children[fresh.task.tile].material
 assert.equal(current.userData.orbitalBlend,0)
 assert.notEqual(current.map,current.userData.previousAlbedo)
 view.update(at,moon,home)
 assert(!group.visible)
 const pos=group.position.clone(),orientation=group.quaternion.clone()
 view.remote(home)
 assert(group.visible)
 assert.deepEqual(group.position,pos)
 assert(group.quaternion.equals(orientation))
 assert.deepEqual(group.userData.fixedBasis,new T.Quaternion())
 let disposed=0
 const m=group.children.find(r=>r.visible).material
 for(const map of [m.map,m.userData.orbitalRelief])map.addEventListener('dispose',()=>disposed++)
 view.dispose()
 assert.equal(disposed,2)
 assert.equal(scene.children.length,0)
})

test('the Moon updates only edited bands while keeping its approach shelf and wrap aligned',()=>{
 const chart=lunarChart(256)
 const base=chart.update([]),n=lunarSegments
 const changes=[{x:0,z:0,radius:32,depth:18},{x:-164,z:164,radius:56,depth:36}]
 const revised=chart.update(changes)
 const centre=n/4+(n+1)*(n/4)
 assert(revised.heights[centre]<base.heights[centre]-17)
 const lower=4*256*63
 assert.notDeepEqual(revised.mipmaps[0].data.slice(lower,lower+1024),base.mipmaps[0].data.slice(lower,lower+1024))
 for(let j=0;j<=n/2;j++)assert.equal(revised.heights[j*(n+1)],revised.heights[j*(n+1)+n])
 assert.deepEqual(revised,lunarChart(256).update(changes))
})

test('a worker failure falls back to incremental tiles on the same visible planet',t=>{
 const previous=globalThis.Worker
 t.after(()=>{if(previous)globalThis.Worker=previous;else delete globalThis.Worker})
 globalThis.Worker=class {constructor(){throw Error('worker unavailable')}}
 let now=0
 t.mock.method(performance,'now',()=>now+=.01)
 const scene=new T.Scene(),view=orbitalSurface(scene),at=new T.Vector3(0,44000,0),d=terrain()
 const visible=()=>scene.userData.orbitalSurface.children.filter(m=>m.visible)
 view.update(at,d,d)
 assert(visible().every(m=>m.material.map.image.width===8))
 for(let frame=0;frame<12;frame++)view.update(at,d,d)
 assert(visible().some(m=>m.material.map.image.width===128))
 view.dispose()
})

test('dirty snapshots advance during sustained edits and a jump cancels heavy jobs',t=>{
 const previous=globalThis.Worker,pending=[]
 t.after(()=>{if(previous)globalThis.Worker=previous;else delete globalThis.Worker})
 globalThis.Worker=class {
  postMessage(m){
   if(m.home){
    this.land=new TerrainData(m.seed,m.home,m.geology)
    this.land.edits=m.edits
    return
   }
   const data=this.land
   pending.push({task:m,worker:this,finish:()=>this.onmessage({data:{...m,...patch(data,m.tile,m.n)}})})
  }
  terminate(){this.stopped=true}
 }
 let now=0
 t.mock.method(performance,'now',()=>now)
 const scene=new T.Scene(),view=orbitalSurface(scene),home=terrain()
 const group=scene.userData.orbitalSurface,at=new T.Vector3(0,6000,0)
 const advance=()=>{now+=300;view.update(at,home,home)}
 advance()
 const initial=pending.shift(),node=group.children[initial.task.tile],first=node.material.map
 view.invalidate(0,0,60)
 initial.finish();advance()
 assert.equal(node.material.map,first)
 const refreshed=pending.pop()
 assert.equal(refreshed.task.tile,initial.task.tile)
 view.invalidate(0,0,60)
 refreshed.finish();advance()
 assert.notEqual(node.material.map,first)
 advance()
 // No neighbour has finished. At the end of the blend the edge must
 // still lie exactly along the six-segment arrival mesh.
 const pos=node.geometry.getAttribute('position')
 const end=(Math.sqrt(pos.count)-1)/previewMesh
 const a=new T.Vector3().fromBufferAttribute(pos,0),b=new T.Vector3().fromBufferAttribute(pos,end)
 const middle=new T.Vector3().fromBufferAttribute(pos,end/2)
 assert(a.lerp(b,.5).distanceTo(middle)<.005)
 for(let i=0;i<64&&!pending.some(p=>p.task.n>=192);i++){
  for(const p of pending.splice(0))p.finish()
  advance()
 }
 const heavy=pending.find(p=>p.task.n>=192)
 assert(heavy)
 view.update(at,terrain(-1),home)
 assert(heavy.worker.stopped)
 const replacement=orbitalSurface(scene)
 view.dispose()
 assert.notEqual(scene.userData.orbitalSurface,group)
 replacement.dispose()
 assert.equal(scene.children.length,0)
})

test('pausing the crossing never accumulates rotation and both approach frames align',()=>{
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),earth=new T.Group()
 scene.userData.orbitalSurface=earth
 earth.userData.fixedBasis=new T.Quaternion().setFromEuler(new T.Euler(.16,0,-.03))
 const view=lunarView(scene,camera),moon=scene.children[0]
 const at={x:620,y:BELT+CROSSING,z:350},route={leg:'cross',meters:CROSSING,paused:true,to:0}
 const frame={planet:0,at,route,dt:.05,reduced:true}
 camera.position.copy(at)
 view.draw(frame)
 const pose=earth.position.clone(),orientation=earth.quaternion.clone()
 view.draw(frame)
 assert(earth.position.equals(pose))
 assert(earth.quaternion.equals(orientation))
 camera.lookAt(moon.position)
 const far=camera.quaternion.clone().invert().multiply(moon.quaternion)
 at.y=BELT;route.meters=0;camera.position.copy(at)
 view.draw(frame)
 assert(earth.position.distanceTo(new T.Vector3(at.x,-radii[0],at.z))<1e-7)
 assert(earth.quaternion.equals(earth.userData.fixedBasis))
 camera.position.set(0,APPROACH,0)
 camera.quaternion.setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI/2)
 view.draw({...frame,planet:7,at:{x:0,y:APPROACH,z:0},route:null})
 const near=camera.quaternion.clone().invert().multiply(moon.quaternion)
 assert(far.angleTo(near)<1e-6)
 assert(earth.visible)
 const normal=new T.Vector3(0,1,0).applyQuaternion(earth.quaternion)
 assert(normal.dot(camera.position.clone().sub(earth.position).normalize())>.999)
 view.dispose()
})
