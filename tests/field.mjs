import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
registerHooks({
 resolve(s,ctx,next){
   if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!s.endsWith('.ts'))s+='.ts'
   return next(s,ctx)
 },
 load(url,ctx,next){
   if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
   return next(url,ctx)
 }
})
const {TerrainData,track}=await import('../src/terrain-data.ts')
const {caverns,distantFlood}=await import('../src/caverns.ts')
const {habitat}=await import('../src/habitat.ts')
const {hullContact}=await import('../src/launch.ts')
const land=new TerrainData(2841,new Float32Array(289*265))
let samples=0,worst=-Infinity
for(const vertical of [true,false]){
 const half=vertical?7936:8704
 for(const axis of vertical?[-8704,-160,8704]:[-7936,148,7936]){
   for(let j=-half;j<=half;j+=4)for(const offset of [-4,0,4]){
     const x=vertical?axis+offset:j,z=vertical?j:axis+offset
     const d=land.height(x,z)-track(x,z).y
     samples++;worst=Math.max(d,worst)
   }
 }
}
console.log({samples,worst})
assert.ok(worst<-.8)
for(const [x,z] of [[14100,4260],[48316,32000]]){
 const original=land.height(x,z)
 for(let n=0;n<13;n++)land.deform(x,z,145,160)
 assert.ok(Math.abs(original-land.height(x,z)-2080)<.01)
 for(let n=0;n<2;n++)land.deform(x,z,145,160)
 assert.ok(Math.abs(original-land.height(x,z)-2112)<.01)
 console.log('excavated',x,z,original-land.height(x,z))
}
const scene=new T.Scene(),lake=()=>6
const caves=caverns(scene,()=>land,lake)
const list=[[0,-1,0,-10000],[0,-2,0,-10000],[1,-2,0,-10000],[4,-2,0,-10000]]
const away=structuredClone(list)
caves.restore(list)
for(let i=0;i<60;i++)caves.flow(.2)
distantFlood(away,land,12,lake)
assert.deepEqual(list,away)
assert.equal(caves.level(6,-7,2),6)
assert.equal(caves.level(18,-7,2),-10000)
assert.ok(caves.exit(new T.Vector3(6,-7,2)))
console.log('connected and sealed',list)
const base=habitat(scene),parts=[]
for(let i=0;i<5;i++)for(let k of [0,1,1,1,4,2])parts.push({x:i*24,y:6,z:0,k,r:Math.max(0,parts.length%6-1),hp:100,open:false})
base.restore(parts)
assert.ok(base.dry(0,7,0)&&base.dry(24,7,0))
base.damage(new T.Vector3(0,6,0),8)
assert.ok(!base.dry(0,7,0)&&base.dry(24,7,0))
console.log('independent rooms',parts.length)
for(const dx of [-300,0,300]){
 for(let z=80;z<=550;z++){
  const pos=new T.Vector3(42+dx,18031,-1780+z)
  if(z>=(dx?150:145))assert.equal(hullContact(pos,dx!==-300,1),false)
  if(z===429)assert.equal(hullContact(pos,dx!==-300,0),true)
 }
}
console.log('open lanes and closed doors')

// A 32 m cliff crosses eight rock layers in just one terrain quad.
// Bore above the quad centre and check the actual rendered triangles.
{
  const scene=new T.Scene()
  const cut=caverns(scene,()=>({height:x=>-140+8*x}),()=>-10000)
  const probe=()=>{
    const indices=new Uint32Array(32*32*6).fill(1)
    cut.cut(0,0,4,indices)
    assert.deepEqual([...indices.slice(0,6)],[0,0,0,0,0,0])
    assert.equal(indices[6],1)
    scene.updateMatrixWorld()
    const hit=y=>new T.Raycaster(new T.Vector3(-1,y,1.25),new T.Vector3(1,0,0)).intersectObjects(scene.children)[0]?.point.x
    assert.equal(hit(-118),4)
    assert.equal(hit(-122),2.25)
    assert.equal(hit(-114),3.25)
  }
  const rows=[[0,-30,0,-10000]]
  cut.receive(rows);probe()
  cut.restore(rows);probe()
  console.log('lateral opening, lip and roof match after reload')
}

{
  // A tunnel underneath a tile boundary must cut both 90 m skirts.
  const tunnel=caverns(new T.Scene(),()=>({height:()=>70}),()=>-10000)
  tunnel.restore([[-1,-2,0,-10000],[0,-2,0,-10000]])
  for(const [cx,edge] of [[-1,32],[0,127]]){
    const indices=new Uint32Array(6*(1024+128)).fill(1)
    tunnel.cut(cx,0,4,indices)
    assert(tunnel.detailed(cx,0))
    assert.equal(indices[6*(1024+edge)],0)
    assert.equal(indices[cx?31*6:0],1,'ceiling retained')
  }
  const {network}=await import('../src/cave-water.ts')
  const rows=[[0,0,0,.5],[1,0,0,-10000],[1,-1,0,-10000],[1,-2,0,-10000]]
  const graph=network(rows,{height:()=>20},[])
  for(let t=0;t<40;t++){
    const old=rows[0][3]
    graph.tick(()=>-10000,()=>0)
    assert(rows[0][3]<=old&&rows[0][3]>=old*.79)
    assert.equal(rows[1][3],-10000,'no alternating cap over the shaft')
    assert(Math.abs(rows[0][3]+8+rows[3][3]-.5)<1e-6,'volume conserved')
  }
  console.log('two-sided skirt cut and bounded ledge outflow passed')
}

{
  const {network}=await import('../src/cave-water.ts')
  const ledge=[[0,0,0,3.8],[1,0,0,.01]]
  const flood=network(ledge,{height:()=>20},[])
  for(let i=0;i<24;i++){
    const previous=ledge[0][3]
    flood.tick(()=>-10000,()=>0)
    assert(previous-ledge[0][3]<=.651,'a wet lip still limits the spill')
    assert(Math.abs(ledge[0][3]+ledge[1][3]-3.81)<1e-6)
  }
  assert.equal(ledge[0][3],ledge[1][3])
  const scene=new T.Scene(),water=caverns(scene,()=>({height:()=>20}),()=>-10000)
  const shaft=[[0,-1,0,.1],[0,0,0,-10000]]
  water.receive(shaft)
  const mesh=scene.children.find(c=>c.material.userData.surface===21)
  for(const top of [0,.1]){
    assert(mesh.visible)
    assert.equal(mesh.geometry.drawRange.count,6)
    assert(Math.abs(mesh.geometry.attributes.position.getY(0)-top)<1e-5)
    water.levels(shaft,[1,.1])
  }
  console.log('shallow connections and continuous water surface across layer changes')
}
