import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {specimens} from '../src/specimens.js'
import {fronts} from '../src/fronts.js'
registerHooks({
 resolve(s,ctx,next){
   if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
   return next(s,ctx)
 },
 load(url,ctx,next){
   if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
   return next(url,ctx)
 }
})
const {disturbance,fieldRockY,livingField,specimen}=await import('../src/field.ts')
const {rockLift}=await import('../src/rock-contact.ts')
const {squall,weatherAudio}=await import('../src/squall.ts')
const {TerrainData,habitatAt,key,hash}=await import('../src/terrain-data.ts')
const {grassDetail,grassSlotSize}=await import('../src/grass.ts')
const {radii}=await import('../src/globe.ts')
const {climate}=await import('../src/climate.ts')

test('Ember dust lifts from terrain and follows the same front across cameras and a late join',()=>{
 const scene=new T.Scene(),sample=climate(scene),join=climate(new T.Scene())
 const front=(model,x,z,t,wind=1)=>model(-2001,1,12,0,wind,t,x,z,radii[1],false,t)
 const first=front(sample,0,0,120).devils.find(d=>d.key==='-2001/0/0/0')
 assert.ok(first?.strength>.9)
 const {x,z,key}=first
 const late=front(join,x+400,z+460,120)
 assert.equal(late.dust,0)
 assert.deepEqual(late.devils.find(d=>d.key===key),first)
 const wrap=front(sample,x+222000,z,120).devils.find(d=>d.key===key)
 assert.ok(Math.abs(wrap.x-x-222000)<1e-6)
 assert.equal(wrap.z,z)
 let ground=20,inside=false
 const field=squall(scene,()=>ground,()=>inside)
 const eye=new T.Vector3(x+400,124,z+460)
 const draw=air=>field.draw(eye,.05,air,false)
 const count=name=>scene.getObjectByName(name)?.count??0
 const pose=name=>{
  const mesh=scene.getObjectByName(name)
  return mesh.instanceMatrix.array.slice(0,mesh.count*16)
 }
 draw(late)
 assert.ok(count('Dust devils')>0)
 assert.equal(count('Ember grit'),0)
 eye.set(x+30,27,z+50)
 const at=t=>draw(front(sample,eye.x,eye.z,t))
 at(120)
 const column=pose('Dust devils'),grit=pose('Ember grit')
 assert.equal(count('Flurries'),0)
 assert.ok(grit.length>0&&column.every(Number.isFinite)&&grit.every(Number.isFinite))
 for(let i=0;i<=100;i++)at(115+i/20)
 assert.deepEqual(pose('Dust devils'),column)
 assert.deepEqual(pose('Ember grit'),grit)
 // The same strand must curve toward the horizon with the terrain. Use
 // a distant camera so the first strand is not hidden by the close fade.
 eye.set(x+720,42,z)
 at(120)
 const flat=pose('Dust devils')
 eye.y=300;at(120)
 const projected=pose('Dust devils')
 const arc=Math.hypot(flat[12]-eye.x,flat[14]-eye.z)/radii[1]
 assert.ok(Math.abs((radii[1]+flat[13])*Math.cos(arc)-radii[1]-projected[13])<.001)
 eye.set(x+30,27,z+50)
 ground+=2
 at(120)
 assert.ok(Math.abs(pose('Dust devils')[13]-column[13]-2)<1e-4)
 const clear=()=>{for(const name of ['Ember grit','Dust devils','Blowing dust'])assert.equal(count(name),0)}
 ground=NaN;at(120);clear()
 ground=22;inside=true;at(120);clear()
 inside=false;draw(front(sample,x,z,120,0));clear()
 at(120);assert.ok(count('Dust devils')>0)
 draw({...scene.userData.atmosphere,planet:4,dust:1});clear()
 assert.ok(count('Flurries')>0)
 field.dispose()
 assert.equal(scene.children.length,0)
})

