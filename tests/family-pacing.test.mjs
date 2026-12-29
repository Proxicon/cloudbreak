import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,PerspectiveCamera,Scene} from 'three'
import {range} from '../src/forge.ts'
import {crewDetails,crewPacing} from '../src/crew-pacing.js'

function setup(query='',saved='balanced',river,width=1528,height=685){
  const viewport={innerWidth:width,innerHeight:height,devicePixelRatio:2}
  const writes=[]
  const renderer={
    info:{render:{river}},
    getPixelRatio:()=>writes.at(-1)??1,
    setPixelRatio:ratio=>writes.push(ratio)
  }
  const controller=crewPacing(new URLSearchParams(query),saved,renderer,viewport)
  controller.applyResolution()
  return {...controller,viewport,writes}
}

test('family Balanced keeps one pixel per CSS pixel through the first detail reduction',()=>{
  const large=setup('','balanced',undefined,1920,1080)
  assert.equal(large.budget.level,1)
  assert.deepEqual(large.writes,[])
  const {preset,budget,applyResolution,writes}=setup()
  assert.equal(preset,'balanced')
  assert.equal(budget.level,0)
  for(const level of [1,2,2,1,0]){
    budget.reset(level)
    applyResolution()
  }
  assert.deepEqual(writes,[.75,1],'avoid duplicate canvas resizes')
})

test('family Low follows solo ceilings on resize and the QA resolution override is opt-in',()=>{
  const low=setup('nativePixels=1','low')
  assert.deepEqual(low.writes,[.78])
  low.viewport.innerWidth=1920
  low.viewport.innerHeight=1080
  low.applyResolution()
  assert.deepEqual(low.writes,[.78,.62])
  assert.deepEqual(setup('qa','low').writes,[.78])
  assert.deepEqual(setup('qa&quality=low&nativePixels=1').writes,[])
  const qa=setup('qa&quality=balanced&nativePixels=1','low')
  assert.equal(qa.preset,'balanced')
  for(let i=0;i<8;i++)if(qa.budget.sample(250,qa.preset))qa.applyResolution()
  assert.equal(qa.budget.level,4)
  assert.deepEqual(qa.writes,[],'all levels retain 1:1 in a native replay')
})

test('Balanced full-resolution link holds 1:1 without QA and respects Low',()=>{
  const full=setup('resolution=full')
  for(const level of [0,1,2,3,4,2,1]){
    full.budget.reset(level)
    full.applyResolution()
  }
  assert.deepEqual(full.writes,[])
  assert.deepEqual(setup('resolution=full','low').writes,[.78])
})

test('family pacing counts GPU deferrals while the river changes and clears skipped time on resume',()=>{
  const river={vertices:0}
  const {preset,budget,applyResolution,writes}=setup('','balanced',river)
  budget.reset(1)
  for(let i=0;i<40;i++){
    river.vertices+=1024
    budget.sample(15,preset,false)
    if(budget.sample(15,preset,true))applyResolution()
  }
  assert.equal(budget.fps,33.3)
  assert.deepEqual(writes,[.75])
  budget.sample(5000,preset,false)
  budget.reset()
  for(let i=0;i<75;i++)budget.sample(16,preset)
  assert.equal(budget.fps,62.5)
  assert.equal(budget.level,2)
})

test('late family vehicles use solo trim ranges without moving or hiding their hulls',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(56,1,.16,400000)
  const ranges=crewDetails(scene)
  let scans=0
  const traverse=scene.traverse.bind(scene)
  scene.traverse=visit=>{scans++;traverse(visit)}
  ranges.draw(camera,0)
  function rig(distance){
    const hull=new Group(),trim=new Group()
    hull.position.z=-distance
    hull.add(trim)
    range(trim,96,57)
    scene.add(hull)
    ranges.vehicleAdded()
    return {hull,trim}
  }
  const nearby=rig(20),remote=rig(350)
  ranges.draw(camera,4)
  assert.equal(nearby.trim.visible,true)
  assert.equal(remote.trim.visible,false)
  assert.equal(remote.hull.visible,true)
  assert.equal(remote.hull.position.z,-350)
  camera.position.z=-320
  ranges.draw(camera,0)
  assert.equal(remote.trim.visible,true)
  assert.equal(nearby.trim.visible,false)
  assert.equal(scans,2,'only one new scan for both additions')
})
