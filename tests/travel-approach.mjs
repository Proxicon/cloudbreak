// Real Edge input and render frames, from an airborne Home Kestrel to
// touchdown on Ember. GAME is the staged solo index, WWQA an evidence dir.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {basename,dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as sleep} from 'node:timers/promises'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'
import {radii} from '../src/globe.ts'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

const {GAME,WWQA,RENDERER='native',FAMILY_PORT='4867'}=process.env
assert(WWQA,'Set WWQA to a dedicated evidence folder')
mkdirSync(WWQA,{recursive:true})
const origin='http://127.0.0.1:'+FAMILY_PORT
const dir=mkdtempSync(join(tmpdir(),'cloudbreak-approach-'))
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
let server,shipId

async function family(page){
  const game=new Game(firstWorld()),pilot=game.create('Approach','#6599aa',0)
  shipId=pilot.id+'-Kestrel'
  const ship=game.s.fleet[shipId],device=token(),pin=String(1000+Math.floor(Math.random()*9000))
  Object.assign(ship,{x:1120,y:12000,z:1056,yaw:0,air:true,ramp:false})
  Object.assign(pilot,{x:ship.x,y:ship.y,z:ship.z,yaw:0})
  game.board(pilot,ship)
  game.carry(ship)
  const db=store(dir,{admin:await pinHash(token()),world:game.snapshot()})
  try{db.approve(device,'Disposable');db.save(game.snapshot(),{id:pilot.id,pin:await pinHash(pin)})}
  finally{db.close()}
  server=await run(dir,Number(FAMILY_PORT),origin,{dist:'dist'})
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&renderer='+RENDERER)
  await page.getByRole('button',{name:'Approach',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position?.[1]>11900&&document.querySelector('canvas')?.dataset.fps)
}

async function solo(page){
  const url=new URL(GAME)
  assert.equal(url.hostname,'127.0.0.1')
  url.search='?qa&renderer='+RENDERER
  await page.goto(url.href)
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
  await page.click('#play')
  await page.evaluate(()=>{
    const t=cloudbreakQA.trip
    t.ship.set(1120,12000,1056)
    Object.assign(t.state,{flight:'hover',yaw:0})
    t.board()
  })
}

function watch(){
  const q=window.cloudbreakQA,d=q?.camera.position.clone(),frames=[]
  function sample(){
    const c=window.crewReport?.()
    const at=c?c.position:q.trip.ship.toArray()
    return {ms:performance.now(),at,eye:c?c.eye:q.camera.position.toArray(),
      ray:c?c.ray:q.camera.getWorldDirection(d).toArray(),
      tick:c?.tick,flight:c?document.querySelector('#seat').textContent:q.trip.state.flight}
  }
  function record(){
    frames.push(sample())
    if(frames.length<6000)id=requestAnimationFrame(record)
  }
  let id
  window.approach={sample,start:record,finish(){cancelAnimationFrame(id);return frames}}
}

function check(frames){
  const y=frames.at(-1).at[1]
  const crossing=h=>frames.find(f=>f.at[1]<=y+h)
  const speed=(a,b)=>(a-b)*1000/(crossing(b).ms-crossing(a).ms)
  let maxTurn=0,maxOffset=0,rise=0
  for(const [i,{at,eye,ray}] of frames.entries()){
    assert.ok([...at,...eye,...ray].every(Number.isFinite))
    assert.ok(Math.abs(Math.hypot(...ray)-1)<.001)
    assert.ok(eye[1]>y,'camera crossed the landing surface')
    if(!i)continue
    const p=frames[i-1]
    const dot=ray.reduce((s,v,j)=>s+v*p.ray[j],0)
    maxTurn=Math.max(maxTurn,Math.acos(Math.min(1,Math.max(-1,dot))))
    maxOffset=Math.max(maxOffset,Math.hypot(...eye.map((v,j)=>v-at[j]-p.eye[j]+p.at[j])))
    rise=Math.max(rise,at[1]-p.at[1])
  }
  const seconds=(crossing(.1).ms-frames[0].ms)/1000
  const upper=speed(14000,8000),braking=speed(1300,150),final=speed(6,.5)
  assert.ok(seconds>8,'instant touchdown')
  assert.ok(upper>braking&&braking>final&&final>0&&final<20,'missing flare before touchdown')
  assert.ok(rise<1&&maxTurn<.35&&maxOffset<20,'abrupt camera or height change')
  assert.ok(frames.at(-1).ray[1]>frames[0].ray[1]+.2,'landing camera stayed aimed down at the planet')
  return {seconds,upper,braking,final,rise,maxTurn,maxOffset,frames:frames.length}
}

async function exercise(joinGame){
  const online=joinGame===family,label=joinGame.name+'-approach-'+RENDERER
  const errors=[],page=await browser.newPage({viewport:{width:1920,height:1080}})
  const snap=name=>page.screenshot({path:join(WWQA,label+'-'+name+'.png')})
  const sample=()=>page.evaluate(()=>approach.sample())
  const file=join(WWQA,label+'-trace.json')
  page.setDefaultTimeout(120000)
  page.on('pageerror',e=>errors.push(e.message))
  await installIndustryTap(page)
  await page.addInitScript(()=>{
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.56}))
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'balanced',drag:true,volume:.56}))
    localStorage.setItem('crew-settings',JSON.stringify({quality:'balanced',drag:true,master:.56}))
  })
  try{
    await joinGame(page)
    await page.waitForFunction(()=>{
      const a=window.crewReport?.().audio??window.cloudbreakQA?.audioReport()
      // A fresh profile can report a running context while its first
      // bank request is still in flight. Wait for audible Home engines.
      return a?.active&&a.state==='running'&&a.world===0&&a.events.some(e=>e.key==='hover'||e.key==='fanhover')
    })
    await page.evaluate(watch)
    const backend=await page.evaluate(()=>window.crewReport?.().backend??cloudbreakQA.state().pacing.graphics)
    await startIndustryTap(page)
    await page.evaluate(()=>approach.start())
    await snap('before-transfer')
    await page.keyboard.press('t')
    await page.waitForFunction(()=>window.crewReport?!document.querySelector('#wheel').hidden:cloudbreakQA.trip.menu,null,{timeout:6000})
    await page.keyboard.press('2')
    await page.waitForFunction(()=>window.crewReport?document.querySelector('#location').textContent.includes('Ember'):
      cloudbreakQA.trip.planet===1&&!cloudbreakQA.trip.warping,null,{timeout:30000})
    await page.waitForTimeout(500)
    const departure=await page.evaluate(()=>approach.finish().splice(0))
    const arrival=await sample()
    await page.waitForTimeout(1200)
    await snap('orbit')
    const orbit=await sample()
    const transfer=await stopIndustryTap(page,label+'-transfer',[],200)
    for(const f of [arrival,orbit]){
      assert.ok(Math.abs(f.at[1]-18600)<1,'transfer must hold the Kestrel in orbit')
      assert.match(f.flight,/hover/i)
      const horizon=-Math.acos(radii[1]/(radii[1]+f.at[1]))
      assert.ok(Math.abs(Math.asin(f.ray[1])-horizon)<.25,'arrival should face the horizon')
    }
    if(online){
      const ship=server.game.s.fleet[shipId]
      assert.ok(ship.planet===1&&ship.air&&!ship.task&&!ship.cruise)
    }else assert.equal(await page.evaluate(()=>cloudbreakQA.trip.descending),false)
    await startIndustryTap(page)
    await page.evaluate(()=>approach.start())
    await page.keyboard.press('v')
    let surface=0
    for(const [name,y] of [['descent',11500],['braking',1500],['flare',140]]){
      await page.waitForFunction(h=>approach.sample().at[1]<h,surface+y,{timeout:30000})
      await snap(name)
      if(name==='descent'){
        if(online){
          const task=server.game.s.fleet[shipId].task
          assert.ok(task?.soft&&task.kind==='land')
          surface=task.to.y
        }else surface=await page.evaluate(()=>{
          const q=cloudbreakQA,{x,z}=q.trip.ship
          return Math.max(q.bed(x,z),q.tideWater(x,z))
        })
      }
    }
    if(online){
      const ship=server.game.s.fleet[shipId],end=Date.now()+30000
      while((ship.task||ship.air)&&Date.now()<end)await sleep(50)
      assert.ok(!ship.task&&!ship.air&&ship.planet===1)
      await page.waitForFunction(y=>Math.abs(approach.sample().at[1]-y)<.05,ship.y,{timeout:5000})
    }else await page.waitForFunction(()=>cloudbreakQA.trip.state.flight==='park'&&!cloudbreakQA.trip.descending,null,{timeout:30000})
    await page.waitForTimeout(600)
    const frames=await page.evaluate(()=>approach.finish())
    await snap('landed')
    writeFileSync(file,JSON.stringify({departure,arrival,orbit,backend,surface,frames,errors}))
    const mix=await stopIndustryTap(page,label+'-landing',[],250)
    const summary=check(frames)
    console.log(label,JSON.stringify({backend,summary,peak:mix.peak,arrival:orbit.at,landed:frames.at(-1).at}))
    assert.ok(Math.abs(frames.at(-1).at[1]-surface)<1,'landed away from the selected surface')
    assert.ok(transfer.events.some(e=>e.key==='warp'&&e.bus==='vehicles'))
    assert.ok(mix.events.some(e=>e.key==='landing'&&e.bus==='vehicles'))
    assert.deepEqual(mix.events.filter(e=>e.key==='skyflare').map(e=>e.bus),['vehicles'],
      'one braking cue at the final approach')
    assert.deepEqual(errors,[])
  }catch(error){
    await snap('failure').catch(()=>{})
    console.error(label,errors,await sample().catch(()=>null))
    throw error
  }finally{await page.close()}
}
try{
  if(!process.argv.includes('family'))await exercise(solo)
  if(!process.argv.includes('solo'))await exercise(family)
}finally{
  await browser.close()
  if(server)await server.close()
  if(dirname(dir)===tmpdir()&&basename(dir).startsWith('cloudbreak-approach-'))rmSync(dir,{recursive:true,force:true})
}
