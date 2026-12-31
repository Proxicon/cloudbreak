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

const {TerrainData,riverX}=await import('../src/terrain-data.ts')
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

// An overlapping cut can raise the lip again. A cached query must match
// a new flood fill on both sides of the bank.
const {plain,spillMap}=await import('../src/floodplain.ts')
let crest=25,reads=0
const shelf={vertex(i,j){reads++;return i===0?(j===0?crest:25):0}}
const cached=spillMap(shelf)
assert.equal(reads,0,'no terrain reads before the first request')
for(let t=0;t<900;t++){
 const before=reads
 cached.prepare()
 assert(reads-before<=256,'bounded work per preparation step')
}
const prepared=reads
assert(prepared>0&&prepared<=(plain.rows+1)*(plain.cols+1))
cached.prepare()
assert(!cached(-32,0,1))
assert.equal(reads,prepared,'a completed preparation is reused')
for(const [round,y] of [0,6,0,25].entries()){
 crest=y;reads=0
 cached.edit(0,0,8)
 assert.equal(reads,1,'only the edited lip was resampled')
 if(round===0){
  // Opening the gate after a completed warmup must restart preparation
  // even when no active wave has requested the new cells yet.
  for(let t=0;t<900;t++){
   const before=reads
   cached.prepare()
   assert(reads-before<=256,'bounded preparation after a change')
  }
  assert(reads>1,'preparation reached the newly accessible shelf')
 }
 const wet=cached(-32,0,1)
 assert.equal(wet,y===0)
 // Newly accessible terrain is first sampled when the gate opens.
 const after=reads
 assert.equal(cached(-32,0,1),wet)
 assert.equal(reads,after,'a repeated query reuses its settled reach')
 const fresh=spillMap(shelf)
 for(let z=0;z<=plain.rows;z++)for(let x=0;x<=plain.cols;x++){
  const a=plain.x+plain.step*x,b=plain.z+plain.step*z
  assert.equal(cached(a,b,1),fresh(a,b,1))
 }
}
console.log('Local terrain refresh matched the full floodplain through two openings and closures')

// Independent reference. Scan every cell and drain every bucket in FIFO
// order, regardless of which parts of the plain have actually been queried.
const width=plain.cols+1,count=width*(plain.rows+1)
const eastAt=k=>plain.x+(k%width)*plain.step
const southAt=k=>plain.z+Math.floor(k/width)*plain.step
let seed=2841
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
const heights=Float64Array.from({length:count},()=>random()*40-5)
function reference(){
 const level=new Uint8Array(count).fill(255),queue=Array.from({length:64},()=>[])
 for(let k=0;k<count;k++)if(Math.abs(eastAt(k)-riverX(southAt(k)))<14){
  level[k]=0;queue[0].push(k)
 }
 function visit(k,h){
  if(level[k]!==255)return
  const sill=Math.max(h,Math.ceil((Math.fround(heights[k])-.6)*2))
  if(sill<64){level[k]=sill;queue[sill].push(k)}
 }
 for(let h=0;h<64;h++)for(const k of queue[h]){
  if(k>=width)visit(k-width,h)
  if(k+width<count)visit(k+width,h)
  if(k%width)visit(k-1,h)
  if(k%width<width-1)visit(k+1,h)
 }
 return level
}
let probes=0
const map=spillMap({vertex(i,j){
 probes++
 return heights[((4*j-plain.z)*width+4*i-plain.x)/plain.step]
}})
for(let t=0;t<15;t++)map.prepare()
assert(probes>0)
const order=Array.from(heights.keys())
for(let round=0;round<8;round++){
 // Exercise partially prepared terrain, isolated edits and overlapping cuts.
 const centre=round<4?Math.floor(random()*count):Math.floor(count/2)+round
 const r=round<4?1:64,x=eastAt(centre),z=southAt(centre)
 for(let k=0;k<count;k++)if(Math.abs(eastAt(k)-x)<=r&&Math.abs(southAt(k)-z)<=r)
  heights[k]=round%2===0 ? .6+1e-9 : 32.6-1e-9
 map.edit(x,z,r)
 const expected=reference()
 for(let i=count-1;i>0;i--){
  const j=Math.floor(random()*(i+1)),tmp=order[j]
  order[j]=order[i];order[i]=tmp
 }
 for(const k of order){
  const water=.6+random()*32,threshold=expected[k]*.5
  assert.equal(map(eastAt(k),southAt(k),water),threshold<=water-.6)
  if(expected[k]!==255){
   const edge=threshold+.6
   assert.equal(map(eastAt(k),southAt(k),edge),threshold<=edge-.6)
   assert(!map(eastAt(k),southAt(k),edge-1e-7))
  }
 }
}
console.log('Floodplain matched all cells of the full reference in eight shuffled query orders')
