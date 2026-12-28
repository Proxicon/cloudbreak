import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Scene,Vector3} from 'three'
import {asteroidCamera} from '../src/asteroid-camera.js'
import {planAsteroidLanding,sampleAsteroidLanding} from '../src/asteroid-landing.js'
import {newBelt,asteroidHit,fields} from '../src/asteroids.js'
import {frameWrist,surfaceCamera,surfaceView} from '../src/surface-view.js'
import {giantGeometry,rockContact,rockSweep} from '../src/asteroid-contact.js'
import {carveShell} from '../src/asteroid-cuts.js'
import {dive,soloLamps} from '../src/dive.js'
import {releaseBoot} from '../src/asteroid-boots.js'

test('camera tracks the Kestrel round the rim, pans to touchdown and returns to the pilot',()=>{
  const camera=new PerspectiveCamera(56,1.75,.16,4e5),belt=newBelt()
  const approach=planAsteroidLanding(0,{x:550,y:25852,z:-3450,yaw:0},belt)
  const shot=asteroidCamera()
  let prior
  for(let tick=0;tick<=Math.ceil(approach.seconds*30);tick++){
    const t=tick/30,at=new Vector3().copy(sampleAsteroidLanding(approach,t))
    const focus=at.clone();focus.y+=4
    camera.position.copy(focus)
    camera.rotation.set(0,0,0)
    const q=shot.draw(camera,0,belt,'K',at,approach,t,t*1000,false)
    if(t<.8)continue
    assert.equal(q.weight,1)
    assert.ok(camera.position.distanceTo(at)>50)
    assert.ok(!asteroidHit(0,focus,camera.position,.4,belt))
    assert.ok(camera.getWorldDirection(new Vector3()).dot(focus.sub(camera.position).normalize())>.9999)
    if(prior)assert.ok(camera.position.distanceTo(prior)<5)
    prior=camera.position.clone()
  }
  const now=approach.seconds*1000
  assert.equal(shot.draw(camera,0,belt,'K',approach.to,null,0,now+45,false).weight,1)
  assert.equal(shot.draw(camera,0,belt,'K',approach.to,null,0,now+1400,false),undefined)
  assert.equal(shot.draw(camera,0,belt,'K',approach.from,approach,0,now,true),undefined)
})

test('boots settle once and camera stays outside even under the asteroid',()=>{
  const body=fields(0)[0].rocks[0],belt=newBelt(),stance=surfaceView()
  const feet=rockContact(body,{...body,y:body.y-body.r})
  const n={id:body.id,...feet.normal}
  const camera=new PerspectiveCamera()
  for(let i=0;i<50;i++){
    const pose=stance(n,i*20,.02,false)
    assert.equal(pose.touch,i===0)
    surfaceCamera(camera,pose,feet,0,belt,0,0,true)
    assert.ok(new Vector3().subVectors(camera.position,feet).dot(n)>.25)
    if(i===49)assert.ok(new Vector3(0,1,0).applyQuaternion(camera.quaternion).dot(n)>.999)
  }
  assert.equal(stance(null,1050,.02,false),undefined)
})

test('a wall landing next to a tunnel roof keeps the turning camera and released jet below the roof',()=>{
  const b=fields(0)[0].rocks[0],belt=newBelt()
  belt.sites[b.id]={cuts:[[-21,16,0]]}
  const p={x:b.x-82,y:b.y+67.65,z:b.z+2}
  const wall=rockSweep(b,p,{...p,x:p.x+4},belt)
  const n={id:b.id,...wall.normal},camera=new PerspectiveCamera(),view=surfaceView()
  assert.ok(n.x<-.99)
  for(let i=0;i<12;i++){
    const pose=view(n,i*20,.02,false)
    surfaceCamera(camera,pose,wall,0,belt,0,0,true)
    assert.ok(camera.position.y<b.y+68,'eye behind the ceiling')
  }
  const jet=releaseBoot(wall,n,0,belt)
  assert.ok(jet.jet&&!jet.bootSurface&&jet.y+1.75<b.y+68&&jet.y>b.y+64)
  const floor={x:wall.x-.05,y:b.y+64,z:p.z}
  const upright=view({id:b.id,x:0,y:1,z:0},400,.05,true)
  surfaceCamera(camera,upright,floor,0,belt,-Math.PI/2,0,true)
  assert.ok(camera.position.x<wall.x-.25,'near plane must not cut through the wall')
})