test('an excluded patch under one flank cannot supply grit to a passing vortex',()=>{
 const scene=new T.Scene(),eye=new T.Vector3(0,4,0)
 const field=squall(scene,()=>20,()=>false,false,x=>x>3?NaN:0)
 const air={planet:1,time:93,seed:-2001,wind:1,flow:{x:1,z:0,gust:1},daylight:1,dust:.3,snow:0,rain:0,
  devils:[{x:0,z:0,height:55,radius:6,phase:1,strength:1}],strike:null}
 field.draw(eye,.016,air,false)
 const mesh=scene.getObjectByName('Ember grit')
 assert.ok(mesh.count>0)
 for(let j=0;j<mesh.count;j++)assert.ok(mesh.instanceMatrix.array[16*j+12]<=3)
 field.dispose()
})

test('wind carries ground grit downwind through a rising and settling arc',()=>{
 const scene=new T.Scene(),eye=new T.Vector3(0,1,0)
 const field=squall(scene,()=>0,()=>false)
 const capture=time=>{
  field.draw(eye,.02,{planet:1,time,seed:-2001,wind:1,flow:{x:1,z:0,gust:.9},daylight:1,
   dust:1,snow:0,rain:0,devils:[],strike:null},false)
  const m=scene.getObjectByName('Ember grit'),points=new Map()
  for(let i=0;i<m.count;i++){
   const [x,y,z]=m.instanceMatrix.array.slice(16*i+12,16*i+15)
   points.set(z,{x,y})
  }
  return points
 }
 const a=capture(15),b=capture(15.04)
 let up=0,down=0
 for(const [z,p] of a){
  const q=b.get(z)
  if(!q||q.x<p.x)continue
  assert.ok(q.x>p.x&&q.y>0)
  if(q.y>p.y)up++
  if(q.y<p.y)down++
 }
 assert.ok(up>10&&down>10)
 field.dispose()
})

test('all baked varieties are finite, coloured, indexed geometry',()=>{
 for(const name of Object.keys(specimens)){
  const shape=specimen(name)
  assert.ok(shape.index.count%3===0&&shape.index.count>3,name)
  for(const a of Object.values(shape.attributes))assert.ok(a.array.every(Number.isFinite),name)
  assert.ok(shape.index.array.every(i=>i<shape.getAttribute('position').count),name)
  shape.dispose()
 }
})

test('contact, low pack and six-nozzle wash recover independently and never bridge a teleport',()=>{
 const wake=disturbance(),d=new T.Vector2()
 const person=x=>({x,y:0,z:0,id:'walker'})
 wake.step(.05,[person(0)])
 wake.step(.05,[person(1)])
 assert.ok(wake.at(.5,.5,d).length()>0)
 wake.jet('pack',20,0,.9,true)
 wake.jet(1,50,0,.8)
 wake.step(.05,[person(230)])
 wake.jet(1,68,0,.8)
 assert.ok(wake.at(59,1,d).y>0&&wake.at(59,-1,d).y<0)
 assert.equal(wake.at(150,0,d).length(),0)
 wake.step(1,[])
 assert.equal(wake.at(.5,.5,d).length(),0)
 assert.ok(wake.at(20,1,d).length()>0)
 wake.step(4,[])
 assert.equal(wake.at(20,1,d).length(),0)
 assert.ok(wake.at(59,1,d).length()>0)
 wake.step(9,[])
 assert.equal(wake.at(59,1,d).length(),0)
 wake.reset()
})

const {profiles}=await import('../src/driving.ts')
const ground={height:()=>0}
const truck={id:'six',kind:'Pangolin',x:0,y:0,z:.5,yaw:0,contacts:63}
const at=(wake,x,z)=>wake.at(x,z,new T.Vector2())

