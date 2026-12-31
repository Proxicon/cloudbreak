const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs')
const base=process.env.GAME||'http://127.0.0.1:4818/index.html'
const out=process.env.WWQA||'planning/gelatin/globes/evidence'
const backend=process.argv[2]||'native'
const quality=process.argv[3]||'balanced'
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try {
 const page=await browser.newPage({viewport:{width:1280,height:620}})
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


 const start=Number(process.argv[4]||-16300)
 await qa(z=>{const t=cloudbreakQA.trip;t.board();t.ship.set(0,160,z)
   Object.assign(t.state,{dock:-1,flight:'cruise',view:0,yaw:0,pitch:0,velocity:185})
 },start)
 await page.waitForTimeout(3800)
 const c=await page.context().newCDPSession(page)
 await c.send('Profiler.enable');await c.send('Profiler.start')
 const pos=await qa(()=>cloudbreakQA.state().at)
 await page.waitForTimeout(12500)
 const {profile}=await c.send('Profiler.stop')
 const times=new Map(),nodes=profile.nodes
 for(const [i,sample] of profile.samples.entries())times.set(sample,(times.get(sample)||0)+profile.timeDeltas[i])
 const parent=new Map()
 for(const v of nodes)for(const child of v.children||[])parent.set(child,v)
 const desc=v=>v?.callFrame.functionName||v?.callFrame.url.split('/').at(-1)||'?'
 const end=await qa(()=>{const s=cloudbreakQA.state();return [s.at,s.pacing]})
 console.log(pos,end)
 const top=nodes.map(n=>[Math.round((times.get(n.id)||0)/1000),desc(n),desc(parent.get(n.id)),desc(parent.get(parent.get(n.id)?.id)),desc(parent.get(parent.get(parent.get(n.id)?.id)?.id)),n.callFrame.columnNumber]).sort((a,b)=>b[0]-a[0]).slice(0,22)
 console.log(top)
 fs.writeFileSync(out+'/profile-'+start+'.json',JSON.stringify({pos,end,top}))
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
