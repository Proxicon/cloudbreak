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
const flush=()=>{
 let n=0
 // Cave minerals now use per-vertex colours on a white material. Identify
 // the shell by its surface kind so this actually drives streaming.
 const shells=scene.children.filter(m=>m.material?.userData.surface===20)
 assert.ok(shells.length>0)
 while(shells.some(m=>!m.geometry.hasAttribute('position'))&&n++<250)cave.stream(400,60)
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
const vertices=()=>scene.children.reduce((n,m)=>n+(m.geometry?.attributes.position?.count??0),0)
console.log('restore pending shells',flush(),'vertices',vertices())
assert.ok(vertices()>100000)
cave.restore(checkpoint.slice(0,-10))
measure('single drill + flow',i=>{
  assert.ok(cave.carve(new T.Vector3(798,-38+i*8,118),new T.Vector3(0,1,0),false).size)
  cave.flow(.2)
},5)
flush();assert.ok(vertices()>100000)
assert.equal(cave.save().length,60000)
cave.flow(30)
assert.equal(cave.save().filter(c=>c[3]>-10000).length,60000)
console.log('wet cells',cave.save().length,'vertices',vertices())