test('tyres part the grass outwards, the chassis bends it less and the trail eases back',()=>{
 const w=disturbance()
 w.roll(truck,ground)
 const left=at(w,-1.5,.5),right=at(w,1.5,.5),middle=at(w,.5,.5)
 assert.ok(left.x< -2&&right.x>2)
 assert.ok(middle.x>0&&middle.x<right.x)
 assert.equal(at(w,3.5,.5).length(),0)
 w.step(1.3,[])
 const half=at(w,1.5,.5).x
 assert.ok(half>right.x*.45&&half<right.x*.55)
 w.step(.8,[])
 const tail=at(w,1.5,.5).x
 assert.ok(tail>0&&tail<half)
 w.step(.7,[])
 assert.equal(at(w,1.5,.5).length(),0)
 assert.equal(at(w,.5,.5).length(),0)
})

test('only the contacting tyre sweeps through a fast pass, in either direction',()=>{
 for(const [kind,p] of Object.entries(profiles))for(const sign of [-1,1]){
  const w=disturbance(),v={...truck,kind,x:.5-p.axles[0],z:p.track-1.5,yaw:Math.PI/2,contacts:1<<p.axles.length}
  w.roll(v,ground)
  w.step(.1,[])
  w.roll({...v,x:v.x+sign*5},ground)
  assert.ok(at(w,.5+sign*3,-1.5).y< -2,kind)
  assert.equal(at(w,.5+sign*3,1.5).length(),0,kind)
 }
})

test('tracks do not join separate vehicles, jumps, off-ground surfaces or world changes',()=>{
 const w=disturbance()
 function pass(z,options={}){
  w.step(.04,[])
  w.roll({...truck,z,contacts:2,...options},ground)
 }
 pass(.5)
 pass(6.5,{id:'other'})
 assert.equal(at(w,-1.5,3.5).length(),0)
 pass(2.5,{contacts:0})
 pass(8.5)
 assert.equal(at(w,-1.5,4.5).length(),0)
 pass(14.5,{y:5})
 pass(20.5,{y:-5})
 assert.equal(at(w,-1.5,14.5).length(),0)
 assert.equal(at(w,-1.5,20.5).length(),0)
 pass(26.5)
 pass(126.5)
 assert.equal(at(w,-1.5,66.5).length(),0)
 assert.ok(at(w,-1.5,126.5).x<0)
 w.reset()
 pass(132.5)
 assert.equal(at(w,-1.5,126.5).length(),0)
 assert.equal(at(w,-1.5,129.5).length(),0)
 w.step(.2,[])
 pass(138.5)
 assert.equal(at(w,-1.5,135.5).length(),0)
})

test('soil and style meet at both longitude edges and poles on all planets',()=>{
 radii.forEach((r,id)=>{
  const seed=id?-4000-id:2841
  function same(x,z,a,b){
   const p=habitatAt(x,z,seed,94),q=habitatAt(a,b,seed,94)
   for(const k of ['belt','stand','patch','wet','shade'])assert.ok(Math.abs(p[k]-q[k])<1e-8,k)
   assert.equal(p.style,q.style)
  }
  same(-Math.PI*r,763,Math.PI*r,763)
  for(const z of [-Math.PI*r/2,Math.PI*r/2])same(0,z,.76*r,z)
 })
})

test('grass detail follows elapsed time, reverses, pauses and sheds load immediately',()=>{
 for(const fps of [20,30,60]){
  const lod=grassDetail()
  lod.step(0,false,false,false)
  for(let n=0;n<fps*.3;n++)lod.step(1/fps,false,true,false)
  const midway=lod.near
  assert.ok(Math.abs(midway-(32-9*.3/.55))<1e-6)
  assert.ok(Math.abs(lod.mid-(82-17*.3/.55))<1e-6)
  lod.step(0,false,true,false)
  assert.equal(lod.near,midway)
  lod.step(1/fps,false,false,false)
  assert.ok(lod.near>midway&&lod.near<32)
  lod.step(1/fps,false,true,true)
  assert.deepEqual([lod.near,lod.mid],[23,65])
  for(let n=0;n<fps;n++)lod.step(1/fps,false,false,false)
  assert.deepEqual([lod.near,lod.mid],[32,82])
  lod.step(.01,true,true,false)
  assert.deepEqual([lod.near,lod.mid],[16,53])
  lod.reset()
  lod.step(0,false,true,false)
  assert.equal(lod.near,23)
 }
})

