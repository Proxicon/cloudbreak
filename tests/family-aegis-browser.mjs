import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {store,token,pinHash} from '../server/storage.mjs'
import {undersea} from './undersea-fixture.mjs'
import {moonLab} from './aegis-fixture.mjs'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

const {WWQA,FAMILY_RENDERER='native',FAMILY_PRESET='balanced'}=process.env
assert(WWQA)
mkdirSync(WWQA,{recursive:true})
const dir=mkdtempSync(join(tmpdir(),'ford-shield-')),origin='http://127.0.0.1:4982'
let server,browser,page
const errors=[],report=[]
try{
  const g=new Game(firstWorld()),{p,w}=moonLab(g,true)
  Object.assign(w.p.sky,{paused:true,hour:12})
  const bay=undersea(g)
  bay.at(0,10,1)
  const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
  const db=store(dir,{world:g.snapshot(),admin:await pinHash(token())})
  try{
    db.approve(device,'Disposable')
    db.save(g.snapshot(),{id:bay.p.id,pin:await pinHash(pin)})
    db.save(g.snapshot(),{id:p.id,pin:await pinHash(pin)})
  }finally{db.close()}
  server=await run(dir,4982,origin,{dist:'dist'})
  const game=server.game,moon=game.world(7),pilot=game.s.players[p.id],ship=game.s.fleet[p.id+'-Kestrel']
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',args:['--enable-unsafe-swiftshader']})
  page=await browser.newPage({viewport:{width:1600,height:900}})
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,220))})
  page.on('console',m=>{if(m.type()==='error'||m.text().includes('WebGPU unavailable'))console.log(m.text().slice(0,500))})
  await installIndustryTap(page)
  await page.addInitScript(quality=>localStorage.setItem('crew-settings',JSON.stringify({quality,drag:true,master:.52})),FAMILY_PRESET)
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&renderer='+FAMILY_RENDERER+'&quality='+FAMILY_PRESET)
  await page.getByRole('button',{name:'Sparrow',exact:true}).click()
  await page.fill('#pin',pin);await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&Number(document.querySelector('canvas')?.dataset.fps)>0,null,{timeout:120000})
  const shoot=async(name,delay=1800)=>{
    await page.waitForTimeout(delay)
    const sample=await page.evaluate(()=>{
      const r=crewReport()
      return {backend:r.backend,fps:document.querySelector('canvas').dataset.fps,pos:r.position,ray:r.ray,fields:r.industry.aegis?.fields?.length}
    })
    report.push({name,...sample});console.log(name,JSON.stringify(sample))
    await page.screenshot({path:join(WWQA,name+'.png')})
  }
  const tilt=async y=>{
    await page.mouse.move(800,300)
    await page.mouse.down();await page.mouse.move(800,300+y,{steps:12});await page.mouse.up()
  }
  const panel=async()=>{
    await page.keyboard.press('i')
    await page.click('#industry nav [data-tab=aegis]')
  }
  const order=async (action,ready)=>{
    await page.click('[data-aegis='+action+']')
    await page.waitForFunction(ready,null,{timeout:9000})
    await page.waitForTimeout(750)
  }
  await startIndustryTap(page)
  await panel()
  await order('start',()=>crewReport().industry.aegis?.grid)
  await order('local',()=>crewReport().industry.aegis?.pairs?.length===1)
  await shoot('map')
  await page.click('#kitClose')
  pilot.z=80
  await tilt(-172)
  await shoot('reactor')
  Object.assign(pilot,{x:80,z:58,y:moon.floor(80,58)})
  await page.waitForTimeout(1100)
  await panel()
  await order('tower',()=>crewReport().industry.aegis?.pairs[0]?.tower)
  const live=()=>crewReport().industry.aegis?.fields.length===1
  await order('toggle',live)
  await order('toggle',()=>crewReport().industry.aegis?.fields.length===0)
  await order('toggle',live)
  await page.click('#kitClose')
  await stopIndustryTap(page,'installation',['aegisstart','aegisfit','aegisrise','aegisoff'])
  await startIndustryTap(page)
  Object.assign(pilot,{x:80,z:96,y:moon.floor(80,96)})
  await tilt(-45)
  await shoot('emitter')
  moon.p.sky.hour=1
  await shoot('night')
  moon.p.sky.hour=12
  const fly=(y,z)=>{
    Object.assign(ship,{planet:7,x:80,y,z,air:true,ramp:false,yaw:0})
    Object.assign(pilot,{x:80,y,z,yaw:0})
    if(!pilot.seat)game.board(pilot,ship)
    game.carry(ship)
  }
  fly(1780,3950)
  await page.waitForTimeout(900);await tilt(176)
  await shoot('dome')
  // Move the test pilot just outside the cap. Let the flight solver
  // cross it with normal controls and record the resulting surface wave.
  fly(1300,48)
  await page.waitForTimeout(650)
  await page.keyboard.down('q')
  await page.waitForFunction(()=>crewReport().position[1]<1264,null,{timeout:15000})
  await shoot('authorised',100)
  await page.keyboard.up('q')
  const visitor=game.create('Guest','#558899',0)
  game.connect(visitor.id)
  Object.assign(visitor,{planet:7,x:ship.x,y:ship.y,z:ship.z})
  game.board(visitor,ship)
  fly(1300,48)
  await page.waitForTimeout(600)
  await page.keyboard.down('q')
  await page.waitForFunction(()=>document.body.textContent.includes('Shield access denied'),null,{timeout:9000})
  await shoot('denied',120)
  await page.keyboard.up('q')
  assert.ok(ship.y>=1264)
  game.disconnect(visitor.id);game.rescue(visitor)
  fly(6500,3650)
  await tilt(241)
  await shoot('orbit')
  const a=moon.p.aegis
  // Seed distant installations to compare partial and complete coverage.
  for(const region of [4,0,2,1,3,5]){
    const site=a.grid.sites[region]
    a.pairs.push({id:game.s.nextId++,owner:p.id,...site,y:site.y-52,region,linked:true,tower:{...site},wet:false,on:true,tick:game.s.tick-200})
    if(region===0){
      fly(31500,3500)
      await tilt(201)
      await shoot('sectors')
    }
  }
  a.grid.complete=game.s.tick-120
  pilot.color='#ff2547'
  await shoot('planet')
  const mix=await stopIndustryTap(page,'aegis',['aegispass','aegisblock'])
  console.log('output peak',mix.peak)
  if(FAMILY_RENDERER==='native'&&FAMILY_PRESET==='balanced'){
    await page.context().clearCookies()
    await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
    await page.reload()
    await page.getByRole('button',{name:'Diver',exact:true}).click()
    await page.fill('#pin',pin);await page.click('#join')
    await page.waitForFunction(()=>window.crewReport?.().position&&Number(document.querySelector('canvas')?.dataset.fps)>0,null,{timeout:120000})
    await startIndustryTap(page)
    await tilt(-118)
    await shoot('entrance')
    await page.keyboard.press('i')
    await page.click('#industry nav [data-tab=aegis]')
    await page.click('[data-aegis=pump]')
    await page.click('#kitClose')
    await page.waitForFunction(()=>crewReport().industry.aegis?.locks[0]?.pressure==='Draining')
    await shoot('draining')
    await page.waitForFunction(()=>crewReport().industry.aegis?.locks[0]?.pressure==='Pressurised',null,{timeout:60000})
    await shoot('habitat')
    const diver=game.s.players[bay.p.id]
    Object.assign(diver,{z:bay.z-2,y:bay.y+.25})
    await page.waitForTimeout(900)
    await page.keyboard.press('e')
    await page.waitForTimeout(800)
    Object.assign(diver,{z:bay.z-6})
    await page.waitForTimeout(700)
    await page.keyboard.press('e')
    const ocean=game.world(6),lock=ocean.p.modules.find(m=>m.k===6)
    const waitLeaf=async side=>{
      for(let i=0;i<60&&lock.leaf!==side;i++)await page.waitForTimeout(100)
      assert.equal(lock.leaf,side)
    }
    // We started inside the dry hall. The first cycle floods the chamber
    // and opens outward. A second cycle admits the diver back inside.
    await waitLeaf(1)
    Object.assign(diver,{z:bay.z-6,y:bay.y+.5})
    await page.waitForTimeout(400)
    await page.keyboard.press('e')
    await waitLeaf(-1)
    assert.ok(lock.fill<.001)
    Object.assign(diver,{z:bay.z+4,y:bay.y+.25})
    await shoot('airlock')
    await stopIndustryTap(page,'habitat',['aegislock','aegispump'])
    await startIndustryTap(page)
    const breach=[]
    for(let j=bay.y/4+4;j<=Math.ceil(ocean.terrain.height(bay.x+2,bay.z+14)/4);j++)
      breach.push([bay.x/4,j,bay.z/4+3,-10000])
    ocean.append(breach)
    await page.waitForFunction(()=>crewReport().industry.aegis?.locks[0]?.pressure?.startsWith('Leak'))
    await shoot('breach')
    await stopIndustryTap(page,'breach',['aegisleak'])
  }
  assert.deepEqual(errors,[])
}finally{
  writeFileSync(join(WWQA,'report.json'),JSON.stringify({errors,report},null,2))
  await browser?.close();await server?.close()
  rmSync(dir,{recursive:true,force:true})
}
