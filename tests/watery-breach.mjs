import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
registerHooks({
 resolve(s,ctx,next){
   if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.(ts|js)$/.test(s))s+='.ts'
   return next(s,ctx)
 },
 load(url,ctx,next){
   if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
   return next(url,ctx)
 }
})

const {TerrainData}=await import('../src/terrain-data.ts')
const {basin,regional,east,south}=await import('../src/flow.ts')
const terrain=new TerrainData(2841,new Float32Array(289*265))
const z0=Number(process.argv[2]||3648)
terrain.deform(0,z0,145,160)
const bed=(x,z)=>terrain.vertex(x/4,z/4)
const {homeSwell}=await import('../src/swell.ts')
const flow=basin(bed,undefined,homeSwell)
let capacity=0
for(let x=-160;x<=160;x+=4)for(let z=z0-160;z<=z0+160;z+=4)
 if(!regional(x,z))capacity+=16*Math.max(0,.6-bed(x,z))
flow.breach(0,z0,145,[])
let result
for(let n=1;n<=7000;n++){
 flow.step()
 if(n%50===0||flow.supplied*16>=capacity*.899){
 let v=0,centre=0
 for(let [k,d] of flow.wet){const x=east(k),z=south(k);assert(d>=-1e-7&&Number.isFinite(d));if(Math.abs(x)<=160&&Math.abs(z-z0)<=160&&!regional(x,z))v+=16*d;if(x===0&&z===z0)centre=d+bed(x,z)}
 if(n%500===0||n<=300&&n%50===0||v>=.9*capacity)console.log({time:n/10,capacity,retained:v/capacity,centre,balance:flow.supplied*16-v})
 if(v>=.9*capacity){result=n/10;break}
 }
}
if(!process.env.BASELINE&&z0===3648)assert(result>=20&&result<=30,String(result))