test('every blended swath ends on the exact triangles, colours and normals of the next mesh',()=>{
 const scene=new T.Scene(),data=new TerrainData(2841,new Float32Array(289*265))
 const field=livingField(scene,()=>-10000,()=>false)
 const eye=new T.Vector3(),still={x:0,z:0,gust:0},cleared=new Set()
 const draw=()=>field.draw(data,cleared,eye,1/60,still,false,false,[])
 const mesh=name=>scene.getObjectByName('Habitat · '+name)
 for(const [x,z] of [[675,-775],[860,-1550],[400,-300],[768,-781]]){
  eye.set(x,data.height(x,z)+2,z)
  for(let n=0;n<5;n++)draw()
 }
 for(const kind of ['meadow','painterly','lawn','stubble']){
  const g=mesh(kind).geometry,next=mesh(kind==='stubble'?'fringe':'stubble').geometry
  assert.ok(g.attributes.position.count<=grassSlotSize)
  const to=g.attributes.grassPosition
  let index=0
  for(let i=0;i<g.index.count;i+=3){
   const ids=[0,1,2].map(offset=>g.index.getX(i+offset))
   const [a,b,c]=ids.map(j=>new T.Vector3().fromBufferAttribute(to,j))
   if(a.equals(b)||a.equals(c)||b.equals(c))continue
   for(const j of ids){
    const k=next.index.getX(index++)
    for(const [src,dst] of [['grassPosition','position'],['grassNormal','normal'],['grassColor','color']]){
     assert.deepEqual(new T.Vector3().fromBufferAttribute(g.attributes[src],j),
       new T.Vector3().fromBufferAttribute(next.attributes[dst],k))
    }
   }
  }
  assert.equal(index,next.index.count)
 }
 // Follow one planted tuft through both changes. Pool indices can move on any frame.
 const x=675.1361083984375,z=-775.3858032226562,j=hash(x,z,41)
 function sample(distance){
  eye.set(x,data.height(x,z)+10,z+distance)
  for(let n=0;n<6;n++)draw()
  const found=[]
  for(const kind of ['meadow','stubble','fringe']){
   const o=mesh(kind),a=o.instanceMatrix.array
   for(let i=0;i<o.count;i++){
    if(a[i*16+12]===x&&a[i*16+14]===z)
     found.push([kind,o.geometry.attributes.grassBlend?.getX(i),Math.hypot(a[i*16],a[i*16+2])])
   }
  }
  assert.equal(found.length,1)
  return found[0]
 }
 for(const [cut,width,from,to] of [[32+j*12,6,'meadow','stubble'],[82+j*18,9,'stubble','fringe']]){
  const first=sample(cut-width-.01),half=sample(cut-width/2),end=sample(cut-.001),after=sample(cut+.001)
  assert.equal(first[1],0)
  assert.equal(half[0],from)
  assert.ok(Math.abs(half[1]-.5)<.001)
  assert.ok(end[1]>.999)
  assert.equal(after[0],to)
  assert.ok(Math.abs(after[2]-end[2])<.0001)
  assert.deepEqual(sample(cut-width/2),half)
  assert.deepEqual(sample(cut-width-.01),first)
 }
 field.dispose()
})

