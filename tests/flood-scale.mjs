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
const cells=[]
for(let x=0;x<200;x++)for(let z=0;z<30;z++)for(let y=-10;y<0;y++)cells.push([x,y,z,-10000])
const data={height:(x,z)=>x<4?0:20},lake=()=>4,parts=[]
const {performance}=await import('node:perf_hooks')
const run=()=>distantFlood(cells,data,.2,lake,parts)
let now=performance.now()
run()
console.log('network init ms',Math.round(performance.now()-now))
let times=[]
for(let n=0;n<60;n++){
 now=performance.now();run();times.push(performance.now()-now)
}
times.sort((a,b)=>a-b)
console.log('60k cells ms',times[30],times[57],times[59],cells.filter(c=>c[3]>-10000).length)
