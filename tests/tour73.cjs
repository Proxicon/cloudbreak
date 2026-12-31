// Replay only in a new browser context. No connection to a player's browser profile.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict')
const path=require('node:path'),out=path.resolve(process.env.WWQA||'planning/phase-7/7.3/evidence')
fs.mkdirSync(out,{recursive:true})
const prefix=process.argv[2]||'preview',renderer=process.argv[3]||'',brief=process.env.BRIEF
;(async()=>{
 const br=await chromium.launch({channel:'msedge'})
 const errors=[],log=[]
 try {
 const record=process.env.FILM==='1',old=process.env.ORIGINAL==='1'
 const p=await br.newPage({viewport:{width:1360,height:760}})
 p.on('pageerror',e=>{errors.push(e.message);console.error(e)})
 p.on('console',msg=>{if(msg.type()==='error'){console.error(msg.text().slice(0,440));errors.push(msg.text().slice(0,240))}})
 await p.addInitScript(()=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality:'balanced',fog:10,drag:true})))
 if(record)await p.addInitScript(()=>{
  const connect=AudioNode.prototype.connect
  AudioNode.prototype.connect=function(to,...args){
   if(to===this.context.destination&&!window.gameMix){
    window.gameMix=this.context.createMediaStreamDestination()
    connect.call(this,gameMix)
   }
   return connect.call(this,to,...args)
  }
 })
 await p.goto((process.env.GAME||'http://127.0.0.1:4173/index.html')+'?qa&renderer='+renderer)
 const wait=t=>p.waitForTimeout(t),key=k=>p.keyboard.press(k),ev=f=>p.evaluate(f),until=f=>p.waitForFunction(f,null,{timeout:60000})
 const shot=async(tag,delay=600)=>{
  await wait(delay)
  const m=await ev(()=>{const q=cloudbreakQA,t=q.trip,s=q.state();return {mode:s.mode,camera:s.camera,player:s.at,hour:s.hour,ship:t.ship.toArray(),dock:t.state.dock,roll:t.model.rotation.z,bank:t.bank,sea:t.state.sea.pilot,planet:t.planet,backend:s.backend,calls:s.render.calls??s.render.drawCalls,triangles:s.render.triangles,scale:s.pixelRatio}})
  log.push({tag,...m});console.log(tag,m.backend,m.calls,m.triangles,m.bank)
  await p.screenshot({path:path.join(out,prefix+'-'+tag+'.jpg'),quality:93})
 }
 await until(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
 await p.click('#play')
 await wait(600)
 await ev(()=>{const q=cloudbreakQA;q.setTime(10);document.getElementById('run-clock').checked=false;q.relocateFortress(165,10,.15)})
 if(record)await ev(()=>{
   const canvas=Array.from(document.querySelectorAll('canvas')).sort((a,b)=>b.width*b.height-a.width*a.height)[0]
   const video=canvas.captureStream(24)
   if(window.gameMix)video.addTrack(gameMix.stream.getAudioTracks()[0])
   const recorder=new MediaRecorder(video,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:3100000})
   const chunks=[]
   recorder.ondataavailable=e=>chunks.push(e.data)
   window.gameClip={recorder,chunks}
   recorder.start()
 })
 await key('c')
 await until(()=>cloudbreakQA.trip.state.flight==='park'&&cloudbreakQA.trip.state.dock>=0)
 await ev(()=>{const q=cloudbreakQA;q.jumpTo(...q.deckPoint(10,16,48).toArray(),-.64,-.21)})
 if(record){
  await ev(()=>{const q=cloudbreakQA,t=q.trip;q.jumpTo(...t.port(1,12).toArray(),t.state.yaw,-.38)})
  await shot('ramp',980)
 }
 await ev(()=>{const q=cloudbreakQA;q.jumpTo(...q.deckPoint(10,16,48).toArray(),-.64,-.21)})
 await shot('deck')
 const beauty=async(tag,index,x,y,z,aim,dy)=>{
  await p.evaluate(({index,x,y,z,aim,dy})=>{
   const q=cloudbreakQA
   window.defaultCamera=q.scene.onBeforeRender
   q.scene.onBeforeRender=(renderer,scene,cam)=>{
    if(!cam.isPerspectiveCamera)return
    const obj=index<0?q.trip.model:q.ocean.machines[index].root
    const to=(x,y,z)=>obj.localToWorld(obj.position.clone().set(x,y,z))
    cam.position.copy(to(x,y,z))
    cam.lookAt(to(0,dy,aim))
    cam.updateMatrixWorld()
   }
  },{index,x,y,z,aim,dy})
  const style=await p.addStyleTag({content:'body *:not(canvas):not(:has(canvas)),#minimap,#expedition{visibility:hidden!important}'})
  await shot(tag,400)
  await style.evaluate(o=>o.remove())
  await ev(()=>{cloudbreakQA.scene.onBeforeRender=window.defaultCamera})
 }
 await beauty('wings',-1,-17,16,-25,-2,4)
 await beauty('prow',-1,15,11,-27,-6,4.2)
 await ev(()=>{const q=cloudbreakQA;q.jumpTo(...q.deckPoint(10,16,48).toArray(),-.64,-1.34)})
 await shot('suit',260)
 await ev(()=>{const q=cloudbreakQA;q.jumpTo(...q.deckPoint(26.4,26,-6).toArray(),Math.PI+.15,-.23)})
 await shot('bow')
 await ev(()=>{const q=cloudbreakQA;const t=q.trip;q.jumpTo(...t.port(-20,-24).toArray(),t.state.yaw+Math.PI+.68,-.07)})
 await shot('hull')
 if(!brief){
  await ev(()=>{const q=cloudbreakQA;q.jumpTo(...q.deckPoint(-42,16,48).toArray(),.15,-.075)})
  await shot('cradle')
  await beauty('port',0,-12,6,-14,0,2)
  await ev(()=>{const q=cloudbreakQA;q.jumpTo(...q.deckPoint(105,3,94).toArray(),.91,.09)})
  await shot('fortress')
  await ev(()=>{const q=cloudbreakQA;q.fortress();q.aim(.2,-.26)})
  await p.keyboard.down('w');await p.keyboard.down('d');await shot('driving',1150)
  await p.keyboard.up('d');await p.keyboard.up('w')
  await ev(()=>{const q=cloudbreakQA;q.park()})
 }
 await ev(()=>{const q=cloudbreakQA,t=q.trip;t.board()})
 await p.keyboard.down('Space');await until(()=>cloudbreakQA.trip.ship.y>125);await p.keyboard.up('Space')
 await shot('air')
 await key('f');await p.keyboard.down('a');await shot('left',470);if(!old)assert(log.at(-1).bank>.16);await p.keyboard.up('a')
 await shot('straight',800);if(!old)assert(Math.abs(log.at(-1).bank)<.09)
 if(brief){assert.deepEqual(errors,[]);return}
 await key('k');await shot('cabin');await key('k')
 await key('Tab');await key('5');await wait(750)
 await key('Tab');await key('2')
 await until(()=>cloudbreakQA.trip.state.sea.pilot===1)
 await key('e');await wait(380);await beauty('bubble',1,8,8,-14,-1,.5)
 if(await ev(()=>cloudbreakQA.trip.state.sea.pilot!==1)){await key('Tab');await key('2');await wait(400)}
 await p.keyboard.down('q');await wait(760);await p.keyboard.up('q');await shot('dive')
 await key('p');await until(()=>!cloudbreakQA.ocean.phase);await wait(650);await key('Tab');await key('1')
 await until(()=>cloudbreakQA.trip.state.sea.craft[0].place===-1)
 await key('Tab');await key('5');await wait(600);await key('h');await p.locator('[data-command="board0"]').click();await until(()=>cloudbreakQA.trip.state.sea.pilot===0)
 await shot('cutter')
 await beauty('cutter-bow',0,14,6,-14,0,2)
 await key('e');await until(()=>cloudbreakQA.trip.state.sea.hydro.lock.phase>0)
 await until(()=>!cloudbreakQA.trip.state.sea.hydro.lock.phase);await p.keyboard.down('w')
 await shot('river',480);await p.keyboard.up('w')
 if(record){
   await key('f');await shot('channel',3700)
   const data=await ev(async()=>{
    const {recorder:r,chunks}=gameClip
    await new Promise(resolve=>{r.onstop=resolve;r.stop()})
    return new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(new Blob(chunks))})
   })
   fs.writeFileSync(path.join(out,prefix+'.webm'),Buffer.from(data,'base64'))
 }
 }finally{fs.writeFileSync(path.join(out,prefix+'-views.json'),JSON.stringify({log,errors},null,2));await br.close()}
 assert.deepEqual(errors,[])
})().catch(e=>{console.error(e);process.exitCode=1})
