// Repeated undersea strikes in Bubble and on foot. Use only disposable saves.
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'

const dir=mkdtempSync(join(tmpdir(),'ford-underwater-'))
const port=+(process.env.FAMILY_PORT||4308),origin='http://127.0.0.1:'+port
const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
async function seed(){
  // Family planets normally get a random seed. Fix both the -181 m
  // seabed and the hill over the flooded gallery before mining is built.
  const state=firstWorld()
  state.planets[6]={...new Game(firstWorld()).world(6).p,seed:-28436}
  delete state.planets[6].prospect
  const game=new Game(state)
  const pilot=game.create('Survey','#6599aa',0)
  assert.ok(game.world(6).floor(-1360,-1400)>40)
  const sub=game.s.fleet[pilot.id+'-Bubble']
  const site={planet:6,x:810,z:860,y:-171,yaw:0}
  Object.assign(sub,site,{carrier:null,lamps:true,last:pilot.id})
  Object.assign(pilot,site,{seat:sub.id,visits:[0,6],swim:true})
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
  const game=server.game,w=game.world(6),p=game.s.players[id]
  const sub=game.s.fleet[id+'-Bubble']
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  const errors=[],hits=new Map()
  page.on('pageerror',e=>errors.push(e.message))
  page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
    const f=JSON.parse(payload)
    if(f.error)errors.push(f.error)
    for(const c of f.cutters||[])if(c.blocked)errors.push(c.blocked)
    for(const e of f.events||[])if(e.mode==='plasma')hits.set(e.id,e)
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
  // Keep only the renderer's public device handle in this disposable page.
  await page.addInitScript(()=>{
    if(!globalThis.GPUAdapter)return
    const request=GPUAdapter.prototype.requestDevice
    GPUAdapter.prototype.requestDevice=async function(...args){
      const d=await request.apply(this,args)
      d.addEventListener('uncapturederror',e=>console.error('GPU validation',e.error.message))
      window.testDevice=d
      return d
    }
  })
  await page.goto(origin+'/?qa&renderer='+(process.env.FAMILY_RENDERER||''))
  await page.getByRole('button',{name:'Survey',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  page.on('pageerror',e=>console.error(e.stack))
  page.on('console',m=>{
    if(m.type()==='error'&&/GPU validation|Invalid BindGroup|Invalid CommandBuffer|shader error/i.test(m.text()))errors.push(m.text().slice(0,200))
  })
  await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:90000})
  const info=()=>page.evaluate(()=>{const {backend,position,eye,ray,tick,frame,cells,plasma}=crewReport()
    return {backend,position,eye,ray,tick,frame,cells,hits:plasma.hits?.length,seat:document.getElementById('seat').textContent}})
  console.log('Start',await info(),sub.driver===id)
  await page.mouse.click(640,360)
  await page.waitForFunction(()=>document.pointerLockElement)
  await page.keyboard.press('k')
  await page.waitForTimeout(1200)
  await snap('sub')
  const before=await info()
  for(let i=0;i<6;i++){
    await page.mouse.click(640,360)
    await page.waitForTimeout(650)
    console.log('strike',i,hits.size,w.p.changes.length,w.cells.size)
    if(i===0)await snap('struck')
    assert.deepEqual(errors,[])
  }
  const after=await info()
  assert.ok(hits.size>=4&&after.cells>0&&after.tick>before.tick&&after.frame>before.frame)
  console.log('after',after)
  await snap('after')
  if(after.backend==='Gelatin WebGPU'&&!process.env.SKIP_RESET){
    const count=hits.size
    await page.evaluate(()=>testDevice.destroy())
    await page.waitForFunction(t=>crewReport().backend==='WebGL 2'&&crewReport().frame>t&&document.querySelector('canvas').dataset.fps,after.frame)
    assert.equal(sub.driver,id)
    assert.equal(p.seat,sub.id)
    await snap('recovered')
    await page.mouse.click(640,360)
    await page.waitForFunction(()=>document.pointerLockElement)
    await page.mouse.click(640,360)
    await until(()=>hits.size>count,'shot after GPU reset')
    console.log('recovered',await info())
  }
  await page.keyboard.press('e')
  await until(()=>!p.seat,'exit at depth')
  await page.waitForTimeout(450)
  assert.ok(p.swim&&p.y< -160)
  const beforeSwim=hits.size
  await page.mouse.click(640,360)
  await until(()=>hits.size>beforeSwim,'plasma while swimming')
  await page.waitForTimeout(650)
  console.log('swim',await info())
  await snap('swim')
  // An enclosed pool under a hill, lit from a hovering Kestrel.
  const rows=[]
  for(let x=-349;x<=-331;x++)for(let z=-367;z<=-344;z++)
    for(let y=-2;y<=8;y++)rows.push([x,y,z,y<=1?4.6:-10000])
  w.append(rows)
  const ship=game.s.fleet[id+'-Kestrel']
  Object.assign(ship,{planet:6,x:-1360,y:14,z:-1400,yaw:0,air:true,spool:1})
  Object.assign(p,{planet:6,x:ship.x,y:ship.y,z:ship.z,swim:false})
  game.board(p,ship)
  await page.waitForFunction(()=>document.querySelector('#seat').textContent.includes('Kestrel')&&crewReport().position[0]<-1350)
  if(await page.locator('canvas').first().getAttribute('data-view')!=='cabin')await page.keyboard.press('k')
  await page.keyboard.down('ArrowDown')
  await until(()=>game.active.get(id).input.pitch<-.63,'looking at pool')
  await page.keyboard.up('ArrowDown')
  await page.waitForFunction(()=>crewReport().ray[1]<-.48)
  await page.waitForFunction(()=>{
    let wet=false
    crewField().scene.traverseVisible(o=>{if(o.name==='Flooded passages'&&o.geometry.drawRange.count)wet=true})
    return wet
  })
  // Let the nearby patch arrive before comparing the same moving water.
  await page.waitForTimeout(2200)
  for(const on of [false,true]){
    if(await page.locator('#torch').getAttribute('aria-pressed')!==String(on))await page.keyboard.press('l')
    await page.waitForFunction(on=>crewField().scene.userData.subBeam.on===on,on)
    await page.waitForTimeout(400)
    const sample=await page.screenshot({clip:{x:450,y:220,width:380,height:124}})
    const stats=await page.evaluate(async bytes=>{
      const image=await createImageBitmap(new Blob([bytes],{type:'image/png'}))
      const ctx=new OffscreenCanvas(image.width,image.height).getContext('2d')
      ctx.drawImage(image,0,0)
      const data=ctx.getImageData(0,0,image.width,image.height).data
      let white=0,y=0,y2=0
      for(let i=0;i<data.length;i+=4){
        if(Math.min(data[i],data[i+1],data[i+2])>235)white++
        const v=data[i+1]
        y+=v;y2+=v*v
      }
      const n=data.length/4
      return {white:white/n,meanGreen:y/n,contrast:Math.sqrt(y2/n-(y/n)**2)}
    },Uint8Array.from(sample))
    console.log('lit',on,stats)
    assert.ok(stats.white<.25,'spotlight washed out the pool')
    assert.ok(stats.contrast>1,'water lost its texture')
    await snap(on?'torch-on':'torch-off')
  }
  assert.deepEqual(errors,[])
  await browser.close();browser=null
  await server.close();server=null
  const db=store(dir)
  try{
    const saved=db.read()
    assert.ok(saved.planets[6].caves.length>=after.cells+rows.length)
    assert.equal(saved.players[id].planet,6)
  }finally{db.close()}
}finally{
  await browser?.close()
  if(server)await server.close()
  rmSync(dir,{force:true,recursive:true})
}
