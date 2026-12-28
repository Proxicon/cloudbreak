// GAME points to a staged solo build. Run once per renderer, e.g.
// node tests/asteroid-vein-browser.mjs native
// WWQA is the parent of the native, compat and webgl evidence directories.
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {chromium} from 'playwright'
import {fields} from '../src/asteroids.js'

const renderer=process.argv[2]||process.env.ORBIT_RENDERER||'native'
const backends={native:'WebGPUBackend',compat:'WebGLBackend',webgl:'WebGLRenderer'}
assert(Object.hasOwn(backends,renderer),'Use native, compat or webgl')
const url=new URL(process.env.GAME)
assert.equal(url.hostname,'127.0.0.1')
url.search='?qa&nativePixels=1&renderer='+renderer
const out=resolve(process.env.WWQA||'../veins',renderer)
await mkdir(out,{recursive:true})
const profile=await mkdtemp(join(out,'profile-'))
const viewport={width:1440,height:810}
const report={renderer,viewport,rocks:[],errors:[]}
const save=()=>writeFile(join(out,'report.json'),JSON.stringify(report,null,2))
let context,page

// Only place the ship and the inspection camera. Plasma, the new fracture,
// the lock, the ore mask and the resulting hold must all come from gameplay.
const fire=()=>page.mouse.click(viewport.width/2,viewport.height/2)
const ready=fn=>page.waitForFunction(fn,null,{timeout:20000})
async function settle(){
  await page.evaluate(async()=>{
    const start=cloudbreakQA.state().renderCount
    while(cloudbreakQA.state().renderCount<start+5)await new Promise(requestAnimationFrame)
  })
}
async function read(id){
  return page.evaluate(id=>{
    const q=cloudbreakQA,t=q.trip,belt=t.state.sky.asteroids,m=belt.sites[id]
    const root=q.scene.getObjectByName('Orbital mining')
    const mesh=root.getObjectByName('Fractured asteroid '+id)
    // The old fault was 24 separate glowing cylinders suspended around
    // each face. A tractor beam uses cylinders too, only during a pull.
    let cylinders=0,beamGap
    root.traverseVisible(o=>{
      if(!o.isInstancedMesh||o.geometry.type!=='CylinderGeometry'||!o.material.isMeshBasicMaterial)return
      cylinders+=o.count
      if(!o.count||o.material.transparent||!mesh)return
      // Project the top of the actual unit cylinder onto the fractured
      // host. Its drawn endpoint should land on a carved vertex.
      const tip=o.position.clone().set(0,.5,0),point=tip.clone(),matrix=o.matrix.clone()
      o.getMatrixAt(0,matrix)
      mesh.worldToLocal(tip.applyMatrix4(matrix).applyMatrix4(o.matrixWorld))
      const pos=mesh.geometry.attributes.position
      let nearest=Infinity
      for(let i=0;i<pos.count;i++)nearest=Math.min(nearest,point.fromBufferAttribute(pos,i).distanceToSquared(tip))
      beamGap=Math.sqrt(nearest)*mesh.scale.x
    })
    // The ore glints are vertex colours on the host itself. After mining,
    // its recessed lips remain but no mineral highlight should survive.
    const colors=mesh?.geometry.attributes.color
    let glints=0
    if(colors)for(let i=0;i<colors.count;i++)
      if(Math.max(colors.getX(i),colors.getY(i),colors.getZ(i))>1.5)glints++
    const eye=q.camera.position,ship=t.ship,face=m?.face,origin=ship.clone()
    origin.y+=2.18
    const at=face&&ship.clone().copy(face)
    const stats=q.state()
    return {
      backend:stats.backend,frame:stats.renderCount,pixelRatio:stats.pixelRatio,
      camera:eye.toArray(),fov:q.camera.fov,ship:ship.toArray(),time:belt.time,
      distance:at&&origin.distanceTo(at),projection:at?.project(q.camera).toArray(),
      site:m,hold:{...q.industry.hold},cylinders,glints,beamGap,
      vertices:mesh?.visible?mesh.geometry.attributes.position.count:0,
      survey:document.querySelector('#orbital-survey').textContent
    }
  },id)
}
async function capture(run,name,view){
  if(view!==undefined)assert(await page.evaluate(v=>cloudbreakQA.frameView(v),view))
  await settle()
  const data=await read(run.rock.id)
  const file=run.rock.size+'-'+name+'.png'
  await page.screenshot({path:join(out,file),timeout:60000})
  run.frames.push({file,...data})
  await save()
  assert.equal(data.backend,backends[renderer])
  if(data.site?.face){
    assert(data.vertices>0,'Missing fractured surface in '+file)
    assert.equal(data.glints>0,!(data.site.mask&1),'Incorrect host vein highlights in '+file)
    assert(data.distance>=150&&data.distance<=195,'Extraction origin out of the test window in '+file)
    assert(data.projection.every(v=>Math.abs(v)<=1.0001),'Face left the image in '+file)
    if(name!=='extracting')assert.equal(data.cylinders,0,'Floating fracture shafts in '+file)
  }
  return data
}

