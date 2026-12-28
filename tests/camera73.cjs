// Disposable profile. Compare the shadow to the rendered pose, including paused sunlight.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict')
const path=require('node:path'),out=path.resolve(process.env.WWQA||'planning/phase-7/7.3/evidence')
fs.mkdirSync(out,{recursive:true})
const renderer=process.argv[2]||'',name=renderer||'native'
;(async()=>{
 const b=await chromium.launch({channel:'msedge'})
 const errors=[],report=[]
 try{
 const p=await b.newPage({viewport:{width:1060,height:624}})
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,250))})
 const ev=(f,a)=>p.evaluate(f,a),wait=n=>p.waitForTimeout(n),key=k=>p.keyboard.press(k),until=f=>p.waitForFunction(f,null,{timeout:60000})
 const take=async tag=>{await p.screenshot({path:path.join(out,name+'-'+tag+'.jpg'),quality:90})}
 const log=entry=>{report.push(entry);console.log(JSON.stringify(entry))}
 await p.addInitScript(()=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality:'balanced',drag:true,fog:10})))
 await p.goto((process.env.GAME||'http://127.0.0.1:4891/index.html')+'?qa&renderer='+renderer)
 await until(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
 await p.click('#play');await wait(600)
 await ev(()=>{
  const q=cloudbreakQA
  q.setTime(10);q.relocateFortress(165,10,0);q.aim(0,-.3)
  window.poseLog=[]
  q.scene.traverse(o=>{if(o.isDirectionalLight&&o.castShadow)window.mainSun=o})
  const original=q.scene.onAfterRender
  q.scene.onAfterRender=function(...args){
   original.apply(this,args)
   const cam=args[2]
   if(!cam.isPerspectiveCamera||!window.collect)return
   const s=q.state()
   poseLog.push({hour:s.hour,count:s.renderCount,angle:s.fortress.yaw,refresh:s.pacing.shadowRefreshes,
     bank:q.trip.bank,roll:Math.asin(cam.matrixWorld.elements[1]),cast:mainSun.castShadow,
     sun:mainSun.shadow.matrix.elements.join(),x:mainSun.target.position.x,z:mainSun.target.position.z})
  }
 })
 const sample=async k=>{
  await p.keyboard.down(k);await wait(380)
  await ev(()=>{window.poseLog=[];window.collect=true});await wait(940)
  const data=await ev(()=>{window.collect=false;return poseLog})
  await p.keyboard.up(k)
  const points=data.filter((e,i)=>i===0||e.count!==data[i-1].count)
  assert(points.length>3,'frames '+points.length)
  const a=points[0],z=points.at(-1)
  return {frames:points.length,turn:z.angle-a.angle,hours:z.hour-a.hour,shadowPasses:z.refresh-a.refresh,
    matrices:new Set(points.map(e=>e.sun)).size,bank:z.bank,roll:z.roll,cast:z.cast}
 }
 for(const clock of [false,true]){
  await ev(c=>document.querySelector('#run-clock').checked=c,clock)
  await p.keyboard.down('w')
  const test=await sample(clock?'a':'d')
  await p.keyboard.up('w');log({clock,...test});await take(clock?'sun':'fixed')
  assert(Math.abs(test.turn)>.01&&test.cast&&test.shadowPasses>=test.frames-1)
  assert.equal(test.hours>0,clock);assert(test.matrices>=test.frames*.85)
 }
 const settings=async (quality,motion,flash)=>{
   await key('Escape');await p.waitForSelector('#menu[open]')
   await p.selectOption('#quality',quality)
   await p.locator('#drag-look').setChecked(true)
   await p.locator('#reduce-motion').setChecked(motion)
   await p.locator('#reduce-flash').setChecked(flash)
   await p.click('#resume');await wait(500)
 }
 await ev(()=>{const q=cloudbreakQA,t=q.trip;q.park();t.board();t.ship.set(162,228,35);Object.assign(t.state,{flight:'cruise',dock:-1,view:0,yaw:0,velocity:185,pitch:-.18})})
 await wait(440)
 for(const [quality,motion,flash] of [['balanced',false,false],['high',true,false],['ultra',false,true],['low',false,false]]){
  await settings(quality,motion,flash)
  const state=await ev(()=>{let s=cloudbreakQA.state();return [s.quality,s.backend,s.pacing.graphics]})
  const check=await sample('a')
  log({state,quality,motion,flash,...check});await take(quality)
  assert.equal(state[0],quality);assert.equal(check.cast,quality!=='low')
  assert(check.bank>.22&&check.bank<=.41)
  if(quality==='low')assert.equal(check.shadowPasses,0)
  else assert(check.shadowPasses>=check.frames-1)
  if(motion)assert(Math.abs(check.roll)<.002)
  else assert(check.roll>.035&&check.roll<.09)
 }
 await settings('balanced',false,false)
 await ev(()=>{const t=cloudbreakQA.trip;t.ship.y=1460;t.state.velocity=185})
 await key('m');assert.equal(await ev(()=>cloudbreakQA.audioReport().volume),0);await key('m')
 await p.keyboard.down('Space');await until(()=>cloudbreakQA.trip.ship.y>1576);await p.keyboard.up('Space')
 assert.equal(await ev(()=>cloudbreakQA.trip.menu),'')
 await p.mouse.move(340,300);await p.mouse.down({button:'right'})
 await p.mouse.move(849,301,{steps:19});const right=await ev(()=>cloudbreakQA.trip.bank)
 await p.mouse.move(215,299,{steps:19});const left=await ev(()=>cloudbreakQA.trip.bank)
 await p.mouse.up({button:'right'});await wait(960)
 const bank=await ev(()=>cloudbreakQA.trip.bank)
 log({right,left,bank});assert(right<-.04&&left>.04&&Math.abs(bank)<.02)
 await take('orbit')
 for(const k of ['m','Escape','1']){
  await key('t');await until(()=>cloudbreakQA.trip.menu==='space')
  await key(k);await until(()=>!cloudbreakQA.trip.menu)
 }
 assert.equal(await ev(()=>cloudbreakQA.audioReport().events.filter(x=>x.key==='warp').length),0)
 await key('t');await key('7');await until(()=>cloudbreakQA.trip.planet===6)
 await ev(async()=>{if(!await cloudbreakQA.save())throw Error('save')})
 await p.reload();await until(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
 const load=await ev(()=>[cloudbreakQA.trip.planet,cloudbreakQA.trip.ship.y,cloudbreakQA.trip.bank])
 log({load});assert.deepEqual(load,[6,18600,0])
 await p.click('#play');await wait(600);await key('n');await until(()=>cloudbreakQA.ocean.open)
 await key('Escape');await until(()=>!cloudbreakQA.ocean.open&&!cloudbreakQA.state().paused)
 await key('Escape');await p.waitForSelector('#menu[open]');await p.click('#resume')
 await until(()=>!cloudbreakQA.state().paused)
 await take('reload')
 assert.deepEqual(errors,[]);log({pass:name})
 }finally{fs.writeFileSync(path.join(out,name+'-motion.json'),JSON.stringify({report,errors},null,2));await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
