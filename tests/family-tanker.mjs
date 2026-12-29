// Disposable shipyard approach followed by a staged ocean hover. Link,
// lower, fill, change cameras, pour and retract with real client input.
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'
const listening=process.argv.includes('listen')
import {run,Game,firstWorld} from '../dist-server/index.mjs'
import {store,pinHash,token} from '../server/storage.mjs'

const port=Number(process.env.FAMILY_PORT??5491),origin='http://127.0.0.1:'+port
const renderer=process.env.FAMILY_RENDERER??'',quality=process.env.FAMILY_QUALITY??'balanced'
const out=process.env.WWQA
if(out)mkdirSync(out,{recursive:true})
const dir=mkdtempSync(join(tmpdir(),'first-oasis-ship-'))
const f=new Game(firstWorld()),p=f.create('Mariner','#33cc99',0)
const starter=f.s.fleet[p.id+'-Kestrel']
const v=process.argv.includes('miner')?{...starter,id:p.id+'-Miner-1',serial:1,miner:true}:starter
f.s.fleet[v.id]=v
const ark=f.s.fleet.meridian
Object.assign(v,{x:ark.x,z:ark.z+174,y:ark.y+20,docked:ark.id,dockPilot:p.id})
Object.assign(p,{x:v.x,y:v.y,z:v.z,stock:{iron:10,copper:6,titanium:2}})
f.connect(p.id)
f.board(p,v)
f.action(p.id,{op:'oasis',action:'buildTanker',planet:0,seq:1,seat:v.id,epoch:v.epoch,rev:f.s.industry.rev})
const rack=f.frame(p.id).oasis.tankers[0]
Object.assign(v,{x:rack.x,y:rack.y,z:rack.z+10.5,yaw:rack.yaw,air:true,docked:null})
delete v.dockPilot
f.carry(v)
f.disconnect(p.id)
const pin=String(1000+Math.floor(Math.random()*9000)),device=token()
let browser,server,page
const errors=[],samples=[]
async function until(test,label){
  const start=Date.now()
  while(!test()){
    if(errors.length)throw Error(errors[0])
    if(Date.now()-start>17000)throw Error('Timed out at '+label)
    await page.waitForTimeout(100)
  }
}
async function capture(name){
  await page.waitForTimeout(360)
  const sample=await page.evaluate(()=>{
    const {backend,position,eye}=crewReport(),{scene,pacing,tick}=crewField()
    const tank=scene.getObjectByName('Meridian · freshwater tender')
    const pipe=scene.getObjectByName('Deployable water pipe')
    const fps=pacing.fps||Number.parseFloat(document.querySelector('canvas')?.dataset.fps)
    return {backend,tick,position,eye,fps,tank:tank?.visible,pipe:pipe?.visible}
  })
  console.log(name,sample.backend,Math.round(sample.fps??0),'fps')
  samples.push({name,...sample})
  if(out)await page.screenshot({path:join(out,name+'.png')})
  return sample
}
async function mode(digit){
  await page.keyboard.down('4')
  await page.waitForSelector('#toolModes:visible',{timeout:6500})
  await page.keyboard.up('4')
  await page.keyboard.press(digit)
}
try{
  const db=store(dir,{admin:await pinHash(token()),world:f.snapshot()})
  try{
    db.approve(device,'Temporary')
    db.save(f.s,{id:p.id,pin:await pinHash(pin)})
  }finally{db.close()}
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST??'dist'})
  const game=server.game,ship=game.s.fleet[v.id]
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL??'msedge'})
  page=await browser.newPage({viewport:{width:1440,height:900}})
  if(listening)await installIndustryTap(page)
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.addInitScript(()=>localStorage.setItem('crew-settings',JSON.stringify({drag:true})))
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'&&/GPU validation|shader error|Invalid BindGroup|Invalid CommandBuffer/i.test(m.text()))errors.push(m.text().slice(0,200))})
  page.on('websocket',socket=>socket.on('framereceived',({payload})=>{
    const {error}=JSON.parse(payload)
    if(error)errors.push(error)
  }))
  await page.goto(origin+'/?qa&renderer='+renderer+'&quality='+quality)
  await page.getByRole('button',{name:p.name,exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:90000})
  assert.ok((await capture('rack')).tank)
  if(listening)await startIndustryTap(page)
  await page.keyboard.press('e')
  await until(()=>game.s.tankers[0].ship===v.id,'hitch')
  await capture('linked')
  Object.assign(ship,{x:2,z:5000,y:28,transfer:game.s.nextId++,velocity:0,vertical:0,side:0})
  game.carry(ship)
  await page.waitForFunction(()=>crewField().at?.y<100)
  await mode('2')
  await until(()=>ship.pipe?.length>26,'pipe lowering')
  await page.keyboard.down('p')
  await until(()=>game.s.tankers[0].waterL>800,'intake')
  assert.ok((await capture('intake')).pipe)
  await page.keyboard.press('k')
  await capture('pipe-camera')
  await page.keyboard.up('p')
  await until(()=>!ship.pipe.mode,'release')
  await page.keyboard.press('k')
  const volume=game.s.tankers[0].waterL
  await page.mouse.move(580,384)
  await page.mouse.down({button:'right'})
  await until(()=>game.s.tankers[0].waterL<volume,'pour')
  await capture('discharge')
  await page.mouse.up({button:'right'})
  await mode('1')
  await until(()=>!ship.pipe,'intake retraction')
  assert.equal(game.s.bombs.length,0)
  await capture('stowed')
  if(listening){
    const report=await stopIndustryTap(page,'tanker',['oasislink','oasisdrive','oasisvalve','oasispump','oasisflow'])
    assert.ok(report.loops.every(k=>!['flow','drive','pump'].some(key=>k===key+v.id)))
  }
  assert.deepEqual(errors,[])
}catch(e){
  console.warn('Tanker fixture',errors.slice(0,3),await page?.evaluate(()=>({
    mode:document.querySelector('#toolModes')?.outerHTML,
    help:document.querySelector('#help')?.textContent,
    notice:document.querySelector('#notice')?.textContent,
    position:window.crewReport?.().position
  })).catch(()=>{}))
  if(out&&page)await capture('failed').catch(()=>{})
  throw e
}finally{
  if(out)writeFileSync(join(out,'ship.json'),JSON.stringify({errors,samples},null,2))
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}
