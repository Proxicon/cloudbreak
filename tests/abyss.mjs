import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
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
const {TerrainData,track}=await import('../src/terrain-data.ts')
const {caverns,distantFlood}=await import('../src/caverns.ts')

// A shaft drops two full blocks from a 400 m seabed. One arm crosses
// a lower tunnel with an intact 4 m slab. The return pipe stops inland.
const wet=()=>.6
const rock={height:(x,z)=>x<4&&z<4?-400:60,raw:()=>-400,protected:()=>false}
const valve={k:5,x:0,y:-2514,z:0,r:3,open:false,hp:100}
const parts=[valve],scene=new T.Scene(),active=caverns(scene,()=>rock,wet,()=>parts)
const plan=[]
for(let y=-101;y>=-628;y--)plan.push([0,y,0,-10000])
for(let x=1;x<=34;x++)plan.push([x,-628,0,-10000])
for(let y=-627;y<=2;y++)plan.push([34,y,0,-10000])
for(let z=-4;z<12;z++)plan.push([16,-626,z,-10000])
for(let z=1;z<12;z++)plan.push([17,-628,z,-10000])
active.restore(plan)
let other=structuredClone(plan).reverse()
const level=()=>active.level(70,-2510,34)
const advance=seconds=>{
  for(let j=0;j<seconds*5;j++)active.flow(.2)
  distantFlood(other,rock,seconds,wet,parts)
  const a=active.save(),b=[...other].reverse()
  assert.equal(a.length,b.length)
  for(let j=0;j<a.length;j++)assert.ok(Math.abs(a[j][3]-b[j][3])<.00001)
}
advance(360)
assert.equal(level(),-10000)
assert.ok(Math.abs(active.level(2,-2510,2)-.6)<1e-7)
assert.equal(active.exit(new T.Vector3(70,-2510,34)),null)
valve.open=true
advance(40)
const mid=active.save().filter(c=>c[3]>-10000).length
console.log('mid flood',mid,plan.length)
assert.ok(mid>528&&mid<plan.length-16)
active.restore(JSON.parse(JSON.stringify(active.save())))
other=JSON.parse(JSON.stringify(other))
advance(1400)
assert.ok(Math.abs(level()-.6)<1e-7)
assert.ok(Math.abs(active.level(138,.1,2)-.6)<1e-7)
assert.equal(active.level(138,4.1,2),-10000)
assert.equal(active.level(66,-2502,2),-10000)
assert.ok(active.solid(66,-2506,2))
assert.equal(active.floor(66,2,-2502),-2504)
assert.equal(active.roof(66,-2510,2),-2508)
assert.ok(active.exit(new T.Vector3(70,-2510,34)))
assert.equal(active.carve(new T.Vector3(2,-2513,2),new T.Vector3(0,-1,0),false).size,0)
assert.ok(active.carve(new T.Vector3(66,-2506,2),new T.Vector3(0,1,0),false).size)
active.flow(90)
assert.ok(Math.abs(active.level(66,-2502,2)-.6)<1e-7)
const after=active.save()
console.log('30 min on and off planet matched, wet crossing after drilling',after.filter(c=>c[3]>-10000).length)
assert.ok(after.every(c=>c[1]>=-628))
valve.open=false
active.flow(12)
assert.equal(active.exit(new T.Vector3(70,-2510,34)),null)
console.log('repaired valve blocked pickup, maximum depth 2512 m, slab and shaft passed')
