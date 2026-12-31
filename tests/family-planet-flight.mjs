// WWQA=<new folder> node tests/family-planet-flight.mjs
// Boot only the selected build in a disposable world. FLIGHT_BUILD defaults
// to cwd. FLIGHT_PART=return or jump isolates either leg. FLIGHT_STILLS=0
// repeats the identical flight without GPU readback or screenshot overhead.
// FLIGHT_PART=flood scripts an isolated basin while the Kestrel watches it.
// FLIGHT_PART=photo holds a fixed view at 44 km, then looks away and back.
// FLIGHT_PART=storm descends through a seeded Home storm to touchdown.
// FLIGHT_WIND=0,1,2 and FLIGHT_HOUR=0..23.99 override calm, paused noon.
// FLIGHT_WEATHER sets the weather preset. FLIGHT_NO_WORKERS=1 simulates
// unavailable planet workers while leaving non-planet workers alone.
// FLIGHT_YAW and FLIGHT_TILT are drag distances in pixels in photo mode.
// FLIGHT_TARGET=1..6 jumps straight to that destination for a full landing.
// FLIGHT_BUILD=../base BASELINE=1 also works against a build without the
// live surface feed. FLIGHT_FRESH=1 asks it to generate unvisited worlds.
// FLIGHT_DIAG=1 logs cold jump input, new world setup and long tasks.
// FLIGHT_VIDEO=1 records only the game canvas, after login. Keep it off
// during performance runs to avoid encoder and readback overhead.
import assert from 'node:assert/strict'
import {randomInt} from 'node:crypto'
import {appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename, dirname, join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'
import {BELT, lunarAim} from '../src/lunar.js'
import {cell} from '../src/flow.ts'

const {WWQA, FAMILY_PORT='4957', FAMILY_RENDERER='native', FAMILY_QUALITY='balanced',
  FLIGHT_WEATHER='medium', FLIGHT_NO_WORKERS='0', FLIGHT_DIAG='0',
  FLIGHT_BUILD='.', FLIGHT_PART='all', FLIGHT_STILLS='1', FLIGHT_WIND='0',
  FLIGHT_FULL='1', FLIGHT_FRESH='0', FLIGHT_VIDEO='0',FLIGHT_TARGET='0',
  FLIGHT_HOUR='12',FLIGHT_YAW='0',FLIGHT_TILT='600'}=process.env
assert(WWQA && !existsSync(join(WWQA,'trace.json')), 'Set WWQA to a new evidence folder')
assert(['all','jump','return','flood','photo','storm'].includes(FLIGHT_PART))
assert(['0','1','2'].includes(FLIGHT_WIND)&&+FLIGHT_HOUR>=0&&+FLIGHT_HOUR<24)
assert(['native','compat','webgl'].includes(FAMILY_RENDERER))
assert(['balanced','low'].includes(FAMILY_QUALITY))
assert(['low','medium','high'].includes(FLIGHT_WEATHER))
assert(/^[0-6]$/.test(FLIGHT_TARGET))
const build=resolve(FLIGHT_BUILD), origin='http://127.0.0.1:'+FAMILY_PORT
const {Game,firstWorld,run}=await import(pathToFileURL(join(build,'dist-server','index.mjs')))
const {pinHash,store,token}=await import(pathToFileURL(join(build,'server','storage.mjs')))
const worlds=['Home','Ember','Frostfall','Lumina','Inferno','Verdara','Ocean World']
const flooding=FLIGHT_PART==='flood', route=['all','return'].includes(FLIGHT_PART), stills=FLIGHT_STILLS==='1'
const photo=FLIGHT_PART==='photo',storm=FLIGHT_PART==='storm'
const basin={x:-2608,z:1040}
const viewport={width:1920,height:1080}, errors=[],shots=[],segments=[]
const dir=mkdtempSync(join(tmpdir(),'ford-flight-'))
mkdirSync(WWQA,{recursive:true})
let server,browser,page,ship,lastMark
const report={viewport,part:FLIGHT_PART,renderer:FAMILY_RENDERER,quality:FAMILY_QUALITY,full:FLIGHT_FULL,
  weatherPreset:FLIGHT_WEATHER,disabledWorkers:[],
  hour:+FLIGHT_HOUR,wind:+FLIGHT_WIND,stills,fresh:FLIGHT_FRESH,video:FLIGHT_VIDEO==='1',shots,segments,errors,
  surfacePackets:0,surfaceBytes:0,completed:false}
function check(){
  if(errors.length)throw Error(errors[0])
}
async function seed(){
  const state=firstWorld()
  // Fixed terrain for A/B. FLIGHT_FRESH=1 lets the server create unseen planets.
  if(FLIGHT_FRESH!=='1')for(let id=1;id<7;id++)
    state.planets[id]={...structuredClone(state.planets[0]),id,seed:-40005530-id,hydro:undefined}
  const game=new Game(state),pilot=game.create('Scout','#6599aa',0)
  for(const planet of Object.values(state.planets))
    Object.assign(planet.sky,{hour:+FLIGHT_HOUR,paused:true,wind:+FLIGHT_WIND})
  const hull=state.fleet[pilot.id+'-Kestrel']
  const x=flooding?basin.x-1100:storm?-1370:-500,z=flooding?basin.z+1250:storm?180:0
  const y=flooding?7100:route?128900:storm?7100:BELT
  const lunar=route?{leg:'cross',meters:y-BELT,x,z,paused:true,speed:0,to:0}:undefined
  // Match the paused 128.9 km return so the fast photo and full route
  // arrive at the same orientation, as well as the same coordinates.
  const aim=lunar??{leg:'cross',meters:128900-BELT,to:0}
  const yaw=route||photo?lunarAim(0,{x,y:128900,z},0,0,aim).yaw:0
  Object.assign(hull,{x,y,z,yaw,air:true,ramp:false})
  Object.assign(pilot,{x,y,z,yaw})
  game.board(pilot,hull)
  if(lunar)hull.lunar=lunar
  game.carry(hull)
  const device=token(),pin=String(randomInt(1000,10000))
  const db=store(dir,{world:game.snapshot(),admin:await pinHash(token())})
  try{
    db.approve(device,'Disposable')
    db.save(game.snapshot(),{id:pilot.id,pin:await pinHash(pin)})
  }finally{db.close()}
  server=await run(dir,Number(FAMILY_PORT),origin,{dist:join(build,'dist')})
  if(FLIGHT_DIAG==='1'){
    const world=server.game.world
    report.worldSetup=[]
    server.game.world=function(id){
      if(this.land.has(id))return world.call(this,id)
      const start=Date.now(),result=world.call(this,id)
      report.worldSetup.push({id,start,ms:Date.now()-start})
      return result
    }
  }
  ship=server.game.s.fleet[hull.id]
  return {device,pin}
}
// Count only native submissions that acquired a canvas texture or Three.js
// draws to the visible canvas, excluding render targets and idle callbacks.
function observe({quality,stills,weatherQuality,disable,diag}){
  if(diag){
    const log=window.jumpProfile={origin:performance.timeOrigin,keys:[],maps:[],tasks:[]}
    addEventListener('keydown',e=>{
      if(/^Digit[1-7]$/.test(e.code))log.keys.push([e.code,performance.now()])
    },true)
    new PerformanceObserver(list=>{
      for(const e of list.getEntries())if(e.duration>=100)log.tasks.push([e.startTime,e.duration])
    }).observe({type:'longtask'})
    window.WebSocket=class extends WebSocket {
      constructor(...args){
        super(...args)
        this.addEventListener('message',event=>{
          if(typeof event.data==='string'&&event.data.includes('"map":')){
            const frame=JSON.parse(event.data)
            log.maps.push([frame.planet,performance.now()])
          }
        })
      }
    }
  }
  localStorage.setItem('crew-settings',JSON.stringify({quality,drag:true,master:.5,weatherQuality}))
  window.disabledPlanetWorkers=[]
  if(disable){
    window.Worker=class extends Worker {
      constructor(url,options){
        const path=new URL(url,location.href).pathname
        if(/\/(globe|lunar|orbital-sky)-worker[.-]/.test(path)){
          window.disabledPlanetWorkers.push(path)
          throw new Error('Unavailable during flight test')
        }
        super(url,options)
      }
    }
  }
  localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.5}))
  const probe=window.flightProbe={frames:[],first:{},cameras:[],active:false,adapter:null}
  let current,lastPlanet
  function sample(canvas){
    if(!probe.active||!window.crewField||!canvas)return
    const {planet,tick,at,pixelRatio}=crewField()
    if(planet===undefined||!at)return
    const now=performance.now(),row=[Math.round(now*10)/10,tick,planet,Math.round(at.y),canvas.width,canvas.height,pixelRatio]
    probe.frames.push(row)
    if(stills&&(lastPlanet!==planet||now-(probe.cameras.at(-1)?.[0]??0)>100)){
      const {eye,ray}=crewReport()
      probe.cameras.push([row[0],tick,planet,...eye,...ray])
    }
    if(lastPlanet!==planet){
      lastPlanet=planet
      if(stills)probe.first[planet]={row,image:canvas.toDataURL('image/jpeg',.88)}
    }
  }
  if(window.GPUCanvasContext){
    const proto=GPUCanvasContext.prototype,acquire=proto.getCurrentTexture,configure=proto.configure
    const submit=GPUQueue.prototype.submit
    proto.configure=function(options){
      const {vendor,architecture,description}=options.device.adapterInfo??{}
      probe.adapter={vendor,architecture,description}
      return configure.call(this,options)
    }
    proto.getCurrentTexture=function(){
      const texture=acquire.call(this)
      if(this.canvas.isConnected)current=this.canvas
      return texture
    }
    GPUQueue.prototype.submit=function(commands){
      submit.call(this,commands)
      if(current){const canvas=current;current=null;sample(canvas)}
    }
  }
  probe.webgl=()=>{
    const {scene}=crewField(),prior=scene.onAfterRender
    scene.onAfterRender=function(renderer,...args){
      prior.call(this,renderer,...args)
      if(!renderer.getRenderTarget())sample(renderer.domElement)
    }
  }
}
function view(){
  const {backend,eye,ray,position,tick,hour}=crewReport()
  const {planet,route,preset,pixelRatio,pacing,scene}=crewField()
  const {wind,cloud,rain,base,top,time,near}=scene.userData.atmosphere
  const weather={wind,cloud,rain,base,top,time,key:near[0]?.key}
  return {ms:performance.now(),planet,route:route?.meters,tick,backend,eye,ray,position,hour,preset,pixelRatio,level:pacing.level,weather}
}
async function capture(label){
  check()
  const info=await page.evaluate(view)
  assert.equal(info.preset,FAMILY_QUALITY)
  assert.equal(info.backend,FAMILY_RENDERER==='native'?'Gelatin WebGPU':'WebGL 2')
  assert.ok([...info.position,...info.ray,...info.eye].every(Number.isFinite))
  if(stills)await page.screenshot({path:join(WWQA,label+'.jpg'),type:'jpeg',quality:87,timeout:12000})
  const shot={label,...info}
  shots.push(shot)
  console.log(label, Math.round(info.position[1]), info.backend, info.pixelRatio)
  return shot
}
async function recordCanvas(){
  const file=join(WWQA,'flight.webm')
  assert(!existsSync(file))
  await page.exposeFunction('flightChunk',data=>appendFileSync(file,Buffer.from(data,'base64')))
  await page.evaluate(()=>{
    const stream=document.querySelector('canvas').captureStream(30)
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:3500000})
    let writes=Promise.resolve()
    recorder.ondataavailable=event=>{
      writes=writes.then(()=>new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>window.flightChunk(reader.result.split(',')[1]).then(resolve,reject)
        reader.onerror=()=>reject(reader.error)
        reader.readAsDataURL(event.data)
      }))
    }
    window.stopFlight=()=>new Promise((resolve,reject)=>{
      recorder.onstop=()=>{
        stream.getTracks().forEach(track=>track.stop())
        writes.then(resolve,reject)
      }
      recorder.stop()
    })
    recorder.start(1000)
  })
}
async function mark(label){
  const {now,frames}=await page.evaluate(()=>({now:performance.now(),frames:flightProbe.frames.splice(0)}))
  if(lastMark!==undefined&&frames.length>1){
    const gaps=frames.map((row,i)=>row[0]-(i?frames[i-1][0]:lastMark)).sort((a,b)=>a-b)
    segments.push({label,start:lastMark,end:now,count:frames.length,fps:Math.round(10000*frames.length/(now-lastMark))/10,
      p95:+gaps[Math.floor(gaps.length*.95)].toFixed(1),max:+gaps.at(-1).toFixed(1),
      over50:gaps.filter(ms=>ms>50).length,frames})
  }
  lastMark=now
}
async function turn(x,y,steps=8){
  await page.mouse.move(800,280)
  await page.mouse.down()
  await page.mouse.move(800+x,280+y,{steps})
  await page.mouse.up()
}
async function below(height,timeout=32000){
  await page.waitForFunction(y=>crewReport().position[1]<=y,height,{timeout})
}
// Decode after the last capture to isolate readback from frame timings.
async function compare(labels){
  const data=labels.map(label=>readFileSync(join(WWQA,label+'.jpg')).toString('base64'))
  return page.evaluate(compareFrames,data)
}
async function compareFrames(images){
  async function pixels(encoded){
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],{type:'image/jpeg'}))
    const ctx=new OffscreenCanvas(1920,1080).getContext('2d')
    ctx.drawImage(bitmap,0,0)
    bitmap.close()
    return ctx.getImageData(0,0,1920,1080).data
  }
  if(images.length===5){
    // 17 x 17 px at the centre of the 290 m basin in the fixed fixture.
    // A real water response must be visible, not just sent by the server.
    const colors=[]
    for(const image of images){
      const frame=await pixels(image),rgb=[0,0,0]
      for(let y=432;y<=448;y++)for(let x=1107;x<=1123;x++)
        for(let i=0;i<3;i++)rgb[i]+=frame[(y*1920+x)*4+i]
      colors.push(rgb.map(sum=>Math.round(sum/289)))
    }
    return colors
  }
  // Track land-coloured patches away from the HUD. Cloud motion and
  // specular highlights are legitimate, so use a robust median.
  const before=await pixels(images[0]),after=await pixels(images[1]),patches=[]
  for(let y=172;y<630;y+=32)for(let x=535;x<1385;x+=32){
    if(Math.abs(960-x)<32&&Math.abs(540-y)<32)continue
    const indices=[]
    let min=255,max=0
    for(let j=-14;j<=14;j+=2)for(let i=-14;i<=14;i+=2){
      const k=4*((y+j)*1920+x+i)
      if(before[k+1]-before[k+2]<16)continue
      min=Math.min(min,before[k+1])
      max=Math.max(max,before[k+1])
      indices.push(k)
    }
    if(indices.length<70||max-min<22)continue
    let best=Infinity,dx,dy
    for(let j=-5;j<=5;j++)for(let i=-5;i<=5;i++){
      const offset=(1920*j+i)*4
      let cost=0
      for(const k of indices)cost+=Math.abs(before[k+1]-after[k+offset+1])
      if(cost<best){best=cost;dx=i;dy=j}
    }
    patches.push({x,y,dx,dy,pixels:Math.hypot(dx,dy),error:best/indices.length})
  }
  patches.sort((a,b)=>a.pixels-b.pixels)
  return {count:patches.length,median:patches[patches.length>>1]?.pixels,
    p90:patches[Math.floor(patches.length*.9)]?.pixels,patches}
}
async function fixedView(){
  await turn(+FLIGHT_YAW,+FLIGHT_TILT)
  await page.waitForTimeout(2200)
  const start=await capture('home-44000')
  await mark('aim')
  await page.waitForTimeout(5000)
  const end=await capture('home-44000-hold')
  await mark('hold')
  await turn(270,-110,12)
  await capture('home-44000-turn')
  await turn(-270,110,12)
  await page.waitForTimeout(800)
  const back=await capture('home-44000-back')
  await mark('belt-turn')
  for(const shot of [end,back]){
    assert.equal(shot.hour,+FLIGHT_HOUR)
    assert.equal(shot.weather.wind,+FLIGHT_WIND)
    assert.ok(Math.abs(shot.position[1]-44000)<1)
    assert.ok(shot.eye.every((v,i)=>Math.abs(start.eye[i]-v)<.05))
    assert.ok(shot.ray.every((v,i)=>Math.abs(start.ray[i]-v)<.0001))
  }
  if(stills){
    report.stationary=await compare([start.label,end.label])
    report.afterTurn=await compare([start.label,back.label])
    if(+FLIGHT_HOUR===12&&+FLIGHT_WIND===0&&!+FLIGHT_YAW&&+FLIGHT_TILT===600)
      for(const m of [report.stationary,report.afterTurn])
        assert.ok(m.count>=5&&m.median<=1,'insufficient stable terrain features')
  }
}
async function crossing(){
  await turn(0,408)
  await page.waitForTimeout(1700)
  await capture('home-128900')
  await mark('aim')
  await page.keyboard.press('f')
  await page.waitForFunction(()=>crewField().route?.speed>0,null,{timeout:6500})
  for(const y of [119000,96000,76000,62000,52000,47500,46500,45500,44500]){
    await below(y)
    await capture('home-'+y)
  }
  await page.waitForFunction(()=>!crewField().route&&crewReport().position[1]<=44001,null,{timeout:12000})
  await capture('home-44000')
  await page.waitForTimeout(1600)
  await capture('home-44000-hold')
  await mark('return')
  await turn(270,-110,12)
  await capture('home-44000-turn')
  await turn(-270,110,12)
  await page.waitForTimeout(800)
  await capture('home-44000-back')
  await mark('belt-turn')
}
async function jump(id){
  const name=worlds[id].toLowerCase().replace(' ','-')
  await page.keyboard.press('t')
  await page.locator('#wheel').waitFor({state:'visible',timeout:4000})
  await mark('menu')
  await page.keyboard.press(String(id+1))
  await page.waitForFunction(i=>crewField().planet===i&&flightProbe.frames.some(f=>f[2]===i),id,{timeout:30000})
  const arrival=await capture(name+'-arrival')
  assert.ok(Math.abs(arrival.position[1]-18600)<1)
  // Leave the last automatic arrival view intact. Steering the camera
  // disables the game's continuous horizon tracking on the landing.
  if(id!==+FLIGHT_TARGET){
    await turn(135,66)
    const turned=await capture(name+'-turn')
    assert.ok(turned.ray.reduce((v,x,i)=>v+x*arrival.ray[i],0)<.99,'camera did not turn')
    await turn(-135,-66)
  }
  await page.waitForTimeout(1600)
  await capture(name+'-settled')
  const first=await page.evaluate(i=>{const v=flightProbe.first[i];delete flightProbe.first[i];return v},id)
  if(first){
    writeFileSync(join(WWQA,name+'-first.jpg'),Buffer.from(first.image.split(',')[1],'base64'))
    arrival.firstFrame=first.row
  }
  await mark(name+'-jump')
  arrival.menuToSubmitMs=Math.round(segments.at(-1).frames.find(row=>row[2]===id)[0]-segments.at(-1).start)
}
async function descent(){
  await page.keyboard.press('v')
  await page.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Landing'),null,{timeout:5000})
  const floor=ship.task.to.y
  for(const y of [16600,15000,12000,9000,6600,5800,4900,4150,3400,2850,2100,1500,970,630,400,175,100]){
    if(storm&&y>7100)continue
    await below(y<1500?floor+y:y)
    if(storm&&y===2100)await turn(0,-205,16)
    if(storm&&y===630)await turn(0,-160,16)
    await capture('descent-'+y)
  }
  await page.waitForFunction(()=>!document.querySelector('#seat').textContent.includes('Landing'),null,{timeout:24000})
  await page.waitForTimeout(700)
  const landed=await capture('landed')
  assert.ok(!ship.air&&!ship.task&&Math.abs(landed.position[1]-ship.y)<1)
  await mark('descent')
  if(storm){
    await page.waitForTimeout(2500)
    await capture('storm-ground')
    await turn(280,-90)
    await capture('storm-turn')
    await mark('ground')
    const core=shots[0].weather.key
    assert.ok(core&&shots.every(s=>s.weather.rain>.1&&s.weather.key===core),'storm missed flight')
  }
}
async function flood(){
  const {x,z}=basin, land=server.game.world(0),flow=land.flow
  const original=land.terrain.height(x,z),read=()=>flow.depthAt(cell(x,z))??0
  const rows=report.basin=[]
  await turn(0,600)
  await page.waitForTimeout(2000)
  await mark('aim')
  async function record(label,wet,previous){
    const started=server.game.s.tick
    const level=wet?flow.levelAt(x,z):null
    if(!process.env.BASELINE)await page.waitForFunction(({x,z,wet,previous,level})=>{
      const data=crewReport(x,z).orbitalSurface
      return data?.ready&&data.version>previous&&(data.sample?.coverage>0)===wet&&
        (!wet||Math.abs(data.sample.level-level)<2)
    },{x,z,wet,previous,level},{timeout:12000})
    const seen=server.game.s.tick
    await page.waitForTimeout(900)
    const data=await page.evaluate(({x,z})=>crewReport(x,z).orbitalSurface,basin)
    const info=await capture(label)
    rows.push({label,started,seen,received:info.tick,depth:read(),bed:land.terrain.height(x,z),data})
    assert.ok(info.position[1]>6000)
    if(!process.env.BASELINE){
      assert.equal(data?.sample?.coverage>0,wet)
      if(wet)assert.ok(Math.abs(data.sample.level-flow.levelAt(x,z))<2)
    }
    return data?.version??0
  }
  const dry=await record('basin-before',false,-1)
  assert.ok(land.dig(x,z,145,160))
  assert.ok(land.terrain.height(x,z)<original-150&&read()===0)
  const crater=await record('basin-crater',false,dry)
  // Script finite-cell transfers with the server's ordinary signed exchange.
  // Keep the waterline level inside the lip and withdraw only measured water.
  function setLevel(level){
    for(let i=-160;i<=160;i+=4)for(let j=-160;j<=160;j+=4){
      const u=x+i,v=z+j,depth=flow.depthAt(cell(u,v))??0
      const target=i*i+j*j<145**2?Math.max(0,level-land.terrain.height(u,v)):0
      if(target!==depth)flow.exchange(u,v,16*(depth-target))
    }
  }
  setLevel(original-80)
  assert.ok(read()>70)
  const filling=await record('basin-filling',true,crater)
  setLevel(original-15)
  assert.ok(read()>140)
  const full=await record('basin-full',true,filling)
  setLevel(-Infinity)
  assert.equal(read(),0)
  await record('basin-drained',false,full)
  await mark('basin')
  if(stills){
    const colors=report.basinColors=await compare(rows.map(row=>row.label))
    if(!process.env.BASELINE&&+FLIGHT_HOUR===12&&!+FLIGHT_WIND){
      const [before,crater,filling,full,drained]=colors.map(([red,,blue])=>blue-red)
      assert.ok(crater>before+5,'dry cut was not visible')
      assert.ok(filling>crater+10&&full>crater+15,'fill was not visible')
      assert.ok(drained<full-15,'drain was not visible')
    }
  }
}
try{
  const {device,pin}=await seed()
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
  page=await browser.newPage({viewport,deviceScaleFactor:1})
  page.on('pageerror',e=>{if(errors.length<5)errors.push(e.message.slice(0,320))})
  page.on('console',m=>{
    if(errors.length<5&&/GPU validation|shader error|Invalid BindGroup|Invalid CommandBuffer|VALIDATE_STATUS|WebGLProgram|GL_INVALID_OPERATION/i.test(m.text()))
      errors.push(m.text().slice(0,220))
  })
  page.on('websocket',s=>s.on('framereceived',({payload})=>{
    const packet=JSON.parse(payload)
    if(packet.orbitalSurface){
      report.surfacePackets++
      report.surfaceBytes+=Buffer.byteLength(JSON.stringify(packet.orbitalSurface))
    }
    if(packet.error&&errors.length<5)errors.push(packet.error)
  }))
  await page.addInitScript(observe,{quality:FAMILY_QUALITY,stills,weatherQuality:FLIGHT_WEATHER,disable:FLIGHT_NO_WORKERS==='1',diag:FLIGHT_DIAG==='1'})
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&renderer='+FAMILY_RENDERER+'&quality='+FAMILY_QUALITY+(FLIGHT_FULL==='1'?'&resolution=full':''))
  await page.getByRole('button',{name:'Scout',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  // Cold jumps start as soon as the controls are revealed, even before
  // the first two-second FPS sampling window closes.
  await page.waitForFunction(cold=>window.crewReport?.().position&&
    (cold?document.querySelector('#entry-loader')?.hidden:+document.querySelector('canvas')?.dataset.fps>0),
    FLIGHT_DIAG==='1',{timeout:120000})
  report.browser=browser.version()
  report.adapter=await page.evaluate(()=>{
    if(crewReport().backend==='WebGL 2')flightProbe.webgl()
    flightProbe.active=true
    return flightProbe.adapter
  })
  report.metric=FAMILY_RENDERER==='native'?'WebGPU canvas queue submissions':'WebGL canvas draws'
  report.frameColumns=['ms','tick','planet','altitude','width','height','pixelRatio']
  if(report.video)await recordCanvas()
  await mark('start')
  if(flooding)await flood()
  else if(photo)await fixedView()
  else if(storm){
    // Look down across the towers first, then level out beneath the deck.
    await turn(0,400,16)
    await page.waitForTimeout(2000)
    await capture('storm-above')
    await mark('aim')
    await descent()
  }
  else{
    if(route)await crossing()
    if(FLIGHT_PART!=='return')for(const id of +FLIGHT_TARGET?[+FLIGHT_TARGET]:[1,2,3,4,5,6,0])await jump(id)
    await descent()
  }
  if(report.video)await page.evaluate(()=>stopFlight())
  if(FLIGHT_DIAG==='1')report.jumpProfile=await page.evaluate(()=>jumpProfile)
  report.cameraColumns=['ms','tick','planet','eyeX','eyeY','eyeZ','rayX','rayY','rayZ']
  report.cameras=await page.evaluate(()=>flightProbe.cameras)
  report.disabledWorkers=await page.evaluate(()=>disabledPlanetWorkers)
  if(FLIGHT_NO_WORKERS==='1')assert.ok(report.disabledWorkers.length>0)
  assert.ok(segments.length>0)
  if(FAMILY_QUALITY==='balanced'&&FLIGHT_FULL==='1')for(const segment of segments)
    assert.ok(segment.frames.every(row=>row[4]===1920&&row[5]===1080&&row[6]===1),'Expected full resolution')
  check()
  report.completed=true
}catch(e){
  if(stills)await page?.screenshot({path:join(WWQA,'failure.jpg'),timeout:5000}).catch(()=>{})
  console.log('Failed',errors,await page?.evaluate(view).catch(()=>null))
  throw e
}finally{
  writeFileSync(join(WWQA,'trace.json'),JSON.stringify(report))
  try{await browser?.close()}finally{
    try{await server?.close()}finally{
      if(dirname(resolve(dir))===resolve(tmpdir())&&basename(dir).startsWith('ford-flight-'))
        rmSync(dir,{recursive:true,force:true})
    }
  }
}