async function exercise(rock,distance,expected){
  const run={rock,distance,frames:[]}
  report.rocks.push(run)
  // In hover the chase camera sits 20 m above the Kestrel in open space.
  // Aim along -Z through the equator of an actual seeded asteroid.
  await page.evaluate(({rock:b,distance})=>{
    const q=cloudbreakQA,t=q.trip
    q.frameView(null)
    if(!t.state.ride)t.board()
    Object.assign(t.state,{flight:'hover',view:0,yaw:0,pitch:0,velocity:0,dock:-1})
    t.ship.set(b.x,b.y-20,b.z+b.r+distance)
  },{rock,distance})
  await ready(()=>cloudbreakQA.trip.state.ride==='ship'&&cloudbreakQA.trip.ship.y>25000)
  await page.keyboard.press('1')
  const before=await capture(run,'intact')
  assert(!before.site,'Expected intact seeded rock')
  let current=before
  for(let volley=0;volley<5&&!current.site?.face;volley++){
    await ready(()=>cloudbreakQA.orbs.ready())
    await fire()
    await page.waitForFunction(({id,hits})=>{
      const q=cloudbreakQA
      return q.trip.state.sky.asteroids.sites[id]?.hits>hits&&!q.orbs.report().flight.length
    },{id:rock.id,hits:current.site?.hits||0},{timeout:15000})
    current=await read(rock.id)
  }
  const face=current.site?.face
  assert(face&&!current.site.until,'A real plasma fracture must leave an exposed vein')
  assert.equal(current.site.mask,0)
  // Wait out the sparks so the edge views isolate the attached surface.
  await page.waitForFunction(open=>cloudbreakQA.trip.state.sky.asteroids.time-open>1.5,current.site.open)
  const front=await capture(run,'front')
  assert.match(front.survey,/Vein/i)
  const at=(x,y,z,fov)=>[face.x+x,face.y+y,face.z+z,face.x,face.y,face.z,fov]
  const radius=rock.r
  const left=at(-radius*.85,radius*.05,radius*.075,48)
  const near=at(12,7,54,48)
  await capture(run,'grazing-left',left)
  await capture(run,'grazing-right',at(radius*.76,-radius*.05,radius*.06,48))
  await capture(run,'grazing-above',at(-radius*.08,radius*.82,radius*.09,48))
  await capture(run,'near',near)

  // Return to the gameplay lens before acquiring the distant vein. A
  // drifting fragment must never make this check pass in its place.
  await page.evaluate(()=>cloudbreakQA.frameView(null))
  await page.keyboard.press('4')
  await settle()
  const lock=await read(rock.id)
  assert.match(lock.survey,/Vein/i)
  assert(lock.distance>=150&&lock.distance<=195)
  await fire()
  await ready(()=>document.querySelector('#orbital-survey').textContent.includes('Extracting'))
  const beam=await capture(run,'extracting')
  assert(beam.cylinders>0,'No tractor beam was drawn')
  assert(beam.beamGap<.02,'Beam missed the actual fractured face by '+beam.beamGap+' m')
  await page.waitForFunction(id=>cloudbreakQA.trip.state.sky.asteroids.sites[id].mask&1,rock.id,{timeout:20000})
  const mined=await capture(run,'mined')
  assert.equal(mined.site.mask,1)
  assert.deepEqual(mined.hold,{...before.hold,[rock.item]:(before.hold[rock.item]||0)+expected})
  assert(!mined.survey.includes('Extracting'))
  await capture(run,'mined-near',near)
  const after=await capture(run,'mined-grazing',left)
  assert.deepEqual(after.hold,mined.hold)
  console.log(renderer,rock.id,rock.size,lock.distance.toFixed(1)+' m','+'+expected,rock.item)
}

try{
  context=await chromium.launchPersistentContext(profile,{
    channel:process.env.BROWSER_CHANNEL||'msedge',headless:true,viewport
  })
  page=context.pages()[0]||await context.newPage()
  page.on('pageerror',e=>report.errors.push(e.message))
  await page.addInitScript(()=>localStorage.setItem('gelatin-preferences-v1',
    JSON.stringify({quality:'balanced',drag:true,reducedMotion:true})))
  await page.goto(url.href)
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:150000})
  await page.click('#play')
  await page.evaluate(()=>{
    document.querySelector('#run-clock').checked=false
    cloudbreakQA.setTime(13)
  })
  const rocks=fields(0)[0].rocks
  await exercise(rocks.find(r=>r.id==='0.0.8'),178,6)
  await exercise(rocks.find(r=>r.id==='0.0.0'),190,9)
  assert.deepEqual(report.errors,[])
  report.passed=true
}catch(error){
  report.failure=String(error)
  const rock=report.rocks.at(-1)?.rock
  if(rock)report.last=await read(rock.id).catch(()=>null)
  await page?.screenshot({path:join(out,'failure.png'),timeout:15000}).catch(()=>{})
  console.error(report.last,report.errors)
  throw error
}finally{
  await save()
  await context?.close()
  await rm(profile,{recursive:true,force:true,maxRetries:4})
}
