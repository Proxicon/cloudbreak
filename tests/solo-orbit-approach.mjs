import assert from 'node:assert/strict'
import {q} from './fixture.mjs'
import {fields,slot} from '../src/asteroids.js'
import {arrivalAltitude} from '../src/orbit-approach.ts'

const {radii}=await import('./qa-globe.mjs')
const {CX,CZ}=await import('./qa-orbital.mjs')
const t=q.trip,keys=new Set()
function tick(dt=.04){t.step(dt,keys);q.syncBay()}
function reload(){
  const save=structuredClone(q.snapshot())
  assert.equal(q.checkpointIssue(save),'')
  q.restore(save)
}
q.reset(2841)
t.board()
for(const id of [1,2,3,4,5,6,0]){
  Object.assign(t.state,{flight:'hover',dock:-1,velocity:0,pitch:1.1})
  t.state.sea.afloat=false
  t.ship.y=1600
  t.key('KeyT')
  assert.equal(t.menu,'space')
  // Fix only the destination seed, leaving all unrelated draws untouched.
  const random=Math.random
  Math.random=()=>{Math.random=random;return .3941318}
  try{t.key('Digit'+(id+1))}finally{Math.random=random}
  assert.equal(t.planet,id)
  assert.equal(t.state.flight,'hover')
  assert.equal(t.ship.y,18600)
  assert.equal(t.state.sky.afterburner,0)
  assert.equal(t.descending,false)
  assert.ok(q.navigation.player.equals(t.ship))
  t.view(true,.04)
  const forward=q.camera.getWorldDirection(t.ship.clone())
  const horizon=Math.acos(radii[id]/(radii[id]+q.camera.position.y))
  const halfFov=q.camera.fov*Math.PI/360
  const horizonOffset=-Math.asin(forward.y)-horizon
  assert.ok(horizonOffset>.05&&horizonOffset<halfFov*.75,'horizon offset '+horizonOffset)
  t.hud(document.createElement('canvas').getContext('2d'),()=>{})
  t.ark.hud(t.descending)
  if(id){
    assert.ok(document.getElementById('guide-pin').hidden)
    assert.match(document.getElementById('key-guide').textContent,/Summon/)
  }
  reload()
  assert.equal(t.ship.y,arrivalAltitude)
  if(id===1){
    t.key('KeyV');tick()
    assert.ok(t.descending&&t.ship.y<arrivalAltitude)
    t.key('KeyV')
    const at=t.ship.y
    tick()
    assert.ok(!t.descending&&t.state.flight==='hover'&&t.ship.y===at)
    t.key('KeyV');t.key('KeyF')
    assert.ok(!t.descending&&t.state.flight==='cruise')
    t.key('KeyF')
  }
  t.key('KeyV')
  assert.ok(t.descending,'no approach on planet '+id)
  let time=0,touchdown=0,flare=false
  while(t.descending&&time<16){
    const dt=id%2?.04:1/60
    const height=t.ship.y
    tick(dt)
    touchdown=(height-t.ship.y)/dt
    assert.ok(touchdown>=0&&touchdown<3601)
    if(!flare&&t.ship.y<1000){
      t.hud(document.createElement('canvas').getContext('2d'),()=>{})
      const title=document.getElementById('mode-title').textContent
      assert.ok(title.includes('V Cancel')&&title.length<45,'approach HUD '+title)
      flare=true
    }
    time+=dt
  }
  assert.equal(t.state.flight,'park','failed touchdown on planet '+id)
  assert.ok(flare)
  assert.ok(touchdown<=1.5,'hard landing at '+touchdown+' m/s')
  assert.ok(time>11&&time<14)
  assert.ok(q.navigation.player.equals(t.ship))
  assert.equal(q.checkpointIssue(q.snapshot()),'')
  console.log('Planet',id,t.state.sea.afloat?'water':'ground',time.toFixed(2)+' s',touchdown.toFixed(2)+' m/s')
}

// V must not tunnel through the station or a giant asteroid.
Object.assign(t.state,{flight:'hover',dock:-1})
t.ship.set(CX,arrivalAltitude,CZ)
t.key('KeyV')
assert.equal(t.descending,false)
const b=fields(0)[0].rocks[0],top=b.y+b.r*slot.top
t.ship.set(b.x-34,top+250,b.z)
t.key('KeyV')
for(let i=0;i<80&&t.descending;i++)tick()
assert.ok(!t.descending&&t.ship.y>=top&&t.state.flight==='hover')
console.log('Soft landing, cancellation, orbital horizon, reload and obstructed approaches passed')
