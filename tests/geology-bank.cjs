// Matched camera route and checkpoint drill. Use an isolated browser only.
const {chromium}=require('playwright'),assert=require('node:assert/strict')
const {mkdirSync,writeFileSync}=require('node:fs')
const {join}=require('node:path')
const {GAME,WWQA}=process.env,renderer=process.argv[2]||'native'
assert(GAME&&WWQA)
mkdirSync(WWQA,{recursive:true})
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const context=await browser.newContext({viewport:{width:1280,height:720}})
  const page=await context.newPage(),errors=[],report=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality:'balanced',fog:25,drag:true})))
  const url=GAME+'?qa&nativePixels&renderer='+renderer
  const ready=()=>page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:100000})
  await page.goto(url)
  await ready()
  await page.click('#play')
  const qa=(f,a)=>page.evaluate(f,a)
  const capture=async(name,view)=>{
    await qa(v=>{
      const q=cloudbreakQA
      q.setTime(11.6)
      q.weatherTime(0)
      document.querySelector('#run-clock').checked=false
      q.frameView(v)
    },view)
    await page.waitForTimeout(2100)
    await qa(()=>cloudbreakQA.frames(true))
    await page.waitForTimeout(1100)
    const stats=await qa(()=>{
      const q=cloudbreakQA,s=q.state(),dt=q.frames(true).sort((a,b)=>a-b)
      return {camera:s.camera,seed:s.seed,light:s.hour,weather:q.weatherTime(),preset:s.quality,backend:s.backend,
        calls:s.render.drawCalls??s.render.calls,triangles:s.render.triangles,geometry:s.memory.geometries,
        textures:s.memory.textures,scale:s.pixelRatio,edits:s.terrain.edits,worker:s.terrain.pending,
        fps:1000*dt.length/dt.reduce((t,v)=>t+v,0),p95:dt[Math.floor(.95*dt.length)]}
    })
    assert.ok(stats.fps>0)
    report.push({name,view,...stats})
    await page.screenshot({path:join(WWQA,renderer+'-'+name+'.jpg'),quality:95})
    writeFileSync(join(WWQA,renderer+'-report.json'),JSON.stringify(report,null,2))
    console.log(name,stats.backend,stats.fps.toFixed(1),stats.triangles)
  }
  const jump=([x,z])=>qa(([x,z])=>cloudbreakQA.jumpTo(x,cloudbreakQA.bed(x,z)+1,z),[x,z])
  await jump([635,1536])
  await capture('bend',[559,3,1540,501,23,1536])
  await capture('bluff',[615,111,1495,505,29,1555])
  await jump([-1050,3440])
  await capture('coast',[-992,29,3550,-1145,5,3390])
  await jump([2010,2020])
  await capture('mountains',[1970,142,2130,2050,52,1850])
  await jump([492,1538])
  // Two adjacent columns at a section boundary expose both sides of a
  // terrace. Drill horizontally below the surface into the uphill side.
  const cut=await qa(()=>{
    const q=cloudbreakQA,t=q.trip.ship.clone(),x=502,z=1536,bed=q.bedAt(500,z)
    const v=(x,y,z)=>t.clone().set(x,y,z)
    for(const u of [x,x+4])for(const w of [z-2,z+2]){
      const top=Math.max(q.bedAt(u,w),bed)
      for(let y=top+1;y>bed-13;y-=6)q.excavate(v(u,y,w),v(0,-1,0),false)
    }
    q.excavate(v(x,bed-9,z-2),v(-1,0,0),false)
    const cells=q.caves.save()
    return {bed,count:cells.length,opening:cells.some(([i,,k])=>i===125&&k===383)&&cells.some(([i,,k])=>i===125&&k===384),
      issue:q.checkpointIssue(q.snapshot()),saved:!!q.snapshot().world.geology}
  })
  assert.ok(cut.opening)
  assert.equal(cut.issue,'')
  await capture('undercut',[505,cut.bed-1.1,1536,500,cut.bed-1.4,1536])
  // On a steep bank the cell centre can be more than a voxel below
  // the crest. Keep that overhang, then open a vertical section on
  // the terrace above it so the soil and gravel are directly visible.
  const terrace=await qa(()=>{
    const q=cloudbreakQA,bed=q.bedAt(468,1536),v=q.trip.ship.clone()
    for(const x of [470,474])for(const z of [1534,1538]){
      const down=v.clone().set(0,-1,0)
      for(let y=bed+2;y>bed-9;y-=6)q.excavate(v.set(x,y,z),down,false)
    }
    const cells=q.caves.save()
    return {bed,count:cells.length,open:[383,384].every(k=>cells.some(([x,,z])=>x===117&&k===z))}
  })
  assert.ok(terrace.open&&terrace.count>cut.count)
  const view=[472,terrace.bed-.65,1536,468,terrace.bed-1.48,1536]
  await capture('soil',view)
  assert.ok(await qa(()=>cloudbreakQA.save()))
  await page.reload()
  await ready()
  await page.click('#play')
  const restored=await qa(()=>({count:cloudbreakQA.caves.save().length,bed:cloudbreakQA.bedAt(500,1536),terrace:cloudbreakQA.bedAt(468,1536)}))
  assert.deepEqual(restored,{count:terrace.count,bed:cut.bed,terrace:terrace.bed})
  await capture('reloaded',view)
  if(cut.saved&&process.env.CHECK_SAVES){
    const issue=await qa(async()=>{
      const q=cloudbreakQA,s=structuredClone(q.snapshot())
      const old=s.world.geology
      s.world.geology={...old,revision:9000}
      if(!q.checkpointIssue(s)||await q.saves.save(s))return 'accepted invalid erosion'
      s.world.geology=old
      const tile=new Float32Array(1024).fill(NaN)
      s.world.edits={}
      for(let i=0;i<5000;i++)s.world.edits[(i%100)+','+Math.floor(i/100)]=tile
      if(q.checkpointIssue(s))return '5000 rejected'
      s.world.edits['101,101']=tile
      if(!q.checkpointIssue(s))return '5001 accepted'
      try{await q.saves.import({size:128*1024*1024+1})}
      catch(e){return e.message.includes('too large')?'':e.message}
      return 'oversize import accepted'
    })
    assert.equal(issue,'')
    const duplicate=await context.newPage()
    await duplicate.goto(url)
    await duplicate.waitForFunction(()=>document.querySelector('#render-error')?.textContent.includes('another tab'),null,{timeout:90000})
    await duplicate.close()
    assert.ok(await qa(()=>cloudbreakQA.save()))
    console.log('Import limits, duplicate tab, failed write and next checkpoint passed')
  }
  assert.deepEqual(errors,[])
  console.log('Restored section',cut)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
