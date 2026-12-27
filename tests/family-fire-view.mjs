// One live renderer at a time. Real family combat, terrain edits and sockets.
// Capture the mixed signal downstream of the limiter, never a raw clip.
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'

const {FAMILY_EVIDENCE:out,FAMILY_RENDERER:renderer='webgl',FAMILY_QUALITY:quality='balanced'}=process.env
assert(out,'Set FAMILY_EVIDENCE to a disposable evidence directory')
assert(['native','webgl','compat'].includes(renderer)&&['balanced','low','high'].includes(quality))
mkdirSync(out,{recursive:true})
const label='fire-'+renderer+'-'+quality
const port=+(process.env.FAMILY_PORT||4392),origin='http://127.0.0.1:'+port
const dir=mkdtempSync(join(tmpdir(),'cloudbreak-fire-'))
const statistics={renderer,quality},errors=[]
let server,browser

function observe(){
  localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.56}))
  localStorage.setItem('crew-settings',JSON.stringify({drag:true,master:.56}))
  const connect=AudioNode.prototype.connect
  window.mix=[]
  AudioNode.prototype.connect=function(dest,...args){
    if(dest===this.context.destination&&this instanceof DynamicsCompressorNode){
      const tap=this.context.createScriptProcessor(2048,2,1)
      window.rate=this.context.sampleRate
      tap.onaudioprocess=e=>{
        if(!window.recording)return
        const a=e.inputBuffer.getChannelData(0),b=e.inputBuffer.getChannelData(1)
        for(let i=0;i<a.length;i++)window.mix.push((a[i]+b[i])*.5)
      }
      connect.call(this,tap);connect.call(tap,dest)
    }
    return connect.call(this,dest,...args)
  }
  const NativeSocket=WebSocket
  window.WebSocket=class extends NativeSocket{
    constructor(...args){super(...args);window.familyLink=this}
  }
}
async function recording(page){
  const {raw,rate,events,peak,rms,failed}=await page.evaluate(()=>{
    window.recording=false
    const audio=crewReport().audio,s=window.mix,pcm=new Int16Array(s.length)
    let energy=0,peak=0,raw=''
    for(let i=0;i<s.length;i++){
      peak=Math.max(peak,Math.abs(s[i]));energy+=s[i]*s[i]
      pcm[i]=Math.max(-32767,Math.min(32767,Math.round(s[i]*32767)))
    }
    const bytes=new Uint8Array(pcm.buffer)
    for(let j=0;j<bytes.length;j+=8192)raw+=String.fromCharCode(...bytes.subarray(j,j+8192))
    const events=audio.events.filter(e=>e.key.startsWith('fire')&&e.time>=window.listenFrom)
      .map(e=>({key:e.key,bus:e.bus,time:(e.time-window.listenFrom)/1000}))
    return {raw:btoa(raw),rate:window.rate,events,peak,rms:Math.sqrt(energy/s.length),failed:audio.failed}
  })
  const samples=Buffer.from(raw,'base64'),header=Buffer.alloc(44)
  header.write('RIFF');header.writeUInt32LE(36+samples.length,4);header.write('WAVEfmt ',8)
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22)
  header.writeUInt32LE(rate,24);header.writeUInt32LE(rate*2,28);header.writeUInt16LE(2,32);header.writeUInt16LE(16,34)
  header.write('data',36);header.writeUInt32LE(samples.length,40)
  writeFileSync(join(out,label+'.wav'),Buffer.concat([header,samples]))
  statistics.audio={events,peak,rms,seconds:samples.length/(rate*2)}
  assert.deepEqual(failed,[])
  assert(rms>.0001&&peak<1&&samples.length>rate*16,'audible mix, no clipping, full burn')
  assert(events.every(e=>e.bus==='environment'))
  for(const key of ['firecatch','firebrush','fireout'])
    assert(events.some(e=>e.key===key),key+' missing from family mix')
  assert.equal(events.filter(e=>e.key==='firecatch').length,1,'reconnect cannot replay ignition')
}
try{
  const initial=new Game(firstWorld()),home=initial.world(0),device=token()
  const pin=String(1000+Math.floor(Math.random()*9000))
  Object.assign(home.p.sky,{hour:18.7,paused:true,wind:1})
  const observers=['Field','Return'].map((name,i)=>{
    const p=initial.create(name,'#4499dd',i),x=1049.7,z=627.5
    Object.assign(p,{x,y:home.floor(x,z),z,yaw:0})
    return p
  })
  const db=store(dir,{admin:await pinHash(token()),world:initial.s})
  try{
    db.approve(device,'Fixture')
    for(const p of observers)db.save(initial.s,{id:p.id,pin:await pinHash(pin)})
  }finally{db.close()}
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
  async function viewer(p){
    const page=await browser.newPage({viewport:{width:1024,height:640}})
    page.setDefaultTimeout(90000)
    page.on('pageerror',err=>errors.push(err.message.slice(0,140)))
    await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
    await page.addInitScript(observe)
    const joins=[]
    page.on('websocket',socket=>socket.once('framereceived',({payload})=>{
      const {tick,fires}=JSON.parse(payload)
      joins.push({tick,fires})
    }))
    await page.goto(origin+'/?qa&renderer='+renderer+'&quality='+quality)
    await page.getByRole('button',{name:p.name,exact:true}).click()
    await page.fill('#pin',pin);await page.click('#join')
    await page.waitForFunction(()=>window.crewReport?.().audio.state==='running'&&document.querySelector('canvas')?.dataset.fps)
    await page.addStyleTag({content:'body > :not(canvas){visibility:hidden !important}'})
    return {page,joins}
  }
  async function capture(page,stage){
    statistics[stage]=await page.evaluate(()=>{
      const {backend,low,tick,fires,impacts,audio,eye,ray}=crewReport()
      const soot=crewField().scene.children.filter(o=>o.name==='Surface burn'&&o.material.color.getHex()===0x1d100b)
        .reduce((n,o)=>n+o.count,0)
      return {backend,low,time:tick/20,fires,impacts,eye,ray,soot,brush:audio.loops.includes('ground brush')}
    })
    await page.screenshot({path:join(out,label+'-'+stage+'.png')})
    return statistics[stage]
  }
  const {page,joins}=await viewer(observers[0])
  const g=server.game,w=g.world(0),pilot=g.create('Arc','#77cc66',1)
  g.connect(pilot.id)
  const v=g.s.fleet[pilot.id+'-Sol'],x=1046.45,z=634
  delete v.carrier
  Object.assign(v,{x,y:w.floor(x,z),z,yaw:0,tool:2})
  Object.assign(pilot,{x,y:v.y,z})
  g.board(pilot,v)
  const command=(seq,op)=>g.action(pilot.id,{seq,op,epoch:v.epoch,seat:v.id,planet:0,yaw:0,pitch:-.84})
  command(1,'resume')
  await page.waitForTimeout(1000)
  const before=await capture(page,'before')
  assert.equal(before.impacts.length,0)
  await page.evaluate(()=>{window.listenFrom=performance.now();window.recording=true})
  command(2,'fire')
  await page.waitForFunction(()=>crewReport().fires.active>0&&crewReport().audio.loops.includes('ground brush'))
  await page.waitForTimeout(900)
  // Falling into the new crater can tip the view into a skydiving pose.
  // Return to the original eyeline using the game's normal drag listener.
  await page.evaluate(()=>{
    const pitch=Math.asin(crewReport().ray[1])
    if(pitch<-.55)document.querySelector('canvas').dispatchEvent(new MouseEvent('mousemove',
      {bubbles:true,buttons:1,movementY:Math.round((pitch+.24)/.0025)}))
  })
  await page.waitForTimeout(250)
  const live=await capture(page,'burn')
  assert(live.fires.active&&live.fires.ports&&live.fires.lights&&live.brush)
  const hit=live.impacts.find(p=>p.arc&&p.kind==='soil')
  assert(hit&&Math.abs(hit.fade-hit.end-90)<1e-6)
  await page.evaluate(()=>window.familyLink.close())
  await page.waitForFunction(tick=>window.familyLink.readyState===1&&crewReport().tick>tick,live.time*20+15)
  const back=await capture(page,'returned')
  assert(joins.length>=2&&joins.at(-1).fires.some(p=>p.id===hit.id&&p.start===hit.start))
  assert(back.time>live.time&&back.time<hit.end&&back.fires.active)
  await page.waitForFunction(()=>crewReport().fires.active===0&&crewReport().fires.marks>0&&!crewReport().audio.loops.includes('ground brush'))
  await page.waitForTimeout(850)
  const mark=await capture(page,'scorch')
  assert(mark.soot&&!mark.fires.lights&&!mark.fires.ports&&!mark.brush)
  await recording(page)
  await page.context().close()
  g.disconnect(pilot.id)
  const observer=g.s.players[observers[1].id]
  observer.y=w.floor(observer.x,observer.z)
  const late=await viewer(observers[1])
  await late.page.waitForFunction(()=>crewReport().fires.marks>0)
  const joined=await capture(late.page,'late')
  assert(late.joins[0].fires.some(p=>p.id===hit.id&&p.end===hit.end&&p.fade===hit.fade))
  assert(joined.soot&&!joined.fires.active&&!joined.brush&&joined.time>hit.end&&joined.time<hit.fade)
  assert(!await late.page.evaluate(()=>crewReport().audio.events.some(e=>e.key==='firecatch')))
  assert.deepEqual(errors,[])
  console.log(label,live.backend,live.fires,statistics.audio)
}finally{
  writeFileSync(join(out,label+'.json'),JSON.stringify({...statistics,errors},null,2))
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}
