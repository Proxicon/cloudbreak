// Use only a staged loopback build. Each run starts with a fresh profile.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright'

const family=process.argv.includes('family'),release=process.argv.includes('release')
const out=process.env.WWQA
assert(out,'Set WWQA to an isolated evidence folder')
mkdirSync(out,{recursive:true})
const prefix=(family?'family':'solo')+(release?'-release':'-development')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
const page=await browser.newPage({viewport:{width:1360,height:768}})
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
const shot=id=>page.screenshot({path:join(out,prefix+'-'+id+'.png')})
let server,dir,p
async function launch(){
  await page.addInitScript(()=>{
    for(const key of ['gelatin-preferences-v1','crew-settings'])
      localStorage.setItem(key,JSON.stringify({quality:'balanced',drag:true}))
  })
  if(family){
    const {run,firstWorld,Game}=await import('../dist-server/index.mjs')
    const {store,pinHash,token}=await import('../server/storage.mjs')
    const port=Number(process.env.FAMILY_PORT||4918),origin='http://127.0.0.1:'+port
    const g=new Game(firstWorld()),a=g.create('Sampler','#72e3cc',0)
    const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
    dir=mkdtempSync(join(out,'test-console-'))
    const db=store(dir,{admin:await pinHash(token()),world:g.snapshot()})
    try{db.approve(device,'Disposable');db.save(g.snapshot(),{id:a.id,pin:await pinHash(pin)})}
    finally{db.close()}
    server=await run(dir,port,origin,{dist:'dist'})
    p=server.game.s.players[a.id]
    await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
    await page.goto(origin+'/?qa')
    await page.getByRole('button',{name:'Sampler',exact:true}).click()
    await page.fill('#pin',pin)
    await page.click('#join')
    await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,
      null,{timeout:90000})
  }else{
    const url=new URL(process.env.GAME)
    assert.equal(url.hostname,'127.0.0.1')
    url.search='?qa'
    await page.goto(url.href)
    await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
    await page.click('#play')
  }
}
const panel='#development-console',field=page.locator(panel+' input')
async function move(x,z,treeZ){
  if(family){
    const d=server.game.world(0).terrain
    Object.assign(p,{x,y:d.height(x,z),z,yaw:0,vy:0})
    await page.waitForFunction(([x,z])=>{
      const q=crewReport().position
      return Math.hypot(q[0]-x,q[2]-z)<.1
    },[x,z])
    const target=treeZ?Math.atan2(d.height(x,treeZ)-p.y,5):0
    const ray=await page.evaluate(()=>crewReport().ray)
    const movementY=Math.round((Math.asin(ray[1])-target)/.0025)
    await page.locator('canvas').first().dispatchEvent('mousemove',{buttons:1,movementY})
  }else await page.evaluate(([x,z,t])=>{
    const q=cloudbreakQA,y=q.sample(x,z)
    q.jumpTo(x,y,z,0,t?Math.atan2(q.sample(x,t)-y,5):0)
  },[x,z,treeZ])
  await page.waitForTimeout(600)
}
async function issue(line,re){
  if(line)await field.fill(line)
  const before=await page.locator(panel+' output').innerText()
  await field.press('Enter')
  await page.waitForFunction(prev=>{
    const text=document.querySelector('#development-console output').innerText
    return text!==prev&&!text.startsWith('Waiting')
  },before,{timeout:15000})
  const reply=await page.locator(panel+' output').innerText()
  console.log(prefix,line||await field.inputValue(),reply)
  assert.match(reply,re)
  return reply
}
try{
  await launch()
  await page.click(family?'#preferences':'#time-button')
  for(const box of await page.locator('fieldset:has-text("Live performance") input').all())await box.check()
  await page.click(family?'#done':'#resume')
  await page.waitForFunction(()=>document.querySelector('#live-metrics').textContent.includes('FPS'))
  const stats=await page.locator('#live-metrics').innerText()
  assert.match(stats,/ms\/frame/)
  assert.match(stats,family?/20 Hz/:/Solo step/)
  if(family){
    await page.keyboard.press('Backquote')
    await page.locator('#sky-controls').waitFor()
    await page.click('#done')
  }
  await move(-1100,-670)
  await page.keyboard.press('/')
  if(release){
    assert.equal(await page.locator(panel).count(),0)
    if(family)assert.throws(()=>server.game.action(p.id,{op:'development',seq:999999,seat:null,planet:0,line:'give ironOre 50'}),/disabled/)
  }else{
    await field.waitFor({timeout:6000})
    const title=await page.locator(panel+' .console-title').boundingBox()
    assert.ok(title.y+title.height<=(await field.boundingBox()).y,'console heading covers the command')
    await page.keyboard.type('ironOre')
    await page.keyboard.press('ArrowRight')
    assert.equal(await field.inputValue(),'give ironOre ')
    await page.keyboard.type('50')
    await issue('',/50 in pack/)
    await issue('give ironOre -1',/Quantity/)
    await issue('spawn miner',/Miner 1/)
    const reply=await issue('spawn tree oak',/oak · /)
    const [,x,z]=reply.match(/X (-?\d+) Z (-?\d+)/).map(Number)
    await field.fill('spawn formation')
    await shot('console')
    await page.keyboard.press('Escape')
    await move(x,z+5,z)
    await page.keyboard.press('4')
    await page.locator('.harvest:visible').waitFor({timeout:6500})
    if(family)await page.keyboard.press('p')
    else await page.mouse.click(650,370)
    await page.waitForFunction(()=>(window.crewReport?.().industry??cloudbreakQA.industry.read()).stock.hardwood>0,
      null,{timeout:6500})
    const stock=await page.evaluate(()=>(window.crewReport?.().industry??cloudbreakQA.industry.read()).stock)
    assert.equal(stock.ironOre,50)
    assert.equal(stock.hardwood,25)
    if(family){
      assert.equal(p.stock.ironOre,50)
      assert.ok(Object.values(server.game.s.fleet).some(v=>v.miner&&v.owner===p.id))
    }else{
      assert.equal(await page.evaluate(()=>cloudbreakQA.industry.read().yard.ships.length),2)
      assert.equal(await page.evaluate(async()=>(await cloudbreakQA.saves.load()).industry.stock.ironOre),50)
      // Simulate replacing the live page while this development tab stays open.
      await page.route('**/index.html',route=>route.fulfill({status:200,body:'<!doctype html><title>Release</title>'}))
      await page.keyboard.press('/')
      await issue('give ironOre 50',/disabled/)
      assert.equal(await page.evaluate(()=>cloudbreakQA.industry.read().stock.ironOre),50)
      await page.keyboard.press('Escape')
    }
    await page.waitForTimeout(1000)
    await shot('metrics')
  }
  assert.deepEqual(errors,[])
  console.log(prefix,'passed',stats)
}catch(error){
  console.error(errors)
  await shot('failure').catch(()=>{})
  throw error
}finally{
  await browser.close()
  if(server)await server.close()
  if(dir)rmSync(dir,{recursive:true,force:true})
}
