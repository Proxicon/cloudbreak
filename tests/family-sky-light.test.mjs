import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Color,DirectionalLight,PerspectiveCamera,Vector3} from 'three'
import {skyLight} from '../src/sky-light.ts'
import {deliveryCamera} from '../src/delivery-camera.ts'

test('Fleet lighting follows the sun, sky, cloud, local ground and shelter',()=>{
  const sun=new DirectionalLight(0xffedcf)
  const environment=skyLight()
  const sample=({day=1,cover=0,floor=0xd48952,vacuum=0,open=1,dt=1/60,reset=true}={})=>
    Array.from(environment.update(sun,new Color(0x639bce),new Color(0xbad6ed),new Color(floor),
      day,cover,0x79858d,vacuum,open,dt,reset))
  const high=sample()
  assert(high.every(Number.isFinite))
  assert(high[4]>high[6])
  const water=sample({floor:0x1a99cf})
  assert(water[4]<water[6])
  assert.deepEqual(water.slice(0,3),high.slice(0,3))
  const cloud=sample({cover:1})
  assert(cloud[4]<high[4]&&cloud[2]<high[2])
  assert(sample({day:0})[4]<high[4])
  sun.position.set(1,.08,0)
  assert(sample()[4]<high[4])
  const lunar=sample({vacuum:1})
  assert.equal(lunar[2],0)
  assert.equal(lunar[9],0)
  assert(lunar[4]>.01)
  sample()
  const transition=sample({open:0,reset:false})
  const dark=sample({open:0})
  assert(transition[2]>dark[2]&&transition[2]<high[2])
  assert.equal(dark[2],0)
  assert.equal(dark[7],0)
  // The visibility flag changes immediately. Reflected colours fade in.
  assert.deepEqual(sample({reset:false,dt:0}).slice(0,7),dark.slice(0,7))
})

test('Delivery camera frames the caller, the beam and the ship, then releases the view',()=>{
  for(const aspect of [16/9,.8]){
    const camera=new PerspectiveCamera(58,aspect,.1,1000)
    const lens=deliveryCamera(),pilot=new Vector3(6,2,20),caves={solid:()=>false}
    const site=new Vector3(6,2,12),hover=new Vector3(6,25,12)
    function frame(seconds,task=true){
      camera.position.set(6,3.6,20)
      camera.rotation.set(.15,-.15,0)
      const active=lens.draw(camera,pilot,caves,task?{site,hover,seconds}:undefined,seconds*1000)
      camera.updateMatrixWorld()
      return active
    }
    assert(!frame(1))
    frame(1.8)
    assert(frame(2.3))
    const half=camera.position.distanceTo(pilot)
    assert(frame(3.1))
    assert(half<camera.position.distanceTo(pilot))
    for(const p of [site,hover,pilot]){
      const {x,y,z}=p.clone().project(camera)
      assert(Math.abs(x)<1&&Math.abs(y)<1&&Math.abs(z)<1)
    }
    assert.equal(camera.rotation.z,0)
    assert(frame(6.5,false))
    assert(frame(7.1,false))
    assert(!frame(7.8,false))
    assert.equal(camera.position.y,3.6)
    assert.equal(camera.rotation.y,-.15)
  }
})
