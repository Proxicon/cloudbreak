import {advance,rangeBearing,radii,circuits,landscape} from '../src/globe.ts'
import assert from 'node:assert/strict'
for(const [id,R] of radii.entries()){
  const seconds=circuits[id]*60
  for(const heading of [0,Math.PI/2,.37]){
    let x=0,z=0,yaw=heading
    for(let n=0;n<seconds*20;n++){
      const p=advance(x,z,-Math.sin(yaw)*185/20,-Math.cos(yaw)*185/20,R)
      x=p.x;z=p.z;yaw+=p.turn
      assert.ok(Math.abs(x)<=Math.PI*R+.001&&Math.abs(z)<=Math.PI*R/2+.001)
    }
    const error=rangeBearing(x,z,0,0,R).range
    assert.ok(error<.01,'Closure error '+error)
    assert.ok(Math.cos(yaw-heading)>.99999)
    console.log(id,heading.toFixed(3),seconds,'seconds',error.toFixed(6),'m')
  }
  for(const z of [0,R*.52,-R*.86]){
    const diff=landscape(-Math.PI*R,z,2841,id)-landscape(Math.PI*R,z,2841,id)
    assert.ok(Math.abs(diff)<.001)
  }
}
