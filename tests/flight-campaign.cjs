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
 const capture=async name=>{
 await page.waitForTimeout(1300)
 console.log(name,await qa(()=>{const s=cloudbreakQA.state();return [s.at,s.camera,s.pacing.graphics,s.quality,s.pacing.fps,document.querySelector('#save-status')?.textContent]}))
 await page.screenshot({path:out+'/'+name+'-'+backend+'-'+quality+'.jpg',quality:86})
 }

 const key=async k=>page.keyboard.press(k)
 const shot=async name=>page.screenshot({path:out+'/'+name+'.jpg',quality:90})
 const step=async n=>qa(n=>{for(let i=0;i<n;i++)cloudbreakQA.trip.step(.025,new Set())},n)
 await qa(()=>{
   const q=cloudbreakQA,t=q.trip
   t.state.dock=-1;t.state.ride='';t.state.sky.shipBay=false;t.state.flight='hover'
   t.ship.set(1060,130,5700)
   q.jumpTo(1000,-2,5700)
 })
 await page.waitForTimeout(450)
 await page.keyboard.down('q');await page.waitForTimeout(800);await page.keyboard.up('q')
 const deep=await qa(()=>cloudbreakQA.state().at)
 console.log('diver',deep);assert.ok(deep[1]<-3)
 await key('c');await step(420)
 const floating=await qa(()=>{const q=cloudbreakQA,t=q.trip;return {at:t.ship.toArray(),floats:t.state.sea.afloat,flight:t.state.flight}})
 console.log('rendezvous',floating)
 assert.ok(floating.floats&&floating.flight==='park')
 await qa(()=>{const q=cloudbreakQA,p=q.trip.ship;q.jumpTo(p.x+6,-.71,p.z)})
 await page.waitForTimeout(250)
 await key('e')
 assert.equal(await qa(()=>cloudbreakQA.trip.state.ride),'ship')
 await key('e');await page.waitForTimeout(350)
 assert.equal(await qa(()=>cloudbreakQA.trip.state.ride),'')
 await page.keyboard.down('q');await page.waitForTimeout(950);await page.keyboard.up('q')
 const wetExit=await qa(()=>{const q=cloudbreakQA;return [q.state().at,q.trip.state.sea.afloat,q.checkpointIssue(q.snapshot())]})
 console.log('swim after exiting',wetExit);assert.ok(wetExit[0][1]<-2&&wetExit[1]&&!wetExit[2])
 await key('e');assert.equal(await qa(()=>cloudbreakQA.trip.state.ride),'ship')
 await key('Space')
 await qa(()=>{const t=cloudbreakQA.trip;t.ship.y=13;t.state.pitch=-.97})
 await capture('downwash')
 const bed=await qa(()=>{const q=cloudbreakQA,t=q.trip;t.ship.y=180;t.state.deep=false;return q.bed(t.ship.x,t.ship.z)})
 const drop=async()=>{await page.mouse.click(560,336,{button:'right'})}
 await drop();await step(100)
 assert.equal(await qa(()=>{const q=cloudbreakQA,t=q.trip;return q.bed(t.ship.x,t.ship.z)}),bed)
 await key('b');await drop();await step(185)
 const impact=await qa(()=>{const q=cloudbreakQA,t=q.trip;return {bed:q.bed(t.ship.x,t.ship.z),deep:t.state.deep}})
 console.log('seabed',bed,impact)
 assert.ok(impact.deep&&bed-impact.bed>159)
 await qa(()=>{const t=cloudbreakQA.trip;t.ship.set(2600,186,1300);t.state.pitch=-1.22})
 await drop();await step(74);await page.waitForTimeout(550);await shot('impact')
 await qa(()=>{const t=cloudbreakQA.trip;t.ship.set(42,18400,-50);t.state.pitch=-.15;t.state.velocity=0})
 await key('m');await step(65);await shot('approach')
 await step(460)
 const hangar=await qa(()=>{const t=cloudbreakQA.trip;return [t.ship.toArray(),t.state.sky.shipBay,t.state.sky.route,t.state.flight]})
 console.log('ship hangar',hangar);assert.ok(hangar[1]);await capture('bay')
 await qa(()=>{
   const t=cloudbreakQA.trip,s=t.state
   s.ride='';s.flight='park';s.sky.shipBay=true
   Object.assign(s.rail,{x:-160,z:5000,dx:0,dz:-1,speed:0,goal:null})
   s.ride='train';s.view=0;s.pitch=-.32
   cloudbreakQA.setTime(8)
 })
 await page.waitForTimeout(1500)
 await qa(()=>{const s=cloudbreakQA.trip.state;s.view=0;s.pitch=-.86})
 await capture('bridge')
 await qa(()=>{const t=cloudbreakQA.trip;Object.assign(t.state.rail,{x:-160,z:-600,dx:0,dz:-1});t.state.pitch=-.04;t.state.view=0})
 await capture('tunnel')
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
