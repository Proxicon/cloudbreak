import assert from 'node:assert/strict'
import {test} from 'node:test'
import {arrivalAltitude,brakingHeight,descentHeight,descentDuration} from '../src/orbit-approach.ts'
import {arrivalPitch} from '../src/orbit-approach.ts'

test('free arrivals retain fast traversal above a smooth final approach',()=>{
  assert.ok(arrivalAltitude>18000&&arrivalAltitude<22000)
  assert.ok(arrivalPitch(53000,arrivalAltitude)<-.7&&arrivalPitch(53000,0)>-.12)
  assert.ok(descentDuration(arrivalAltitude)<15)
  assert.ok(Math.abs(descentHeight(arrivalAltitude,1)-(arrivalAltitude-3600))<1e-8)
  const speed=h=>(h-descentHeight(h,.00001))/.00001
  assert.ok(Math.abs(speed(brakingHeight+.01)-speed(brakingHeight-.01))<.1)
  assert.ok(speed(100)<115&&speed(10)<20&&speed(1)<5)
  assert.ok(speed(.01)>1&&speed(.01)<1.4)
})

test('variable frames, long frames and resumed 20 Hz landings agree down to touchdown',()=>{
  for(const initial of [0,.02,2,93,1500,18600,44750]){
    const duration=descentDuration(initial)
    let y=initial,time=0,step=0
    while(time<duration){
      const dt=[1/60,1/20,.168,1/90][step++%4]
      y=descentHeight(y,dt)
      time+=dt
      assert.ok(Math.abs(y-descentHeight(initial,time))<1e-7)
    }
    assert.equal(y,0)
    assert.equal(descentHeight(initial,duration),0)
    assert.equal(descentHeight(initial,60),0)
  }
})
