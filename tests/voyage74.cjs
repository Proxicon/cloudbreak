// Isolated browser, no installed profile. Use real controls for transfers and input.
// The reposition calls skip empty travel between the fortress, pier and sea.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const out=process.env.WWQA||'planning/phase-7/7.4/evidence'
fs.mkdirSync(out,{recursive:true})
;(async()=>{
 const b=await chromium.launch({channel:'msedge'}),errors=[]
 const p=await b.newPage({viewport:{width:1240,height:718}})
 const ev=(fn,a)=>p.evaluate(fn,a),key=k=>p.keyboard.press(k),wait=n=>p.waitForTimeout(n)
 const until=(fn,t=18000)=>p.waitForFunction(fn,null,{timeout:t})
 const snap=async n=>{await p.screenshot({path:path.join(out,n+'.jpg'),quality:90})}
 const log=async label=>console.log(label,JSON.stringify(await ev(()=>{
   const q=cloudbreakQA,t=q.trip,s=t.state
   return {ship:t.ship.toArray(),ride:s.ride,phase:q.ocean.phase,world:t.planet,pilot:s.sea.pilot,carrier:s.carrier,
    locations:s.sea.craft.map(c=>c.place),at:q.state().at,notice:document.querySelector('#notice').textContent,view:document.querySelector('#mode-title').textContent}
 })))
 const choose=async cmd=>{await p.locator('[data-command="'+cmd+'"]').click({timeout:4000});await wait(160)}
 const ready=async()=>{await until(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,80000);await p.click('#play');await wait(640)}
 const load=async i=>{await key('h');await choose('load'+i);await p.waitForFunction(j=>cloudbreakQA.trip.state.sea.craft[j].place===-1,i,{timeout:18000});await log('secured '+i)}
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,160))})
 try{
  await p.addInitScript(()=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality:'balanced',drag:true,fog:10})))
  await p.addInitScript(()=>{
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(to,...args){
     if(to===this.context.destination&&!window.voyageSound){
      window.voyageSound=this.context.createMediaStreamDestination()
      connect.call(this,window.voyageSound)
     }
     return connect.call(this,to,...args)
    }
  })
  await p.goto(process.env.GAME+'?qa')
  await ready()
  console.log(await ev(()=>[document.querySelector('script[src]').src,cloudbreakQA.state().pacing.graphics]))
  await ev(()=>{
   const q=cloudbreakQA,t=q.trip,f=q.carrierDeck
   q.reset(2841)
   const pad=f.pad(0)
   Object.assign(t.state,{dock:0,flight:'park',yaw:pad.yaw})
   t.ship.copy(pad.point);q.mount(4)
   const r=q.atvs[4].root;r.position.copy(t.port(.67,10.75));r.position.y+=.07;r.rotation.y=pad.yaw+Math.PI+.058
  })
  await wait(420);await snap('ramp-entry')
  await p.keyboard.down('w');await until(()=>cloudbreakQA.trip.state.carrier.stowed);await p.keyboard.up('w')
  await log('secure ATV');await snap('stowed')
  await key('e');await until(()=>cloudbreakQA.trip.state.ride==='ship')
  await p.keyboard.down('Space');await until(()=>cloudbreakQA.trip.ship.y>55);await p.keyboard.up('Space')
  await key('h');await wait(250);await snap('transport');await key('Escape')
  assert(await ev(()=>!cloudbreakQA.ocean.open&&!cloudbreakQA.state().paused))
  await load(0);await load(3)
  await ev(()=>{const q=cloudbreakQA,t=q.trip,c=t.state.sea.craft[1];t.ship.set(c.x,c.y+37,c.z);Object.assign(t.state,{flight:'hover',velocity:0})})
  await load(1);await key('h');await wait(250);await snap('full');await key('Escape')
  await ev(()=>{const t=cloudbreakQA.trip;t.ship.y=1650;t.key('KeyT');t.key('Digit7')})
  await until(()=>cloudbreakQA.trip.planet===6)
  assert(await ev(()=>cloudbreakQA.save()))
  await p.reload();await ready();await log('Ocean reload')
  assert.deepEqual(await ev(()=>{const s=cloudbreakQA.trip.state;return [s.sea.craft.map(c=>c.place),s.carrier.slot,s.carrier.stowed,s.cargo.length]}),[[-1,-1,0,-1],4,true,0])
  await key('Tab');await key('6');await wait(550);await key('h');await choose('board0');await until(()=>cloudbreakQA.trip.state.sea.pilot===0)
  await key('k');await wait(450);await snap('anchor-bridge');await log('Anchor')
  await p.mouse.move(500,306);await p.mouse.down({button:'right'});await p.mouse.move(558,348,{steps:7})
  const before=await ev(()=>[cloudbreakQA.orbs.report().launches,cloudbreakQA.state().world.edits])
  assert.equal(before[0],0)
  await p.mouse.down();await wait(90);await snap('coral')
  await p.mouse.up({button:'right'});await wait(1730);await p.mouse.up()
  const shots=await ev(()=>({report:cloudbreakQA.orbs.report(),edits:cloudbreakQA.state().world.edits,audio:cloudbreakQA.audioReport().events.map(e=>e.key)}))
  console.log('water volley',JSON.stringify(shots))
  assert(shots.report.launches>=2&&shots.report.hits.some(h=>h.wet));assert.equal(shots.edits,before[1])
  assert(shots.audio.includes('anchororb')&&shots.audio.includes('vaporhit'))
  await key('k')
  await ev(()=>{const q=cloudbreakQA;q.ocean.look(q.trip.state.sea.craft[0].yaw-Math.PI,0)})
  await p.keyboard.down('w');await p.keyboard.down('Shift')
  await until(()=>{const t=cloudbreakQA.trip,c=t.state.sea.craft[0];return Math.hypot(c.x-t.ship.x,c.z-t.ship.z)>=1000},47000)
  await log('sailed 1 km')
  await ev(()=>{
   const canvas=[...document.querySelectorAll('canvas')].sort((a,b)=>b.width-a.width)[0]
   const stream=canvas.captureStream(30)
   if(window.voyageSound)stream.addTrack(window.voyageSound.stream.getAudioTracks()[0])
   const r=window.approachReplay=new MediaRecorder(stream,{mimeType:'video/webm',videoBitsPerSecond:3300000})
   window.reel=[]
   r.ondataavailable=e=>window.reel.push(e.data)
   r.start()
  })
  await key('c');await wait(520);await log('incoming');await snap('incoming')
  assert(await ev(()=>cloudbreakQA.ocean.speed>12&&cloudbreakQA.ocean.phase==='approach'))
  await p.keyboard.down('a');await wait(115);await p.keyboard.up('a')
  await until(()=>cloudbreakQA.ocean.phase==='align',22000);await log('matching');await snap('matching')
  await p.keyboard.up('Shift');await p.keyboard.up('w')
  await until(()=>cloudbreakQA.ocean.phase==='lifting',24000);await snap('lift');await until(()=>cloudbreakQA.trip.state.ride==='ship');await log('back aboard')
  assert.deepEqual(await ev(()=>cloudbreakQA.trip.state.sea.craft.map(c=>c.place)),[-1,-1,0,-1])
  const data=await ev(async()=>{
    const r=window.approachReplay
    await new Promise(done=>{r.onstop=done;r.stop()})
    return new Promise(done=>{const reader=new FileReader();reader.onload=()=>done(reader.result.split(',')[1]);reader.readAsDataURL(new Blob(window.reel))})
  })
  fs.writeFileSync(path.join(out,'Anchor-recovery.webm'),Buffer.from(data,'base64'))
  await key('h');await choose('drop1');await until(()=>cloudbreakQA.trip.state.sea.craft[1].place===6)
  assert(await ev(()=>cloudbreakQA.trip.state.ride==='ship'))
  await key('h');await wait(200);assert(await p.locator('[data-command="board0"]').isDisabled())
  await snap('blocked-drop');await choose('load1');await until(()=>cloudbreakQA.trip.state.sea.craft[1].place===-1)
  assert(await ev(()=>cloudbreakQA.save()))
  assert.deepEqual(errors,[])
  console.log('Voyage, manifest, water contact, recall, middle-slot deployment and reload PASS')
 }catch(e){await log('failed').catch(()=>{});await snap('failure').catch(()=>{});throw e}
 finally{await b.close()}
})()
