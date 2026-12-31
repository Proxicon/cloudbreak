// Two real family clients on a disposable server. FAMILY_DIST may point at a
// prior checkout's dist/ with BASELINE=1. FAMILY_EVIDENCE enables captures.
import assert from 'node:assert/strict'
import {randomInt} from 'node:crypto'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'
import {pinHash,store,token} from '../server/storage.mjs'
import {fronts} from '../src/fronts.js'
import {dustDevils} from '../src/dust.js'
import {radii} from '../src/globe.ts'
import {adjustSky} from '../src/sky-clock.js'

const dist=resolve(process.env.FAMILY_DIST||'dist'),out=process.env.FAMILY_EVIDENCE
const {Game,firstWorld,run}=await import(pathToFileURL(resolve(dist,'../dist-server/index.mjs')))
const port=+(process.env.FAMILY_PORT||4298),origin='http://127.0.0.1:'+port
const renderer=process.env.FAMILY_RENDERER||'native',baseline=process.env.BASELINE==='1'
const seed=-2001,contact=2397,seconds=contact*.05+.12
const cells=fronts(seed,radii[1],0,0,seconds,1,true).near
const cell=cells.find(c=>c.key===seed+'/0/0/0')
const target=dustDevils([cell],seconds)[0]
assert.ok(target,'The fixed Ember front must produce a column')
const errors=[],dir=mkdtempSync(join(tmpdir(),'cloudbreak-dust-'))
let server,browser

