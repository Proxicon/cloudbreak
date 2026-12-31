import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import {BufferAttribute,BufferGeometry,DoubleSide,Mesh,MeshBasicMaterial,Raycaster,Vector3} from 'three'
registerHooks({
 resolve(name,ctx,next){
  if(ctx.parentURL?.endsWith('.ts')&&name.startsWith('.')&&!/\.[jt]s$/.test(name))name+='.ts'
  return next(name,ctx)
 },
 load(url,ctx,next){
  if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
  return next(url,ctx)
 }
})
const {createImpactStore}=await import('../src/fire-impacts.ts')
const {TerrainData,terrainMesh,key}=await import('../src/terrain-data.ts')
const {fieldTiles}=await import('../src/field-tile.ts')

function setup(){
 const data=new TerrainData(2841,new Float32Array(289*265)),cleared=new Set()
 const env={water:-1000,ice:-Infinity,rock:-Infinity,opened:false,wind:1}
 const site={terrain:()=>data,cleared:()=>cleared,water:()=>env.water,rock:()=>env.rock,
  ice:()=>env.ice,opened:()=>env.opened,wind:()=>env.wind}
 const fires=createImpactStore(site)
 function strike(x=1050,z=620,radius=0){
  const y=data.height(x,z),impact=fires.prepare({x,y,z},radius)
  if(radius)data.deform(x,z,radius,28,undefined,impact?.changed)
  impact?.finish()
 }
 return {env,fires,data,cleared,strike,tile:fieldTiles(site.water,site.opened)}
}

test('one dry impact per cluster, stable ignition and fading scorch, new hits after expiry',()=>{
 const {fires,strike,data,env}=setup()
 strike()
 const first={...fires.records[0]}
 assert(first.grass>0)
 assert.equal(first.end,3)
 assert.equal(first.fade,93)
 fires.step(2)
 env.wind=0
 strike()
 assert.deepEqual(fires.records,[{...first,end:5,fade:95}])
 fires.step(6)
 assert.equal(fires.records.length,1)
 const y=data.height(1050,620)
 fires.arc(1050,y,620)
 const burn=fires.records[0]
 assert.equal(fires.records.length,1)
 assert.notEqual(burn.id,first.id)
 assert(burn.arc&&burn.start===6&&burn.end===15&&burn.windX===0&&burn.windZ===0)
 fires.step(8);fires.arc(1050,y,620)
 assert.equal(burn.end,17)
 fires.step(106)
 assert.equal(fires.records.length,1)
 fires.step(107)
 assert.equal(fires.records.length,0)
})

test('crater patches use measured post-edit supports and surviving field roots only',()=>{
 const hit=setup(),control=setup()
 hit.strike(1050,620,43)
 control.data.deform(1050,620,43,28)
 assert.deepEqual(hit.data.edits,control.data.edits,'fire cannot change the crater')
 const [centre,...edges]=hit.fires.records
 assert.equal(centre.y,hit.data.height(1050,620))
 assert.equal(centre.grass,0)
 assert(edges.length>0&&edges.length<=3)
 for(const p of edges){
  const d=Math.hypot(p.x-centre.x,p.z-centre.z)
  assert(d>40&&d<51)
  const roots=hit.tile(Math.floor(p.x/8),Math.floor(p.z/8),hit.data,hit.cleared).stems
  assert(roots.some(r=>r.x===p.x&&r.z===p.z&&r.y===p.y&&r.size===p.grass&&r.dx===p.dx&&r.dz===p.dz))
 }
 const replay=setup()
 replay.strike(1050,620,43)
 assert.deepEqual(replay.fires.records,hit.fires.records)
 const bare=setup()
 for(let i=245;i<280;i++)for(let j=140;j<170;j++)bare.cleared.add(key(i,j))
 bare.strike(1050,620,43)
 assert.deepEqual(bare.fires.records,[centre])
})

