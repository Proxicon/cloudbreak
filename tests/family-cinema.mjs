// Run after build. The only repositioning is to stage the distant recall
// and move the empty test range offshore. All actions use the real UI.
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'

const dir=mkdtempSync(join(tmpdir(),'ford-camera-'))
const port=+(process.env.FAMILY_PORT||4297),origin='http://127.0.0.1:'+port
const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
const out=process.env.FAMILY_EVIDENCE
async function seed(){
  const game=new Game(firstWorld()),w=game.world(0)
  const p=game.create('Camera','#6599aa',0),ship=game.s.fleet[p.id+'-Kestrel']
  Object.assign(p,{x:5,z:134,y:w.floor(5,134),yaw:0})
  Object.assign(ship,{x:3000,z:120,y:w.floor(3000,120)})
  game.carry(ship)
  const db=store(dir,{admin:await pinHash(token()),world:game.s})
  try{
    db.approve(device,'Disposable')
    db.save(game.s,{id:p.id,pin:await pinHash(pin)})
  }finally{db.close()}
  return p.id
}
let server,browser
try{
  const id=await seed()
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  const game=server.game,p=game.s.players[id],ship=game.s.fleet[id+'-Kestrel']
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.stack)})
  page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
    const f=JSON.parse(payload)
    if(f.error){errors.push(f.error);console.log(f.error)}
  }))
  const snap=async label=>{
    if(!out)return
    mkdirSync(out,{recursive:true})
    await page.screenshot({path:join(out,label+'.jpg'),quality:90})
  }
  await page.goto(origin+'/?qa&renderer='+(process.env.FAMILY_RENDERER||''))
  await page.getByRole('button',{name:'Camera',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:90000})
  console.log('Renderer',await page.evaluate(()=>crewReport().backend))
  await page.evaluate(()=>{
    window.framesSeen=[]
    function observe(){
      const {frame,eye,shot}=crewReport()
      if(shot&&window.framesSeen.at(-1)?.frame!==frame)window.framesSeen.push({...shot,frame,eye,
        cabin:document.querySelector('canvas').dataset.view==='cabin'})
      requestAnimationFrame(observe)
    }
    observe()
  })
  async function settled(view){
    await page.waitForFunction(view=>!crewReport().shot&&document.querySelector('canvas').dataset.view===view,view,{timeout:15000})
    assert.deepEqual(errors,[])
    const list=await page.evaluate(()=>window.framesSeen.splice(0))
    const gaps=list.slice(1).map((s,i)=>s.frame-list[i].frame).sort((a,b)=>a-b)
    console.log(list[0]?.kind,'frame gap p95 / max ms',Math.round(gaps[Math.floor(.95*gaps.length)]),Math.round(gaps.at(-1)))
    assert.ok(list.some(s=>s.phase==='return'&&s.weight>0&&s.weight<1),'missing smooth return')
    assert.ok(!list.some(s=>s.cabin),'cockpit obscured the external view')
    return list
  }
  await page.keyboard.down('c')
  await page.waitForSelector('#hail-screen')
  await page.keyboard.up('c')
  await page.waitForTimeout(530)
  await snap('wrist')
  await page.keyboard.press('e')
  await page.waitForFunction(()=>crewReport().shot?.kind==='recall')
  await page.waitForFunction(()=>crewReport().shot?.phase==='outside'&&document.querySelector('#tags')?.textContent.includes('Kestrel inbound'))
  await snap('inbound')
  await page.waitForFunction(()=>crewReport().shot?.ship?.[1]<=17)
  await snap('hover')
  await page.waitForFunction(()=>crewReport().shot?.phase==='landing'&&crewReport().shot.ramp>0)
  await snap('ramp')
  const landing=await settled('eyes')
  assert.ok(landing.some(s=>s.ship?.[1]>400)&&landing.some(s=>s.phase==='landing'&&s.ramp>0))
  assert.ok(ship.recalled)
  console.log('Hold C, approach, hover, landing, ramp, first-person return',landing.length,'frames')
  await page.keyboard.press('e')
  await page.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Kestrel'))
  await page.keyboard.press('k')
  await page.waitForFunction(()=>document.querySelector('canvas').dataset.view==='cabin')
  async function beam(kind,action,enter=true){
    if(action==='deploy'){
      await page.keyboard.press('h')
      await page.locator('#options button').filter({hasText:kind}).click()
      await page.locator('#options button').filter({hasText:enter?'Deploy & enter':/^Deploy$/}).click()
    }else await page.keyboard.press(action==='load'?'x':'c')
    await page.waitForFunction(action=>window.framesSeen.some(s=>s.kind===action&&s.beam&&s.ship&&s.cargo&&
      s.scale>.95&&s.ship[1]-s.cargo[1]>4&&s.cargo[1]>4),action,{timeout:12000}).catch(async error=>{
      console.log(kind,action,await page.evaluate(()=>{
        const shots=window.framesSeen
        return {frames:shots.length,beam:shots.filter(s=>s.beam).length,
          gap:Math.max(...shots.slice(1).map((s,i)=>s.frame-shots[i].frame)),
          sample:shots.find(s=>s.beam&&s.scale>.5),seat:document.querySelector('#seat').textContent}
      }))
      throw error
    })
    await snap(kind+'-'+action)
    const samples=await settled('cabin'),outside=samples.filter(s=>s.beam&&s.ship&&s.cargo&&s.phase==='outside')
    assert.ok(outside.length>=3,kind+' beam not visible')
    const dy=outside.at(-1).cargo[1]-outside[0].cargo[1]
    assert.ok(action==='deploy'?dy< -10:dy>10,kind+' cargo travel '+dy)
    assert.ok(outside.every(s=>Math.hypot(...s.eye.map((n,i)=>n-outside[0].eye[i]))<.01),'unstable outside view')
    assert.equal(p.seat,action==='deploy'&&enter?id+'-'+kind:ship.id)
    assert.equal(game.s.fleet[id+'-'+kind].carrier,action==='deploy'?null:ship.id)
    console.log(kind,action,outside.length,'beam frames, vertical travel',dy.toFixed(1),'m, cabin restored')
  }
  await beam('Kudu','deploy')
  await beam('Kudu','retrieve')
  Object.assign(ship,{x:9000,z:9400,y:28,yaw:0,air:true})
  game.carry(ship)
  await page.waitForFunction(()=>crewReport().position[0]>8900)
  await beam('Bubble','deploy')
  await page.evaluate(()=>{
    window.diveFrames=[]
    function sample(){
      if(!window.diveFrames)return
      window.diveFrames.push(crewReport().frame)
      requestAnimationFrame(sample)
    }
    sample()
  })
  await page.keyboard.down('q')
  await page.waitForFunction(()=>crewReport().position[1]<-9)
  await page.keyboard.up('q')
  await page.keyboard.press('e')
  await page.waitForFunction(()=>document.querySelector('canvas').dataset.view==='eyes')
  assert.ok(p.swim&&!p.seat)
  await page.keyboard.press('e')
  await page.waitForFunction(()=>document.querySelector('canvas').dataset.view==='cabin')
  assert.equal(p.seat,id+'-Bubble')
  const dive=await page.evaluate(()=>{const frames=window.diveFrames;delete window.diveFrames;return frames})
  const gap=Math.max(...dive.slice(1).map((v,i)=>v-dive[i]))
  console.log('Dive, underwater exit and reboard',dive.length,'frames, max gap',Math.round(gap),'ms')
  assert.ok(gap<1500,'stall crossing the waterline or changing seats')
  await beam('Bubble','retrieve')
  if(process.env.FAMILY_ANCHOR){
    await beam('Anchor','deploy',false)
    await beam('Anchor','load')
  }
  await page.keyboard.down('w')
  await page.waitForFunction(()=>crewReport().position[2]<9350)
  const flight=await page.evaluate(()=>new Promise(resolve=>{
    const points=[]
    function sample(){
      const {frame,position}=crewReport()
      if(frame!==points.at(-1)?.frame)points.push({frame,z:position[2]})
      if(frame-points[0].frame>=1800)resolve(points)
      else requestAnimationFrame(sample)
    }
    sample()
  }))
  await page.keyboard.up('w')
  const still=flight.slice(1).filter((p,i)=>Math.abs(p.z-flight[i].z)<.001).length
  console.log('Forward flight',flight.length,'frames,',still,'stationary,',Math.round(flight[0].z-flight.at(-1).z),'m')
  assert.ok(flight.length>10&&still<flight.length*.15&&flight[0].z-flight.at(-1).z>80)
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  if(server)await server.close()
  rmSync(dir,{force:true,recursive:true})
}
