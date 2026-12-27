// Stage ownership and motion separately from browser input and persistence.
import './replay.mjs'
import * as T from 'three'
import assert from 'node:assert/strict'
const {firstContact,plasma}=await import('./qa-plasma.mjs')
const {valid}=await import('./qa-saves.mjs')
const {manifest,overlaps}=await import('./qa-transport.mjs')
const q=globalThis.cloudbreakQA,t=q.trip,o=q.ocean,f=q.fortressObj
const V=T.Vector3,act=key=>o.action(key,'explore',0),idle=new Set()
const sea=()=>t.state.sea,count=()=>manifest(t.state)
const menu=command=>{act('KeyH');assert(o.open);act(command)}
function advance(phase='',keys=idle){
 const stages=new Set()
 for(let i=0;i<1300&&phase!==o.phase;i++){
  if(!o.phase)break
  if(!stages.has(o.phase))assert(valid(q.snapshot()),'save during '+o.phase)
  stages.add(o.phase)
  o.step(.04,keys)
 }
 assert.equal(o.phase,phase,JSON.stringify({stages:[...stages],at:q.state().at,ship:t.ship.toArray()}))
 return [...stages]
}
function restore(){
 const snap=structuredClone(q.snapshot())
 assert(valid(snap));const old=count()
 q.restore(snap)
 assert.equal(o.phase,'');assert.deepEqual(count(),old)
 assert.equal(sea().pilot,snap.expedition.sea.pilot)
}
function ship(){
 q.reset(2841);t.board()
 Object.assign(t.state,{flight:'hover',dock:-1})
 t.ship.copy(f.toWorld(-39,f.deck+42,-18))
}
ship()
menu('load3');assert.equal(o.phase,'approach');restore()
assert.equal(sea().craft[3].place,-2)
menu('load3');advance('lifting')
for(let n=0;n<12;n++){f.root.position.x+=.8;o.step(.04,idle)}
assert.equal(o.phase,'lifting')
act('KeyX');assert.equal(sea().craft[3].place,-2);assert.deepEqual(count(),[])
menu('load3');advance('lifting')
for(let n=0;n<12;n++){f.root.position.z-=.8;o.step(.04,idle)}
advance();assert.deepEqual(count(),[3])
menu('load0');advance();assert.deepEqual(count(),[0,3])
restore();assert.deepEqual(count(),[0,3])
console.log('Nova first, deck displacement 9.6 m during lift, cancel, reload, then Anchor PASS')
ship()
for(const i of [0,1,3])sea().craft[i].place=-1
t.state.reserve.machines[0].place=-1
act('Tab');act('Digit3');assert.equal(sea().pilot,2)
act('KeyC');assert(o.open);act('stay')
assert.equal(sea().pilot,2);assert.equal(o.phase,'');assert.deepEqual(count(),[0,1,3])
act('KeyC');act('park');advance('lifting');act('KeyX')
assert.equal(sea().pilot,2);assert.deepEqual(count(),[0,1,3])
act('KeyC');act('park');advance()
assert.equal(t.state.ride,'ship');assert.equal(sea().craft[2].place,0)
restore();assert.deepEqual(count(),[0,1,3])
console.log('Full offer, decline, cancel passenger lift, park Sol, reload Heavy 4/4 PASS')
const travel=i=>{t.state.flight='hover';t.ship.y=1650;t.key('KeyT');t.key('Digit'+(i+1));assert.equal(t.planet,i)}
ship();travel(6)
const seed=t.state.visit.seed
const v1=sea().craft[1]
Object.assign(v1,{place:6,x:83,z:472,y:q.sample(83,472)+4})
t.ship.set(83,39,472);o.life.update(.01,true)
menu('load1');assert.equal(o.phase,'');assert.equal(v1.place,6)
act('Tab');act('Digit2');act('KeyC');assert(!o.phase);assert.equal(sea().pilot,1)
act('KeyY')
Object.assign(v1,{x:42,z:325,y:-4});t.ship.set(42,41,325)
sea().hydro.lock.pilot=1
menu('load1');assert(!o.phase);assert.equal(v1.place,6)
sea().hydro.lock.pilot=-1
const places=sea().craft.map(v=>v.place)
for(const i of [0,2,3])sea().craft[i].place=-1
t.state.reserve.machines[0].place=-1
menu('load1');assert(!o.phase);assert.equal(v1.place,6)
t.state.reserve.machines[0].place=-2
sea().craft.forEach((v,i)=>v.place=places[i])
console.log('Parked and piloted under the arch, active lock, full hold all reject pickup PASS')
let depth=0
for(let z=1710;z>=1200;z-=5){
 const y=q.sample(-42,z)
 if(y>=-124)continue
 depth=-y
 Object.assign(sea().craft[1],{place:6,x:-42,y:y+6,z})
 t.ship.set(-42,43,z);break
}
assert(depth>124)
restore()
const deep=sea().craft[1].y
assert(deep< -115)
menu('load1');advance('surface')
for(let n=0;n<12;n++)o.step(.04,idle)
assert(sea().craft[1].y>deep);assert.deepEqual(count(),[]);act('KeyX')
restore()
menu('load1');advance('lifting')
assert(Math.abs(sea().craft[1].y-.6)<.04);assert.deepEqual(count(),[])
restore();assert.equal(sea().craft[1].place,6)
menu('load1');advance();assert.deepEqual(count(),[1])
t.ship.set(42,45,315)
menu('board1');assert.equal(o.phase,'deploying');assert.equal(sea().pilot,-1)
restore();assert.deepEqual(count(),[1])
menu('board1');advance();assert.equal(sea().pilot,1)
for(let i=0;i<20;i++)o.step(.04,new Set(['KeyQ']))
assert(sea().craft[1].y<0)
act('KeyC');const stages=advance();assert(stages.includes('surface')&&stages.includes('lifting'));assert.deepEqual(count(),[1])
menu('drop1');advance();assert.equal(t.state.ride,'ship')
q.damage(42,280,8,4);const ground=q.sample(42,280)
travel(0);restore();travel(6)
assert.equal(t.state.visit.seed,seed);assert.equal(sea().craft[1].place,6);assert.equal(q.sample(42,280),ground)
console.log('Deep Bubble',deep,'m, cancelled ascent, interrupted beam and deployment, occupied return',stages,'and retention with only Bubble PASS')
ship();travel(6)
t.ship.set(42,.6,275);t.state.flight='park';sea().afloat=true;sea().craft[0].place=-1
menu('board0');assert.equal(o.phase,'rise');o.step(.04,idle);assert(t.ship.y>.6&&t.ship.y<2)
advance('deploying');act('KeyX');assert.deepEqual(count(),[0]);assert.equal(t.state.ride,'ship')
menu('board0');advance();assert.equal(sea().pilot,0)
t.ship.z-=850;act('KeyC');o.step(.04,idle);assert.equal(o.phase,'approach');act('KeyX')
assert.equal(sea().pilot,0);assert.deepEqual(count(),[])
t.ship.set(42,29.6,275);act('KeyC');advance('lifting');act('KeyX')
assert.equal(sea().pilot,0);assert.deepEqual(count(),[])
act('KeyC');advance();assert.deepEqual(count(),[0])
console.log('Floating departure, aborted deployment, distant and overhead Anchor calls, cancel in approach and beam PASS')
ship()
const a=new V(0,0,0),b=new V(0,0,13)
assert(overlaps(0,a,0,1,b,0));assert(!overlaps(0,a,0,1,b.set(13,0,0),0))
for(const i of [2,3]){
 ship();sea().craft[i].place=-1
 let site
 for(let x=330;x<640&&!site;x+=15)for(let z=410;z<880;z+=15){
  const v=new V(x,40,z)
  if(o.validDrop(i,v)){site=v;break}
 }
 assert(site);t.ship.copy(site);t.ship.y+=42
 menu('board'+i);assert.equal(o.phase,'deploying')
 const other=sea().craft[i===2?3:2],old={...other}
 Object.assign(other,{place:0,x:site.x,y:site.y,z:site.z});o.step(.04,idle)
 assert(!o.phase);assert.deepEqual(count(),[i]);assert.equal(t.state.ride,'ship')
 Object.assign(other,old);menu('board'+i);advance();assert.equal(sea().pilot,i)
 act('KeyK');restore();assert(sea().views&(1<<i));act('KeyP');advance();assert.equal(sea().pilot,-1);assert.equal(sea().craft[i].place,0)
}
console.log('Overlap beyond 11 m, blocked at handover, both Titan deployments, view memory and P PASS')
const impacts=[]
const world={seed:()=>1,heightAt:()=>-8,water:()=>.6,motion:{hit:(...args)=>impacts.push(args)}}
const A=new V(0,16,0),B=new V(200,-24,0)
for(const level of [.6,22,9.1,-7.99]){
 const hit=firstContact({...world,water:()=>level},A,B)
 assert(hit.wet);assert.equal(hit.point.y,level);assert(Math.abs(hit.point.x-Math.max(0,(16-level)*5))<.01)
}
assert(!firstContact(world,A,new V(222,16,0)))
assert(!firstContact({...world,heightAt:x=>x<50?8:-9},A,B).wet)
let edits=0,burns=0
const fx=plasma(new T.Scene(),world,new T.PerspectiveCamera(),()=>{},()=>edits++)
const v={family:'wingorb',origins:[A,A.clone().setX(-3)],target:B,speed:930,size:1,radius:1,depth:1}
fx.send(v,.82);fx.step(.04,false,false)
assert.equal(fx.report().flight.length,2);assert.equal(edits,0)
for(let n=0;n<60;n++)fx.step(.04,true,true)
assert.equal(fx.report().hits.filter(h=>h.wet).length,2);assert.equal(edits,0)
assert.equal(impacts.length,2)
world.water=()=>-1000
for(const extra of [{protected:()=>true},{},{spread:true},{arc:true,ignite:()=>burns++}]){
 fx.send({...v,...extra,speed:930,target:extra.arc?new V(15,-18,0):B},.82)
 for(let n=0;n<80;n++)fx.step(.04,false,false)
}
assert.equal(edits,3);assert.equal(burns,2)
fx.send({...v,target:new V(100,70,0)},.82)
for(let n=0;n<760;n++)fx.step(.04,false,false)
assert.equal(fx.report().flight.length,0);assert.equal(edits,3);assert.equal(fx.report().particles,0)
fx.send(v,.82);world.seed=()=>2;fx.step(.04,false,false)
assert.equal(fx.report().hits.length,0);assert.equal(fx.report().flight.length,0)
// A held frame must not let the server echo restart either barrel.
for(const [id,x] of [[201,-15],[202,15]]){
 const origin=new V(x,160,0),preview=-id
 fx.observe(preview,origin,new V(x,160,-36),v)
 for(let n=0;n<8;n++)fx.step(.05,false,false)
 const z=fx.report().paths.find(p=>p.id===preview).at[2]
 assert(z< -285)
 fx.observe(id,origin,new V(x,160,-180),v,undefined,preview)
 fx.step(.05,false,false)
 assert(fx.report().paths.find(p=>p.id===id).at[2]<=z)
}
assert.equal(fx.report().remote,2)
fx.clear()
console.log('First contact on a 204 m frame, dry ridge, raised flood, deep and 1 cm shallows, paired edits, protection, burn callbacks, expiry, world clear PASS')