test('no ignition in water, on protected ground or in voids. Ice and rock never sustain fire',()=>{
 const {strike,fires,env,data}=setup()
 const y=data.height(1050,620)
 strike(0,50)
 env.opened=true;strike()
 env.opened=false;env.water=y+.1;strike()
 assert.equal(fires.records.length,0)
 env.ice=y+1
 fires.arc(1050,y+1,620)
 const ice=fires.records[0]
 assert.equal(ice.kind,'ice')
 assert.equal(ice.end,ice.start)
 fires.step(1)
 assert.equal(fires.records.length,0)
 env.ice=-Infinity;env.water=-1000;env.rock=y
 strike()
 const rock=fires.records[0]
 assert.equal(rock.kind,'rock')
 assert.equal(rock.end,rock.start)
 assert.equal(rock.fade-rock.start,90)
})

test('oblique hits follow both triangles and the normal of a steep edited crater wall',()=>{
 const {data,fires}=setup()
 data.deform(1050,620,43,84)
 const raw=terrainMesh(data,8,4,4),geometry=new BufferGeometry()
 geometry.setAttribute('position',new BufferAttribute(raw.positions,3))
 geometry.setIndex(new BufferAttribute(raw.indices,1))
 const mesh=new Mesh(geometry,new MeshBasicMaterial({side:DoubleSide}))
 let steepest=0,count=0
 for(let x=1050;x<1094;x+=1.35)for(let z=590;z<633;z+=1.73){
  const ray=new Raycaster(new Vector3(x,180,z),new Vector3(.04,-1,.03).normalize())
  const [{point,face}]=ray.intersectObject(mesh)
  fires.prepare(point,0).finish()
  const [p]=fires.records
  assert.equal(p.y,data.height(point.x,point.z))
  assert(Math.abs(p.y-point.y)<1e-5)
  assert(new Vector3(-p.dx,1,-p.dz).normalize().distanceTo(face.normal)<1e-5)
  steepest=Math.max(steepest,Math.hypot(p.dx,p.dz))
  count++
  fires.reset()
 }
 assert(count>800&&steepest>4)
 geometry.dispose();mesh.material.dispose()
})

test('rising water quenches once and clearing removes fuel without editing vegetation',()=>{
 const {fires,env,strike,cleared}=setup()
 strike()
 const b=fires.records[0]
 assert.equal(cleared.size,0)
 cleared.add(key(Math.floor(b.x/4),Math.floor(b.z/4)))
 fires.step(.2)
 assert.equal(b.grass,0)
 env.water=b.y+.01
 fires.step(.4);fires.step(.8)
 assert.equal(b.quenched,.4)
 assert.equal(b.end,.4)
 env.water=-1000
 fires.step(1.5)
 assert.equal(fires.records.length,0)
})

test('old saved lift-off burns keep their age, temporary state stays bounded and can be cleared',()=>{
 const {fires,strike}=setup()
 const old={x:1050,z:620,t:6}
 fires.legacy(old);fires.step(1);fires.legacy(old)
 assert.equal(fires.records.length,1)
 assert.equal(fires.records[0].end,3)
 assert(fires.records[0].flare)
 assert.equal(old.t,6)
 for(let i=0;i<120;i++)strike(1060+i*4,620)
 assert.equal(fires.records.length,96)
 fires.reset(20)
 assert.equal(fires.records.length,0)
 assert.equal(fires.now,20)
})

test('planet travel keeps current age, removes unsupported soot and never imports lift-off twice',()=>{
 const here=setup(),away=setup()
 here.strike()
 here.fires.legacy({x:1110,z:620,t:1})
 away.fires.resume(here.fires.records,1)
 assert.equal(away.fires.records.length,1)
 assert.equal(away.fires.records[0].end,3)
 away.strike(-1100,-420)
 assert.notEqual(away.fires.records[0].id,away.fires.records[1].id)
 here.fires.reset(5)
 here.fires.resume(away.fires.records,5)
 assert.equal(here.fires.records.length,2)
 here.data.deform(1050,620,20,30)
 for(let i=0;i<12;i++)here.fires.step(6+i*.2)
 assert.equal(here.fires.records.length,1)
 assert.equal(here.fires.records[0].x,-1100)
})
