import {q} from './fixture.mjs'
import assert from 'node:assert/strict'
const t=q.trip,f=q.carrierDeck,p=f.root.position
q.reset(2841);t.board();t.state.flight='hover';t.ship.y=1655;t.key('KeyT');t.key('Digit7')
assert.equal(t.planet,6)
t.state.ride='';t.state.sky.fortPlace=6;t.state.sky.floating=true
f.root.position.set(42,-.75,341);f.root.rotation.y=0
Object.assign(t.state,{dock:0,flight:'park'})
q.valley.prepare(42,237)
const keys=new Set()
function drive(n,dir){
 for(let i=0;i<n;i++){
  f.step(.045,dir,0,!dir,0,[],false,true)
  t.step(.045,keys,false);q.syncBay()
  assert(t.ship.distanceTo(f.pad(0).point)<.025)
 }
 console.log(dir,p.toArray(),f.speed())
}
drive(76,1);assert(p.z<298&&p.y<1)
drive(202,1);drive(27,0);assert(p.y>3&&p.z<117)
drive(475,-1);drive(27,0);assert(p.z>256&&Math.abs(p.y+.75)<.2)
console.log('Afloat, drive up Ocean World beach, reverse back to sea with small ship secured PASS')
