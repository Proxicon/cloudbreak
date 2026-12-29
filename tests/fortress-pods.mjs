// Disposable Home with one 148 m room. Exercise actual inventory keys,
// cutter input, replicated seats, models and the post-limiter mixer.
// Set WWQA and GAME (solo loopback index) after pnpm run build.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {basename,dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'
import {stations,stationEye} from '../src/bore-stations.js'

const out=process.env.WWQA,renderer=process.env.RENDERER||'native',quality=process.env.QUALITY||'balanced'
assert(out,'Set WWQA to an isolated evidence folder')
mkdirSync(out,{recursive:true})
const port=Number(process.env.FAMILY_PORT||4854),origin='http://127.0.0.1:'+port
const rows=[]
for(let x=507;x<=543;x++)for(let z=245;z<=281;z++)
  for(let y=-51;y<=-38;y++)rows.push([x,y,z,-10000])
const dir=mkdtempSync(join(tmpdir(),'cloudbreak-pods-'))
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
let server

async function joinFamily(page){
  const game=new Game(firstWorld()),p=game.create('Survey','#6599aa',0)
  const fort=game.s.fleet.alpha
  const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
  Object.assign(fort,{x:2102,z:1054,y:-200,yaw:0,air:true,ramp:false})
  Object.assign(p,{x:2102,y:-184,z:1087})
  const ship=game.s.fleet[p.id+'-Kestrel']
  Object.assign(ship,{x:2124.68,y:-184,z:1088,yaw:0,air:false})
  game.carry(ship)
  game.world(0).append(rows)
  game.board(p,fort)
  const db=store(dir,{admin:await pinHash(token()),world:game.snapshot()})
  try{db.approve(device,'Disposable');db.save(game.snapshot(),{id:p.id,pin:await pinHash(pin)})}
  finally{db.close()}
  server=await run(dir,port,origin,{dist:'dist'})
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&renderer='+renderer)
  await page.getByRole('button',{name:'Survey',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(n=>window.crewReport?.().cells>=n&&document.querySelector('canvas')?.dataset.fps,rows.length,{timeout:90000})
}
async function joinSolo(page,snap){
  const url=new URL(process.env.GAME)
  assert.equal(url.hostname,'127.0.0.1')
  url.search='?qa&renderer='+renderer
  await page.goto(url.href)
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  await page.click('#play')
  await page.evaluate(()=>{
    const q=cloudbreakQA,f=q.carrierDeck,p=f.root.position
    q.fortress()
    q.frameView([p.x+58,p.y+14,p.z+2,p.x+48,p.y+13,p.z+10])
  })
  await page.waitForTimeout(1500)
  await snap('glazing')
  await page.evaluate(rows=>{
    const q=cloudbreakQA
    q.frameView(null)
    q.caves.receive(rows)
    q.relocateFortress(2102,1054)
    q.carrierDeck.root.position.y=-204
  },rows)
}
async function exercise(family){
  const name=[family?'family':'solo','pods',renderer,quality].join('-'),errors=[]
  const page=await browser.newPage({viewport:{width:1360,height:768}})
  const snap=label=>page.screenshot({path:join(out,name+'-'+label+'.png')})
  page.on('pageerror',e=>errors.push(e.message))
  await installIndustryTap(page)
  await page.addInitScript(quality=>{
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.56}))
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality,drag:true,volume:.56}))
    localStorage.setItem('crew-settings',JSON.stringify({quality,drag:true,master:.56}))
  },quality)
  try{
    if(family)await joinFamily(page)
    else await joinSolo(page,snap)
    await page.waitForFunction(()=>{
      const a=window.crewReport?.().audio??window.cloudbreakQA?.audioReport()
      return a?.active&&a.state==='running'&&a.world>=0
    })
    async function cycle(i,altitude=family?-200:-204){
      await page.keyboard.press('4')
      await page.waitForFunction(({x,z})=>{
        const p=window.crewReport?.().eye??cloudbreakQA.state().camera
        return Math.hypot(p[0]-2102-x,p[2]-1054-z)<.08
      },stations[i],{timeout:10000})
      const {ray,eye}=await page.evaluate(()=>window.crewReport?.()??{eye:cloudbreakQA.state().camera})
      assert.ok(Math.abs(eye[1]-altitude-stationEye)<.5)
      if(family)assert.ok(Math.hypot(ray[0]+Math.sin(stations[i].yaw),ray[1],ray[2]+Math.cos(stations[i].yaw))<.01)
    }
    await cycle(0)
    await page.waitForTimeout(1500)
    await snap('bow')
    await startIndustryTap(page)
    await cycle(1)
    await page.waitForTimeout(450)
    await page.mouse.move(680,384)
    if(family)await page.keyboard.down('p')
    else await page.mouse.down()
    await page.waitForFunction(n=>window.crewReport?crewReport().cells>n:
      !cloudbreakQA.caves.solid(2240,-188,1064),rows.length,{timeout:16000})
    await page.waitForTimeout(550)
    await snap('starboard')
    if(family)await page.keyboard.up('p')
    else await page.mouse.up()
    const mix=await stopIndustryTap(page,name,['podlock','borespin','borecut','borestop'])
    for(const k of ['borespin','borestop'])assert.equal(mix.events.filter(e=>e.key===k).length,1,k+' repeated on one hold')
    assert.ok(!mix.loops.some(key=>/^bore/.test(key)))
    if(family){
      assert.ok(!server.game.world(0).solid(2240,-188,1064))
      await page.keyboard.press('k')
      await page.waitForFunction(()=>document.querySelector('#instruments')?.textContent.includes('K Cabin'))
      await snap('clear')
    }
    await cycle(2);await cycle(3);await cycle(0)
    await page.keyboard.press('1')
    await page.waitForFunction(()=>document.querySelector('.equipment [aria-current=true] b')?.textContent!=='Excavator')
    if(family){
      // Inspect the displayed models between packets, not just the
      // correct poses on the server's 50 ms boundaries.
      await page.evaluate(()=>{
        const find=(x,y,z)=>crewField().scene.children.find(o=>o.isGroup&&
          Math.hypot(o.position.x-x,o.position.y-y,o.position.z-z)<.01)
        const deck=find(2102,-200,1054),ship=find(2124.68,-184,1088)
        if(!deck||!ship)throw Error('Missing deck or ship')
        window.deckSample=()=>{
          const a=deck.position,b=ship.position
          return [a.y,Math.hypot(b.y-a.y-16,b.x-a.x-22.68,b.z-a.z-34)]
        }
      })
      for(const key of ['Space','q']){
        await page.keyboard.down(key)
        try{
          await page.waitForFunction(up=>{
            const [y,error]=deckSample()
            if(error>.001)throw Error('Deck separation '+error)
            return up?y> -197:y< -201
          },key==='Space',{timeout:10000})
        }finally{await page.keyboard.up(key)}
      }
      await snap('deck')
    }else{
      // Transfer to the flying bridge inside the old room. The surface
      // landing solver must never push the airship back above the roof.
      await page.evaluate(()=>{
        const q=cloudbreakQA
        q.park()
        q.carrierDeck.root.position.y=-200
        Object.assign(q.trip.state.sky,{piloting:true,flying:true})
      })
      await page.waitForFunction(()=>document.querySelector('.equipment b')?.textContent==='Bridge')
      await cycle(0,-200)
      await page.keyboard.down('w')
      try{await page.waitForFunction(()=>cloudbreakQA.carrierDeck.root.position.z<1049,null,{timeout:10000})}
      finally{await page.keyboard.up('w')}
      const y=await page.evaluate(()=>cloudbreakQA.carrierDeck.root.position.y)
      assert.ok(y>=-204&&y< -190,'underground flight retained')
      await snap('flight')
      // Use the second pad, which faces across the deck. A restored water
      // flag must not apply sea buoyancy after the deck has moved.
      await page.keyboard.press('1')
      await page.evaluate(()=>{
        const q=cloudbreakQA,s=q.trip.state
        Object.assign(s,{dock:1,flight:'park'})
        s.sea.afloat=true
        q.carrierDeck.root.position.y=410
      })
      await page.waitForFunction(()=>cloudbreakQA.trip.ship.y>420)
      await page.keyboard.down('a')
      try{
        for(const key of ['Space','q']){
          await page.keyboard.down(key)
          await page.waitForFunction(direction=>{
            const state=window.cloudbreakQA
            const y=state.carrierDeck.root.position.y,prev=state.lastDeckAltitude
            state.lastDeckAltitude=y
            return (y-prev)*direction>0
          },key==='Space'?1:-1,{timeout:10000})
          const samples=await page.evaluate(async()=>{
            const q=cloudbreakQA,readings=[]
            for(let j=0;j<9;j++){
              await new Promise(requestAnimationFrame)
              const pad=q.carrierDeck.pad(1),t=q.trip
              readings.push({y:pad.point.y,error:t.ship.distanceTo(pad.point),
                angle:Math.abs(pad.yaw-t.state.yaw),parked:t.state.flight==='park'&&!t.state.sea.afloat})
            }
            return readings
          })
          await page.keyboard.up(key)
          assert.ok(samples.every(s=>s.error<1e-6&&s.angle<1e-6&&s.parked))
          assert.ok((samples.at(-1).y-samples[0].y)*(key==='Space'?1:-1)>0)
        }
      }finally{await page.keyboard.up('a')}
      await snap('deck')
    }
    assert.deepEqual(errors,[])
    const info=await page.evaluate(()=>{
      const q=window.crewReport?.()??cloudbreakQA.state()
      return {backend:q.backend,eye:q.eye??q.camera,cells:q.cells,quality:q.quality,render:q.render}
    })
    console.log(name,JSON.stringify({...info,peak:mix.peak,loops:mix.loops}))
  }catch(e){
    await snap('failure').catch(()=>{})
    console.error(name,errors,await page.evaluate(()=>({seat:document.querySelector('#seat')?.textContent,
      tools:document.querySelector('.equipment')?.textContent,eye:window.crewReport?.().eye??window.cloudbreakQA?.state().camera})).catch(()=>null))
    throw e
  }finally{await page.close()}
}
try{
  if(!process.argv.includes('solo'))await exercise(true)
  if(!process.argv.includes('family'))await exercise(false)
}finally{
  await browser.close()
  if(server)await server.close()
  if(dirname(dir)===tmpdir()&&basename(dir).startsWith('cloudbreak-pods-'))rmSync(dir,{recursive:true,force:true})
}
