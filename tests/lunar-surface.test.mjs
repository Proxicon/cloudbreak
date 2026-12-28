import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {MOON_SEED,lunarAim,APPROACH,BELT,CROSSING} from '../src/lunar.js'
import {fronts,drift} from '../src/fronts.js'

registerHooks({
  resolve(s,ctx,next){
    if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
    return next(s,ctx)
  },
  load(url,ctx,next){
    if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
    return next(url,ctx)
  }
})
const {TerrainData,terrainMesh,planet}=await import('../src/terrain-data.ts')
const {radii,landscape}=await import('../src/globe.ts')
const {lunarView}=await import('../src/lunar-view.ts')
const {climate}=await import('../src/climate.ts')
const {caveRock}=await import('../src/cave-rock.ts')
const {fieldTiles,stone}=await import('../src/field-tile.ts')
const {forestTile}=await import('../src/forest.ts')
const R=radii[7]

test('the quarter-diameter Moon has one height field from orbit down to the landing shelf',()=>{
  assert.equal(R,radii[0]/4)
  assert.equal(planet(MOON_SEED),7)
  assert.equal(planet(-MOON_SEED),0)
  const d=new TerrainData(MOON_SEED,new Float32Array())
  const bed=d.height(0,0)
  for(const [x,z] of [[70,-90],[2,-90],[30,30],[-30,30]]){
    assert(Math.abs(d.height(x,z)-bed)<1)
    assert.equal(d.raw(x,z),landscape(x,z,d.seed,7))
  }
  const pole=R*Math.PI/2
  for(const x of [0,77,12238,32051]){
    assert(Math.abs(d.raw(x,pole)-d.raw(0,pole))<.001)
    assert(Math.abs(d.raw(-2*pole,x/2)-d.raw(2*pole,x/2))<.001)
  }
  const wall=d.height(-410,-2400),floor=d.height(-410,-1360)
  assert(wall>floor+50,'paired basin has a raised rim and excavatable floor')
  d.deform(0,0,8,11)
  assert(d.height(0,0)<bed-10)
  const m=terrainMesh(d,0,0,4)
  assert.equal(m.positions[1],d.height(0,0))
  assert(m.colors.every(Number.isFinite))
  assert(caveRock(MOON_SEED)(0,0,0,26).every(Number.isFinite))
  const tile=fieldTiles(()=>-10000,()=>false)
  let stones=0
  for(let i=60;i<82;i++){
    const out=tile(i,33,d,new Set())
    assert(out.stems.every(item=>stone(item.kind)))
    stones+=out.stems.length
  }
  assert(stones>0)
  assert.equal(forestTile(d,4,3,new Set()).length,0)
})

test('airless even with a live sky clock, high winds or a previous storm',()=>{
  const sample=climate(new T.Scene())
  sample(2841,0,15,.05,1,41)
  for(const t of [0,320,4200]){
    const air=sample(MOON_SEED,7,12,.05,2,t,500,1200,R)
    assert.deepEqual([air.rain,air.fog,air.dust,air.snow,air.cloud,air.cover,air.wind],[0,0,0,0,0,0,0])
    assert.deepEqual(fronts(MOON_SEED,R,0,0,t,1).near,[])
    assert.deepEqual(drift(MOON_SEED,R,0,0,t,1,100,100),{x:0,z:0})
  }
  assert.equal(sample(2841,0,15,.05,1,41).wind,1)
})

test('fallback globe matches the reticle through coast, braking, lunar hover and departure',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera()
  const view=lunarView(scene,camera)
  const [moon,home,wake]=scene.children
  const route={leg:'cross',meters:CROSSING,to:7},at={x:0,y:BELT+CROSSING,z:0}
  const frame={planet:0,at,dt:.05,reduced:false,route,boost:1}
  camera.position.copy(at)
  view.draw(frame)
  const aim=lunarAim(0,at,0,0,route)
  const before=moon.position.clone().sub(camera.position)
  assert(moon.visible&&wake.visible&&!home.visible)
  assert(before.normalize().distanceTo(aim.direction)<1e-6)
  assert(Math.abs(moon.position.distanceTo(camera.position)-R-APPROACH)<1e-6)
  assert(new Set(moon.material.map.image.data).size>100)
  const full=wake.geometry.drawRange.count
  view.draw({...frame,reduced:true})
  assert(wake.geometry.drawRange.count<full)
  route.paused=true
  view.draw(frame)
  assert(!wake.visible)
  frame.planet=7;at.y=APPROACH;frame.route=null
  camera.position.copy(at)
  view.draw(frame)
  assert(moon.visible&&home.visible&&!wake.visible)
  assert(Math.abs(camera.position.distanceTo(moon.position)-R-APPROACH)<1e-6)
  assert(new T.Vector3(0,0,1).applyQuaternion(moon.quaternion).y>.999)
  at.y=1564;view.draw(frame)
  assert(!moon.visible&&home.visible)
  at.x=Math.PI*R
  view.draw(frame)
  assert(!home.visible)
  view.dispose()
  assert.equal(scene.children.length,0)
})
