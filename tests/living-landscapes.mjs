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
const {disturbance,livingField,specimen}=await import('../src/field.ts')
const {squall,weatherAudio}=await import('../src/squall.ts')
const {TerrainData,habitatAt,key}=await import('../src/terrain-data.ts')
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
