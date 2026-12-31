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


 const started=Date.now()
 await qa(()=>{
   const q=cloudbreakQA,t=q.trip
   t.board();t.ship.set(0,145,0)
   Object.assign(t.state,{dock:-1,flight:'hover',view:0,yaw:0,pitch:0,velocity:0})
   t.state.sky.shipBay=false
 })
 await page.keyboard.press('f')
 let last=-1
 const R=333000/(2*Math.PI)
 for(let i=0;;i++){
  const v=await qa(()=>{const q=cloudbreakQA,t=q.trip,s=q.state();return [t.ship.x,t.ship.y,t.ship.z,t.state.view,t.state.velocity,s.pacing.fps,s.renderCount,s.paused,t.state.flight,s.memory,document.querySelector('#save-status').textContent]})
  const [x,y,z,heading,vel,fps,frames,paused,mode]=v
  assert.ok(!paused&&mode==='cruise'&&Number.isFinite(x+y+z+heading))
  let arc=Math.atan2(-Math.sin(z/R),Math.cos(x/R)*Math.cos(z/R))*R
  if(arc<0||last>300000&&arc<30000)arc+=333000
  if(i%10===0||Math.abs(Math.cos(arc/R))<.012||arc>=333000||Math.floor(last/83250)!==Math.floor(arc/83250)){
   console.log(JSON.stringify({wall:(Date.now()-started)/1000,arc,v}))
   await page.screenshot({path:out+'/home-flight-'+(Math.abs(Math.cos(arc/R))<.012?'pole-'+Math.floor(arc):Math.floor(arc/10000))+'.jpg',quality:80})
  }
  assert.ok(arc>=last-.01&&arc-last<2000&&Date.now()-started<4200000)
  if(arc>=333000)break
  last=arc;await page.waitForTimeout(arc>332500?70:1000)
 }
 await page.keyboard.press('f')
 const saved=await qa(()=>cloudbreakQA.save())
 assert.ok(saved);assert.deepEqual(errors,[])
 console.log('Full Home lap PASS')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
