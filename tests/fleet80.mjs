import './fixture.mjs'
import assert from 'node:assert/strict'
const {valid}=await import('./qa-saves.mjs')
const {pad,berth,CX,CZ,FLOOR,liftX,liftZ}=await import('./qa-orbital.mjs')
const {hullContact}=await import('./qa-launch.mjs')
cloudbreakQA.fortress();cloudbreakQA.park()
const q=cloudbreakQA,t=q.trip,o=q.ocean,f=q.carrierDeck,b=f.root.position
const sky=()=>t.state.sky,go=v=>q.jumpTo(...v.toArray())
const tap=k=>t.key(k),boat=k=>o.action(k,'explore',0)
const step=(n,...codes)=>{
 const keys=new Set(codes)
 for(let i=0;i<n;i++){
  if(t.ark.here())f.step(.045,0,0,true,0,[],sky().flying,t.away)
  t.step(.045,keys,o.holding);q.syncBay();o.step(.045,keys)
 }
}
function reload(label){
 const before=structuredClone(q.snapshot())
 assert(valid(before),label+' • invalid checkpoint '+JSON.stringify(before.expedition.sky))
 q.restore(before);step(1)
 assert.deepEqual(t.state.sea.craft.map(v=>v.place),before.expedition.sea.craft.map(v=>v.place))
 assert.deepEqual(t.state.carrier,before.expedition.carrier)
 console.log(label,t.planet,t.state.sky.route,t.state.sky.level,t.state.sky.shipPlace,t.state.sky.fortPlace,b.toArray())
}
function flight(){
 go(t.ark.station());tap('KeyE');assert(sky().piloting)
 tap('Space');step(14);assert(sky().ignition);reload('ignition')
 step(185);assert(sky().flying&&!sky().route);step(4)
}
function bridge(){
 q.jumpTo(liftX,FLOOR,liftZ);tap('KeyE');assert.equal(sky().level,1)
 reload('Observation');tap('KeyE');assert.equal(sky().level,2)
}
function warp(n){
 if(sky().follow)step(Math.ceil(sky().follow/.045)+2)
 tap('KeyT');assert.equal(t.menu,'space');tap('Digit'+(n+1));step(4);assert.equal(t.planet,n)
}
function load(carry){
 q.reset(2841)
 Object.assign(t.state.carrier,{slot:1,stowed:true})
 if(carry){t.state.dock=0;t.ship.copy(f.pad(0).point)}
 step(3);reload('loaded')
}
load(true);flight()
step(232,'Space','ShiftLeft')
assert(b.y>1500);b.set(CX,FLOOR+35,CZ+722);step(2);tap('KeyL');assert.equal(sky().route,'fort')
step(100);reload('approach');step(425)
assert(sky().fortBay);assert.equal(t.state.dock,0);assert(t.ship.distanceTo(f.pad(0).point)<.01)
tap('KeyE');assert(!sky().piloting)
bridge();warp(6);reload('bridge warp')
assert(sky().fortPlace===6&&sky().shipPlace===6)
tap('KeyG');flight();tap('KeyL');step(159)
assert(!sky().route)
b.set(42,420,1520);q.valley.prepare(b.x,b.z);step(3);tap('KeyL')
assert.equal(sky().route,'landing')
step(17);reload('descent');step(246)
assert(sky().floating&&!sky().flying,'Splashdown '+JSON.stringify(sky()))
tap('KeyE');assert(f.aboard(b.clone().fromArray(q.state().at)))
reload('sea landing');boat('KeyH');assert(o.transfer);step(42);assert.equal(t.state.sea.pilot,0)
boat('KeyH');assert(o.transfer);step(7);boat('KeyX')
assert(!o.transfer&&t.state.sea.craft[0].place===6)
boat('KeyH');step(42);assert.equal(t.state.sea.craft[0].place,-2)
assert.equal(t.state.sea.pilot,-1)
reload('Anchor recovery')
flight()
b.set(CX,FLOOR+35,CZ+643);step(50)
for(let i=0;i<380&&b.z>berth[2]+9;i++)step(1,'KeyW');step(28)
console.log('Manual alignment',b.toArray())
assert(Math.abs(b.z-berth[2])<24)
step(45,'KeyQ');assert(sky().fortBay)
tap('KeyE');bridge()
for(const n of [1,2,3,4,5,6,0]){
 warp(n);reload('arrive '+n);assert.equal(sky().level,2)
 assert(t.state.dock===0&&t.state.carrier.stowed&&sky().shipPlace===n)
 assert(t.state.sea.craft[0].place===-2&&t.state.sea.craft[3].place===-2)
}
tap('KeyG');flight();tap('KeyL');step(180)
b.set(165,93,10);q.valley.prepare(b.x,b.z);step(90,'KeyQ')
assert(!sky().flying&&!sky().floating)
tap('KeyE');reload('manual land')
load(false);flight();b.set(CX,FLOOR+35,CZ+722);tap('KeyL');step(300);assert(sky().fortBay)
tap('KeyE');bridge();warp(6);tap('KeyG');flight();tap('KeyL');step(180)
b.set(42,100,1520);q.valley.prepare(b.x,b.z);step(2);tap('KeyL');step(240)
assert(sky().floating);tap('KeyE');reload('separate planets')
const previous=t.ship.clone();tap('KeyY');assert.equal(q.state().at[1],FLOOR)
assert(previous.equals(t.ship)&&!t.ark.local())
reload('rescue');go(t.ark.station());tap('KeyC');step(4);reload('sending');tap('KeyX')
assert(previous.equals(t.ship)&&!t.ark.local()&&t.state.carrier.stowed)
tap('KeyC');tap('KeyC');step(178)
assert(t.state.dock>=0&&t.state.flight==='park'&&sky().shipPlace===6)
assert(t.state.carrier.stowed);reload('remote ship and ATV')
const bad=structuredClone(q.snapshot());bad.expedition.sky.shipBay=true
assert(!valid(bad))
assert(hullContact(b.clone().set(CX,FLOOR+120,CZ),false,1))
assert(hullContact(b.clone().set(CX,FLOOR+40,CZ+448),true,0))
assert(!hullContact(b.clone().set(CX,FLOOR+40,CZ+448),true,1))
console.log('Loaded flight, both dock modes, portal fleet, all planets, land, water, H, Y and C PASS')
