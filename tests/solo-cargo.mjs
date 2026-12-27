import assert from 'node:assert/strict'
import {q,listeners} from './fixture.mjs'

const {roads,trip,ocean}=q,keys=new Set()
const tap=code=>{listeners.keydown({code,preventDefault(){}});listeners.keyup({code})}
const choose=code=>{tap('KeyH');assert.ok(ocean.open);ocean.action(code,'explore',0)}
const checkpoint=()=>{
  const save=structuredClone(q.snapshot())
  assert.equal(q.checkpointIssue(save),'')
  return save
}
function advance(until=''){
  const seen=new Set()
  for(let i=0;i<500&&ocean.phase&&ocean.phase!==until;i++){
    if(!seen.has(ocean.phase)){
      checkpoint()
      ocean.render(.04,true,true,true)
      assert.ok(q.camera.position.toArray().every(Number.isFinite))
      seen.add(ocean.phase)
    }
    ocean.step(.04,keys)
  }
  assert.equal(ocean.phase,until,document.getElementById('notice').textContent)
}

q.fortress();q.park()
const x=252,z=100,y=q.sample(x,z)
q.jumpTo(x,y,z)
trip.ship.set(x,y+30,z)
Object.assign(trip.state,{flight:'hover',dock:-1})
trip.board()
for(const craft of trip.state.sea.craft)craft.place=-1
tap('KeyH')
ocean.render(.04,true,true,true)
const panel=document.getElementById('book-content').innerHTML
assert.match(panel,/Heavy 4\/4/)
assert.match(panel,/Ground 3\/3/)
for(const name of ['Kudu','Springbok','Pangolin'])assert.ok(panel.includes(name))
tap('Escape')
for(const [index,kind] of ['Kudu','Springbok','Pangolin'].entries()){
  const id=index+5,row=()=>roads.fleet().find(v=>v.kind===kind)
  choose('board'+id)
  assert.equal(ocean.phase,'deploying')
  const midway=checkpoint()
  tap('KeyX')
  assert.equal(row().body,null)
  assert.equal(trip.state.ride,'ship')
  q.restore(midway)
  assert.equal(ocean.phase,'')
  assert.equal(row().place,-1)
  choose('board'+id)
  advance()
  assert.equal(roads.state().rider,kind)
  assert.equal(q.state().mode,'rover')
  assert.equal(trip.state.ride,'')
  const parked=checkpoint()
  q.restore(parked)
  assert.equal(roads.active().kind,kind)
  tap('KeyC')
  advance('lifting')
  tap('KeyX')
  assert.equal(roads.active().kind,kind)
  tap('KeyC')
  advance()
  assert.equal(roads.active(),null)
  assert.equal(row().body,null)
  assert.equal(trip.state.ride,'ship')
  choose('drop'+id)
  advance()
  assert.ok(row().body)
  assert.equal(trip.state.ride,'ship')
  choose('board'+id)
  assert.equal(ocean.phase,'','cannot deploy a duplicate')
  choose('load'+id)
  advance('lifting')
  const raising=checkpoint()
  q.restore(raising)
  assert.ok(row().body)
  choose('load'+id)
  advance()
  assert.equal(row().place,-1)
  assert.equal(row().body,null)
  assert.equal(trip.state.sea.craft.filter(v=>v.place===-1).length,4)
}
trip.ship.y=y+210
choose('board5')
assert.equal(ocean.phase,'')
assert.ok(roads.fleet().every(v=>!v.body))
checkpoint()
console.log('Solo Kestrel · 3 personal bays, full heavy hold, H deployment, C pickup, X cancel and restore PASS')

// Render the real camera and models from the cabin. No camera preference
// should be changed by the shot, including when the destination seat differs.
const cockpit=document.getElementById('cockpit'),cam=q.camera
const frame=()=>{ocean.step(.04,keys);ocean.render(.04,true,true,true,true)}
function shot(command,id){
  const start=cam.position.clone()
  if(command==='KeyC')tap(command)
  else choose(command)
  assert.ok(ocean.phase,command+' '+id+' · '+document.getElementById('notice').textContent)
  frame()
  assert.ok(cam.position.distanceTo(start)<6,'opening eases out from the current seat')
  let outside=0
  for(let i=0;i<500&&ocean.phase;i++){
    frame()
    if(i<13||!ocean.transfer)continue
    assert.ok(cockpit.hidden&&trip.model.visible)
    assert.ok(cam.position.distanceTo(trip.ship)>32)
    const points=[trip.ship]
    if(id<4){
      const cargo=ocean.machines[id].root
      assert.ok(cargo.visible)
      points.push(cargo.position)
    }
    for(const point of points){
      const screen=point.clone().project(cam)
      assert.ok(Math.max(Math.abs(screen.x),Math.abs(screen.y),Math.abs(screen.z))<=1,'subject outside shot')
    }
    outside++
  }
  assert.ok(outside>10)
  assert.ok(cockpit.hidden,'return starts from outside')
  for(let i=0;i<19;i++)frame()
  assert.ok(!cockpit.hidden,'returns to the selected cabin')
  assert.ok(trip.state.sea.cockpit)
}
trip.ship.y=y+30
trip.state.sea.cockpit=true
for(let i=0;i<20;i++)frame()
shot('drop5',5)
shot('load5',5)
// Open sea on Home keeps the scripted pickup clear of Ocean World guardians.
trip.ship.set(42,45,6100)
assert.ok(ocean.validDrop(0,trip.ship.clone())&&ocean.validDrop(1,trip.ship.clone()))
trip.state.sea.views|=1
trip.board()
for(let i=0;i<20;i++)frame()
for(const id of [1,0]){
  shot('board'+id,id)
  assert.equal(trip.state.sea.pilot,id)
  shot('KeyC',id)
  assert.equal(trip.state.ride,'ship')
}
console.log('Exterior shots and cockpit return for Kudu, Bubble and Anchor PASS')