function observers(land){
  const angle=Math.atan2(target.z-cell.z,target.x-cell.x)
  const at=(d,h)=>{
    const x=target.x+d*Math.cos(angle),z=target.z+d*Math.sin(angle)
    const y=land.floor(x,z)+h
    return {planet:1,x,y,z,yaw:Math.atan2(x-target.x,z-target.z),jet:h>0,vy:0}
  }
  return [at(.86*cell.r-Math.hypot(target.x-cell.x,target.z-cell.z),100),at(-58,0)]
}
async function seedWorld(){
  const s=firstWorld()
  s.tick=contact-40
  for(const id of [1,2,4])s.planets[id]={id,seed:-2000-id,changes:[],buildings:[],
    ice:structuredClone(s.planets[0].ice),revision:0,sky:{hour:12,paused:true,wind:1,tick:0,cycle:120}}
  const g=new Game(s),login=[]
  const db=store(dir,{admin:await pinHash(token()),world:s})
  try{
    for(const [i,pose] of observers(g.world(1)).entries()){
      const name=i?'Crosswind':'Approach',p=g.create(name,'#6088ba',i)
      Object.assign(p,pose)
      p.visits.push(1)
      const device=token(),pin=String(randomInt(1000,10000))
      db.approve(device,name)
      db.save(s,{id:p.id,pin:await pinHash(pin)})
      login.push({name,id:p.id,device,pin})
    }
  }finally{db.close()}
  return login
}
async function joinPilot({name,device,pin}){
  const page=await browser.newPage({viewport:{width:960,height:540}})
  page.setDefaultTimeout(60000)
  page.on('pageerror',e=>errors.push(e.message.slice(0,160)))
  page.on('console',m=>{if(/GPUValidationError|shader error/i.test(m.text()))errors.push(m.text().slice(0,160))})
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.addInitScript(record=>{
    localStorage.setItem('crew-settings',JSON.stringify({drag:true,fog:25,quality:'balanced',weatherQuality:'medium'}))
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0}))
    if(!record)return
    // Tee the final game mix into the recording without capturing a microphone.
    const connect=AudioNode.prototype.connect
    DynamicsCompressorNode.prototype.connect=function(dest,...args){
      if(dest===this.context.destination){
        window.audioTap=this.context.createMediaStreamDestination()
        connect.call(this,audioTap)
      }
      return connect.call(this,dest,...args)
    }
  },!!out)
  await page.goto(origin+'/?qa&renderer='+renderer)
  await page.getByRole('button',{name,exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>document.querySelector('canvas')?.dataset.fps&&crewReport().weather.planet===1)
  // Drag vertically to look at the middle of the column.
  await look(page,server.game.world(1).floor(target.x,target.z)+target.height*.39)
  return page
}
async function look(page,y){
  await page.evaluate(({x,z,y})=>{
    const {eye,ray}=crewReport()
    const pitch=Math.atan2(y-eye[1],Math.hypot(x-eye[0],z-eye[2]))
    const movementY=Math.round((Math.asin(ray[1])-pitch)/.0025)
    document.querySelector('canvas').dispatchEvent(new MouseEvent('mousemove',{buttons:1,movementY,bubbles:true}))
  },{...target,y})
}
async function read(page){
  return page.evaluate(()=>{
    const {weather:w,dust,backend,eye,ray,position,samples,hour,tick,audio}=crewReport()
    const {width,height}=document.querySelector('canvas')
    const loops=audio.loops.map(k=>k.replace(/[a-f0-9-]{36}$/, ''))
    return {backend,width,height,samples,eye,ray,position,hour,tick,planet:w.planet,time:w.time,
      seed:w.seed,strength:w.dust,snow:w.snow,devils:w.devils,dust,flow:w.flow,loops,failed:audio.failed}
  })
}
async function shot(page,name){
  const row=await read(page)
  assert.deepEqual(row.failed,[])
  if(out)await page.screenshot({path:join(out,name+'.png')})
  console.log(name,row.backend,row.time,row.strength,row.dust,row.loops)
  return row
}
async function measure(page){
  return page.evaluate(()=>new Promise(resolve=>{
    const times=[]
    function run(now){
      times.push(now)
      if(now-times[0]<1800)return requestAnimationFrame(run)
      const ms=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b)
      const {width,height}=document.querySelector('canvas')
      resolve({width,height,frames:ms.length,fps:1000*ms.length/(now-times[0]),p95:ms[Math.floor(ms.length*.95)]})
    }
    requestAnimationFrame(run)
  }))
}
async function record(page,video){
  await page.evaluate(video=>{
    const stream=new MediaStream(audioTap.stream.getAudioTracks())
    if(video)stream.addTrack(document.querySelector('canvas').captureStream(24).getVideoTracks()[0])
    const rec=new MediaRecorder(stream,video?{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:4500000}:{mimeType:'audio/webm;codecs=opus'})
    const chunks=[]
    rec.ondataavailable=e=>chunks.push(e.data)
    window.finishClip=()=>new Promise(resolve=>{
      rec.onstop=()=>{
        const file=new FileReader()
        file.onload=()=>resolve(file.result.split(',')[1])
        file.readAsDataURL(new Blob(chunks))
      }
      rec.stop()
    })
    rec.start()
  },video)
}
async function saveClip(page,name){
  writeFileSync(join(out,name+'.webm'),Buffer.from(await page.evaluate(()=>finishClip()),'base64'))
}
try{
  if(out)mkdirSync(out,{recursive:true})
  const [first,second]=await seedWorld()
  server=await run(dir,port,origin,{dist})
  const g=server.game,step=g.step.bind(g)
  // Hold the disposable world between takes. Once the client's capped
  // interpolation catches up, both views show the same weather time.
  let until=g.s.tick,replay
  g.step=()=>{
    if(g.s.tick>=until)return false
    // Replay the accepted input at each step. An encoder stall must not
    // turn the last half of a matched pass into a stationary hover.
    if(replay)Object.assign(g.active.get(second.id),{input:replay,until:g.s.tick+1})
    return step()
  }
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  const far=await joinPilot(first)
  until=contact
  await far.waitForFunction(t=>crewReport().weather.time===t,seconds)
  const near=await joinPilot(second)
  await near.waitForFunction(t=>crewReport().weather.time===t,seconds)
  await near.waitForFunction(()=>crewReport().audio.loops.includes('gritwind'))
  const pages=[far,near]
  // Allow the client to restore its own render scale after planet loading.
  if(out)await Promise.all(pages.map(p=>p.waitForFunction(()=>document.querySelector('canvas').width===innerWidth,
    null,{timeout:20500}).catch(e=>{if(e.name!=='TimeoutError')throw e})))
  const approach=await shot(far,'approach'),close=await shot(near,'close')
  assert.equal(approach.strength,0)
  assert.ok(close.strength>.01)
  assert.equal(approach.time,close.time)
  assert.equal(close.loops.filter(k=>k==='gritwind').length,1)
  assert.ok(!approach.loops.includes('gritwind'))
  if(!baseline){
    for(const view of [approach,close]){
      const axis=view.devils.find(d=>d.key===target.key)
      assert.ok(axis&&Math.hypot(axis.x-target.x,axis.z-target.z)<1e-6)
      assert.ok(view.dust.columns>0)
      assert.equal(view.dust.flakes,0)
    }
    assert.ok(close.dust.grit>0)
  }
  const timings=[]
  for(let i=0;i<3;i++){
    until+=40
    timings.push(await Promise.all(pages.map(measure)))
    await near.waitForFunction(t=>crewReport().tick===t,until)
  }
  console.log('Two simultaneous clients, approach / close',JSON.stringify(timings))
  if(out)writeFileSync(join(out,'family.json'),JSON.stringify({renderer,baseline,approach,close,timings},null,2))
  await far.close()
  if(out){
    await record(near,false)
    await near.waitForTimeout(2300)
    await saveClip(near,'wind')
  }
  // Stage a low jetpack flight. The regular inputs and server steps below
  // carry the pilot across the moving core after 52 one-metre steps.
  const pilot=g.s.players[second.id],t=(until+52)*.05+.12
  const crossing=dustDevils(fronts(seed,radii[1],0,0,t,1,true).near,t).find(d=>d.key===target.key)
  const x=crossing.x+52*Math.sin(pilot.yaw),z=crossing.z+52*Math.cos(pilot.yaw)
  Object.assign(pilot,{x,z,y:g.world(1).floor(x,z)+4,jet:true})
  await near.waitForFunction(x=>Math.abs(crewReport().position[0]-x)<.1,x)
  await look(near,pilot.y+1.7)
  await near.waitForTimeout(1250)
  const take=await shot(near,'pass')
  if(out)await record(near,true)
  await near.keyboard.down('Shift')
  await near.keyboard.down('w')
  await near.waitForTimeout(300)
  replay={...g.active.get(second.id).input}
  assert.equal(replay.move,1)
  assert.equal(replay.boost,false)
  until+=105
  await near.waitForFunction(t=>crewReport().tick===t,until)
  replay=undefined
  await near.keyboard.up('w')
  await near.keyboard.up('Shift')
  await near.waitForFunction(t=>crewReport().weather.time===t,until*.05+.12)
  const exit=await read(near)
  if(out)await saveClip(near,'pass')
  const distance=Math.hypot(pilot.x-x,pilot.z-z)
  assert.ok(Math.abs(distance-105)<.1,'Jetpack crossing length '+distance)
  const ember=g.world(1).p
  ember.sky=adjustSky(ember.sky,g.s.tick,'wind',0)
  await near.waitForFunction(()=>crewReport().weather.flow.gust===0&&crewReport().weather.flow.x===0)
  await near.waitForTimeout(1250)
  const still=await shot(near,'calm')
  if(!baseline)assert.equal(still.dust.grit+still.dust.columns+still.devils.length,0)
  ember.sky=adjustSky(ember.sky,g.s.tick,'wind',1)
  const travel=[]
  for(const planet of [2,4,0,1]){
    const p=g.s.players[second.id],land=g.world(planet)
    if(!p.visits.includes(planet))p.visits.push(planet)
    const pose=planet===1?observers(land)[1]:{planet,x:0,y:land.floor(0,0)+2,z:0,yaw:0,jet:false}
    Object.assign(p,pose)
    await near.waitForFunction(id=>crewReport().weather.planet===id,planet)
    await near.waitForTimeout(850)
    const q=await read(near)
    assert.deepEqual(q.failed,[])
    if(planet!==1&&!baseline)assert.equal(q.dust.grit+q.dust.columns+q.devils.length,0)
    if((planet===2||planet===4)&&!baseline)assert.ok(q.dust.flakes>0)
    if(planet===0||planet===2)assert.ok(!q.loops.includes('gritwind'))
    if(planet===1)assert.ok(q.loops.includes('gritwind'))
    travel.push(q)
  }
  const result={renderer,baseline,approach,close,timings,take,exit,still,travel,errors}
  if(out)writeFileSync(join(out,'family.json'),JSON.stringify(result,null,2))
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}
