import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
registerHooks({
 resolve(s,ctx,next){
   if(s==='three')return next(s,{...ctx,parentURL:import.meta.url})
   if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
   return next(s,ctx)
 },
 load(url,ctx,next){
   if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
   return next(url,ctx)
 }
})
const root=process.argv[2]||'../src'
const {caverns}=await import(root+'/caverns.ts')

const cells=[],scene=new T.Scene()
for(let x=0;x<200;x++)for(let z=0;z<30;z++)for(let y=-10;y<0;y++)cells.push([x,y,z,3])
const land={height:(x,z)=>x<4?0:20,raw:()=>20,protected:()=>false}
let head=3
const cave=caverns(scene,()=>land,()=>head)
function measure(label,fn,n=1){
  const ms=[]
  for(let i=0;i<n;i++){
    const start=performance.now()
    fn(i)
    ms.push(performance.now()-start)
  }
  ms.sort((a,b)=>a-b)
  console.log(label,JSON.stringify({n,median:ms[n>>1],p95:ms[Math.floor(.95*n)],max:ms[n-1]}))
}
measure('restore saturated',()=>cave.restore(cells))
measure('first tick',()=>cave.flow(.2))
measure('pressure changes',i=>{head=4+i%2;cave.flow(.2)},20)
assert.ok(cave.save().every(c=>c[3]===head))
measure('settled',()=>cave.flow(.2),60)
measure('queue section rebuild',()=>cave.mesh(),5)
// Cave minerals now use per-vertex colours on a white material.
const shells=()=>scene.children.filter(m=>m.material?.userData.surface===20)
const flush=()=>{
 let n=0
 const pending=shells()
 assert.ok(pending.length>0)
 while(pending.some(m=>!m.geometry.hasAttribute('position'))&&n++<250)cave.stream(400,60)
 assert.ok(n<250)
 return n
}
measure('stream all pending shells',flush)
head=-10000
measure('surface recedes',()=>cave.flow(.2),3)
assert.ok(cave.save().every(c=>c[3]===0))
const checkpoint=JSON.parse(JSON.stringify(cave.save()))
assert.equal(checkpoint.length,60000)
cave.restore(checkpoint)
assert.equal(cave.level(798,-38,118),0)
// Count the actual rock shell independently of water tessellation. Each
// cuboid face has two triangles per cell. The slope rising from x=0 to
// x=4 also restores one strip of terrain across the 30 mouth columns.
const vertices=()=>shells().reduce((n,m)=>n+m.geometry.attributes.position.count,0)
const expectedVertices=6*(2*(200*30+200*10+30*10)+30)
console.log('restore pending shells',flush(),'vertices',vertices())
assert.equal(vertices(),expectedVertices)
cave.restore(checkpoint.slice(0,-10))
// No stream call follows this restore. The first pressure tick completes
// the pending connection graph. Keep the original combined measurement
// and report the cold stroke separately from subsequent excavation.
const strokes=[]
measure('single drill + flow',i=>{
  // The eight samples must fill exactly two 4 m rows per stroke. Starting
  // at a cell centre would extend the last stroke into the intact ceiling.
  const start=performance.now()
  assert.ok(cave.carve(new T.Vector3(798,-40+i*8,118),new T.Vector3(0,1,0),false).size)
  const cut=performance.now()
  cave.flow(.2)
  const end=performance.now()
  strokes.push({afterRestore:i===0,carveMs:cut-start,flowMs:end-cut,totalMs:end-start})
},5)
console.log('solo drill phases',JSON.stringify(strokes))
flush();assert.equal(vertices(),expectedVertices)
assert.equal(cave.save().length,60000)
cave.flow(30)
assert.equal(cave.save().filter(c=>c[3]>-10000).length,60000)
console.log('wet cells',cave.save().length,'vertices',vertices())
