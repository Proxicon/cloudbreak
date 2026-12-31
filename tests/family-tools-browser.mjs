// Run after building, with an optional LARGE_HOME=1 for a million-cell save.
// Every click goes through the real family client and its socket. Only the
// initial test sites and crew assignments are arranged by the fixture.
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {Game,firstWorld,run,cutterPose} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'

const dir=mkdtempSync(join(tmpdir(),'ford-equipment-'))
const port=+(process.env.FAMILY_PORT||4296),origin='http://127.0.0.1:'+port
const count=process.env.LARGE_HOME?1665368:360384
const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
async function seed(){
  const game=new Game(firstWorld())
  const pilot=game.create('Survey','#6599aa',0)
  Object.assign(pilot,{x:2102,z:354,y:game.world(0).terrain.height(2102,354),yaw:0})
  const p=game.s.planets[0]
  game.world(0).dig(10002,9002,14,4)
  // Distinct columns of old, buried, dry weapon bores away from the test.
  p.caves=Array.from({length:count},(_,i)=>[800+(i>>8)%100,-350+(i%256),800+Math.floor(i/25600),-10000])
  const db=store(dir,{admin:await pinHash(token()),world:game.s})
  try{
    db.approve(device,'Disposable')
    db.save(game.s,{id:pilot.id,pin:await pinHash(pin)})
  }finally{db.close()}
  return pilot.id
}
let server,browser
try{
  const id=await seed()
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  const game=server.game,w=game.world(0),p=game.s.players[id]
  const ship=game.s.fleet[id+'-Kestrel'],sub=game.s.fleet[id+'-Bubble']
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  const errors=[],hits=new Map()
  page.on('pageerror',e=>errors.push(e.message))
  page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
    const f=JSON.parse(payload)
    if(f.error)errors.push(f.error)
    for(const c of f.cutters||[])if(c.blocked)errors.push(c.blocked)
    for(const e of f.events||[])if(e.source==='Kestrel'&&e.type==='impact')hits.set(e.id,e)
  }))
  const snap=async label=>{
    if(!process.env.FAMILY_EVIDENCE)return
    mkdirSync(process.env.FAMILY_EVIDENCE,{recursive:true})
    await page.screenshot({path:join(process.env.FAMILY_EVIDENCE,label+'.jpg'),quality:88})
  }
  const until=async(check,label)=>{
    const end=Date.now()+12000
    while(!check()){
      assert.deepEqual(errors,[])
      if(Date.now()>end)throw Error('Timed out waiting for '+label)
      await page.waitForTimeout(25)
    }
  }
  await page.goto(origin+'/?qa&renderer='+(process.env.FAMILY_RENDERER||''))
  await page.getByRole('button',{name:'Survey',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(n=>window.crewReport?.().cells>=n&&document.querySelector('canvas')?.dataset.fps,count,{timeout:90000})
  assert.ok(w.local.water.size&&w.solver,'offshore edits must not disable Home pressure workers')
  console.log('Loaded',await page.evaluate(()=>crewReport().backend),w.cells.size,'cells')
  await page.mouse.click(640,360)
  await page.waitForFunction(()=>document.pointerLockElement)
  // Include the browser round trip. These broad regression limits catch
  // multi-second waits without making a single cold render an FPS test.
  function elapsed(label,start){
    const ms=Math.round(performance.now()-start)
    console.log(label,ms,'ms')
    assert.ok(ms<2000,label+' stalled for '+ms+' ms')
  }
  async function tap(name){
    await page.keyboard.press('4')
    await page.waitForFunction(()=>document.querySelector('.equipment [aria-current=true] b')?.textContent==='Excavator')
    const before=w.cells.size,start=performance.now()
    await page.mouse.click(640,360)
    await until(()=>w.cells.size>before,name+' excavation')
    await page.waitForFunction(n=>crewReport().cells>n,before)
    elapsed(name+' tap to client terrain update',start)
    await until(()=>!game.cutters.length,'beam release')
    assert.equal(game.s.bombs.length,0)
    console.log(name,'tap removed',w.cells.size-before,'cells')
    await snap(name)
  }
  await tap('pilot')
  const oldZ=p.z
  await page.mouse.down()
  await page.keyboard.down('w')
  await until(()=>p.z<oldZ-6,'walking forward while cutting')
  await snap('walking')
  await page.keyboard.up('w')
  await page.mouse.up()
  await until(()=>!game.cutters.length,'walking release')
  // Board from beside the wing, away from the rear ATV. Check both the
  // server seat and a rendered camera change, not just an input receipt.
  Object.assign(ship,{x:2114,z:p.z,y:w.floor(2114,p.z),yaw:0})
  game.carry(ship)
  await page.waitForFunction(()=>document.querySelector('#help').textContent.includes('Board My Kestrel'))
  async function pressE(seat,view){
    const start=performance.now()
    await page.keyboard.press('e')
    await page.waitForFunction(([seat,view])=>document.querySelector('#seat').textContent.includes(seat)&&
      document.querySelector('canvas').dataset.view===view,[seat,view])
    elapsed('E to '+seat,start)
  }
  await pressE('Kestrel · Pilot','chase')
  assert.equal(p.seat,ship.id)
  assert.equal(ship.driver,id)
  await pressE('On foot','eyes')
  assert.equal(p.seat,null)
  assert.equal(ship.driver,null)

  // Start two metres from solid rock. A single 4 m room leaves no route
  // forward until the server cuts the face. Hold W through successive cuts
  // and measure the rendered motion, including gaps while saving stone.
  w.append([[525,-51,88,-10000]])
  Object.assign(p,{x:2102,y:-204,z:354,yaw:0,vy:0,jet:false})
  await page.waitForFunction(n=>crewReport().cells===n&&crewReport().eye[1]<-200,w.cells.size)
  await until(()=>game.s.tick>=(game.active.get(id).stoneAt??0),'stone collection cooldown')
  assert.ok(w.solid(2102,-202.5,351))
  const stone=p.stock.stone??0
  await tap('wall')
  assert.ok(!w.solid(2102,-202.5,351))
  assert.equal(p.stock.stone,stone+1)
  const startCells=w.cells.size
  await page.evaluate(()=>{
    const samples=window.walkSamples=[]
    function read(){
      if(window.walkSamples!==samples)return
      const {frame,tick,position}=crewReport()
      samples.push({frame,tick,z:position[2]})
      requestAnimationFrame(read)
    }
    read()
  })
  await page.mouse.down()
  await page.keyboard.down('w')
  await until(()=>p.z<336,'walking 18 m into the wall')
  await page.keyboard.up('w')
  await page.mouse.up()
  await until(()=>!game.cutters.length,'wall release')
  await page.waitForFunction(n=>crewReport().cells===n&&crewReport().position[2]<337,w.cells.size)
  const walk=await page.evaluate(()=>{const samples=window.walkSamples;delete window.walkSamples;return samples})
  let frameGap=0,tickGap=0,step=0,last=walk[0]
  for(let i=1;i<walk.length;i++){
    const a=walk[i-1],b=walk[i]
    frameGap=Math.max(frameGap,b.frame-a.frame)
    tickGap=Math.max(tickGap,b.frame-last.frame)
    step=Math.max(step,Math.abs(b.z-a.z))
    if(last.tick!==b.tick)last=b
  }
  console.log('Wall walk',walk.length,'samples, longest frame',Math.round(frameGap),'ms, longest tick gap',
    Math.round(tickGap),'ms, largest step',step.toFixed(2),'m')
  assert.ok(w.cells.size>startCells&&p.stock.stone>stone+1,'held cutter must continue excavating and collecting')
  assert.ok(walk.at(-1).z<walk[0].z-16&&step<3,'rendered pilot jumped through the wall')
  assert.ok(frameGap<1000&&tickGap<1000,'wall cutting stalled the renderer or server updates')
  await snap('wall-walk')
  // Return on foot to a Kestrel-sized chamber. A shallow click may
  // revise just the floor profile, with no additional cave rows.
  const site={x:410,y:38,z:-130}
  for(let i=0;i<2;i++)w.excavate(cutterPose('Kestrel',{...site,y:site.y+6},0,0))
  Object.assign(p,site,{vy:0,jet:false})
  await page.waitForFunction(()=>Math.abs(crewReport().position[0]-410)<.01)
  const sight=await page.evaluate(()=>{const {eye,ray}=crewReport();return {eye,ray}})
  const distance=(site.y-sight.eye[1])/sight.ray[1]
  assert.ok(distance>2&&distance<24)
  const foot=sight.eye.map((v,i)=>v+sight.ray[i]*distance)
  const level=()=>w.passage(foot[0],site.y,foot[2]).bottom
  assert.equal(level(),site.y)
  await page.mouse.down()
  await until(()=>level()<site.y-.1,'hand cut at reticle')
  await snap('walkway-cut')
  await page.mouse.up()
  await until(()=>!game.cutters.length,'hand release')
  await page.waitForFunction(n=>crewReport().cells===n,w.cells.size)
  await snap('walkway')
  assert.equal(w.passage(foot[0]+8,site.y,foot[2]).bottom,site.y)
  console.log('Kestrel floor before and after the hand cut',site.y,level())
  Object.assign(sub,{x:768,z:354,y:-.3,yaw:0,carrier:null})
  Object.assign(p,{x:sub.x,y:sub.y,z:sub.z})
  game.board(p,sub)
  await page.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Bubble'))
  await tap('bubble')
  // Record a chase view, switch to cabin, then displace the hovering ship
  // by hundreds of metres before aiming. The old chase muzzle is now stale.
  sub.driver=null;sub.epoch++;p.seat=null
  Object.assign(ship,{x:1102,y:27,z:1004,yaw:0,air:true,spool:1})
  Object.assign(p,{x:ship.x,y:ship.y,z:ship.z})
  game.board(p,ship)
  await page.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Kestrel')&&crewReport().eye[2]>1030)
  await page.keyboard.press('k')
  await page.waitForFunction(()=>crewReport().eye[2]<1000)
  Object.assign(ship,{x:1102,y:77,z:354})
  game.carry(ship)
  await page.waitForFunction(()=>Math.abs(crewReport().eye[2]-342)<2)
  await page.keyboard.down('ArrowDown')
  await until(()=>game.active.get(id).input.pitch<-.58,'aiming down')
  await page.keyboard.up('ArrowDown')
  await page.waitForFunction(()=>crewReport().ray[1]<-.5)
  await snap('cockpit')
  const {eye,ray}=await page.evaluate(()=>{const {eye,ray}=crewReport();return {eye,ray}})
  let target
  for(let d=0;d<250;d+=.1){
    const q=eye.map((v,i)=>v+d*ray[i])
    if(w.solid(...q)){target=q;break}
  }
  assert.ok(target,'reticle must point into the hillside')
  const before=w.p.changes.length
  await page.mouse.click(640,360)
  await until(()=>hits.size===2,'both plasma impacts')
  for(const hit of hits.values()){
    const miss=Math.hypot(hit.x-target[0],hit.y-target[1],hit.z-target[2])
    console.log('Cockpit impact error',miss.toFixed(2),'m')
    assert.ok(miss<3,'plasma missed the reticle')
  }
  assert.equal(w.p.changes.length,before+1,'one shared crater')
  await snap('impact')
  assert.deepEqual(errors,[])
  await page.keyboard.press('Escape')
  await page.click('#leave')
  await until(()=>!game.active.size,'save and exit')
  await server.close()
  server=null
  const db=store(dir)
  try{
    const saved=db.read().planets[0]
    assert.equal(saved.caves.length,w.p.caves.length)
    assert.equal(saved.ramps.length,w.ramps.size)
    assert.ok(saved.ramps.length>0)
    console.log('Reloaded',saved.caves.length,'cells and',saved.ramps.length,'floor profiles')
  }finally{db.close()}
}finally{
  await browser?.close()
  if(server)await server.close()
  rmSync(dir,{force:true,recursive:true})
}
