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
 await page.goto(base+'?qa&nativePixels&renderer='+backend);await ready()
 if(process.env.FIXTURE){
 const a=await qa(async txt=>{const q=cloudbreakQA; const data=await q.saves.import(new File([txt],'source.json'));q.restore(data);return [q.snapshot().seed,q.snapshot().world.count,await q.saves.save(q.snapshot())]},fs.readFileSync(process.env.FIXTURE,'utf8'))
 console.log('import',a);assert.deepEqual(a,[2841,2351,true])
 }
 await page.click('#play')




 for(const scene of ['base','cruise','orbit']){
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
     return {width:c.width,height:c.height,quality:q.state().quality,graphics:q.state().pacing.graphics,frames:ms.length,fps:ms.length*1000/(last-start),p95:ms[142],worst:ms[149]}
   })
   console.log(scene,JSON.stringify(result))
   assert.equal(result.width,3840);assert.equal(result.height,2160);assert.equal(result.quality,'ultra')
   await page.screenshot({path:out+'/ultra-'+scene+'.jpg',quality:85})
 }
 await page.setViewportSize({width:3808,height:1704})
 for(const [altitude,view] of [[1750,'cockpit'],[5200,'chase']]){
   await qa(h=>{const t=cloudbreakQA.trip;t.ship.set(1870,h,-3520);t.state.pitch=-.48;t.state.flight='hover'},altitude)
   await page.keyboard.press('k');await page.waitForTimeout(1800)
   const size=await qa(()=>[...document.querySelectorAll('canvas')].some(c=>c.width===3808&&c.height===1704))
   console.log('wide',altitude,view,size);assert.ok(size)
   await page.screenshot({path:out+'/wide-'+view+'.jpg',quality:84})
 }
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
