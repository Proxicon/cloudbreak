// Disposable family meadow. The frame-rate inputs below exercise the real
// adaptive controller, not the GPU's throughput. Movement uses real time.
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'

const {FAMILY_EVIDENCE:out,FAMILY_RENDERER:renderer='native',FAMILY_QUALITY:quality='balanced'}=process.env
assert.ok(['native','webgl','compat'].includes(renderer)&&['balanced','low'].includes(quality))
const low=quality==='low',label='family-grass-'+renderer+'-'+quality
const port=+(process.env.FAMILY_PORT||4297),origin='http://127.0.0.1:'+port
const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
const dir=mkdtempSync(join(tmpdir(),'cloudbreak-grass-'))
const x=860,z=-1550
let browser,server
try{
  const initial=new Game(firstWorld()),pilot=initial.create('Scout','#6cc999',0)
  Object.assign(initial.s.planets[0].sky,{hour:12,paused:true,wind:0})
  Object.assign(pilot,{x,z:z+28,y:initial.world(0).floor(x,z+28),yaw:0})
  const db=store(dir,{admin:await pinHash(token()),world:initial.s})
  try{
    db.approve(device,'Disposable')
    db.save(initial.s,{id:pilot.id,pin:await pinHash(pin)})
  }finally{db.close()}
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  page.setDefaultTimeout(90000)
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  let errors=0
  page.on('pageerror',()=>errors++)
  const report={renderer,quality}
  if(out)mkdirSync(out,{recursive:true})
  async function capture(name){
    report[name]=await page.evaluate(()=>{
      const {scene,quality}=crewField(),{eye,backend,low}=crewReport()
      let partial=0,shadowCasters=0
      for(const o of scene.children){
        const blend=o.geometry?.attributes.grassBlend
        if(!o.visible||!blend)continue
        if(o.castShadow)shadowCasters++
        for(let i=0;i<o.count;i++)if(blend.getX(i)>0&&blend.getX(i)<1)partial++
      }
      return {eye,backend,low,scale:quality,partial,shadowCasters,...scene.userData.fieldStats}
    })
    assert.ok(report[name].blades>0&&report[name].partial>0,name+' has visible grass in transition')
    assert.equal(report[name].low,low)
    if(low)assert.equal(report[name].shadowCasters,0)
    if(out)await page.screenshot({path:join(out,label+'-'+name+'.png'),style:'body > :not(canvas){visibility:hidden !important}'})
  }
  // Only change timestamps passed to animation frames. Keep the server,
  // sockets and performance.now() live. Sample after each actual draw.
  if(!low)await page.addInitScript(()=>{
    const raf=window.requestAnimationFrame.bind(window)
    let time,last
    window.testRate=60
    window.detailTrace=[]
    window.requestAnimationFrame=callback=>raf(now=>{
      if(!window.testRate||!window.crewField)return callback(now)
      if(now!==last){
        last=now
        time=(time??crewReport().frame)+1000/testRate
      }
      callback(time)
    })
    function watch(){
      if(!window.testRate)return
      const field=window.crewField?.(),stats=field?.scene.userData.fieldStats
      if(stats?.blades)detailTrace.push([field.pacing.level,stats.detail])
      raf(watch)
    }
    raf(watch)
  })
  await page.goto(origin+'/?qa&renderer='+renderer+'&quality='+quality)
  await page.locator('#roster button').first().click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>window.crewField?.().scene.userData.fieldStats?.blending>0)
  await capture('meadow')
  assert.equal(report.meadow.detail,low?16:32)
  assert.equal(report.meadow.backend,renderer==='native'?'Gelatin WebGPU':'WebGL 2')
  if(!low){
    async function adjust(rate,target){
      await page.evaluate(rate=>{window.detailTrace=[];window.testRate=rate},rate)
      await page.waitForFunction(n=>detailTrace.at(-1)?.[1]===n,target)
      return page.evaluate(()=>detailTrace)
    }
    const lighter=await adjust(26,23)
    await capture('reduced')
    const restored=await adjust(60,32)
    // Two severe intervals take the shared budget directly to level 2.
    // Grass must shed work on the first draw at that level.
    await page.waitForFunction(()=>crewField().pacing.level===0)
    const urgent=await adjust(7,23)
    const inBetween=rows=>rows.filter(([,d])=>d>23&&d<32).length
    const changed=urgent.findIndex(([level])=>level>0)
    report.controlled={reductionFrames:inBetween(lighter),recoveryFrames:inBetween(restored),
      urgentFrames:inBetween(urgent),urgentLevel:urgent[changed]?.[0],nextDraw:urgent[changed]?.[1]}
    assert.ok(inBetween(lighter)>0&&inBetween(restored)>0)
    assert.equal(report.controlled.urgentLevel,2)
    assert.equal(report.controlled.urgentFrames,0)
    assert.equal(report.controlled.nextDraw,23)
    await page.evaluate(()=>{window.testRate=0})
  }
  await page.keyboard.down('w')
  await page.waitForFunction(z=>crewReport().position[2]<z+19,z)
  await page.keyboard.up('w')
  await capture('walking')
  assert.ok(report.walking.eye[2]<report.meadow.eye[2]-7)
  // A second, server-side fixture pilot hovers while the browser observes.
  // Count shear in rendered grass matrices around the lift jets, away from
  // the walking pilot and with the shared sky's wind set to zero.
  const bent=()=>page.evaluate(([x,z])=>{
    let n=0
    for(const o of crewField().scene.children){
      if(!o.visible||!/^Habitat · (meadow|lawn|painterly|stubble|fringe)$/.test(o.name))continue
      const m=o.instanceMatrix.array
      for(let i=0;i<o.count*16;i+=16)if(Math.hypot(m[i+12]-x,m[i+14]-z)<13&&
        Math.hypot(m[i+4],m[i+6])>.35*m[i+5])n++
    }
    return n
  },[x,z])
  report.beforeWash=await bent()
  const game=server.game,remote=game.create('Flyer','#6cc977',1)
  game.connect(remote.id)
  const ship=game.s.fleet[remote.id+'-Kestrel'],y=game.world(0).floor(x,z)+8
  Object.assign(ship,{x,y,z,air:true,spool:1,yaw:0})
  Object.assign(remote,{x,y,z})
  game.board(remote,ship)
  await page.waitForFunction(x=>Math.abs((crewField().scene.userData.downwash?.[0]??0)-x)<1,x)
  await page.waitForTimeout(750)
  report.afterWash=await bent()
  assert.ok(report.afterWash>report.beforeWash+5,'remote wash must bend grass')
  await capture('wash')
  game.disconnect(remote.id)
  assert.equal(errors,0)
  if(out)writeFileSync(join(out,label+'.json'),JSON.stringify(report,null,2))
  console.log(label,report.meadow.backend,report.controlled||'Low',report.beforeWash,report.afterWash)
}finally{
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}
