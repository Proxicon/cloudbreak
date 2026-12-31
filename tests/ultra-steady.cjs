const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs')
const base=process.env.GAME||'http://127.0.0.1:4818/index.html'
const out=process.env.WWQA||'planning/gelatin/globes/evidence'
const backend=process.argv[2]||'native'
const quality=process.argv[3]||'balanced'
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try {
 const page=await browser.newPage({viewport:{width:3840,height:2160}})
 const errors=[]
 page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
 page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,220))})
 const qa=(f,v)=>page.evaluate(f,v)
 const ready=()=>page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:180000})
 await page.addInitScript(quality=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true})),quality)
 await page.addInitScript(()=>{
   window.stalls=[]
   new PerformanceObserver(list=>{for(const e of list.getEntries())if(e.duration>120)window.stalls.push([Math.round(e.startTime), Math.round(e.duration),e.scripts.map(s=>[s.invoker,Math.round(s.duration)])])}).observe({type:'long-animation-frame'})
 })
 await page.goto(base+'?qa&renderer='+backend+(process.env.EXACT?'&nativePixels':''));await ready()
 if(process.env.FIXTURE){
 const a=await qa(async txt=>{const q=cloudbreakQA; const data=await q.saves.import(new File([txt],'source.json'));q.restore(data);return [q.snapshot().seed,q.snapshot().world.count,await q.saves.save(q.snapshot())]},fs.readFileSync(process.env.FIXTURE,'utf8'))
 console.log('import',a);assert.deepEqual(a,[2841,2351,true])
 }
 await page.click('#play')




 for(const scene of ['base','settled','repeat']){
   await qa(scene=>{
     const q=cloudbreakQA,t=q.trip
     if(scene==='cruise'){t.board();t.state.flight='hover';t.ship.set(31900,840,13000);t.state.pitch=-.45;t.key('KeyF')}
     if(scene==='orbit'){t.key('KeyF');t.ship.set(30100,52000,15000);t.state.pitch=-1.32}
   },scene)
   await page.waitForTimeout(2500)
   const result=await qa(async()=>{
     const q=cloudbreakQA,c=[...document.querySelectorAll('canvas')].sort((a,b)=>b.width-a.width)[0],ms=[]
     const start=performance.now();let last=start
     for(let i=0;i<150;i++){await new Promise(requestAnimationFrame);const t=performance.now();ms.push(t-last);last=t}
     ms.sort((a,b)=>a-b)
     return {start,level:q.state().pacing.level,width:c.width,height:c.height,quality:q.state().quality,graphics:q.state().pacing.graphics,frames:ms.length,fps:ms.length*1000/(last-start),p95:ms[142],worst:ms[149]}
   })
   console.log(scene,JSON.stringify(result))
   if(process.env.EXACT){assert.equal(result.width,3840);assert.equal(result.height,2160)}assert.equal(result.quality,'ultra')
   await page.screenshot({path:out+'/ultra-'+scene+'.jpg',quality:85})
 }
 console.log('long frames',JSON.stringify(await qa(()=>window.stalls.slice(-18))))
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
