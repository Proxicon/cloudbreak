import {q} from './fixture.mjs'
import assert from 'node:assert/strict'
const {pad,berth,FLOOR,CX,CZ}=await import('./qa-orbital.mjs')
const {valid}=await import('./qa-saves.mjs')
const t=q.trip,f=q.carrierDeck,p=t.ship,tap=k=>t.key(k)
const a=()=>t.state.sky
function step(n,...k){
 const keys=new Set(k)
 for(let i=0;i<n;i++){t.step(.04,keys,false);q.syncBay()}
}
function reload(){
 const s=structuredClone(q.snapshot());assert(valid(s),JSON.stringify(s.expedition.sky));q.restore(s);step(1)
}
q.reset(2841);t.board()
Object.assign(t.state,{flight:'hover',dock:-1,view:0,yaw:0})
// Approach through the open centre, then slide outboard to 02.
p.set(CX+49,FLOOR+29,CZ+557);step(48)
assert.equal(t.ark.door,1)
step(97,'KeyW');step(26)
step(19,'KeyD')
console.log('Cyan landing approach',p.toArray())
step(11,'KeyQ')
assert(a().shipBay&&t.state.flight==='park'&&p.equals(p.clone().fromArray(pad)))
reload()
step(30,'Space');assert(!a().shipBay&&t.state.flight==='hover')
tap('KeyL');step(150)
assert(!a().route&&!t.ark.inHall())
console.log('Manual flight in, pad, reload, assisted exit PASS')
tap('KeyM');step(18);assert.equal(a().route,'ship')
tap('KeyX');step(1);assert(!a().route&&!a().shipBay)
tap('KeyM');step(250,'Space')
assert(a().shipBay&&t.state.flight==='park')
step(1);step(26,'Space');assert.equal(t.state.flight,'hover')
tap('KeyL');step(150)
p.set(CX,FLOOR-118,CZ);step(55,'Space')
assert(p.y<FLOOR-20,'sealed keel')
p.set(CX,2150,CZ+710);step(190,'KeyW')
assert(p.z>CZ+300,'sealed upper hull')
p.set(42,1650,62);tap('KeyT');tap('Escape');assert.equal(t.planet,0)
tap('KeyT');tap('Digit2');assert(a().follow>0);reload()
tap('KeyT');tap('Digit3');assert.equal(t.planet,2);tap('KeyM');assert(a().queued)
tap('KeyX');assert(!a().queued);step(100)
assert.equal(a().follow,0);assert(!a().route)
console.log('Held key interlock, cancellation, keel, hull, save in transit and redirect PASS')
q.reset(2841);f.root.position.fromArray(berth);f.orbit(true);a().fortBay=true
t.state.dock=0;p.copy(f.pad(0).point);t.board()
step(38,'Space');assert(p.y>FLOOR+60&&t.state.dock===-1)
tap('KeyM');step(240)
assert(a().shipBay&&a().fortBay)
tap('KeyE');q.jumpTo(158,1720,-1545);tap('KeyE');tap('KeyE')
assert.equal(a().level,2);reload()
for(const i of [1,2,3,4,5,6,0]){
 tap('KeyT');tap('Digit'+(i+1));step(5);assert.equal(t.planet,i)
 assert(a().shipPlace===i&&a().fortPlace===i&&a().shipBay&&a().fortBay)
}
console.log('Independent liftoff from nested pad and separate berths PASS')
