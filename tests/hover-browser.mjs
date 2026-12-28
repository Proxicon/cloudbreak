// Real drag-look, WASD, K and extractor clicks in a disposable solo profile
// or an isolated family world. Run once per mode, optionally adding "miner".
import {strict as assert} from 'node:assert'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {newBelt,asteroidHit,lerpPoint,distance} from '../src/asteroids.js'
import {spawnRock,fracture} from '../src/space-mining.js'

const {WWQA,GAME,ORBIT_RENDERER='native',ORBIT_QUALITY='balanced'}=process.env
const family=process.argv.includes('family'),miner=process.argv.includes('miner')
assert.ok(WWQA,'Set WWQA to a dedicated Evidence folder')
mkdirSync(WWQA,{recursive:true})
const prefix=[family?'family':'solo',miner?'miner':'kestrel',ORBIT_RENDERER].join('-')
const query='?qa&renderer='+ORBIT_RENDERER
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
const page=await browser.newPage({viewport:{width:1360,height:768}})
const delay=ms=>page.waitForTimeout(ms)
const shot=name=>page.screenshot({path:join(WWQA,prefix+'-'+name+'.png'),timeout:45000})
const start={x:5100,y:30000,z:74,yaw:0,pitch:0}
const result={prefix,errors:[],poses:[],moves:[],veins:[]}
page.on('pageerror',e=>result.errors.push(e.message))
let dir,server,craft

async function availablePort(){
  const probe=createServer()
  probe.listen(0,'127.0.0.1')
  await once(probe,'listening')
  const {port}=probe.address()
  await new Promise(resolve=>probe.close(resolve))
  return port
}
async function loadFamily(){
  const {Game,firstWorld,run}=await import('../dist-server/index.mjs')
  const {store,pinHash,token}=await import('../server/storage.mjs')
  const g=new Game(firstWorld()),p=g.create('Hover','#78cdbc',0),k=g.s.fleet[p.id+'-Kestrel']
  const v=miner?{...k,miner:true,id:p.id+'-Miner-1',serial:1}:k
  if(miner)g.s.fleet[v.id]=v
  g.connect(p.id)
  Object.assign(v,start,{air:true,cruise:false});Object.assign(p,start)
  g.board(p,v);g.carry(v)
  const port=await availablePort(),origin='http://127.0.0.1:'+port
  dir=mkdtempSync(join(WWQA,'hover-world-'))
  const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
  const db=store(dir,{admin:await pinHash(token()),world:g.snapshot()})
  try{db.approve(device,'Disposable');db.save(g.snapshot(),{id:p.id,pin:await pinHash(pin)})}
  finally{db.close()}
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  craft=server.game.s.fleet[v.id]
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/'+query)
  await page.getByRole('button',{name:'Hover',exact:true}).click()
  await page.fill('#pin',pin).catch(()=>{throw Error('Could not prepare test login')})
  await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().hover?.at&&document.querySelector('canvas[data-view="chase"]'),
    null,{timeout:120000})
  await delay(1800)
  assert.equal(craft.driver,p.id)
  result.backend=await page.evaluate(()=>crewReport().backend)
}
async function loadSolo(){
  const url=new URL(GAME)
  assert.equal(url.hostname,'127.0.0.1')
  url.search=query
  await page.goto(url.href)
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:120000})
  await page.click('#play')
  result.backend=await page.evaluate(({start,miner})=>{
    const q=window.cloudbreakQA,t=q.trip
    if(miner){
      q.industry.spawnMiner()
      const saved=q.industry.snapshot()
      saved.yard.active=1
      q.industry.restore(saved)
    }
    t.board()
    Object.assign(t.state,{flight:'hover',view:0,yaw:0,pitch:0,velocity:0,dock:-1})
    t.ship.set(start.x,start.y,start.z)
    return q.state().backend
  },{start,miner})
  await delay(1200)
}

const diff=(a,b)=>a.map((x,i)=>x-b[i])
const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0)
const length=v=>Math.hypot(...v)
const vector=([x,y,z])=>({x,y,z})
const along=(eye,ray,d)=>vector(eye.map((v,i)=>v+ray[i]*d))

