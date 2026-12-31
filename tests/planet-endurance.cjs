const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs')
const base=process.env.GAME||'http://127.0.0.1:4818/index.html'
const out=process.env.WWQA||'planning/gelatin/globes/evidence'
const backend=process.argv[2]||'native'
const quality=process.argv[3]||'balanced'
;(async()=>{
 const browser=await chromium.launch({channel:'msedge',args:['--mute-audio']})
 try {
 const page=await browser.newPage({viewport:{width:640,height:360}})
 const errors=[]
 page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
 page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,220))})
 const qa=(f,v)=>page.evaluate(f,v)
 const ready=()=>page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:180000})
 await page.addInitScript(quality=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true})),quality)
 await page.goto(base+'?qa&renderer='+backend);await ready()
 if(process.env.FIXTURE){
 const a=await qa(async txt=>{const q=cloudbreakQA; const data=await q.saves.import(new File([txt],'source.json'));q.restore(data);return [q.snapshot().seed,q.snapshot().world.count,await q.saves.save(q.snapshot())]},fs.readFileSync(process.env.FIXTURE,'utf8'))
 console.log('import',a);assert.deepEqual(a,[2841,2351,true])
 }
 await page.click('#play')



 const id=Number(process.argv[4]),minutes=[30,20,35,15,25,40,45][id],circ=minutes*60*185,R=circ/(Math.PI*2)
 assert.ok(minutes)
 const prefix=out+'/planet-'+id
 const log=event=>{const line=JSON.stringify(event);fs.appendFileSync(prefix+'.jsonl',line+'\n');console.log(line)}
 const entry=await qa(id=>{
   const q=cloudbreakQA,t=q.trip
   t.board(); if(id)t.travel(id)
   t.ship.set(0,145,0)
   Object.assign(t.state,{dock:-1,flight:'hover',view:0,yaw:0,pitch:0,velocity:0})
   t.state.sky.shipBay=false
   return [t.planet,t.state.visit?.seed??q.snapshot().seed,q.state().pacing.graphics,document.querySelector('script[src]').src]
 },id)
 log({id,entry,circ,minutes,started:new Date()})
 assert.equal(entry[0],id)
 const started=Date.now()
 await page.keyboard.press('f')
 let last=-1,quarter=-1,end
 for(let i=0;;i++){
  const v=await qa(()=>{const q=cloudbreakQA,t=q.trip,s=q.state();return [t.ship.x,t.ship.y,t.ship.z,t.state.view,t.state.velocity,s.pacing.fps,s.renderCount,s.paused,t.state.flight,s.memory,document.querySelector('#save-status').textContent]})
  const [x,y,z,heading,vel,fps,frames,paused,mode]=v
  assert.ok(!paused&&mode==='cruise'&&Number.isFinite(x+y+z+heading),JSON.stringify(v))
  let arc=Math.atan2(-Math.sin(z/R),Math.cos(x/R)*Math.cos(z/R))*R
  if(arc<0||last>circ*.9&&arc<circ*.1)arc+=circ
  const wall=(Date.now()-started)/1000
  const segment=Math.floor(4*arc/circ)
  if(i%10===0||segment!==quarter||arc>=circ){
   log({wall,arc,v})
   if(segment!==quarter)await page.screenshot({path:prefix+'-q'+segment+'.jpg',quality:90})
   quarter=segment
  }
  assert.ok(arc>=last-.01&&arc-last<5000&&wall<minutes*60*5,JSON.stringify({last,arc,wall}))
  if(arc>=circ){end={wall,arc,frames};break}
  last=arc;await page.waitForTimeout(arc>circ-500?45:1000)
 }
 await page.keyboard.press('f')
 const saved=await qa(()=>cloudbreakQA.save())
 assert.ok(saved);assert.deepEqual(errors,[])
 log({id,...end,saved,completed:true,finished:new Date()})
 await page.reload();await ready()
 const reentry=await qa(()=>{const t=cloudbreakQA.trip;return [t.planet,t.state.flight,t.ship.x,t.ship.z]})
 log({id,reentry})
 assert.ok(reentry[0]===id&&reentry[1]==='hover'&&Math.hypot(reentry[2],reentry[3])<350)
 log({id,pass:true})
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
