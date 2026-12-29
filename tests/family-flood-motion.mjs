// Run after build. Use BASELINE=1 to measure releases without interpolation.
// FAMILY_RENDERER=webgl checks the fallback. WWQA retains frames and PNGs.
import assert from 'node:assert/strict'
import {randomInt} from 'node:crypto'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {firstWorld,Game,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'
import {cell} from '../src/flow.ts'

const port=Number(process.env.FAMILY_PORT||4899),origin='http://127.0.0.1:'+port
const device=token(),pin=String(randomInt(1000,10000))
const backend=process.env.FAMILY_RENDERER||'native',out=process.env.WWQA
const dir=mkdtempSync(join(tmpdir(),'ford-flood-motion-'))
const gauges=[808,836],z=480
async function seed(){
  const game=new Game(firstWorld()),land=game.world(0)
  Object.assign(land.p.sky,{hour:12,paused:true,wind:0})
  // A dry bowl on the east bank. The intervening sill is still above water.
  assert.ok(land.dig(836,z,36,34))
  const pilot=game.create('Scout','#6599aa',0),ship=game.s.fleet[pilot.id+'-Kestrel']
  const site={planet:0,x:816,y:62,z:518,yaw:0}
  Object.assign(ship,site,{air:true,spool:1,last:pilot.id})
  Object.assign(pilot,site,{seat:ship.id})
  const db=store(dir,{admin:await pinHash(token()),world:game.snapshot()})
  try{
    db.approve(device,'Disposable')
    db.save(game.s,{id:pilot.id,pin:await pinHash(pin)})
  }finally{db.close()}
}

// Count only real display submissions. A callback that the frame budget
// skips would otherwise look like a repeated water height.
function observe({gauges,z}){
  let patch
  const frames=window.floodMotion=[]
  function sample(){
    const {scene,world,tick}=crewField()
    if(!patch)scene.traverseVisible(o=>{
      const p=o.geometry?.boundingSphere?.center
      if(o.userData.restoreRiver&&p&&Math.abs(p.x-gauges[0])<64&&Math.abs(p.z-z)<64)patch=o
    })
    const surface=gauges.map(()=>null),g=patch?.geometry
    if(g&&patch.visible){
      // Read only referenced vertices, including new faces after refinement.
      // The regular compute grid and CPU-built plunges share these heights.
      const p=g.attributes.position,grid=g.userData.riverGrid
      const {start,count}=g.drawRange
      for(let i=start;i<start+count;i++){
        const v=g.index.getX(i)
        if(p.getZ(v)!==z)continue
        const j=gauges.indexOf(p.getX(v))
        if(j<0)continue
        if(grid&&p.getY(v)!==grid[v])throw Error('CPU and GPU grid heights differ')
        surface[j]=p.getY(v)
      }
    }
    frames.push({ms:performance.now(),tick,surface,level:gauges.map(x=>world.homeLevel(x,z))})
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

function measure(frames,index,bed){
  // Exclude the first appearance and dry skirt. Both gauges are filling
  // continuously during the following six seconds of simulation.
  const start=frames.find(f=>f.level[index]>bed+.25&&f.surface[index]>bed+.15&&f.surface[index]!==null)
  assert.ok(start,'Water never reached gauge '+gauges[index])
  const rows=frames.filter(f=>f.ms>=start.ms&&f.tick<start.tick+120)
  const last=rows.at(-1)
  assert.ok(last.tick-start.tick>=110&&rows.length>10,'Missing frames at '+gauges[index])
  assert.ok(rows.every(f=>Number.isFinite(f.surface[index])),'Water mesh vanished')
  const rise=last.surface[index]-start.surface[index]
  assert.ok(rise>1,'No measurable filling')
  const elapsed=last.ms-start.ms
  const round=n=>+n.toFixed(2)
  const stats={x:gauges[index],riseM:round(rise),frames:rows.length,fps:round((rows.length-1)*1000/elapsed)}
  for(const [key,label] of [['level','received'],['surface','drawn']]){
    let prev=start,biggest=0
    const gaps=[]
    for(const f of rows){
      const change=Math.abs(f[key][index]-prev[key][index])
      if(change<.00025)continue
      biggest=Math.max(biggest,change)
      gaps.push(f.ms-prev.ms)
      prev=f
    }
    gaps.sort((a,b)=>a-b)
    stats[label]={changes:gaps.length,held:rows.length-1-gaps.length,maxStepM:round(biggest),
      medianMs:round(gaps[gaps.length>>1]),p95Ms:round(gaps[Math.ceil(gaps.length*.95)-1])}
  }
  return stats
}

let browser,server
try{
  await seed()
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  const game=server.game,land=game.world(0),errors=[]
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1})
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{
    if(m.type()==='error'&&/GPU validation|shader error|Invalid BindGroup|Invalid CommandBuffer|VALIDATE_STATUS|WebGLProgram|GL_INVALID_OPERATION/i.test(m.text()))
      errors.push(m.text().slice(0,200))
  })
  await page.goto(origin+'/?qa&resolution=full&quality=balanced&renderer='+backend)
  await page.getByRole('button',{name:'Scout',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&+document.querySelector('canvas')?.dataset.fps>0,null,{timeout:90000})
  await page.mouse.click(960,540)
  await page.waitForFunction(()=>document.pointerLockElement)
  await page.keyboard.press('k')
  await page.waitForFunction(()=>document.querySelector('canvas').dataset.view==='cabin')
  await page.evaluate(()=>{
    const movementY=Math.round((Math.asin(crewReport().ray[1])+1.08)/.0025)
    document.dispatchEvent(new MouseEvent('mousemove',{movementY}))
  })
  await page.waitForFunction(()=>Math.abs(Math.asin(crewReport().ray[1])+1.08)<.02&&crewField().world.bedAt(836,480)<-10)
  await page.waitForTimeout(1500)
  const view=()=>page.evaluate(()=>{
    const {backend,eye,ray}=crewReport(),{preset,pixelRatio}=crewField()
    return {backend,eye,ray,preset,pixelRatio}
  })
  const initial=await view()
  assert.equal(initial.pixelRatio,1)
  assert.equal(initial.preset,'balanced')
  assert.equal(initial.backend,backend==='native'?'Gelatin WebGPU':'WebGL 2')
  const snap=async label=>{
    if(!out)return
    mkdirSync(out,{recursive:true})
    const image=await page.screenshot({path:join(out,'flood-'+label+'.png'),style:'#hud,#capture,#tags{visibility:hidden!important}'})
    if(label==='filling'&&backend!=='native'&&!process.env.BASELINE){
      // A solid four-metre white card at the lip means the fallback
      // shader lost the transparent spray mask. Sample the fixed channel.
      const bright=await page.evaluate(async bytes=>{
        const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}))
        const ctx=new OffscreenCanvas(180,100).getContext('2d')
        ctx.drawImage(bitmap,0,0,180,100)
        bitmap.close()
        const pixels=ctx.getImageData(65,42,35,18).data
        let n=0
        for(let i=0;i<pixels.length;i+=4)if(pixels[i]>176&&pixels[i+1]>188&&pixels[i+2]>190)n++
        return n
      },Uint8Array.from(image))
      console.log('White pixels over the chute',bright,'of 630')
      assert.ok(bright<125,'Opaque spill cards at the breach')
    }
  }
  assert.equal(land.flow.depthAt(cell(836,z))??0,0)
  await snap('dry')
  await page.evaluate(observe,{gauges,z})
  const breach=game.s.tick
  assert.ok(land.dig(804,z,24,18))
  await page.waitForFunction(t=>crewField().tick>=t+45,breach)
  await snap('breach')
  await page.waitForFunction(t=>window.floodMotion.at(-1)?.tick>=t+240,breach,{timeout:45000})
  const frames=await page.evaluate(()=>window.floodMotion)
  await snap('filling')
  const final=await view()
  const stats=gauges.map((x,i)=>measure(frames,i,land.terrain.height(x,z)))
  console.log(JSON.stringify({initial,final,breach,stats}))
  if(out)writeFileSync(join(out,'flood-motion.json'),JSON.stringify({initial,final,breach,stats,frames}))
  assert.deepEqual(errors,[])
  assert.ok(initial.eye.every((p,j)=>Math.abs(p-final.eye[j])<.1)&&initial.ray.every((d,j)=>Math.abs(d-final.ray[j])<.01),'Camera moved')
  for(const s of stats){
    assert.ok(s.received.changes>5,'Missing live changes')
    // Count real extra steps where the display outpaces the data feed.
    if(!process.env.BASELINE&&s.received.held>=20){
      assert.ok(s.drawn.held<s.received.held*.5,'Held more than half the available frames at '+s.x)
      assert.ok(s.drawn.p95Ms<s.received.p95Ms,'No reduction in visible stepping at '+s.x)
    }
  }
}finally{
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}