test('the call camera looks over the shoulder at the wrist on a shelf and in free space',()=>{
  const camera=new PerspectiveCamera(56,1.75,.16,4e5),belt=newBelt()
  for(const y of [26287.75,27600]){
    const feet=new Vector3(550,y,-3450)
    camera.position.copy(feet).add(new Vector3(0,1.6,6))
    frameWrist(camera,feet,undefined,0,1,0,belt)
    const centre=feet.clone().add(new Vector3(-.1,1.46,-.39)).project(camera)
    assert.ok(Math.hypot(centre.x,centre.y)<.001&&centre.z<1)
    assert.ok(camera.position.x<feet.x-1.4&&camera.position.y>feet.y+2)
  }
})

for(const native of [true,false])test((native?'Gelatin':'Three')+' uses collimated ship lamps and restores the normal torch profile',()=>{
  const scene=new Scene(),world={sky:{children:[]}},renderer={engine:native}
  const pair=dive(scene,world,renderer),camera=new PerspectiveCamera()
  const p=new Vector3(550,25852,-3450),dir=new Vector3(0,.998,-.06).normalize()
  camera.position.copy(p)
  const {subBeam:b}=scene.userData
  pair.start(camera,{orbital:true,local:true},p,dir,0);pair.finish()
  assert.ok(b.on&&b.orbital&&b.direction.dot(dir)>.99999)
  const lamps=scene.children.filter(m=>m.isSpotLight&&m.intensity)
  assert.equal(lamps.length,native?0:2)
  for(const lamp of lamps){
    const exposure=d=>lamp.intensity*Math.max(0,1-(d/lamp.distance)**4)**2
    assert.ok(exposure(300)>exposure(500)&&exposure(500)>1&&exposure(650)===0)
    assert.ok(exposure(5)<exposure(300)*1.2)
  }
  pair.start(camera,{local:true,height:5},p,dir,0);pair.finish()
  assert.ok(!b.orbital&&lamps.every(l=>l.distance===110&&l.decay===2))
  pair.start(camera,null,p,dir,0);pair.finish()
  assert.ok(!b.on&&lamps.every(l=>!l.intensity))
  const solo=soloLamps(scene,native)
  solo.searchlight(p,dir)
  assert.ok(scene.userData.subBeam.orbital)
  solo(null,0,0)
  assert.ok(!scene.userData.subBeam.on)
})

test('the excavated mesh has a real opening and an inward-facing tunnel floor',()=>{
  const b=fields(0)[0].rocks[0],state=newBelt()
  const top=b.y+.45*b.r
  const a=new Vector3(b.x-6,top+2,b.z+2),c=a.clone();c.y-=20
  const before=rockSweep(b,a,c,state)
  state.sites[b.id]={cuts:[[-2,21,0],[-2,20,0],[-2,19,0]]}
  const floor=rockSweep(b,a,c,state)
  assert.ok(before.y-floor.y>11)
  assert.ok(floor.normal.y>.999)
  const wall=rockSweep(b,{...a,y:top-5},{...a,x:a.x+5,y:top-5},state)
  assert.ok(wall.normal.x<-.999&&Math.abs(wall.x-(b.x-4))<.001)
})

test('incremental cuts preserve the same visible shell as a fresh draw, including after regrowth',()=>{
  const b=fields(0)[0].rocks[0],base=giantGeometry(b.seed).attributes.position
  const cuts=Array.from({length:6},(_,i)=>[-21,21-i,0])
  carveShell(b,base,cuts.slice(0,3))
  const shaft=carveShell(b,base,cuts)
  const edge={x:b.x-80,y:b.y+65,z:b.z+2}
  const floor=rockSweep(b,edge,{...edge,y:b.y+63},{sites:{[b.id]:{cuts}}})
  assert.ok(floor?.normal.y>.99&&Math.abs(floor.y-26264)<.001)
  const wider=[...cuts,[-20,16,0],[-20,16,1]]
  const expanded=carveShell(b,base,wider)
  assert.deepEqual(expanded,carveShell(b,giantGeometry(b.seed).attributes.position,wider))
  assert.notEqual(shaft.exterior,shaft.positions.length/3)
  assert.deepEqual(carveShell(b,base,cuts),shaft)
  assert.deepEqual(carveShell(b,base,[]).positions,base.array)
})
