import assert from 'node:assert/strict'
import {q} from './fixture.mjs'
import {fields,slot} from '../src/asteroids.js'
import {hullBlocked,landingDeck} from '../src/orbital-flight.js'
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
assert.equal(t.asteroidRoute.id,b.id)
for(let i=0;i<160&&t.descending;i++)tick()
assert.ok(!t.descending&&t.ship.y===top&&t.state.flight==='park')
assert.equal(t.ship.x,b.x-34)
assert.equal(t.ship.z,b.z)

function hoverAt(x,y,z){
  Object.assign(t.state,{flight:'hover',dock:-1,yaw:0,view:0,velocity:0})
  t.ship.set(x,y,z)
  q.navigation.player.copy(t.ship)
}
// Release to hover, change a berth mid-approach and reload without
// resurrecting a partial route or selecting a planetary landing instead.
hoverAt(550,25852,-3450)
t.ark.hud(t.descending)
assert.match(document.getElementById('key-guide').textContent,/V \/ L Land on asteroid/)
t.key('KeyV');tick()
assert.ok(t.asteroidRoute&&t.asteroidElapsed>0)
t.key('KeyV')
assert.ok(!t.asteroidRoute&&!t.descending&&t.state.flight==='hover')
const busy=t.ark.busy
t.key('KeyV');tick()
const before=t.ship.clone()
t.ark.busy=()=>true
tick()
t.ark.busy=busy
assert.ok(!t.descending&&t.ship.equals(before)&&t.state.flight==='hover')
t.key('KeyV');tick()
assert.ok(t.descending)
reload()
assert.ok(!t.descending&&!t.asteroidRoute&&t.state.flight==='hover')

for(const [x,y,z,dt] of [[550,25852,-3450,.04],[900,26200,-3450,1/60]]){
  hoverAt(x,y,z)
  t.key('KeyV')
  assert.equal(t.asteroidRoute.id,b.id)
  let seconds=0,speed=0
  while(t.descending&&seconds<24){
    const prev=t.ship.clone()
    tick(dt)
    speed=t.ship.distanceTo(prev)/dt
    assert.ok(speed<=105.001,'speed spike at '+seconds)
    assert.ok(t.ship.y>=y-.01,'dived toward the planet')
    assert.ok(!hullBlocked(0,prev,t.ship,0,0,t.state.sky.asteroids),'crossed the hull')
    assert.ok(q.navigation.player.equals(t.ship))
    seconds+=dt
  }
  assert.ok(!t.descending&&t.state.flight==='park'&&speed<1)
  assert.equal(landingDeck(0,t.ship,t.state.sky.asteroids),top)
  assert.equal(t.ship.y,top)
  t.key('KeyE')
  assert.equal(t.state.ride,'')
  assert.equal(q.navigation.player.y,top)
  t.key('KeyE')
  assert.equal(t.state.ride,'ship')
  console.log('Shelf approach from',x,y,z,'in',seconds.toFixed(2),'s')
}
hoverAt(550,26200,-4850)
t.key('KeyV');tick()
assert.ok(!t.descending&&t.ship.y===26200,'nearby field without a shelf must hold altitude')
hoverAt(550,30000,-3450)
t.key('KeyL')
assert.ok(!t.descending,'L cannot start a planetary approach from orbit')
console.log('Soft landing, cancellation, orbital horizon, reload and obstructed approaches passed')
