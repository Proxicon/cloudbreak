// One real cutter and one observer, each in a fresh family browser profile.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {run,Game,firstWorld} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'

const dir=mkdtempSync(join(tmpdir(),'ford-field-'))
const port=+(process.env.FAMILY_PORT||4297),origin='http://127.0.0.1:'+port
const out=process.env.FAMILY_EVIDENCE,backend=process.env.FAMILY_RENDERER||'webgl'
const errors=[],evidence=[]
// On Home (2841), this stone straddles the field tile boundary at Z = 320.
// The first cut takes out its uphill support in the adjacent tile.
const rock={x:-270.94311,z:319.28423}
let browser,server
try{
  const seed=new Game(firstWorld()),land=seed.world(0).terrain
  const pilots=[
    {name:'Cutter',x:-281,z:322,yaw:-Math.PI/2},
    {name:'Observer',x:rock.x+8,z:rock.z-.85,yaw:Math.PI/2}
  ]
  const db=store(dir,{admin:await pinHash(token()),world:seed.s})
  try{
    for(const [i,o] of pilots.entries()){
      const {name,x,z,yaw}=o,p=seed.create(name,'#7098bc',i)
      Object.assign(p,{x,z,y:land.height(x,z),yaw})
      o.device=token()
      o.pin=String(1000+Math.floor(Math.random()*9000))
      db.approve(o.device,'Disposable '+i)
      db.save(seed.s,{id:p.id,pin:await pinHash(o.pin)})
    }
  }finally{db.close()}
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  const world=server.game.world(0)
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  async function joinGame({name,device,pin}){
    const page=await browser.newPage({viewport:{width:1152,height:720},deviceScaleFactor:1})
    page.on('pageerror',e=>errors.push(e.message))
    await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
    await page.goto(origin+'/?qa&renderer='+backend)
    await page.getByRole('button',{name,exact:true}).click()
    await page.fill('#pin',pin)
    await page.click('#join')
    await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:90000})
    return page
  }
  const cutter=await joinGame(pilots[0])
  let observer=await joinGame(pilots[1])
  async function inspect(label,present=true){
    await observer.bringToFront()
    await observer.waitForFunction(({cells,rock,present})=>{
      const report=crewReport(rock.x,rock.z)
      return report.cells===cells&&(present?Number.isFinite(report.stoneY):report.stoneY===null)
    },{cells:world.cells.size,rock,present},{timeout:30000})
    // Allow the nearby terrain and cave sections to stream after the
    // first instance update, especially in a new observer session.
    const frame=await observer.evaluate(()=>crewReport().frame)
    await observer.waitForFunction(f=>crewReport().frame>f,frame)
    if(out)await observer.evaluate(async()=>{
      for(let n=0;n<28;n++)await new Promise(requestAnimationFrame)
    })
    const state=await observer.evaluate(({x,z})=>{
      const {stoneY,backend,eye,ray,cells}=crewReport(x,z)
      return {stoneY,backend,eye,ray,cells}
    },rock)
    assert.equal(Number.isFinite(state.stoneY),present)
    assert.equal(world.solid(rock.x,land.height(rock.x,rock.z)-.001,rock.z),present)
    evidence.push({label,...state})
    if(out){
      mkdirSync(out,{recursive:true})
      await observer.screenshot({path:join(out,'stone-'+label+'.png')})
    }
    console.log(label,state.backend,'cells',state.cells,'Y',state.stoneY)
    return state.stoneY
  }
  async function cut(centre){
    await cutter.bringToFront()
    if(!await cutter.evaluate(()=>!!document.pointerLockElement)){
      await cutter.mouse.click(576,360)
      await cutter.waitForFunction(()=>document.pointerLockElement)
    }
    if(centre){
      // Swing the aim towards the centre of the same stone.
      await cutter.mouse.move(470,414)
      await cutter.waitForFunction(()=>crewReport().ray[1]<-.33)
    }else{
      await cutter.keyboard.press('4')
      await cutter.waitForFunction(()=>document.querySelector('.equipment [aria-current=true] b')?.textContent==='Excavator')
    }
    const count=world.cells.size
    await cutter.mouse.down()
    await cutter.mouse.up()
    await cutter.waitForFunction(n=>crewReport().cells>n,count)
    await cutter.keyboard.press('Escape')
  }
  const before=await inspect('before')
  await cut(false)
  const ledge=await inspect('ledge')
  assert.ok(before-ledge>.01&&before-ledge<.2,'stone should settle onto the remaining lip')
  await observer.context().close()
  observer=await joinGame(pilots[1])
  assert.equal(await inspect('rejoined'),ledge,'rejoining must place the same stone on the lip')
  await cut(true)
  await inspect('opened',false)
  assert.deepEqual(errors,[])
  if(out)writeFileSync(join(out,'stone.json'),JSON.stringify({rock,evidence},null,2))
}finally{
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}
