import {q} from './fixture.mjs'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {radii} from '../src/globe.ts'

const t=q.trip,dt=.04,yaw=.74
const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+' != '+b)
q.reset(2841)
t.board()
for(const y of [920,30000])for(const cockpit of [false,true])for(const pitch of [-1.2,.62]){
  const ray=new Vector3(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
  const right=new Vector3(Math.cos(yaw),0,-Math.sin(yaw))
  function fly(key,cut=false){
    const keys=new Set([key])
    t.ship.set(5100,y,0)
    Object.assign(t.state,{pitch,view:yaw,yaw,dock:-1,flight:'hover',velocity:0})
    t.state.sea.cockpit=cockpit
    const at=t.ship.clone()
    t.step(dt,keys,false,cut)
    t.view(true,dt)
    q.ocean.render(dt,true,false,false)
    const delta=t.ship.clone().sub(at)
    // Surface chart positions use arc metres at sea level, space is Cartesian.
    if(y<22000)delta.multiply(new Vector3(1+y/radii[0],1,1+y/radii[0]))
    close(t.hull.parent.rotation.x,cut?0:pitch)
    close(t.model.rotation.y,yaw)
    close(q.camera.getWorldDirection(new Vector3()).dot(ray),1)
    close(new Vector3(1,0,0).applyQuaternion(q.camera.quaternion).y,0)
    if(!cockpit)assert.ok(q.camera.position.clone().sub(t.ship).dot(ray)<-40)
    return delta.normalize()
  }
  close(fly('KeyW').dot(ray),1)
  close(fly('KeyS').dot(ray),-1)
  close(fly('KeyA').dot(right),-1)
  close(fly('KeyD').dot(right),1)
  close(fly('KeyW',true).y,0)
  close(fly('KeyS',true).y,0)
  close(fly('Space',true).y,1)
  close(fly('KeyQ',true).y,-1)
  close(fly('KeyW').dot(ray),1)
}
console.log('Solo hover follows aim in both views. Strafing and extraction stay level.')
