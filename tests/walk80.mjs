import {q} from './fixture.mjs'
import assert from 'node:assert/strict'
const {berth,FLOOR,liftX,liftZ}=await import('./qa-orbital.mjs')
const t=q.trip,f=q.carrierDeck,nav=q.navigation,p=nav.player
q.reset(2841)
const tap=k=>t.key(k)
function walk(x,z,y){
 for(let i=0;i<930;i++){
  if(Math.hypot(p.x-x,p.z-z)<.32)break
  nav.walk(.036,Math.atan2(p.x-x,p.z-z),1,0,true)
  assert(p.y>=FLOOR-.01,'fell out of hangar')
 }
 console.log('Walk',x,z,p.toArray())
 assert(Math.hypot(p.x-x,p.z-z)<.45,'blocked to '+[x,z])
 if(y!=null)assert(Math.abs(p.y-y)<.55,'vertical offset')
}
f.root.position.fromArray(berth);f.orbit(true)
t.state.sky.fortBay=true;t.state.dock=0;t.ship.copy(f.pad(0).point)
if(!f.ramp())assert(f.toggleRamp())
for(let i=0;i<66;i++)f.step(.04,0,0,true,0)
q.jumpTo(liftX,FLOOR,liftZ)
for(let pass=0;pass<2;pass++){
 tap('KeyE');assert.equal(t.state.sky.level,1)
 walk(158,-1370,FLOOR+68);walk(liftX,liftZ,FLOOR+68)
 tap('KeyE');assert.equal(t.state.sky.level,2)
 walk(147,-1360,FLOOR+96);walk(liftX,liftZ,FLOOR+96)
 tap('KeyG')
 walk(158,-1505,FLOOR);walk(21,-1505,FLOOR);walk(21,-1588,FLOOR+16)
 walk(55.5,-1588,FLOOR+16);walk(55.5,-1635,FLOOR+16)
 const at=t.ark.station();walk(at.x,at.z,FLOOR+16)
 tap('KeyE');assert(t.state.sky.piloting);tap('KeyE')
 walk(55.5,-1635);walk(55.5,-1588);walk(21,-1588);walk(21,-1505,FLOOR)
 walk(158,-1505);walk(liftX,liftZ,FLOOR)
 if(!pass){tap('KeyE');tap('KeyE');tap('KeyT');tap('Digit7');tap('KeyG');nav.setAway(true)}
}
console.log('Continuous round trip on foot from lift to galleries, through hangar, ramp, deck and flight room PASS')
