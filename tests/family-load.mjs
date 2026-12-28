// Run after a build. Each invocation starts its own loopback server with
// a private temporary directory. LOAD_SIZE=223 adds 1,939,496 wet cells.
// RTT here is an ordered application delay, not TCP-level packet loss.
// LOAD_FOUR=1 node tests/family-load.mjs runs the 65 s, four-socket test.
// For a larger test, set LOAD_SHAPE to an absolute numerical JSON path
// (see family-load-shape.mjs). Set WWQA to an existing evidence directory
// and LOAD_LABEL to a distinct report name for each run.
import {fork} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
import WebSocket from 'ws'
import {checkWave,gaugeReader} from './family-load-wave.mjs'
import {receiveWater} from '../src/crew-water.js'
import {receiveFleet} from '../src/crew-fleet.js'
import {receiveNearby} from '../src/fluid-link.js'
import {PlanetFluids} from '../src/planet-fluids.js'
const four=process.env.LOAD_FOUR==='1',shape=!!process.env.LOAD_SHAPE
const mode=process.env.LOAD_WORLD||'home',count=+(process.env.LOAD_COUNT||(four?4:16))
const duration=+(process.env.LOAD_SECONDS||(four?65:600)),browsers=+(process.env.LOAD_BROWSERS??(four?0:2))
const rtts=(process.env.LOAD_RTT||(four?'50,100,150,100':'50,100,150')).split(',').map(Number)
const origin='http://127.0.0.1:'+(process.env.FAMILY_PORT||4293)
const size=+(process.env.LOAD_SIZE??(shape?0:22)),warm=+(process.env.LOAD_WARM??(shape?48:12))
const ports=Number(process.env.LOAD_CLIENT_PORT||0)
assert(['home','mixed','inferno'].includes(mode)&&count>=3&&count<=16&&duration>=10)
if(four)assert(count===4&&!browsers&&mode==='home'&&Number.isInteger(duration)&&duration>=30,
 'LOAD_FOUR requires four Home sockets and at least 30 measured seconds')
