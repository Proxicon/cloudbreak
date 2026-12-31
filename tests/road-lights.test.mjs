import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {Group,Scene,Vector3} from 'three'
import {createDrive,rollingSpeed,stepDrives} from '../src/driving.ts'
import {autoLights,roadMotion,headlights,braking,reversing,roofFlood,nextBeam} from '../src/road-signals.ts'
registerHooks({
  resolve(s,ctx,next){
    if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
    return next(s,ctx)
  }
})
const {fitRoadLights,createRoadLights}=await import('../src/road-lights.ts')
const {createGroundModel,poseGround}=await import('../src/ground-models.ts')

test('daylight, night, cover and support-relative signed motion',()=>{
  assert.equal(nextBeam(0),headlights)
  assert.equal(nextBeam(headlights|braking),headlights|roofFlood)
  assert.equal(nextBeam(headlights|roofFlood|reversing),0)
  assert.equal(autoLights(12,false),false)
  assert.equal(autoLights(12,true),true)
  assert.equal(autoLights(17.75,false),true)
  assert.equal(autoLights(6.5,false),true)
  assert.equal(roadMotion(-1,0,false),0)
  assert.equal(roadMotion(-1,1,false),braking)
  assert.equal(roadMotion(5,-1,false),braking)
  assert.equal(roadMotion(0,-1,true),braking)
  assert.equal(roadMotion(-1,-1,false),reversing)
  const body=createDrive('Kudu',0,0,0,0)
  const driver={body,throttle:0,steer:0,brake:false,clear:()=>true,sample:()=>({floor:0,deck:true,vz:-2})}
  body.vz=-2
  for(let i=0;i<90;i++)stepDrives([driver],0)
  assert.ok(body.speed< -1.9)
  assert.ok(Math.abs(rollingSpeed(body))<.001)
})

for(const native of [true,false]){
  const path=native?'Gelatin':'Three'
  test(path+' directs all six chassis pairs from their lenses even with the body hidden',()=>{
    const scene=new Scene(),lights=createRoadLights(scene,native)
    const spots=scene.children.filter(o=>o.isSpotLight)
    assert.equal(spots.length,native?0:5)
    for(const kind of ['Kudu','Springbok','Pangolin','ATV','Fortress','Rail']){
      const root=new Group(),deck=new Group()
      scene.add(deck);deck.add(root)
      deck.rotation.y=.38;deck.position.set(-5,18,52)
      root.position.set(12,.13,9);root.rotation.set(-.12,1,.04,'YXZ')
      fitRoadLights(root,kind)
      root.visible=false
      const pose=bits=>{
        lights.start()
        lights.add(root,bits,true,200)
        lights.finish()
        return scene.userData.roadLights
      }
      const f=pose(headlights)
      const sign=kind==='Fortress'||kind==='Rail'?-1:1
      const direction=new Vector3(0,0,sign).transformDirection(root.matrixWorld)
      assert.ok(direction.distanceTo(new Vector3().fromArray(f,4))<1e-5)
      const point=new Vector3().fromArray(f)
      assert.ok(point.clone().sub(root.getWorldPosition(new Vector3())).dot(direction)>1)
      const off=point.clone().fromArray(f,8).multiplyScalar(f[16])
      for(const side of [-1,1]){
        const centre=point.clone().addScaledVector(off,side)
        const local=root.worldToLocal(centre.clone())
        const geom=root.getObjectByName('Headlights').geometry
        geom.computeBoundingBox()
        assert.ok(geom.boundingBox.containsPoint(local))
        if(!native)assert.ok(spots.slice(0,2).some(s=>s.intensity>0&&s.position.distanceTo(centre)<.001))
      }
      const rear=root.getObjectByName('Tail and brake')
      const tail=rear.material.color.r
      assert.ok(f[11]>0&&f[11]<.2)
      const roof=root.getObjectByName('Roof flood')
      assert.ok(roof.material.color.r<1&&f[18]===0)
      pose(headlights|roofFlood)
      assert.ok(roof.material.color.r>1&&f[3]===1&&f[18]>0)
      roof.geometry.computeBoundingBox()
      const expected=roof.geometry.boundingBox.getCenter(new Vector3()).applyMatrix4(root.matrixWorld)
      const up=new Vector3(0,1,0).transformDirection(root.matrixWorld)
      const origin=point.clone().addScaledVector(up,f[18]).addScaledVector(direction,f[19])
      assert.ok(expected.distanceTo(origin)<1e-5)
      if(!native){
        const flood=scene.getObjectByName('Road flood')
        assert.ok(flood.position.distanceTo(expected)<1e-5)
        assert.ok(flood.distance>=180&&flood.angle>spots[0].angle*3)
        assert.ok(flood.intensity>0&&spots[0].intensity>0)
        assert.ok(flood.target.position.clone().sub(flood.position).distanceTo(direction)<1e-5)
      }
      pose(braking)
      assert.ok(roof.material.color.r<1&&f[18]===0)
      if(!native)assert.equal(scene.getObjectByName('Road flood').intensity,0)
      assert.ok(rear.material.color.r>tail)
      assert.equal(f[3],0)
      assert.equal(f[11],1)
      if(!native)assert.ok(spots[2].intensity>0&&spots[2].color.b<.1)
      pose(reversing)
      assert.ok(root.getObjectByName('Reverse').material.color.b>1)
      assert.equal(f[15],1)
      if(!native)assert.ok(spots[2].color.b>.5)
      lights.start();lights.finish()
      assert.ok(f.every(v=>v===0)&&spots.every(s=>s.intensity===0))
      scene.remove(deck)
    }
  })
  test(path+' preserves local light and independent faces when the convoy exceeds the projection budget',()=>{
    const scene=new Scene(),lights=createRoadLights(scene,native,true)
    const fleet=[8,6,4,2,11].map(x=>{
      const rig=createGroundModel(scene,'Kudu',200)
      rig.root.position.x=x
      return rig
    })
    lights.start()
    for(const [i,rig] of fleet.entries())lights.add(rig.root,headlights,i===4,rig.root.position.x)
    lights.finish()
    const data=scene.userData.roadLights
    assert.equal(data[0],11)
    assert.equal(data[20],2)
    assert.equal(data[40],native?4:0)
    const on=r=>r.root.getObjectByName('Headlights').material.color.r>1
    assert.ok(fleet.every(on))
    for(const d of [75,4,260])poseGround(fleet[0],'Kudu',null,d,0)
    lights.start();lights.add(fleet[0].root,headlights,false,250);lights.finish()
    assert.ok(data.every(n=>n===0))
    assert.deepEqual(fleet.map(on),[true,false,false,false,false])
  })
}