test('tile order, edits, clearings, high flight and a return to the same site',()=>{
 const scene=new T.Scene(),data=new TerrainData(2841,new Float32Array(289*265))
 const grass=livingField(scene,()=>-10000,()=>false)
 const cleared=new Set(),eye=new T.Vector3(768,0,-781)
 eye.y=data.height(eye.x,eye.z)+1.8
 function grow(){
   for(let i=0;i<31;i++)grass.draw(data,cleared,eye,.02,{x:0,z:0,gust:0},false,false,[])
 }
 function roots(){
  const a=[],m=new T.Matrix4()
  for(const o of scene.children)if(o.isInstancedMesh)for(let j=0;j<o.count;j++){
   o.getMatrixAt(j,m)
   const [x,y,z]=m.elements.slice(12,15)
   if(o.name.includes('meadow')||o.name.includes('stubble'))assert.ok(Math.abs(y-data.height(x,z))<.003)
   a.push([x,y,z,o.name])
  }
  return a.sort((a,b)=>a[0]-b[0]||a[2]-b[2])
 }
 grow()
 const before=roots()
 assert.ok(before.length>200&&scene.userData.fieldStats.blades>5000)
 // Check the production actor adapter as well as the raw footprint function.
 const actor={id:'walker',x:eye.x,y:eye.y,z:eye.z,jet:true}
 function leaning(dt,people){
  grass.draw(data,cleared,eye,dt,{x:0,z:0,gust:0},false,false,people)
  let d=0
  for(const o of scene.children)if(o.name.startsWith('Habitat'))for(let i=0;i<o.count;i++){
   const a=o.instanceMatrix.array,j=16*i
   if(Math.hypot(a[j+4],a[j+6])>.01)d=Math.max(d,Math.hypot(a[j+12]-eye.x,a[j+14]-eye.z))
  }
  return d
 }
 const pack=leaning(.02,[actor])
 assert.ok(pack>0&&pack<4.4)
 assert.equal(leaning(4.1,[]),0)
 grass.wash.push({...actor,id:1,power:.96})
 assert.ok(leaning(.02,[])>7)
 assert.ok(leaning(5,[])>0)
 assert.equal(leaning(8.1,[]),0)
 eye.y+=700;grow()
 assert.equal(roots().length,0)
 eye.y-=700;grow()
 assert.deepEqual(roots(),before)
 const [u,,v]=before[25],cell=(x,z)=>key(Math.floor(x/4),Math.floor(z/4))
 cleared.add(cell(u,v))
 const touched=data.deform(768,-781,12,22)
 assert.ok(touched.size>=2)
 grass.invalidate(touched);grow()
 assert.ok(roots().every(([x,,z])=>!cleared.has(cell(x,z))&&Math.hypot(x-768,z+781)>9))
 grass.dispose();assert.equal(scene.children.length,0)
})

test('all six rock models stay planted on a plane as they shrink',()=>{
 // Exercise each baked model directly. A planet visit can legitimately
 // contain no instances of a particular formation, especially tsingy.
 const data=new TerrainData(-103,new Float32Array())
 for(const kind of ['stone','concretion','moss','hoodoo','tsingy','basalt']){
  const g=specimen(kind),positions=g.getAttribute('position')
  for(const slope of [0,.25]){
   data.vertex=(i,j)=>40+4*i*slope
   const root={x:-.6,z:3.99,y:40-.6*slope,dx:slope,dz:0,size:1.7,yaw:.73,kind}
   const samples=new Map()
   for(const fade of [1,.68,.2,.03,.2,.68,1]){
    const scale=root.size*fade,y=fieldRockY(root,g,scale,data)
    if(samples.has(scale))assert.equal(y,samples.get(scale))
    samples.set(scale,y)
    let bottom=Infinity
    for(let i=0;i<positions.count;i++){
     const x=positions.getX(i),z=positions.getZ(i)
     if(kind==='stone'||kind==='moss'||kind==='concretion')assert.ok(x*x+z*z<=2)
     const horizontal=scale*(Math.cos(root.yaw)*x+Math.sin(root.yaw)*z)
     bottom=Math.min(bottom,y+positions.getY(i)*scale-root.y-slope*horizontal)
    }
    assert.ok(bottom<0,kind+' floated at '+fade)
    if(['stone','concretion','moss'].includes(kind))assert.ok(Math.abs(bottom+.28*scale)<1e-9)
    else assert.equal(y,root.y+.28*scale)
   }
  }
  g.dispose()
 }
})

