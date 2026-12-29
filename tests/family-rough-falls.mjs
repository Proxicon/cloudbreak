// Run after building the multiplayer client and server. WWQA retains the
// cabin frames and sampled geometry. FAMILY_RENDERER=webgl checks fallback.
import assert from 'node:assert/strict'
import {randomInt} from 'node:crypto'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {Game,firstWorld,cutterPose,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'

const port=Number(process.env.FAMILY_PORT||4948),origin='http://127.0.0.1:'+port
const backend=process.env.FAMILY_RENDERER||'native',quality=process.env.FAMILY_QUALITY||'balanced'
const out=process.env.WWQA,label=['rough-falls',backend,quality].join('-')
const dir=mkdtempSync(join(tmpdir(),'ford-rough-falls-'))
const device=token(),pin=String(randomInt(1000,10000))

async function seed(){
  const state=firstWorld()
  state.planets[6]={...new Game(firstWorld()).world(6).p,seed:-28436}
  delete state.planets[6].prospect
  const game=new Game(state),land=game.world(6)
  Object.assign(land.p.sky,{hour:12,paused:true,wind:0})
  const x=-1320,z=-1400,yaw=-Math.PI/2
  // Same impact stamps and rounded bores as the 43-power twin plasma
  // guns. Leave a broken shoulder on the east side of the island.
  assert.ok(land.terrain.height(x,z)>55)
  for(const [a,b] of [[-7,0],[9,3],[-2,-10],[4,7],[-15,-23],[-14,25]])
    assert.ok(land.dig(x+a,z+b,43,28))
  for(const [a,b,pitch,heading] of [[-1,0,-1.5,yaw],[13,0,-1.4,yaw],[-13,0,-1.45,-yaw],
    [-8,-18,-1.52,0],[-8,18,-1.52,Math.PI]]){
    const y=land.terrain.height(x+a,z+b)-1
    assert.ok(land.solid(x+a,y,z+b))
    assert.ok(land.drill({x:x+a,y,z:z+b,yaw:heading,pitch,power:43}))
  }
  // The first pass leaves a dry, roofed gallery. The real multiplayer
  // cutter must make the final opening into the sea after the pilot joins.
  const site={x:x-6,y:-1,z,yaw,planet:6}
  assert.equal(land.excavate(cutterPose('Kestrel',site,yaw,0)),'cut')
  assert.ok(land.passage(site.x,-48,z).bottom<=-80)
  const pilot=game.create('Survey','#6599aa',0),ship=game.s.fleet[pilot.id+'-Kestrel']
  Object.assign(ship,site,{air:true,spool:1,last:pilot.id})
  Object.assign(pilot,site,{seat:ship.id,visits:[0,6]})
  const db=store(dir,{admin:await pinHash(token()),world:game.snapshot()})
  try{
    db.approve(device,'Disposable')
    db.save(game.s,{id:pilot.id,pin:await pinHash(pin)})
  }finally{db.close()}
  return pilot.id
}

// Inspect referenced triangles only, never the unused capacity of a reused
// buffer. A horizontal pool or the offshore grid cannot satisfy this check.
// Sample a strip down the middle of the exposed 24 m lip facing the pilot.
function observe(){
  const frames=window.fallFrames=[]
  let next=0
  function sample(){
    const ms=performance.now()
    if(ms<next)return
    next=ms+65
    const {world,scene,tick}=crewField(),{eye,ray}=crewReport()
    const [ex,ey,ez]=eye,[dx,dy,dz]=ray
    const tan=Math.tan(56*Math.PI/360),flat=Math.hypot(dx,dz)
    const frame={ms,tick,triangles:0,inView:0,tagged:0,sheets:0,pools:0,runoff:0,sea:0,flow:0,
      lip:world.caves.level(-1290,-6,-1398),landing:world.caves.level(-1294,-63,-1398)}
    scene.traverseVisible(o=>{
      const g=o.geometry
      if(!g||!g.drawRange.count)return
      if(o.userData.sea)frame.sea++
      if(o.userData.flowing)frame.flow++
      if(o.name==='Runoff and trapped pools')frame.runoff++
      if(o.name!=='Flooded passages')return
      frame.pools++
      frame.sheets+=g.userData.fallSheets??0
      const {position:p,uv}=g.attributes,index=i=>g.index?g.index.getX(i):i
      const sheet=i=>Math.abs(uv.getY(i)+8191.5)<=.5
      const start=g.drawRange.start,end=Math.min(start+g.drawRange.count,g.index?.count??p.count)
      for(let i=start;i+2<end;i+=3){
        const a=index(i),b=index(i+1),c=index(i+2)
        const x=(p.getX(a)+p.getX(b)+p.getX(c))/3,z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3
        if(Math.abs(x+1293)>5||Math.abs(z+1400)>12)continue
        const y=(p.getY(a)+p.getY(b)+p.getY(c))/3
        if(!Number.isFinite(x+y+z))throw Error('Non-finite waterfall geometry')
        if(y> -10||y< -54)continue
        const h=Math.max(p.getY(a),p.getY(b),p.getY(c))-Math.min(p.getY(a),p.getY(b),p.getY(c))
        if(h<.1)continue
        frame.triangles++
        const forward=(x-ex)*dx+(z-ez)*dz,depth=forward+(y-ey)*dy
        const right=((z-ez)*dx-(x-ex)*dz)/flat,up=(y-ey)*flat-forward*dy/flat
        if(Math.abs(right)<depth*tan*innerWidth/innerHeight&&Math.abs(up)<depth*tan){
          frame.inView++
          if(sheet(a)&&sheet(b)&&sheet(c))frame.tagged++
        }
      }
    })
    frames.push(frame)
  }
  if(crewReport().backend==='WebGL 2'){
    const scene=crewField().scene,prior=scene.onAfterRender
    scene.onAfterRender=function(renderer,...args){
      prior.call(this,renderer,...args)
      if(!renderer.getRenderTarget())sample()
    }
  }else{
    const get=GPUCanvasContext.prototype.getCurrentTexture,submit=GPUQueue.prototype.submit
    let canvas=false
    GPUCanvasContext.prototype.getCurrentTexture=function(){
      canvas||=this.canvas.isConnected
      return get.call(this)
    }
    GPUQueue.prototype.submit=function(commands){
      submit.call(this,commands)
      if(canvas){canvas=false;sample()}
    }
  }
}

let server,browser
try{
  const id=await seed()
  if(out)mkdirSync(out,{recursive:true})
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  const game=server.game,land=game.world(6),ship=game.s.fleet[id+'-Kestrel']
  const before=land.cells.size,errors=[],results=[]
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{
    if(m.type()==='error'&&/GPU validation|shader error|Invalid BindGroup|Invalid CommandBuffer|WebGLProgram|GL_INVALID_OPERATION/i.test(m.text()))
      errors.push(m.text().slice(0,200))
  })
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&nativePixels&resolution=full&quality='+quality+'&renderer='+backend)
  await page.getByRole('button',{name:'Survey',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(n=>window.crewReport?.().cells>=n&&+document.querySelector('canvas')?.dataset.fps>0,before,{timeout:90000})
  await page.mouse.click(960,540)
  await page.waitForFunction(()=>document.pointerLockElement)
  await page.keyboard.press('k')
  await page.waitForFunction(()=>document.querySelector('canvas').dataset.view==='cabin'&&crewReport().ray[0]>.99)
  assert.equal(ship.driver,id)
  assert.ok(land.p.caves.every(c=>c[3]===-10000),'Chamber flooded before the cut')
  const snap=async name=>{
    if(out)await page.screenshot({path:join(out,label+'-'+name+'.png'),style:'#hud,#capture,#tags{visibility:hidden!important}'})
  }
  await snap('dry')
  await page.keyboard.press('4')
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForFunction(n=>crewReport().cells>n,before)
  assert.ok(land.cells.size>before,'The cutter did not reach the ridge')
  await page.keyboard.press('1')

  async function lift(key,to){
    // Sample the authoritative height. Allow for the ship's braking
    // distance at 24 m/s and wait for the interpolated camera to settle.
    const stop=Date.now()+18000,up=key==='Space'
    await page.keyboard.down(key)
    try{
      while(up?ship.y<to-7:ship.y>to+7){
        if(Date.now()>stop)throw Error('Lift stopped at '+ship.y+' on the way to '+to)
        await page.waitForTimeout(20)
      }
    }finally{await page.keyboard.up(key)}
    await page.waitForFunction(y=>Math.abs(crewReport().position[1]-y)<5,to)
    await page.waitForTimeout(800)
    assert.ok(Math.abs(ship.y-to)<5,'Ship overshot the requested viewpoint')
  }
  async function view(name,pitch){
    await page.evaluate(p=>{
      const movementY=Math.round((Math.asin(crewReport().ray[1])-p)/.0025)
      document.dispatchEvent(new MouseEvent('mousemove',{movementY}))
    },pitch)
    await page.waitForFunction(p=>Math.abs(Math.asin(crewReport().ray[1])-p)<.02,pitch)
    const pose=await page.evaluate(()=>{
      const {backend,eye,ray,position}=crewReport(),{preset,pixelRatio}=crewField()
      return {backend,eye,ray,position,preset,pixelRatio}
    })
    assert.equal(pose.backend,backend==='native'?'Gelatin WebGPU':'WebGL 2')
    assert.equal(pose.preset,quality)
    assert.equal(pose.pixelRatio,1)
    await page.evaluate(()=>{fallFrames.length=0})
    await snap(name+'-start')
    await page.waitForFunction(()=>fallFrames.length>=12&&fallFrames.at(-1).tick-fallFrames[0].tick>=30)
    await snap(name+'-end')
    const frames=await page.evaluate(()=>fallFrames)
    const missing=frames.filter(f=>!f.inView).length
    const report={name,pose,missing,samples:frames.length,first:frames[0],last:frames.at(-1)}
    console.log(JSON.stringify(report))
    results.push({...report,frames})
    if(out)writeFileSync(join(out,label+'.json'),JSON.stringify(results))
    assert.ok(frames.every(f=>f.landing> -65&&f.lip-f.landing>30),'No sustained drop in received water heads')
    if(!process.env.BASELINE){
      assert.equal(missing,0,'The shaft lost its waterfall in '+name)
      assert.ok(frames.every(f=>f.tagged>0),'No visible triangles use the falling-water shader in '+name)
    }
  }
  await lift('q',-48)
  await page.evaluate(observe)
  await page.waitForFunction(()=>fallFrames.at(-1)?.landing> -65)
  await view('inside',.54)
  await lift('Space',64)
  await view('outside',-1.21)
  assert.ok(land.local.input>0&&results[1].last.landing>results[0].first.landing,'Landing pool did not fill')
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}
