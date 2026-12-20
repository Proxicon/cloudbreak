const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs')
const base=process.env.GAME||'http://127.0.0.1:4818/index.html'
const out=process.env.WWQA||'planning/gelatin/globes/evidence'
const backend=process.argv[2]||'native'
const quality=process.argv[3]||'balanced'
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try {
 const page=await browser.newPage({viewport:{width:960,height:480}})
 const errors=[]
 page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
 page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,220))})
 const qa=(f,v)=>page.evaluate(f,v)
 const ready=()=>page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:60000})
 await page.addInitScript(quality=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true})),quality)
 await page.goto(base+'?qa&renderer='+backend);await ready()
 if(process.env.FIXTURE){
 const a=await qa(async txt=>{const q=cloudbreakQA; const data=await q.saves.import(new File([txt],'source.json'));q.restore(data);return [q.snapshot().seed,q.snapshot().world.count,await q.saves.save(q.snapshot())]},fs.readFileSync(process.env.FIXTURE,'utf8'))
 console.log('import',a);assert.deepEqual(a,[2841,2351,true])
 }
 await page.click('#play')


 const qstate=()=>qa(()=>{const q=cloudbreakQA,t=q.trip,p=q.state();return [t.ship.z,t.ship.y,p.renderCount,p.pacing.fps,p.paused,t.state.flight,p.memory]})
 await qa(()=>{const t=cloudbreakQA.trip;t.board();t.ship.set(0,492.80648,8200)
   Object.assign(t.state,{dock:-1,flight:'hover',view:0,yaw:0,pitch:0,velocity:185})
 })
 await page.keyboard.press('f')
 let s=await qstate()
 const start=Date.now(),all=[]
 let from
 while(s[0]>2950){
   const z=s[0]
   await page.waitForTimeout(1000);s=await qstate()
   const rec={seconds:(Date.now()-start)*.001,z:s[0],alt:s[1],frame:s[2],fps:s[3],resources:s[6]}
   all.push(rec)
   if(!from&&s[0]<=7300)from=rec
   assert.ok(!s[4]&&s[5]==='cruise'&&s[0]<z&&s[1]>480&&rec.seconds<100)
   if(z>=5000&&s[0]<5000)await page.screenshot({path:out+'/coastal-return.jpg',quality:85})
 }
 const end=all.at(-1)
 const result={fps:(end.frame-from.frame)/(end.seconds-from.seconds),metresPerSecond:(from.z-end.z)/(end.seconds-from.seconds)}
 console.log('Home coast high cruise',result)
 fs.writeFileSync(out+'/coastal-return.json',JSON.stringify({result,all},null,2))
 await page.keyboard.press('f')
 assert.ok(result.metresPerSecond>160&&result.fps>40)
 assert.ok(await qa(()=>cloudbreakQA.save()))
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
