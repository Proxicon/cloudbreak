// Run with node tests/audio-route.cjs dist tests/listen.cjs or set GAME to the packaged index URL.
// Only the game's own master and rendered canvas are recorded, in a disposable browser.
const {chromium}=require('playwright'),fs=require('fs'),assert=require('assert/strict'),path=require('path')
const out=path.resolve(process.env.WWQA||'planning/phase-7/evidence')
fs.mkdirSync(out,{recursive:true})
;(async()=>{
 const b=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']})
 const p=await b.newPage({viewport:{width:1080,height:720}})
 const url=(process.env.GAME||'http://127.0.0.1:4173/index.html')+'?qa&renderer=webgl'
 const wait=t=>p.waitForTimeout(t),key=k=>p.keyboard.press(k),ev=(f,v)=>p.evaluate(f,v)
 const hold=async(k,t)=>{await p.keyboard.down(k);await wait(t);await p.keyboard.up(k)}
 const until=(f,t=30000)=>p.waitForFunction(f,null,{timeout:t})
 const issues=[],requests=new Set(),snapshots=[]
 const log=async name=>{
  const r=await ev(()=>{const q=cloudbreakQA,a=q.audioReport(),c=window.capture
   return {report:a,at:q.state().at,mix:c.stats.splice(0),mode:q.state().mode,hit:q.state().lastImpact,stamp:performance.now()}})
  snapshots.push({name,...r})
  fs.writeFileSync(path.join(out,'audio-route.json'),JSON.stringify(snapshots,null,1))
  console.log(name,r.mode,r.report.theme,r.report.loops.join(','),r.report.events.slice(-5).map(s=>s.key).join(','),r.mix.length)
  return r
 }
 p.on('pageerror',e=>{issues.push(e.message);console.log(e.message)})
 p.on('request',r=>{if(!r.url().startsWith(new URL(url).origin)&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))issues.push(r.url());else if(r.url().includes('.ogg'))requests.add(r.url())})
 await p.addInitScript(()=>{
  const connect=AudioNode.prototype.connect
  AudioNode.prototype.connect=function(to,...args){
   if(to===this.context.destination&&!window.capture){
    const c=this.context,node=c.createScriptProcessor(2048,2,2),stats=[],dest=c.createMediaStreamDestination()
    connect.call(this,node);connect.call(node,c.destination);connect.call(this,dest)
    const video=document.querySelector('canvas').captureStream(24)
    video.addTrack(dest.stream.getAudioTracks()[0])
    const recorder=new MediaRecorder(video,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:2400000})
    const chunks=[]
    recorder.ondataavailable=e=>chunks.push(e.data)
    window.capture={stats,recorder,chunks};recorder.start()
    node.onaudioprocess=e=>{
     const m=[]
     for(let i=0;i<2;i++){
      const x=e.inputBuffer.getChannelData(i)
      let pk=0,en=0;for(const a of x){pk=Math.max(pk,Math.abs(a));en+=a*a}
      m.push(pk,Math.sqrt(en/x.length))
     }
     stats.push(m)
    }
   }
   return connect.call(this,to,...args)
  }
 })
 const start=async()=>{await until(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,90000);await p.click('#play');await wait(1100)}
 try{
  await p.goto(url)
  await start()
  await hold('w',1450);await log('yard')
  await ev(()=>{const q=cloudbreakQA;q.relocateFortress(660,196,0);q.aim(0,-.33)})
  await wait(1300);console.log('trace',await ev(()=>cloudbreakQA.muzzle()))
  await p.mouse.down();await wait(810);await log('charged');await p.mouse.up();await until(()=>!cloudbreakQA.orbs.report().flight.length);await wait(1000)
  const impact=await log('contact');console.log('terrain',impact.hit)
  await ev(()=>{const q=cloudbreakQA;q.jumpTo(718,13,60,1.6,-.27);q.damage(727,62,51,20)})
  await wait(2150);await log('inflow')
  await key('Tab');await wait(200);await key('2');await wait(1350);await hold('q',1110);await key('r');await wait(1610)
  const dive=await log('dive')
  const data=await ev(async()=>{
   const {recorder:r,chunks}=capture
   await new Promise(resolve=>{r.onstop=resolve;r.stop()})
   return new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(new Blob(chunks))})
  })
  fs.writeFileSync(path.join(out,'Game-audio.webm'),Buffer.from(data,'base64'))
  const keys=impact.report.events.map(e=>e.key)
  assert.equal(keys.filter(k=>k==='fortorb').length,1)
  assert.equal(keys.filter(k=>k==='vaporhit').length,1)
  assert(keys.indexOf('fortorb')<keys.indexOf('vaporhit'))
  assert(snapshots[3].report.loops.includes('spill'))
  assert(dive.report.loops.includes('sub'));assert(dive.report.events.some(v=>v.key==='scan'))
  assert(dive.mix.some(([l,,r])=>l>.001&&r>.001))
  await key('m');await wait(580);await ev(()=>capture.stats.length=0);await wait(400)
  const muted=await log('mute')
  assert.equal(muted.report.volume,0)
  assert(muted.mix.length&&muted.mix.every(m=>m.every(x=>x<.00001)))
  await key('Escape');await p.locator('#mixer summary').click()
  await p.locator('#mix-music').focus();await key('Home')
  await p.locator('#reset-mix').click()
  assert.equal(await ev(()=>cloudbreakQA.audioReport().volume),0)
  await p.locator('#mixer').screenshot({path:path.join(out,'Mixer.png')})
  for(const k of ['music','environment','vehicles','combat','interface']){
   await p.locator('#mix-'+k).focus();await key('Home')
   assert.equal(await ev(k=>cloudbreakQA.audioReport().levels[k],k),0)
   await key('ArrowRight')
  }
  await ev(()=>cloudbreakQA.save());await p.reload();await start()
  const loaded=await log('reload')
  assert.equal(loaded.report.volume,0);assert(Object.values(loaded.report.levels).every(v=>v===.01))
  await key('Escape');await p.locator('#mixer summary').click();await p.locator('#reset-mix').click()
  await p.click('#resume');await key('m');await wait(1500)
  const heard=await log('unmute')
  assert(heard.report.volume>0&&heard.mix.some(([l,,r])=>l>.001&&r>.001))
  await key('Escape');await wait(800)
  const quiet=await log('pause')
  assert.equal(quiet.report.voices,0)
  assert.deepEqual(issues,[])
  for(const s of snapshots){assert.deepEqual(s.report.failed,[]);assert(s.report.peak<=32&&s.report.peakBytes<=96*1048576)}
  console.log('PASS',requests.size,'local files requested')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
