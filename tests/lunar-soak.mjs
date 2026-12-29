// Optional in both lunar browser checks. LUNAR_SOAK=4 repeats the flight in
// one context. LUNAR_FAR=1 starts the last return under the far-side marker.
// LUNAR_REALTIME=1 disables crossing seeks. LUNAR_OUTPOST=near or far
// adds a lit industrial yard, deck landing and on-foot visit on every trip.
// No screenshots or audio captures.
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {BELT,CROSSING,MOON,lunarAim} from '../src/lunar.js'
import {radii} from '../src/planet-scale.js'
import {outpost,flightYard,rememberYard} from './lunar-yard.mjs'

export const repeats=Number(process.env.LUNAR_SOAK??0)
assert(Number.isInteger(repeats)&&repeats>=0,'LUNAR_SOAK must be a nonnegative integer')
const far=process.env.LUNAR_FAR==='1'
const seek=process.env.LUNAR_REALTIME!=='1'
const round=x=>Math.round(x*10)/10

// LUNAR_PROGRAMS=1 is a separate diagnostic pass. Inspect only a slow WebGL
// first use, after the timed call. This adds driver queries, so keep it off
// for normal timing runs. No shader sources leave the disposable page.
function watchPrograms(family){
  const gl=WebGL2RenderingContext.prototype
  // Three's node renderer checks LINK_STATUS directly on successful
  // first draws. Only the classic renderer queries the info log first.
  const modern=!family&&window.cloudbreakQA.state().backend==='WebGLBackend'
  const method=modern?'getProgramParameter':'getProgramInfoLog'
  const original=gl[method]
  const scene=family?window.crewField().scene:window.cloudbreakQA.scene
  const objects=Object.getPrototypeOf(Object.getPrototypeOf(scene))
  const beforeDraw=objects.onBeforeRender
  let lastDraw
  objects.onBeforeRender=function(){lastDraw=this;return beforeDraw.apply(this,arguments)}
  const programs=[],lights=[]
  function snapshot(phase){
    const view=family?window.crewField():window.cloudbreakQA
    const counts={},owners={}
    view.scene.traverseVisible(o=>{
      if(!o.isLight)return
      counts[o.type]=(counts[o.type]??0)+1
      if(o.castShadow)counts.shadow=(counts.shadow??0)+1
      const name=o.name||o.parent?.name||o.parent?.parent?.name||o.type
      owners[name]=(owners[name]??0)+1
    })
    const planet=family?view.planet:view.trip.planet
    const y=Math.round(family?view.at?.y:view.trip.ship.y)
    const row={phase,planet,y,counts,owners}
    lights.push(row)
    return lights.length-1
  }
  gl[method]=function(program,parameter){
    if(modern&&parameter!==this.LINK_STATUS)return original.apply(this,arguments)
    const before=performance.now()
    const result=original.apply(this,arguments)
    const elapsed=performance.now()-before
    if(elapsed>=50){
      const shaders=this.getAttachedShaders(program)??[]
      const source=shaders.map(shader=>this.getShaderSource(shader)??'').join('\n')
      const defines=[...source.matchAll(/^#define (USE_[A-Z0-9_]+|FLAT_SHADED|DOUBLE_SIDED|OPAQUE|FOG_EXP2)\b/gm)]
      const uniforms=[...source.matchAll(/uniform \w+ (\w+Lights)\[\s*(\d+)\s*\]/g)]
      const last=[]
      for(let o=lastDraw;o&&!o.isScene;o=o.parent){
        if(o===lastDraw||o.name)last.push(o.name||o.type)
      }
      programs.push({at:Math.round(before),ms:Math.round(elapsed),lightIndex:snapshot('shader'),
        lastDraw:last,surface:lastDraw?.material?.userData?.surface,geometry:lastDraw?.geometry?.type,
        type:source.match(/^#define SHADER_TYPE (.*)$/m)?.[1],name:source.match(/^#define SHADER_NAME (.*)$/m)?.[1],
        terrain:source.includes('uniform vec4 globe'),flags:[...new Set(defines.map(m=>m[1]))],
        uniforms:Object.fromEntries(uniforms.map(m=>[m[1],Number(m[2])]))})
    }
    return result
  }
  window.lunarGL={snapshot,programs,lights,stop(){
    gl[method]=original
    objects.onBeforeRender=beforeDraw
    delete window.lunarGL
  }}
  snapshot('initial')
}

// This function runs on the page, after initial loading. Never query layout
// or take a screenshot in the loop. Record wall time at callback entry so
// work in the game's previous callback is attributed to the resulting pose.
function beginFrames(family){
  let before=performance.now(),id,phase='launch',previous,observer
  const start=before,frames={},gaps=[],tasks=[]
  if(PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')){
    observer=new PerformanceObserver(list=>{
      for(const frame of list.getEntries()){
        if(frame.duration<80)continue
        const slow=frame.scripts.reduce((a,b)=>!a||b.duration>a.duration?b:a,null)
        tasks.push({at:Math.round(frame.startTime-start),ms:Math.round(frame.duration),
          source:slow?.invoker,scriptMs:Math.round(slow?.duration??0)})
      }
    })
    observer.observe({type:'long-animation-frame'})
  }
  function measure(){
    const time=performance.now(),ms=time-before
    before=time
    const view=family?window.crewField():null
    const trip=family?null:window.cloudbreakQA.trip
    const route=family?view.route:trip.state.lunar
    const pos=family?view.at:trip.ship
    const planet=family?view.planet:trip.planet
    const y=Math.round(pos?.y??0)
    let stage=phase
    if(phase!=='seek'){
      if(route?.leg==='cross')stage=route.to?'outbound':'return'
      else if(route?.leg==='approach')stage=y>6000?'approach':y>3200?'surface fade':'braking'
      else if(route)stage=route.leg
    }
    frames[stage]??=[]
    frames[stage].push(ms)
    if(ms>=50||previous!==stage)gaps.push({at:Math.round(time-start),stage,previous,
      planet,y,tick:view?.tick,ms:Math.round(ms*10)/10,paused:route?.paused})
    if(previous!==stage)window.lunarGL?.snapshot(stage)
    previous=stage
    id=requestAnimationFrame(measure)
  }
  window.lunarProfile={
    mark(name){phase=name},
    finish(){
      cancelAnimationFrame(id)
      observer?.disconnect()
      delete window.lunarProfile
      return {frames,gaps,tasks,start:Math.round(start)}
    }
  }
  id=requestAnimationFrame(measure)
}

function timing(values){
  const n=values.length,s=values.sort((a,b)=>a-b)
  const q=p=>round(s[Math.ceil(n*p)-1])
  return {frames:n,median:q(.5),p95:q(.95),p99:q(.99),max:q(1),over50:s.filter(v=>v>=50).length}
}

async function endFrames(page){
  const {frames,gaps,tasks,start}=await page.evaluate(()=>window.lunarProfile.finish())
  const all=Object.entries(frames).filter(([name])=>name!=='seek').flatMap(([,v])=>v)
  assert(all.length>0)
  return {start,overall:timing(all),phases:Object.fromEntries(Object.entries(frames).map(([k,v])=>[k,timing(v)])),gaps,tasks}
}

// Compare the same settled pose across visits. Renderer counters are live
// resource counts, not VRAM measurements. The geometry byte count includes
// CPU-side arrays only, with shared buffers counted once. Heap and backing
// storage come from the page isolate, not other processes or GPU workers.
async function sample(page,cdp,family,workers,collect){
  if(collect)await cdp.send('HeapProfiler.collectGarbage')
  const heap=await cdp.send('Runtime.getHeapUsage')
  const data=await page.evaluate(family=>{
    const state=family?window.crewField():window.cloudbreakQA.state()
    const scene=family?state.scene:window.cloudbreakQA.scene
    const geometries=new Set(),materials=new Set(),buffers=new Set()
    let nodes=0,bytes=0
    function count(attribute){
      const buffer=attribute?.array?.buffer
      if(buffer&&!buffers.has(buffer)){bytes+=buffer.byteLength;buffers.add(buffer)}
    }
    scene.traverse(node=>{
      nodes++
      const g=node.geometry,m=node.material
      if(g&&!geometries.has(g)){
        geometries.add(g)
        count(g.index)
        for(const attr of Object.values(g.attributes))count(attr)
      }
      count(node.instanceMatrix);count(node.instanceColor)
      if(Array.isArray(m))for(const entry of m)materials.add(entry)
      else if(m)materials.add(m)
    })
    const {render,memory}=state
    const crew=family?window.crewReport():null
    return {backend:family?crew.backend:state.backend,quality:family?state.preset:state.quality,
      effectivePreset:family?state.preset:state.quality,pixelRatio:state.pixelRatio,
      planet:family?state.planet:window.cloudbreakQA.trip.planet,
      at:family?state.at.toArray():window.cloudbreakQA.trip.ship.toArray(),
      calls:render.calls,triangles:render.triangles,geometries:memory.geometries,textures:memory.textures,
      rendererMemory:Object.fromEntries(Object.entries(memory).filter(([,v])=>Number.isFinite(v))),
      nodes,sceneGeometry:geometries.size,materials:materials.size,sceneBytes:bytes}
  },family)
  const active=page.workers().map(w=>w.url().startsWith('http')?new URL(w.url()).pathname.split('/').at(-1):'inline').sort()
  return {...data,workerScripts:active,workers:active.length,created:workers.created,closed:workers.closed,
    heapBytes:heap.usedSize,backingBytes:heap.backingStorageSize,afterGC:collect}
}

function trend(rows){
  const changes={}
  if(rows.length<2)return changes
  const rendererKeys=Object.keys(rows[0].rendererMemory).filter(k=>k!=='textures'&&k!=='geometries')
  for(const key of ['workers','geometries','textures','nodes','sceneGeometry','materials','sceneBytes','heapBytes','backingBytes',...rendererKeys]){
    const values=rows.map(r=>r[key]??r.rendererMemory[key])
    if(!values.every(Number.isFinite))continue
    const delta=values.at(-1)-values[0]
    const growing=values.length>=3&&values.slice(1).every((v,i)=>v>values[i])
    changes[key]={values,delta,growing}
  }
  return changes
}

// Use the actual client helm on the family server. At rest the chase camera
// is aligned with the accepted aim. Splitting the drag keeps it on canvas.
async function aim(page,family,target){
  const pitch=Math.min(1.5,target.pitch)
  if(!family){
    await page.evaluate(([yaw,pitch])=>{
      Object.assign(window.cloudbreakQA.trip.state,{yaw,view:yaw,pitch})
    },[target.yaw,pitch])
    return
  }
  for(let i=0;i<3;i++){
    const [x,y,z]=await page.evaluate(()=>window.crewReport().ray)
    const a=Math.atan2(-x,-z)-target.yaw
    const dx=Math.round(Math.atan2(Math.sin(a),Math.cos(a))/.0025)
    const dy=Math.round((Math.asin(Math.max(-1,Math.min(y,1)))-pitch)/.0025)
    if(Math.abs(dx)+Math.abs(dy)<8)return
    const parts=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/225)
    for(let j=0;j<parts;j++){
      await page.mouse.move(610,400)
      await page.mouse.down()
      await page.mouse.move(610+Math.round(dx/parts),400+Math.round(dy/parts))
      await page.mouse.up()
    }
    await page.waitForTimeout(220)
  }
}

export async function lunarSoak(page,{tag,backend,miner,quality='balanced',errors,game,ship,pilot,yard}){
  if(outpost&&!game){
    yard=flightYard()
    await page.evaluate(rememberYard,yard)
  }
  const family=!!game
  const cdp=await page.context().newCDPSession(page)
  const workers={created:0,closed:0}
  function watch(w){workers.created++;w.on('close',()=>workers.closed++)}
  page.workers().forEach(watch)
  page.on('worker',watch)
  const flights=[]
  const report={mode:family?'family':'solo',backend,quality,miner,repeats,seek,far,errors,flights}
  if(yard){
    report.outpost={name:yard.state.sites[0].name,modules:yard.modules.length,far:yard.far}
    tag+='-outpost-'+outpost
  }
  const diagnostic=process.env.LUNAR_PROGRAMS==='1'
  const file=tag+(diagnostic?'-programs':'')+'-soak.json'
  const save=async()=>{
    if(diagnostic)report.webgl=await page.evaluate(()=>{
      const gl=window.lunarGL
      return gl&&{lights:gl.lights,programs:gl.programs}
    }).catch(()=>report.webgl)
    report.trends={hover:trend(flights.map(f=>f.hover).filter(Boolean)),
      belt:trend(flights.map(f=>f.belt).filter(Boolean))}
    await writeFile(file,JSON.stringify(report,null,2))
  }
  const check=()=>assert.deepEqual(errors,[])
  const mark=name=>page.evaluate(name=>window.lunarProfile.mark(name),name)
  const wait=(func,arg,timeout=45000)=>page.waitForFunction(func,arg,{timeout})
  const waitCross=async to=>{
    await wait(({family,to})=>{
      const route=family?window.crewField().route:window.cloudbreakQA.trip.state.lunar
      return route?.to===to
    },{family,to},15000)
    await wait(({family,to})=>{
      const r=family?window.crewField().route:window.cloudbreakQA.trip.state.lunar
      return r?.leg==='cross'&&r.to===to&&!r.paused
    },{family,to},70000)
    if(!seek)return
    // Leave both the initial acceleration and last seconds of real guidance
    // intact. The jump and its first rendered frames have their own bucket.
    await page.waitForTimeout(2900)
    await mark('seek')
    const meters=to?CROSSING-6400:6400
    if(family){
      assert.equal(ship.lunar?.leg,'cross')
      assert.equal(ship.lunar.to,to)
      ship.lunar.meters=meters
    }else await page.evaluate(m=>{window.cloudbreakQA.trip.state.lunar.meters=m},meters)
    await wait(({family,meters})=>{
      const r=family?window.crewField().route:window.cloudbreakQA.trip.state.lunar
      return r&&Math.abs(r.meters-meters)<5300
    },{family,meters},10000)
    await page.waitForTimeout(250)
    await mark(to?'hover':'belt')
  }
  const arrived=async planet=>{
    await wait(({family,planet,BELT})=>{
      const v=family?window.crewField():window.cloudbreakQA.trip
      const at=family?v.at:v.ship
      return !!at&&v.planet===planet&&!(family?v.route:v.state.lunar)&&
        (planet?at.y<2400:Math.abs(at.y-BELT)<1)
    },{family,planet,BELT},seek?65000:165000)
    if(family){
      assert.equal(ship.planet,planet)
      assert.equal(game.s.players[pilot].seat,ship.id)
      assert.equal(ship.y,planet?game.world(MOON).floor(ship.x,ship.z)+1500:BELT)
    }
    check()
  }
  const target=lunarAim(0,{x:0,y:BELT,z:0},0,0)
  try{
    if(diagnostic)await page.evaluate(watchPrograms,family)
    if(family){
      assert(await page.evaluate(()=>window.crewField().planet===0&&!!window.crewField().at),'Missing family flight QA fields')
    }else await page.evaluate(({miner,BELT,yaw,pitch})=>{
      const q=window.cloudbreakQA,t=q.trip
      if(miner){
        q.industry.spawnMiner()
        const saved=q.industry.snapshot()
        saved.yard.active=1
        q.industry.restore(saved)
      }
      q.setTime(13)
      t.board()
      Object.assign(t.state,{flight:'hover',pitch,view:yaw,yaw,velocity:0,dock:-1})
      t.ship.set(0,BELT,0)
    },{miner,BELT,...target})
    await page.waitForTimeout(1700)
    report.initial=await sample(page,cdp,family,workers,false)
    const expected=family?{native:'Gelatin WebGPU',webgl:'WebGL 2',compat:'WebGL 2'}:
      {native:'WebGPUBackend',webgl:'WebGLRenderer',compat:'WebGLBackend'}
    assert.equal(report.initial.backend,expected[backend])
    assert.equal(report.initial.quality,family&&quality!=='low'?'balanced':quality)
    for(let i=1;i<=repeats;i++){
      const f={trip:i,farSide:yard?.far||far&&i===repeats}
      flights.push(f)
      await aim(page,family,target)
      await page.evaluate(beginFrames,family)
      await page.keyboard.press('f')
      await waitCross(MOON)
      if(!seek)await mark('hover')
      await arrived(MOON)
      await page.waitForTimeout(800)
      f.outbound=await endFrames(page)
      f.hover=await sample(page,cdp,family,workers,false)
      assert.equal(f.hover.backend,expected[backend])
      if(yard){
        const {x,z}=yard.beacon
        assert(f.outbound.phases.arc,'Missing inbound approach to the beacon')
        assert(Math.hypot(f.hover.at[0]-x,f.hover.at[2]-z)<1,'Incorrect beacon hover')
        const ground=family?game.world(MOON).floor(x,z):await page.evaluate(([x,z])=>window.cloudbreakQA.bed(x,z),[x,z])
        assert(Math.abs(f.hover.at[1]-ground-1500)<1,'Incorrect beacon hover height')
      }else assert(Math.abs(f.hover.at[1]-1564)<2,'Incorrect near-side hover height')
      console.log(report.mode,i,'Moon',f.outbound.overall)
      await save()
      await page.evaluate(beginFrames,family)
      await mark('landing')
      await page.keyboard.press('v')
      const deck=yard?yard.pad.y+.18:64
      if(family)await wait(y=>window.crewField().at.y<y+.2,deck)
      else await wait(()=>window.cloudbreakQA.trip.state.flight==='park')
      await page.waitForTimeout(650)
      if(family)assert(!ship.task&&!ship.air,'Landing did not complete')
      if(yard){
        const landed=family?[ship.x,ship.y,ship.z]:await page.evaluate(()=>window.cloudbreakQA.trip.ship.toArray())
        assert.deepEqual(landed,[yard.pad.x,deck,yard.pad.z],'V must use the selected outpost pad')
        if(family)assert.equal(ship.pad,yard.pad.uid)
        await mark('on foot')
        await page.keyboard.press('e')
        await wait(family?()=>!window.crewField().at:()=>!window.cloudbreakQA.trip.state.ride)
        await page.waitForTimeout(1700)
        await page.keyboard.press('e')
        await wait(family?()=>!!window.crewField().at:()=>window.cloudbreakQA.trip.state.ride==='ship')
        if(family)assert.equal(game.s.players[pilot].seat,ship.id)
      }
      await mark('liftoff')
      await page.keyboard.down('Space')
      try{
        await wait(family?y=>window.crewField().at.y>y:y=>window.cloudbreakQA.trip.ship.y>y,deck+19)
      }finally{await page.keyboard.up('Space')}
      await page.waitForTimeout(500)
      f.landing=await endFrames(page)
      if(f.farSide&&!yard?.far){
        // Stage the far-side position only. The marker, climb, orbital arc,
        // horizon clearance and transfer still run through normal guidance.
        const x=radii[MOON]*2.46
        if(family){
          Object.assign(ship,{x,y:game.world(MOON).floor(x,0)+1500,z:0})
          game.carry(ship)
        }else await page.evaluate(x=>{
          const q=window.cloudbreakQA
          q.trip.ship.set(x,q.bed(x,0)+1500,0)
        },x)
        await page.waitForTimeout(1800)
      }
      const at=family?{x:ship.x,y:ship.y,z:ship.z}:await page.evaluate(()=>{
        const {x,y,z}=window.cloudbreakQA.trip.ship
        return {x,y,z}
      })
      const home=lunarAim(MOON,at,0,0)
      assert.equal(home.hidden,f.farSide)
      await page.evaluate(beginFrames,family)
      await mark('aim Home')
      await aim(page,family,home)
      await page.keyboard.press('f')
      await waitCross(0)
      if(!seek)await mark('belt')
      await arrived(0)
      // Give hidden-geometry caches and worker queues time to retire before
      // the reference sample. GC runs only outside the measured section.
      // Gelatin can keep recently unseen resources for up to 240 frames.
      await page.evaluate(async()=>{
        const start=performance.now()
        let n=0
        while((n<245||performance.now()-start<4500)&&performance.now()-start<14000){
          await new Promise(requestAnimationFrame)
          n++
        }
      })
      f.inbound=await endFrames(page)
      if(f.farSide)assert(f.inbound.phases.arc,'Expected a guided far-side arc')
      f.belt=await sample(page,cdp,family,workers,true)
      assert.equal(f.belt.backend,expected[backend])
      assert.equal(f.belt.planet,0)
      assert(Math.abs(f.belt.at[1]-BELT)<1)
      console.log(report.mode,i,'Home',f.inbound.overall,'workers',f.belt.workers,'geometries',f.belt.geometries,
        'textures',f.belt.textures,'heap MiB',round(f.belt.heapBytes/1048576))
      check()
      await save()
    }
    const growth=Object.entries(report.trends.belt).filter(([,r])=>r.growing)
    if(growth.length)console.warn('Review sustained growth at the belt',Object.fromEntries(growth))
    assert(!report.trends.belt.workers?.growing,'Workers accumulated on every return')
  }catch(e){
    report.failure=e.message.slice(0,300)
    report.partial=await page.evaluate(()=>window.lunarProfile?.finish()).catch(()=>null)
    throw e
  }finally{
    await save()
    if(diagnostic){
      await page.evaluate(()=>window.lunarGL?.stop()).catch(()=>{})
      console.log('WebGL first uses of at least 50 ms',report.webgl?.programs)
    }
    page.off('worker',watch)
    await cdp.detach().catch(()=>{})
  }
}