async function sample(){
  const data=await page.evaluate(()=>{
    const status=document.getElementById('orbital-survey')?.textContent||''
    const pulling=/Extracting\s+\d+%|[1-4]\/4 beams/.test(status)
    const f=window.crewReport?.()
    if(f)return {...f.hover,eye:f.eye,ray:f.ray,mode:document.querySelector('canvas[data-view]')?.dataset.view,
      ore:f.industry?.hold?.ironOre??0,status,pulling}
    const q=window.cloudbreakQA,t=q.trip,c=q.camera,s=t.state
    return {mode:s.sea.cockpit?'cabin':'chase',eye:c.position.toArray(),ray:c.getWorldDirection(t.ship.clone()).toArray(),
      up:t.ship.clone().set(0,1,0).applyQuaternion(c.quaternion).toArray(),
      pitch:t.hull.parent.rotation.x,yaw:t.model.rotation.y,bank:t.bank,at:t.ship.toArray(),
      hover:s.flight==='hover',velocity:s.velocity,ore:q.industry.hold.ironOre??0,status,pulling}
  })
  if(family)Object.assign(data,{auth:[craft.x,craft.y,craft.z],authPitch:craft.pitch,authYaw:craft.yaw,
    hover:craft.air&&!craft.cruise,velocity:craft.velocity,side:craft.side})
  else data.auth=data.at
  return data
}
async function until(check,what,timeout=12000){
  const end=Date.now()+timeout
  let v
  do{
    v=await sample()
    if(check(v))return v
    await delay(40)
  }while(Date.now()<end)
  throw Error(what+' · '+JSON.stringify(v))
}
const settled=()=>until(v=>Math.abs(v.velocity)<.06&&Math.abs(v.side??0)<.06,'Ship did not stop')
async function pose(label,mode,cutting=false){
  const p=await until(v=>v.mode===mode&&v.pulling===cutting&&Math.abs(v.ray[1])>.2&&
    (!family||Math.abs(v.authPitch-v.pitch)<.04&&Math.abs(v.authYaw-v.yaw)<.04)&&
    (cutting?Math.abs(v.pitch)<.01:Math.abs(Math.sin(v.pitch)-v.ray[1])<.035),'Nose or camera mismatch')
  result.poses.push({label,...p})
  assert.ok(p.hover,'Cruise must remain off')
  assert.ok(mode==='cabin'?length(diff(p.eye,p.at))<24:length(diff(p.eye,p.at))>25,'Camera on wrong side of hull')
  assert.ok(p.up[1]>.7&&Math.abs(dot(p.up,[Math.cos(p.yaw),0,-Math.sin(p.yaw)]))<.1,'Unstable horizon')
  if(family){
    assert.ok(Math.abs(p.authPitch-p.pitch)<.04,'Rendered nose differs from server pitch')
    assert.ok(Math.abs(p.authYaw-p.yaw)<.04,'Rendered heading differs from server yaw')
  }
  if(!cutting){
    const dir=[-Math.sin(p.yaw)*Math.cos(p.pitch),Math.sin(p.pitch),-Math.cos(p.yaw)*Math.cos(p.pitch)]
    assert.ok(dot(p.ray,dir)>.996,'Nose differs from camera heading')
  }
  return p
}
async function move(key,mode,cutting=false,metres=4){
  const before=await settled()
  const lateral=key==='a'||key==='d',s=Math.sin(before.yaw),c=Math.cos(before.yaw)
  const want=lateral?[c,0,-s]:cutting?[-s,0,-c]:before.ray
  const sign=key==='a'||key==='s'?-1:1
  await page.keyboard.down(key)
  let end
  try{
    end=await until(v=>sign*dot(diff(v.auth,before.auth),want)>=metres,'No movement on '+key,3500)
  }finally{await page.keyboard.up(key)}
  const delta=diff(end.auth,before.auth)
  result.moves.push({mode,key,cutting,delta,expected:want.map(v=>v*sign),nose:end.pitch,ray:end.ray,bank:end.bank})
  assert.ok(end.hover)
  assert.equal(before.pulling,cutting)
  assert.equal(end.pulling,cutting)
  assert.ok(sign*dot(delta,want)/length(delta)>.992,'Wrong hover direction on '+key)
  if(cutting||lateral)assert.ok(Math.abs(delta[1])<.08,'Altitude changed while cutting or strafing')
  else assert.ok(delta[1]*Math.sign(before.ray[1])*sign>.65,'Mouse pitch had no effect on '+key)
  return end
}
async function drag(dx,dy){
  const button=family?'left':'right'
  const y=dy>0?255:400
  await page.mouse.move(680,y)
  await page.mouse.down({button})
  try{await page.mouse.move(680+dx,y+dy,{steps:5})}
  finally{await page.mouse.up({button})}
  await page.mouse.move(680,384)
  await delay(420)
}
async function extract(mode){
  // Place a newly exposed seam under the actual sight, with the loose
  // fragments already gone. Do not steer the ship or invoke its extractor.
  await page.keyboard.press('4')
  await delay(250)
  const before=await pose(mode+'-selected',mode)
  const belt=family?server.game.s.asteroids:newBelt()
  const {eye,ray}=before,offset=diff(eye,before.auth)
  const reach=miner?300:200
  const outside=24,radius=24
  const centre=along(eye,ray,reach+outside+radius-dot(offset,ray))
  const rock=spawnRock(belt,0,centre,'small')
  const hit=asteroidHit(0,vector(eye),centre,0,belt)
  assert.equal(hit.rock.id,rock.id)
  const face=lerpPoint(vector(eye),centre,hit.t)
  const range=distance(face,vector(before.auth))
  assert.ok(range>reach+15&&range<reach+32,'Wrong fixture range')
  for(let i=0;i<2;i++)fracture(belt,rock,face,false,[])
  belt.sites[rock.id].mask=30
  if(!family)await page.evaluate(b=>{cloudbreakQA.trip.state.sky.asteroids=b},belt)
  await until(v=>v.status.includes('Vein')&&v.status.includes('Move within '+reach+' m'),'Wrong range display')
  await shot(mode+'-range')
  // Selecting tool 4 must leave the ship free to approach at the sight angle.
  await move('w',mode,false,41)
  const near=await settled()
  const actual=distance(face,vector(near.auth))
  result.veins.push({mode,range,reach,actual})
  assert.ok(actual<reach&&actual>reach-65,'Approach failed to stop near the new beam limit')
  await until(v=>/Vein.*\n.*Extract/.test(v.status),'Extractor did not show in range')
  await page.mouse.click(680,384,{button:family?'right':'left'})
  await pose(mode+'-locked',mode,true)
  await move('w',mode,true)
  await shot(mode+'-cut')
  await move('s',mode,true)
  await settled()
  await until(v=>v.ore===before.ore+4&&!v.pulling,'No ore credit',16000)
  // A miner's idle collector can stay armed while the nose pitches again.
  await pose(mode+'-released',mode)
  await move('w',mode)
  await settled()
  if(miner)await page.mouse.click(680,384,{button:family?'right':'left'})
  await page.keyboard.press('1')
}
try{
  await page.addInitScript(quality=>{
    const settings={quality,drag:true,sensitivity:1,alwaysRun:false,volume:0,master:0}
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify(settings))
    localStorage.setItem('crew-settings',JSON.stringify(settings))
  },ORBIT_QUALITY)
  await (family?loadFamily():loadSolo())
  console.log(prefix,result.backend)
  // Joining an existing hovering ship is different from a planetary arrival.
  // An unwanted horizon dive would steer W downward on the first input.
  const initial=await sample()
  result.poses.push({label:'join',...initial})
  assert.ok(initial.hover&&Math.abs(initial.pitch)<.04&&Math.abs(initial.yaw)<.04&&
    initial.ray[2]<-.99&&Math.abs(initial.ray[1])<.04,'Initial heading or sight is off level')
  if(family)assert.ok(Math.abs(initial.authPitch)<.04&&Math.abs(initial.authYaw)<.04,'Server heading is off level')
  for(const mode of ['chase','cabin']){
    if(mode==='cabin')await page.keyboard.press('k')
    await drag(...(mode==='chase'?[-90,-185]:[160,325]))
    const p=await pose(mode,mode)
    assert.ok((mode==='chase'?1:-1)*p.ray[1]>.2,'Wrong mouse vertical direction')
    assert.ok((mode==='chase'?1:-1)*p.yaw>.08,'Wrong mouse horizontal direction')
    await shot(mode+'-pitch')
    for(const key of ['w','s','a','d'])await move(key,mode)
    await settled();await delay(300)
    await extract(mode)
    console.log(mode,'forward, reverse, strafe and level extraction passed')
  }
  assert.deepEqual(result.errors,[])
}catch(error){
  result.failure=error.message
  result.last=await sample().catch(()=>null)
  await shot('failure').catch(()=>{})
  throw error
}finally{
  writeFileSync(join(WWQA,prefix+'.json'),JSON.stringify(result,null,2))
  await browser.close()
  await server?.close()
  if(dir)rmSync(dir,{recursive:true,force:true})
}