if(shape)assert(four&&!size&&process.env.LOAD_LARGE_WORLD!=='1','LOAD_SHAPE requires LOAD_FOUR=1 and LOAD_SIZE=0')
const dir=mkdtempSync(join(tmpdir(),'family-load-'))
// Match the dedicated server's runtime heap budget. Forcing a 5.6 GiB
// heap here delays collection while the physics workers need the same RAM.
const child=fork(new URL('./family-load-server.mjs',import.meta.url),[dir,origin,mode,count,size],{execArgv:[]})
const errors=[],clients=[],pages=[],answers={}
const exited=once(child,'exit')
child.on('exit',()=>{for(const s of clients)s.ws?.terminate()})
// Retain aggregate startup samples even when the queue never drains.
// Neither the IPC roster nor the account or connection data belongs here.
const startup=[]
child.on('message',m=>{
 Object.assign(answers,m)
 if(m.stats&&!answers.begin&&process.env.WWQA){
  const {at,tick,active,water,cave,pending,mem,solvers}=m.stats
  const warm=m.stats.warm??solvers?.find(w=>w.planet===0)
  const cold=m.stats.cold??solvers?.find(w=>w.planet===2)
  startup.push({at,tick,active,water,cave,pending,mem,solvers,homePending:warm?.pending,
   frostWater:cold?.completed,frostPressure:cold?.pressureSteps,frostPending:cold?.pending})
  if(startup.length%10===0)recordStartup()
 }
})
function recordStartup(){
 if(process.env.WWQA)writeFileSync(join(process.env.WWQA,process.env.LOAD_LABEL+'.warmup.json'),JSON.stringify(startup))
}
const until=async key=>{
 for(let i=0;i<1200;i++){
  if(answers[key])return answers[key]
  if(child.exitCode!==null)throw Error('Test server exited')
  await wait(100)
 }
 throw Error('Timed out waiting for '+key)
}
const report=a=>{
 if(!a.length)return {n:0}
 a.sort((x,y)=>x-y)
 return {n:a.length,p50:a[a.length>>1],p95:a[Math.floor(.95*a.length)],p99:a[Math.floor(.99*a.length)],max:a.at(-1)}
}
let browser,timer
async function bot(index,r,rtt){
 const login=await fetch(origin+'/api/login',{method:'POST',headers:{origin,cookie:'device='+r.dev,'content-type':'application/json'},body:JSON.stringify({id:r.id,pin:r.pin,version:'local'})})
 assert.equal(login.status,200)
 const cookie='device='+r.dev+'; '+login.headers.get('set-cookie').split(';')[0]
 const s={index,planet:r.planet,rtt,samples:[],gaps:[],wire:0,inputs:0,resets:0,delivery:[],controls:[],joins:[]}
 clients.push(s)
 async function connect(){
  const started=Date.now(),reader=four?gaugeReader(answers.shafts):undefined,pending=[]
  const localPort=ports?ports+2*index+Number(!!s.ws):undefined
  const ws=new WebSocket(origin.replace('http:','ws:')+'/play?v=local',{origin,headers:{cookie},localPort})
  s.ws=ws
  const water=receiveWater(),store=new PlanetFluids({},r.planet,44000)
  let seq=0,last=0,prev,firstPart
  const send=msg=>setTimeout(()=>{if(ws.readyState===1)ws.send(JSON.stringify(msg))},rtt/2)
  s.input=(t)=>{
   if(!prev||s.ws!==ws)return
   const p=prev.pilots.find(p=>p.id===r.id),vehicle=prev.fleet.find(v=>v.id===p.seat)
   if(vehicle&&vehicle.driver!==r.id){
    if(t===120)send({op:'exit',seq:++seq,seat:p.seat,epoch:vehicle.epoch})
    return
   }
   const cycle=(t+index*7)%160
   const yaw=r.planet?Math.PI*.5:Math.PI
   let move=cycle<40?.4:cycle<80?-.4:0,strafe=cycle>=80?(cycle<120?.4:-.4):0,lift=0
   if(vehicle){
    // Fly around the changing area using ordinary controls. Wind takes
    // an open-loop pattern out of the local replication radius over time.
    const phase=t/135+index,clamp=n=>Math.max(-1,Math.min(1,n))
    const x=(r.planet?320:682)+120*Math.cos(phase)-vehicle.x
    const z=(r.planet?-1030:3686)+105*Math.sin(phase)-vehicle.z
    move=clamp((-Math.sin(yaw)*x-Math.cos(yaw)*z)/50)
    strafe=clamp((Math.cos(yaw)*x-Math.sin(yaw)*z)/50)
    lift=clamp((180-vehicle.y)/30)
   }
   if(four&&answers.begin)pending.push([seq+1,Date.now()])
   send({op:'input',seq:++seq,move,strafe,lift,yaw,pitch:-.45,boost:false,
    // Preserve the two observation shafts in bot-only runs too.
    cut:!vehicle&&index>=2&&t%180<14&&(four?index===2:index%3===1),seat:p.seat,epoch:vehicle?.epoch})
   s.inputs++
  }
  ws.on('error',()=>errors.push('socket '+index))
  ws.on('message',raw=>setTimeout(()=>{
   if(ws.readyState!==1)return
   const f=JSON.parse(raw)
   if(f.error){errors.push('server response '+index);return}
   const p=f.pilots.find(p=>p.id===r.id)
   if(!receiveFleet(f,prev)){errors.push('fleet base '+index);return}
   if(f.waterPart&&f.waterIndex===0)firstPart=f.probe?.v
   if(f.waterEnd&&f.probe)f.probe.v=firstPart
   const ack=water(f,p)
   if(!ack){errors.push('water base '+index);return}
   let levels
   try{levels=reader?.(f)}catch(e){errors.push('pressure '+index+' '+e.message);return}
   if(!prev)s.joins.push(Date.now()-started)
   if(!prev)send({op:'resume',seq:++seq,protocol:2,seat:p.seat,epoch:f.fleet.find(v=>v.id===p.seat)?.epoch})
   prev=f
   if(f.streamReset)s.resets++
   if(f.fluids)receiveNearby(store,f.fluids)
   if(f.waterUpdate||f.fluidUpdate){
    const a={op:'waterAck',update:f.waterUpdate,fluid:f.fluidUpdate,protocol:2,...ack}
    if(s.delay)setTimeout(()=>send(a),s.delay)
    else send(a)
   }
   if(f.probe?.b){
    if(last)s.gaps.push(Date.now()-last)
    last=Date.now()
    if(four){
     s.delivery.push(last-f.probe.sent)
     while(pending.length&&pending[0][0]<=f.ack)s.controls.push(last-pending.shift()[1])
    }
    if(r.planet?f.fluids:f.waterHeads)s.samples.push([f.probe.v,last,levels])
   }
  },rtt/2))
  await once(ws,'message')
 }
 s.reconnect=async()=>{
  s.wire+=s.ws._socket.bytesRead
  if(s.ws.readyState!==1)throw Error('Test client interrupted')
  s.ws.close();await once(s.ws,'close')
  await wait(300);await connect()
 }
 await connect()
}
async function viewer(i,r,rtt){
 const page=await browser.newPage({viewport:{width:960,height:540}})
 page.on('pageerror',e=>errors.push('viewer '+i+' '+e.message.slice(0,100)))
 await page.context().addCookies([{name:'device',value:r.dev,url:origin,httpOnly:true,sameSite:'Strict'}])
 await page.addInitScript(({rtt,planet,shafts})=>{
  localStorage.setItem('crew-settings',JSON.stringify({drag:true,quality:'balanced',master:.12}))
  const m=window.runStats={samples:[],frames:[],arrivals:[],gaps:[],bytes:0,stalls:[],long:[]}
  let start,largest=0,lastPart
  new PerformanceObserver(list=>{
   if(active)for(const entry of list.getEntries())if(entry.duration>=100)
    m.long.push([Math.round(entry.startTime+performance.timeOrigin-start),Math.round(entry.duration)])
  }).observe({type:'longtask',buffered:false})
  const Native=window.WebSocket
  let active=false,prev,at,layout,partial='',applied=0,local=0
  window.WebSocket=class extends Native{
   send(data){
    const msg=JSON.parse(data)
    if(msg.op==='waterAck'){
     if(msg.applied)applied=msg.applied
     if(msg.local)local=msg.local
    }
    setTimeout(()=>{if(this.readyState===1)super.send(data)},rtt/2)
   }
   set onmessage(fn){
    super.onmessage=e=>setTimeout(()=>{
     const f=JSON.parse(e.data)
     const time=performance.now()
     fn.call(this,e)
     largest=Math.max(largest,performance.now()-time)
     if(f.streamReset||f.waterDiscard){partial='';layout=null}
     if(f.waterPart){
      if(!partial)lastPart=f.probe?.v
      partial+=f.waterPart
      if(f.probe)f.probe.v=lastPart
      if(f.waterEnd){Object.assign(f,JSON.parse(partial));partial=''}
     }
     if(f.waterRuns)layout=f.waterRuns
     if(!f.probe?.b)return
     active=true;start=f.probe.b
     if(prev)m.gaps.push(Date.now()-prev)
     prev=Date.now();m.bytes+=e.data.length
     if(planet?!f.fluids:!f.waterHeads)return
     // The real client must accept the base and terrain dependency
     // before this packet can count as rendered.
     if(planet?local!==f.fluidUpdate:applied!==f.waterUpdate)return
     const reached=[]
     if(planet)for(const [x,z,low,ceiling,,depth] of f.fluids.lava[0]){
      if(z!==-1030||depth<.1||x>426||x<226||(426-x)%40!==0)continue
      const grade=12-(426-x)*.04
      if(low<=grade&&(ceiling??Infinity)>grade)reached.push((426-x)/40)
     }
     if(!planet&&layout)for(let k=0;k<layout.length;k+=3)
      if(f.waterHeads[layout[k+2]]>=-11.9)for(let n=0;n<shafts.length;n++){
       if(shafts[n]>=layout[k]&&shafts[n]<layout[k]+layout[k+1])reached.push(n)
      }
     requestAnimationFrame(()=>requestAnimationFrame(()=>{
      const now=Date.now()
      m.samples.push([f.probe.v,now])
      for(const n of reached)m.arrivals[n]??=now-f.probe.b
     }))
    },rtt/2)
   }
  }
  function draw(now){
   if(active&&at){
    const gap=Math.round((now-at)*10)/10
    m.frames.push(gap)
    if(gap>140)m.stalls.push([Date.now()-start,gap,Math.round(largest),document.querySelector('canvas')?.width])
   }
   largest=0
   at=now;requestAnimationFrame(draw)
  }
  requestAnimationFrame(draw)
 },{rtt,planet:r.planet,shafts:answers.shafts})
 await page.goto(origin+'/?qa'+(i%2?'&renderer=webgl':''))
 await page.getByRole('button',{name:r.name,exact:true}).click()
 await page.fill('#pin',r.pin);await page.click('#join')
 await page.waitForFunction(()=>window.crewReport?.()?.position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:90000})
 await page.keyboard.down('ShiftLeft');await page.keyboard.down('KeyW')
 pages.push({index:i,planet:r.planet,page,rtt})
}
try{
 const roster=await until('roster')
 console.log('Ready',mode,count,browsers,duration,size,'server process',child.pid)
 if(browsers){
  const {chromium}=await import('playwright')
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chromium',args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']})
 }
 for(let i=0;i<count;i++){
  const rtt=rtts[i%rtts.length]
  if(i<browsers)await viewer(i,roster[i],rtt)
  else await bot(i,roster[i],rtt)
 }
 let t=0
 timer=setInterval(()=>{
  t++
  for(const s of clients)s.input(t)
  if(t%40===0)for(const {page} of pages){
   const left=t%80===40
   page.keyboard.up(left?'KeyW':'KeyS').then(()=>page.keyboard.down(left?'KeyS':'KeyW')).catch(()=>{})
  }
 },50)
 await wait(warm*1000)
 // Keep cold graph construction separate from normal-speed measurements.
 for(let i=0;i<90&&(answers.stats?.pending>3||answers.stats?.active!==count);i++)await wait(1000)
 recordStartup()
 assert.equal(answers.stats?.active,count)
 assert(answers.stats.pending<=3,'worker failed to drain startup backlog, '+answers.stats.pending+' steps pending')
 child.send('start')
 await until('begin')
 const begin=Date.now()
 let slow=false,rejoin=false
 for(let n=1;n<=duration;n++){
  await wait(Math.max(0,begin+1000*n-Date.now()))
  if(child.exitCode!==null)throw Error('Test server stopped at '+n+' s')
  if(n===Math.floor(duration*.35)&&!slow){
   const reader=clients.at(-1)
   if(four){
    // Stop reading the real TCP stream, then resume its ordered backlog.
    const at=Date.now()
    reader.ws.pause()
    setTimeout(()=>{reader.ws.resume();reader.paused=Date.now()-at},750)
   }else reader.delay=500
   slow=true
  }
  if(n===Math.floor(duration*.35)+2)clients.at(-1).delay=0
  if(n===Math.floor(duration*.7)&&!rejoin){rejoin=true;await clients[0].reconnect()}
  if((n===12||n===40)&&process.env.WWQA){
   for(const {page,index} of pages)await page.screenshot({path:join(process.env.WWQA,process.env.LOAD_LABEL+'-'+index+'-'+n+'.jpg')})
  }
  if(n%10===0&&process.env.WWQA)writeFileSync(join(process.env.WWQA,process.env.LOAD_LABEL+'.progress.json'),JSON.stringify({n,stats:answers.stats,errors:errors.slice(0,3)}))
  if(n%30===0){const a=answers.stats;console.log('seconds',n,'tick',a.tick,'water',a.water,'queue',a.pending,'RSS MiB',a.mem,'active',a.active,'errors',errors.length)}
 }
 child.send('end')
 const end=await until('end')
 await wait(750)
 clearInterval(timer)
 const viewers=[]
 function measure(s){
  const {index,planet,rtt,samples,gaps}=s
  const expected=answers.publications[planet?1:0],times=[],byMinute=[]
  let missing=0,j=0
  for(const [version,when] of expected){
   while(j<samples.length&&samples[j][0]<version)j++
   if(j<samples.length){
    const ms=samples[j][1]-when
    times.push(ms)
    ;(byMinute[Math.floor((when-answers.begin)/60000)]??=[]).push(ms)
   }
   else missing++
  }
  const extra=four?{...checkWave(samples,answers.gauges,answers.begin),delivery:report(s.delivery),
   controls:report(s.controls),joins:s.joins,paused:s.paused}:undefined
  return {index,planet,rtt,updates:samples.length,delay:report(times),minutes:byMinute.map(report),missing,gaps:report(gaps),...extra}
 }
 for(const p of pages){
  const data=await p.page.evaluate(()=>{const {driver,backend}=crewReport();return {...window.runStats,driver,backend}})
  viewers.push({...measure({...p,...data}),backend:data.backend,frames:report(data.frames),stalls:data.stalls,long:data.long,arrivals:data.arrivals,decoded:data.bytes,driver:data.driver})
 }
 for(const s of clients)viewers.push({...measure(s),wire:s.wire+s.ws._socket.bytesRead,inputs:s.inputs,resets:s.resets})
 const {high,maxPending,coldPending,stepP95,maxStep,start,samples}=answers
 const rates=[]
 for(let offset=0;offset+60000<=end.at-start.at;offset+=60000){
  const first=samples.find(s=>s.at>=start.at+offset)
  const last=samples.find(s=>s.at>=start.at+offset+60000)
  const seconds=(last.at-first.at)/1000
  const rate={tick:(last.tick-first.tick)/seconds,water:(last.water-first.water)/seconds,cave:(last.cave-first.cave)/seconds,lava:(last.lava-first.lava)/seconds}
  if(process.env.LOAD_LARGE_WORLD==='1'){
   rate.frostWater=(last.cold.completed-first.cold.completed)/seconds
   rate.frostPressure=(last.cold.pressureSteps-first.cold.pressureSteps)/seconds
  }
  rates.push(rate)
 }
 const {front,below,filled,volume}=answers
 const seconds=(end.at-start.at)/1000
 const measured=four?{seconds,tickHz:(end.tick-start.tick)/seconds,waterHz:(end.water-start.water)/seconds,
  pressureHz:(end.cave-start.cave)/seconds,stepInterval:report(answers.intervals),shape:answers.shape}:undefined
 const results={mode,count,duration,size,front,below,filled,volume,high,maxPending,coldPending,stepP95,maxStep,start,end,viewers,samples,rates,measured,errors:errors.slice(0,10)}
 if(process.env.WWQA)writeFileSync(join(process.env.WWQA,process.env.LOAD_LABEL+'.json'),JSON.stringify(results))
 console.log('ticks',end.tick-start.tick,'water',end.water-start.water,'cave',end.cave-start.cave,'step P95 ms',stepP95,'longest',maxStep,'peak MiB',high,'errors',errors.slice(0,3))
 for(const v of viewers)console.log(v.index,v.backend||'ws',v.rtt,'updates',v.updates,'delay',v.delay.p95,v.delay.max,'missing',v.missing,'arrival',v.arrivals?.at(-1))
 assert.equal(errors.length,0)
 assert.equal(end.active,count)
 if(four){
  console.log('Measured',measured)
  for(const v of viewers){
   assert(v.matched&&!v.mismatched&&v.allTransitions,'Pressure mismatch on socket '+v.index)
   assert(v.arrivals[5]>=5000&&v.arrivals[5]<=10000,'200 m gauge on socket '+v.index+': '+v.arrivals[5]+' ms')
   assert(v.delivery.p95<=250&&v.controls.n,'Unresponsive socket '+v.index)
  }
  assert(viewers[0].joins.length===2&&viewers.at(-1).paused>=700,'Reconnect or slow reader missing')
  assert(measured.tickHz>=19.8&&measured.waterHz>=9.9&&measured.pressureHz>=4.95,'Simulation behind elapsed time')
 }
 for(let i=0;i<count;i++){
  const distance=Math.max(...samples.map(s=>s.range[i]))
  assert(distance<=(roster[i].planet?430:1300),'pilot '+i+' left the observation area at '+distance+' m')
 }
 assert(viewers.every(v=>v.updates&&v.delay.p95<=250&&!v.missing))
 assert(end.tick-start.tick>=duration*19.8)
 for(const rate of rates){
  assert(rate.tick>=19.8,JSON.stringify(rate))
  if(process.env.LOAD_LARGE_WORLD==='1')assert(rate.frostWater>=9.9&&rate.frostPressure>=4.95,JSON.stringify(rate))
  if(mode!=='inferno')assert(rate.water>=9.9&&rate.cave>=4.95,JSON.stringify(rate))
  if(mode!=='home')assert(rate.lava>=9.9,JSON.stringify(rate))
 }
 if(mode!=='inferno'){
  const i=front.findIndex(s=>s[6]>=.1)
  assert(i>=0&&front[i][0]>=5000&&front[i][0]<=10000,'server front '+front[i]?.[0]+' ms, '+below+' deeper cells')
  const j=front.findIndex(s=>s[0]>=front[i][0]+400)
  assert(j>i&&front.slice(i,j+1).every(s=>s[6]>=.1),'front did not persist')
  if(duration>=90)assert(filled,'gallery not filled')
 }
 for(const v of viewers)if(v.backend&&!v.planet)
  assert(v.arrivals[5]>=5000&&v.arrivals[5]<=10000,'200 m shaft '+v.arrivals[5]+' ms')
 if(mode!=='home'&&duration>=300){
  const i=samples.findIndex(s=>s.depth>=.1)
  assert(i>=0&&samples[i].at-start.at<=120000)
  for(const v of viewers)if(v.backend&&v.planet)
   assert(v.arrivals[5]>0&&v.arrivals[5]<=120000,'200 m trench '+v.arrivals[5]+' ms')
  assert(samples.slice(i).filter(s=>s.at-samples[i].at<=180000).every(s=>s.u<0))
 }
 assert(high<8192&&end.pending<=4)
 assert(end.inputs.every(n=>n>0))
}finally{
 clearInterval(timer)
 for(const s of clients)s.ws?.close()
 await browser?.close()
 if(child.connected){child.send('close');await until('closed');assert(answers.saved>=answers.end?.tick||!answers.end)}
 await exited
 rmSync(dir,{recursive:true,force:true})
}
