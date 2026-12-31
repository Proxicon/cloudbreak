// A parked ship can be completely clear, but the first turn on the way
// to a distant Titan used to swing its inside wing into the support.
import assert from 'node:assert/strict'
import {q} from './fixture.mjs'
import {routes} from './landmark-routes.mjs'

const {x,z,yaw}=routes[0].arch,s=Math.sin(yaw),c=Math.cos(yaw)
const w=q.valley,t=q.trip,o=q.ocean
const sea=t.state.sea
const at=(d,l)=>{
  const a=x+d*s+l*c,b=z+d*c-l*s
  return {x:a,y:w.heightAt(a,b),z:b,yaw}
}
const pick=at(-80,60),start=at(11.5,0)
const v=sea.craft[2]
q.fortress()
q.park()
t.ship.set(start.x,start.y,start.z)
Object.assign(t.state,{dock:-1,flight:'park',yaw,view:yaw,velocity:0,ride:''})
Object.assign(v,pick,{place:0})
assert.equal(w.prospect.blocksHull('Kestrel',start.x,start.y,start.z,yaw),false)
assert(o.action('Tab','explore',yaw))
assert(o.action('Digit3','explore',yaw))
assert.equal(sea.pilot,2)
assert(o.action('KeyC','explore',yaw))
const idle=new Set()
for(let i=0;i<360&&sea.pilot===2;i++){
  const from={x:t.ship.x,y:t.ship.y,z:t.ship.z,yaw:t.state.yaw}
  o.step(1/30,idle)
  assert.equal(w.prospect.blocksHull('Kestrel',t.ship.x,t.ship.y,t.ship.z,t.state.yaw,from),false,
    'Kestrel hit a pier during Sol pickup at frame '+i)
}
assert.equal(v.place,-1)
assert.equal(sea.pilot,-1)
assert.equal(t.state.ride,'ship')
assert.ok(Math.hypot(t.ship.x-v.x,t.ship.z-v.z)<3)
console.log('Sol pickup cleared the Home bridge and returned the pilot to the Kestrel')
