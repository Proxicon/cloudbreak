// Rehearse changing only the running code while keeping the same disposable browser origin.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
;(async()=>{
 const previous=path.resolve(process.argv[2])
 const transport=process.argv.includes('--transport')
 const b=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']})
 const p=await b.newPage({viewport:{width:960,height:600}})
 const url=(process.env.GAME||'http://127.0.0.1:4173/index.html')+'?qa&renderer=webgl'
 const errors=[]
 let legacy=false
 await p.route('**/*',route=>{
   const u=new URL(route.request().url())
   if(u.protocol==='blob:'||u.protocol==='data:')return route.continue()
   if(u.origin!==new URL(url).origin){errors.push(u.origin);return route.abort()}
   if(!legacy)return route.continue()
   const file=path.resolve(previous,'.'+u.pathname)
   if(!file.startsWith(previous+path.sep)||!fs.existsSync(file))return route.fulfill({status:404})
   return route.fulfill({path:file})
 })
 p.on('pageerror',e=>errors.push(e.message))
 const open=async old=>{
   legacy=old
   await p.goto('about:blank')
   await p.goto(url)
   await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
   await p.click('#play')
   await p.waitForTimeout(800)
   const result=await p.evaluate(()=>{const q=cloudbreakQA;return {revision:q.orbs?74:q.audioReport?7:6,count:q.snapshot().world.count,volume:document.querySelector('#volume').value}})
   assert.equal(result.revision,transport?(old?7:74):(old?6:7))
   console.log(result)
   return result
 }
 try{
  await p.addInitScript(()=>{try{if(!localStorage.getItem('cloudbreak-preferences-v1'))localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({volume:.25}))}catch{}})
  await open(true)
  const n=await p.evaluate(async()=>{const q=cloudbreakQA;q.damage(727,52,40,10);if(!await q.save())throw Error('write');return q.snapshot().world.count})
  assert(n>0)
  const revised=await open(false);assert.equal(revised.count,n);assert.equal(revised.volume,'0.25')
  const n2=await p.evaluate(async()=>{const q=cloudbreakQA;q.damage(870,120,36,8);if(!await q.save())throw Error('save');return q.snapshot().world.count})
  assert(n2>n)
  assert.equal((await open(true)).count,n2)
  assert.equal((await open(false)).count,n2)
  if(transport){
   // A three-load save requires 7.4. Only open this slot with the new reader.
   await p.evaluate(async()=>{const q=cloudbreakQA;for(const i of [0,1,3])q.trip.state.sea.craft[i].place=-1;if(!await q.save())throw Error('multi save')})
   assert.equal((await open(false)).count,n2)
   assert.deepEqual(await p.evaluate(()=>cloudbreakQA.trip.state.sea.craft.map(v=>v.place)),[-1,-1,0,-1])
   console.log('Newer progress reopened with 7.4 reader only')
  }
  assert.deepEqual(errors,[])
  console.log('PASS previous > current > previous > current, preserved terrain and old master')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
