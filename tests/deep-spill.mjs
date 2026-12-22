import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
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
const {TerrainData}=await import('../src/terrain-data.ts')
const {basin,channelDepths,channel}=await import('../src/flow.ts')

// Step a synthetic cut independently of rendering. No saved terrain is used.
function shaft(depth){
 const z=-780,x=channel(z),r=51
 const data=new TerrainData(2841,new Float32Array(289*265))
 const previous=channelDepths(x,z,r,(i,j)=>data.vertex(i,j))
 data.deform(x,z,r,depth)
 const solver=basin((x,z)=>data.vertex(x/4,z/4))
 solver.breach(x,z,r,previous)
 const start=solver.waterline(x,z)
 let ticks=0
 while(solver.waterline(x,z)<.54&&ticks<120000){
  solver.step()
  ticks++
 }
 const atLevel=solver.waterline(x,z)
 for(let i=0;i<500;i++)solver.step()
 const level=solver.waterline(x,z)
 console.log({depth,start,ticks,atLevel,level})
 assert.ok(start< -depth*.92)
 assert.ok(ticks<120000&&Math.abs(.6-level)<.12)
 return {x,z,r,depth,flood:solver.snapshot()}
}
shaft(185)
const deep=shaft(2080)

if(process.env.GAME&&process.env.WWQA){
 const {chromium}=await import('playwright')
 const {mkdirSync}=await import('node:fs')
 const {join}=await import('node:path')
 mkdirSync(process.env.WWQA,{recursive:true})
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(process.env.GAME+'?qa')
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  await page.click('#play')
  const {x,z,r,depth}=deep
  await page.evaluate(([x,z])=>{
   const q=cloudbreakQA
   q.setTime(12);q.weatherTime(0)
   q.jumpTo(x+68,q.bedAt(x+68,z)+1,z)
  },[x,z])
  const look=async(label,y,d,aim=0)=>{
   await page.evaluate(v=>cloudbreakQA.frameView(v),[x,y,z+d,x,aim,z])
   await page.waitForTimeout(1200)
   const w=await page.evaluate(([x,z])=>({line:cloudbreakQA.tideWater(x,z),bed:cloudbreakQA.bedAt(x,z)}),[x,z])
   console.log(label,w)
   await page.screenshot({path:join(process.env.WWQA,'shaft-'+label+'.jpg'),quality:92})
   return w
  }
  await look('before',111,20)
  await page.evaluate(a=>cloudbreakQA.damage(...a),[x,z,r,depth])
  const filling=await look('falling',111,20)
  assert.ok(filling.bed< -2000&&filling.line< -50)
  await look('away',350,276)
  await look('upstream',111,-28)
  // Load the final checkpoint of the same 10 Hz solver, skipping its long
  // wall-clock wait. Never seed a fabricated plane at the top of the hole.
  const issue=await page.evaluate(flood=>{
   const q=cloudbreakQA,s=q.snapshot()
   s.world.flood=flood
   const issue=q.checkpointIssue(s)
   if(!issue)q.restore(s)
   return issue
  },deep.flood)
  assert.ok(!issue,issue)
  await page.waitForFunction(([x,z])=>Math.abs(cloudbreakQA.tideWater(x,z)-.6)<.12,[x,z],{timeout:15000})
  const final=await look('filled',111,-28)
  assert.ok(final.bed< -2000&&Math.abs(final.line-.6)<.12)
  await look('return',111,20)
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
}
