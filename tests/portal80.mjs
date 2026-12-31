import {q} from './fixture.mjs'
import assert from 'node:assert/strict'
const {valid}=await import('./qa-saves.mjs')
const t=q.trip,f=q.carrierDeck,b=f.root.position
const tap=k=>t.key(k),sky=()=>t.state.sky
function steps(n){for(let i=0;i<n;i++){t.step(.04,new Set());q.syncBay()}}
function reload(){
 const shot=structuredClone(q.snapshot())
 assert(valid(shot),JSON.stringify(shot.expedition.sky))
 q.restore(shot);steps(1)
}
q.reset(2841)
t.board();t.state.flight='hover';t.ship.y=1630
const shipload=[1,4,7]
t.state.cargo=shipload
tap('KeyT');tap('Digit7');steps(100);tap('KeyM');steps(235)
assert(sky().shipBay);tap('KeyE')
q.jumpTo(158,1720,-1546);tap('KeyE');tap('KeyE')
assert.equal(sky().level,2)
const home=b.clone(),pose=f.root.rotation.y
const busy=t.ark.busy;t.ark.busy=()=>true
tap('KeyR');assert(!sky().portal)
t.ark.busy=busy;tap('KeyR');steps(28);tap('KeyR')
assert(sky().portal>7&&sky().portal<8);reload()
tap('KeyX');assert(!sky().portal&&!sky().flying&&sky().fortPlace===0&&home.equals(b))
console.log('Occupied berth, duplicate request and cancel after saving charge PASS')
tap('KeyR');steps(115);reload()
assert(sky().route==='return'&&sky().fortPlace===6)
tap('KeyX');assert(home.equals(b)&&f.root.rotation.y===pose&&!sky().flying&&sky().fortPlace===0)
reload()
tap('KeyR');steps(86);tap('KeyG')
q.jumpTo(42,1720,-1450)
const stopped=b.clone();steps(50)
assert(stopped.equals(b));q.jumpTo(158,1720,-1544);steps(220)
assert(sky().route==='return'&&sky().leg===3)
reload();tap('KeyX');assert(home.equals(b)&&!sky().fortBay)
console.log('Recall, player crossing, late cancel and reload during return PASS')
tap('KeyE');tap('KeyE');tap('KeyR');steps(530);reload()
assert(sky().fortBay&&sky().shipBay&&t.state.dock===-1)
assert.deepEqual(t.state.cargo,shipload)
assert.deepEqual(t.state.sea.craft.map(v=>v.place),[-2,0,0,-2])
for(const broken of [{shipPlace:4},{fortPlace:5},{piloting:true},{level:3},{route:'landing'},{route:'return'},{follow:Infinity}]){
 const shot=structuredClone(q.snapshot());Object.assign(shot.expedition.sky,broken)
 assert(!valid(shot),'bad sky admitted '+JSON.stringify(broken))
}
console.log('Portal resolves once, cargo preserved, invalid saves rejected PASS')
