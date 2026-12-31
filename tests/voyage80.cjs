// Disposable Edge profile. Use keyboard input for all transitions. Reposition only between scenes.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict')
const {CX,CZ,FLOOR,liftX,liftZ}=require('../src/orbital.ts')
const out=process.env.WWQA,game=process.env.GAME
assert(game&&out)
;(async()=>{
 const b=await chromium.launch({channel:'msedge'}),errors=[],report=[]
 const p=await b.newPage({viewport:{width:1360,height:765}})
 const ev=(fn,a)=>p.evaluate(fn,a),key=k=>p.keyboard.press(k),wait=t=>p.waitForTimeout(t)
 const until=(fn,t=24000)=>p.waitForFunction(fn,null,{timeout:t})
 const ready=()=>until(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,95000)
 const state=()=>ev(()=>{const q=cloudbreakQA,t=q.trip,s=t.state,o=q.state()
  return {at:o.at,fort:o.fortress.position,sky:s.sky,backend:o.backend,quality:o.quality,render:o.render,perf:o.pacing,place:t.planet,ship:t.ship.toArray(),ride:s.ride,flight:s.flight,menu:t.menu,door:t.ark.door,dock:s.dock,atvs:s.sea.atvs,cargo:s.carrier,craft:s.sea.craft.map(x=>x.place),hold:q.ocean.phase,id:s.sea.pilot,title:document.querySelector('#mode-title').textContent,guide:document.querySelector('#key-guide').textContent,audio:q.audioReport().events.slice(-12).map(e=>e.key)}})
 const snap=async n=>{
  await wait(450);const s=await state();report.push([n,s]);console.log(n,s.place,s.title,s.at,s.sky.route,s.sky.level)
  await p.screenshot({path:out+'/'+n+'.jpg',quality:91})
  fs.writeFileSync(out+'/voyage80.json',JSON.stringify(report,null,2))
 }
 const reload=async()=>{assert(await ev(()=>cloudbreakQA.save()));await p.reload();await ready();await p.click('#play');await wait(550)}
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,200))})
 p.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,230))})
 await p.addInitScript(()=>{
  localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality:'high',drag:true,volume:.55}))
  const connect=AudioNode.prototype.connect
  AudioNode.prototype.connect=function(to,...args){
   if(to===this.context.destination&&!window.tap){
    const c=this.context,node=c.createScriptProcessor(4096,2,2)
    connect.call(this,node);connect.call(node,c.destination)
    const tap=window.tap={data:[],on:false,rate:c.sampleRate}
    node.onaudioprocess=e=>{
     if(!tap.on)return
     const a=e.inputBuffer.getChannelData(0),b=e.inputBuffer.getChannelData(1)
     const mono=new Int16Array(a.length)
     for(let i=0;i<a.length;i++)mono[i]=Math.round(Math.max(-1,Math.min(1,(a[i]+b[i])*.5))*32767)
     tap.data.push(btoa(String.fromCharCode(...new Uint8Array(mono.buffer))))
    }
   }
   return connect.call(this,to,...args)
  }
 })

 const record=()=>ev(()=>{window.tap.on=true})
 const audio=async name=>{
  const {data,rate,voices,events,failed}=await ev(()=>{const a=window.tap;a.on=false
   const r=cloudbreakQA.audioReport();return {data:a.data.splice(0),rate:a.rate,voices:r.peak,failed:r.failed,events:[...new Set(r.events.map(e=>e.key))]}})
  assert.deepEqual(failed,[]);assert(voices<=32)
  const pcm=Buffer.concat(data.map(s=>Buffer.from(s,'base64'))),h=Buffer.alloc(44)
  console.log(name,pcm.length/2/rate,voices,events)
  assert(pcm.length>rate)
  h.write('RIFF');h.writeUInt32LE(36+pcm.length,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16)
  h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(rate,24);h.writeUInt32LE(rate*2,28)
  h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40)
  fs.writeFileSync(out+'/'+name+'.wav',Buffer.concat([h,pcm]))
 }
 const station=async()=>{
  await ev(()=>{const q=cloudbreakQA;q.jumpTo(...q.trip.ark.station().toArray())})
  await wait(300);await key('e');await until(()=>cloudbreakQA.trip.state.sky.piloting)
 }
 const launch=async()=>{await key('Space');await until(()=>cloudbreakQA.trip.state.sky.flying&&!cloudbreakQA.trip.state.sky.route)}
 // Reposition between the powered ascent and the actual docking sequence.
 // 1,500 m opens the chart. The hangar is now 18 km above the surface.
 const approach=async()=>{
  await ev(at=>cloudbreakQA.carrierDeck.root.position.fromArray(at),[CX,FLOOR+35,CZ+722])
  await until(()=>cloudbreakQA.state().at[1]>17000)
  await key('l');await until(()=>cloudbreakQA.trip.state.sky.route==='fort')
 }
 const flight=async()=>{
  await p.keyboard.down('Shift');await p.keyboard.down('Space')
  await until(()=>cloudbreakQA.state().fortress.position[1]>1530,45000)
  await p.keyboard.up('Space');await p.keyboard.up('Shift')
  await approach()
 }
 const bridge=async n=>{
  await key('e');await ev(at=>cloudbreakQA.jumpTo(...at),[liftX,FLOOR,liftZ]);await key('e');await key('e')
  assert.equal((await state()).sky.level,2)
  await key('t');await key(''+(n+1));await p.waitForFunction(n=>cloudbreakQA.trip.planet===n,n)
  await key('g');await station();await launch()
  await key('l');await until(()=>!cloudbreakQA.trip.state.sky.route)
 }
 try{
  await p.goto(game+'?qa');await ready();await p.click('#play');await wait(900)
  await ev(()=>{const q=cloudbreakQA,t=q.trip,f=q.carrierDeck;q.reset(2841)
    Object.assign(t.state.carrier,{slot:1,stowed:true});t.state.dock=0;t.ship.copy(f.pad(0).point)})
  await station();await snap('flight-room')
  await record();await launch();await snap('rocket-launch');await audio('liftoff')
  await flight();await until(()=>cloudbreakQA.state().fortress.position[2]<-1120,36000);await snap('approach')
  await until(()=>cloudbreakQA.trip.state.sky.fortBay,35000)
  await snap('docked');await reload();await bridge(6)
  await ev(()=>{const q=cloudbreakQA;q.carrierDeck.root.position.set(475,260,1520)})
  await wait(650);await record();await key('l');await until(()=>cloudbreakQA.trip.state.sky.floating)
  await snap('splashdown');await key('e');await key('h')
  await until(()=>cloudbreakQA.trip.state.sea.pilot===0);await snap('alongside')
  await key('h');await wait(120);await snap('recovery');await until(()=>cloudbreakQA.trip.state.sea.craft[0].place===-2)
  await audio('recovery');await reload();assert((await state()).sky.floating)
  await station();await launch()
  await approach();await until(()=>cloudbreakQA.trip.state.sky.fortBay,35000)
  await bridge(0)
  await ev(()=>{const q=cloudbreakQA;q.carrierDeck.root.position.set(165,115,10)})
  await wait(700);await key('l');await until(()=>!cloudbreakQA.trip.state.sky.flying)
  await key('e');await snap('welcome-home')
  const s=await state();assert(!s.sky.floating&&!s.sky.piloting&&!s.sky.fortBay)
  assert(s.place===0&&s.cargo.slot===1&&s.cargo.stowed&&s.dock===0&&s.craft[0]===-2&&s.craft[3]===-2)
  assert.deepEqual(errors,[]);console.log('Loaded fortress round trip Home • Ocean World • Home PASS')
 }catch(e){
  console.error(e);console.error(await state().catch(()=>null));await p.screenshot({path:out+'/failed-voyage.jpg'});process.exitCode=1
 }finally{await b.close()}
})()
