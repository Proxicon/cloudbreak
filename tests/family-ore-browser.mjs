// After building, use WWQA for private captures. Both pilots use real sockets,
// disposable profiles and the in-game mixer. Stage only the approach tunnel.
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'

const out=process.env.WWQA,dir=mkdtempSync(join(tmpdir(),'ore-lab-'))
const port=+(process.env.FAMILY_PORT||4893),origin='http://127.0.0.1:'+port
const devices={Miner:token(),Observer:token()},pin=String(1000+Math.floor(Math.random()*9000)),errors=[]
const x=-58,z=-182
let server,browser
if(out)mkdirSync(out,{recursive:true})

function tap(){
  localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:0,previous:.56}))
  const connect=AudioNode.prototype.connect
  AudioNode.prototype.connect=function(dest,...args){
    if(dest===this.context.destination&&this instanceof DynamicsCompressorNode){
      const capture=this.context.createScriptProcessor(2048,2,1)
      window.rate=this.context.sampleRate
      capture.onaudioprocess=e=>{
        if(!window.samples)return
        const a=e.inputBuffer.getChannelData(0),b=e.inputBuffer.getChannelData(1)
        for(let i=0;i<a.length;i++)window.samples.push((a[i]+b[i])*.5)
      }
      connect.call(this,capture)
      connect.call(capture,dest)
    }
    return connect.call(this,dest,...args)
  }
}
async function capture(page,name){
  const {raw,r,peak,rms,hits,backend,failed}=await page.evaluate(()=>{
    const {audio,backend}=crewReport(),s=window.samples,pcm=new Int16Array(s.length)
    window.samples=null
    let peak=0,energy=0
    for(let i=0;i<s.length;i++){
      peak=Math.max(peak,Math.abs(s[i]))
      energy+=s[i]*s[i]
      pcm[i]=Math.max(-32767,Math.min(32767,Math.round(s[i]*32767)))
    }
    let text=''
    const view=new Uint8Array(pcm.buffer)
    for(let i=0;i<view.length;i+=8192)text+=String.fromCharCode(...view.subarray(i,i+8192))
    const hits=audio.events.filter(e=>e.key==='oreland').map(e=>Math.round(e.time-window.started))
    return {raw:btoa(text),r:window.rate,peak,rms:Math.sqrt(energy/s.length),hits,backend,failed:audio.failed}
  })
  const bytes=Buffer.from(raw,'base64'),wav=Buffer.alloc(44)
  wav.write('RIFF');wav.writeUInt32LE(bytes.length+36,4);wav.write('WAVEfmt ',8)
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22)
  wav.writeUInt32LE(r,24);wav.writeUInt32LE(2*r,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34)
  wav.write('data',36);wav.writeUInt32LE(bytes.length,40)
  if(out)writeFileSync(join(out,name+'.wav'),Buffer.concat([wav,bytes]))
  console.log({name,rms,peak,hits,backend,failed})
  assert.ok(hits.length&&hits[0]>0,'landing played during capture')
  assert.ok(peak<1&&rms>.0001&&bytes.length>r*4)
  assert.deepEqual(failed,[])
}
async function joinPilot(name){
  const page=await browser.newPage({viewport:{width:1120,height:680}})
  await page.addInitScript(tap)
  page.on('pageerror',e=>errors.push(e.message))
  await page.context().addCookies([{name:'device',value:devices[name],url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&renderer='+(process.env.FAMILY_RENDERER||'native')+'&quality=balanced')
  await page.getByRole('button',{name,exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>document.querySelector('canvas')?.dataset.fps,null,{timeout:90000})
  console.log('Audio ready',await page.evaluate(()=>({rate:window.rate,active:crewReport().audio.active,state:crewReport().audio.state})))
  return page
}
async function snap(page,name){
  if(out)await page.screenshot({path:join(out,name+'.jpg'),quality:90})
}
// Track the actual centre shard drawn in each scene, including the remote
// client. A correct server save alone cannot detect a stale render batch.
function watch([x,z]){
  window.samples=[]
  window.started=performance.now()
  window.heights=[]
  function frame(){
    for(const mesh of crewField().scene.children){
      if(!mesh.visible||!mesh.name.startsWith('Prospecting · ore '))continue
      const m=mesh.instanceMatrix.array
      for(let i=12;i<mesh.count*16;i+=16){
        if(m[i]===x&&m[i+2]===z&&m[i+1]!==window.heights.at(-1))window.heights.push(m[i+1])
      }
    }
    if(window.samples)requestAnimationFrame(frame)
  }
  frame()
}
try{
  const init=new Game(firstWorld()),lab=init.world(0)
  const pilot=init.create('Miner','#7467aa',0),remote=init.create('Observer','#889933',1)
  const rows=[]
  for(let i=-22;i<=-8;i++)for(let k=-40;k<=-21;k++)for(let j=-6;j<1;j++)rows.push([i,j,k,-10000])
  lab.append(rows)
  Object.assign(pilot,{x,y:-24,z:-141,yaw:0})
  Object.assign(remote,{x:x-26,y:-24,z:-152,yaw:-.71})
  const db=store(dir,{admin:await pinHash(token()),world:init.snapshot()})
  try{
    for(const value of Object.values(devices))db.approve(value,'Disposable')
    for(const p of [pilot,remote])db.save(init.s,{id:p.id,pin:await pinHash(pin)})
  }finally{db.close()}
  server=await run(dir,port,origin,{dist:'dist'})
  const g=server.game,w=g.world(0),p=g.s.players[pilot.id],ship=g.s.fleet[pilot.id+'-Kestrel']
  const vein=()=>w.prospect.deposits(x,z,0)[0]
  const initial=vein().y
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  const observer=await joinPilot('Observer'),page=await joinPilot('Miner')
  const pair=[page,observer]
  Object.assign(ship,{x,y:-24,z:-141,yaw:0,air:false})
  Object.assign(p,{x:ship.x,y:ship.y,z:ship.z})
  g.board(p,ship)
  await page.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Kestrel'))
  await page.mouse.click(560,340)
  await page.waitForFunction(()=>document.pointerLockElement)
  await page.keyboard.press('k')
  await page.keyboard.press('4')
  await page.waitForFunction(()=>document.querySelector('.equipment [aria-current=true] b')?.textContent==='Excavator')
  await page.waitForTimeout(900)
  await snap(page,'before')
  const before=w.cells.size
  await Promise.all(pair.map(q=>q.evaluate(watch,[x,z])))
  await page.mouse.click(560,340)
  await page.waitForFunction(n=>crewReport().cells>n,before,{timeout:5000})
  const middle=vein().y
  await snap(page,'flight')
  await page.waitForTimeout(3000)
  await Promise.all([snap(page,'rest'),snap(observer,'other')])
  console.log({initial,middle,rest:vein().y,added:w.cells.size-before})
  await Promise.all([capture(page,'pilot'),capture(observer,'remote')])
  const rest=vein().y
  assert.ok(rest<initial-1)
  for(const q of pair){
    const heights=await q.evaluate(()=>window.heights)
    console.log('Rendered positions',heights.length,heights[0],heights.at(-1))
    assert.ok(Math.abs(heights[0]-initial)<.001&&Math.abs(heights.at(-1)-rest)<.001)
    assert.ok(heights.length>2&&heights.slice(1).every((y,i)=>y<heights[i]),'smoothly descending ore')
  }
  assert.equal(w.prospect.movingOre,false)
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}