test('a shrinking rock releases a ridge and never takes support from a hole',()=>{
 const g=specimen('stone'),data=new TerrainData(-101,new Float32Array())
 for(const steepness of [.004,.65]){
  data.vertex=(i,j)=>20-Math.abs(i+j-1)*4*steepness
  const pt=(i,j)=>new T.Vector3(4*i,data.vertex(i,j),4*j)
  const ground=[[pt(0,0),pt(0,1),pt(1,0)],[pt(1,0),pt(0,1),pt(1,1)]]
  const x=1.7,z=1.7,y=data.height(x,z)
  const root={x,y,z,dx:steepness,dz:steepness,size:1,yaw:.32,kind:'stone'}
  for(const cut of [false,true]){
   const stone={...root},faces=cut?[ground[0]]:ground
   const skin=cut?()=>faces:undefined
   for(const s of [1,.75,.31,.2,.07,.31,1]){
    const target=rockLift(g,x,z,stone.yaw,s,faces,.28*s)
    const placed=fieldRockY(stone,g,s,data,skin)
    const tolerance=cut||steepness>.01?1e-9:.04*s
    assert.ok(Math.abs(placed-target)<=tolerance)
    assert.equal(placed,fieldRockY({...root},g,s,data,skin))
   }
  }
  assert.ok(Number.isNaN(fieldRockY({...root},g,1,data,()=>[])))
 }
 g.dispose()
})

test('barren planets have no rooted plants and reefs stay on the ocean shelf',()=>{
 for(const id of [1,2,4,6]){
  const scene=new T.Scene(),data=new TerrainData(-100-id,new Float32Array())
  const sea=id===6
  data.vertex=()=>sea?-12:40
  const field=livingField(scene,()=>sea?.6:-10000,()=>false)
  const eye=new T.Vector3(510,sea?-9:42,-510)
  for(let i=0;i<20;i++)field.draw(data,new Set(),eye,.05,{x:1,z:0,gust:0},true,true,[])
  const {blades,rocks,flowers}=scene.userData.fieldStats
  assert.equal(blades,0)
  if(sea)assert.ok(flowers>0)
  else assert.ok(rocks>0&&flowers===0)
  field.dispose()
 }
})

test('rain stops above clouds and under cover, thunder follows a single physical event',()=>{
 const scene=new T.Scene(),eye=new T.Vector3(660,4,-780)
 let inside=false
 const field=squall(scene,()=>0,()=>inside)
 const air=t=>({...fronts(2841,radii[0],660,-780,t),time:t,flash:0})
 field.draw(eye,.05,air(150),false)
 const drops=scene.getObjectByName('Rain')
 assert.ok(drops.visible&&drops.count>50)
 inside=true;field.draw(eye,.05,air(150.05),false)
 assert.equal(drops.count,0)
 inside=false;eye.y=600;field.draw(eye,.05,air(150.1),false)
 assert.equal(drops.count,0)
 eye.y=4
 const events=[],beds=[]
 const cue=weatherAudio({play:k=>events.push(k),bed:k=>beds.push(k)})
 for(let i=0;i<300;i++)cue(air(8+i*.05),eye,false)
 assert.deepEqual(events,['thunder','farpeal'])
 cue({...air(149),base:510,snow:.74,rain:0},eye,false)
 cue({...air(149),base:510,dust:.74,rain:0},eye,false)
 cue({...air(149),base:510,rain:.17},eye,false)
 for(const key of ['finedrops','snowdrift','gritwind'])assert.ok(beds.includes(key))
 beds.length=0
 eye.y=850
 cue({...air(150),base:490},eye,false)
 assert.equal(beds.length,0)
 eye.y=310
 cue(air(150),eye,false)
 assert.ok(beds.includes('rain'))
 field.dispose()
 assert.equal(scene.children.length,0)
})
