import test from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {spawnRock,rarePosition} from '../src/space-mining.js'
import {rockContact} from '../src/asteroid-contact.js'
import {asteroidSolid,fields,slot} from '../src/asteroids.js'

function setup(size='small'){
  const g=new Game(firstWorld()),p=g.create('Prospector','#aabb88',0)
  const b=spawnRock(g.s.asteroids,0,{x:5300,y:30000,z:0},size)
  g.connect(p.id)
  Object.assign(p,{x:b.x+1.5,y:b.y,z:b.r+12,jet:true})
  let seq=0
  const act=(op,data={})=>g.action(p.id,{op,seq:++seq,planet:0,yaw:0,pitch:0,...data})
  const feed=drillAim=>act('input',{move:0,strafe:0,lift:0,drillAim})
  const steps=(n,aim)=>{for(let i=0;i<n;i++){feed(aim);g.step()}}
  const site=()=>g.s.asteroids.sites[b.id]
  act('resume');feed()
  return {g,p,b,site,act,steps,feed}
}
const straight={yaw:0,pitch:0}

test('orbital hand clicks survive release before the tick and cannot be kept alive by unrelated steering',()=>{
  const {g,p,site,act,steps,feed}=setup()
  act('orbitCut',{held:true})
  feed()
  steps(32)
  assert.equal(site().cuts.length,1)
  assert.equal(p.stock.ironOre,1)
  assert.equal(g.extractors.drilling(p.id),false)
  act('orbitCut',{held:true})
  steps(6,straight)
  assert.equal(p.stock.ironOre,3)
  feed()
  steps(26)
  assert.equal(site().cuts.length,3)
  assert.equal(p.stock.ironOre,3)
  const next=new Game(structuredClone(g.snapshot()))
  assert.equal(next.s.players[p.id].stock.ironOre,3)
  assert.deepEqual(next.s.asteroids.sites, g.s.asteroids.sites)
  assert.equal(next.extractors.drilling(p.id),false)
})

test('simultaneous hand clicks pay once per cell and a speed upgrade still needs two steps',()=>{
  const {g,p,site,act,steps}=setup()
  const peer=g.create('Neighbour','#ffaacc',1)
  g.connect(peer.id)
  Object.assign(peer,{x:p.x,y:p.y,z:p.z,jet:true})
  const other=(op,seq,data)=>g.action(peer.id,{op,seq,planet:0,yaw:0,pitch:0,...data})
  other('resume',1)
  other('input',2,{move:0,strafe:0,lift:0})
  act('orbitCut')
  other('orbitCut',3)
  steps(3)
  assert.equal(site().cuts.length,1)
  assert.equal((p.stock.ironOre??0)+(peer.stock.ironOre??0),1)
  p.handGear={speed:true}
  act('orbitCut')
  steps(1)
  assert.equal(site().cuts.length,1)
  steps(1)
  assert.equal(site().cuts.length,2)
  assert.equal((p.stock.ironOre??0)+(peer.stock.ironOre??0),2)
})

test('only a fresh hand press drills, follows world-space aim and stops on a stale lease, suspend or disconnect',()=>{
  const {g,p,site,act,steps,feed}=setup()
  assert.throws(()=>feed({yaw:0,pitch:2}),/Invalid drill direction/)
  assert.throws(()=>feed({yaw:Infinity,pitch:0}),/Invalid drill direction/)
  steps(17,straight)
  assert.equal(site(),undefined)
  act('orbitCut',{held:true})
  steps(4,{yaw:-.29,pitch:0})
  assert.ok(site().cuts[0][0]>0,'the reticle moved to a different cell')
  assert.equal(p.stock.ironOre,1)
  while(g.s.tick<g.active.get(p.id).until)g.step()
  const paid=p.stock.ironOre
  for(let i=0;i<25;i++)g.step()
  assert.equal(p.stock.ironOre,paid)
  assert.equal(g.extractors.drilling(p.id),false)
  steps(20,straight)
  assert.equal(p.stock.ironOre,paid)
  act('orbitCut',{held:true})
  act('hold')
  assert.equal(g.extractors.drilling(p.id),false)
  act('resume');steps(3)
  act('orbitCut',{held:true})
  assert.equal(g.extractors.drilling(p.id),true)
  g.disconnect(p.id)
  assert.equal(g.extractors.drilling(p.id),false)
})

test('Home giant at 26,264 m supports a pilot drilling underfoot and walking into a blind wall',()=>{
  const g=new Game(firstWorld()),p=g.create('Borer','#68baff',0)
  const b=fields(0)[0].rocks[0],s=g.s.asteroids,top=b.y+slot.top*b.r
  g.connect(p.id)
  const ship=g.s.fleet[p.id+'-Kestrel']
  Object.assign(p,{x:b.x-34,y:top,z:b.z})
  Object.assign(ship,{x:p.x,y:top,z:p.z,air:false})
  g.board(p,ship)
  let seq=0
  const act=(op,data={})=>g.action(p.id,{op,seq:++seq,planet:0,seat:p.seat,
    epoch:g.s.fleet[p.seat]?.epoch,yaw:0,pitch:0,...data})
  act('resume');act('exit')
  Object.assign(p,{x:b.x-82,y:top,z:b.z+2})
  const feed=data=>act('input',{move:0,strafe:0,lift:0,...data})
  const steps=(count,data)=>{for(let i=0;i<count;i++){feed(data);g.step()}}
  const down={yaw:0,pitch:-Math.PI/2},side={yaw:-Math.PI/2,pitch:0}
  feed()
  act('orbitCut',{...down,held:true})
  for(let i=1;i<=18;i++){
    steps(1,{drillAim:down})
    assert.equal(p.stock.ironOre??0,Math.floor(i/3),'three 20 Hz steps per cut')
  }
  steps(45)
  assert.deepEqual(s.sites[b.id].cuts,Array.from({length:6},(_,i)=>[-21,21-i,0]))
  const floor=()=>{
    assert.equal(p.bootSurface?.id,b.id)
    assert.ok(Math.abs(p.y-26264)<.001)
    assert.ok(!asteroidSolid(0,p.x,p.y+1.55,p.z,s))
  }
  floor()
  for(let i=0;i<24;i++){steps(1,{strafe:1,boost:true});floor()}
  assert.ok(p.x>b.x-81&&p.x<b.x-80.25,'stop the visor short of the wall')
  act('orbitCut',side)
  steps(3)
  assert.equal(p.stock.ironOre,7)
  assert.deepEqual(s.sites[b.id].cuts.at(-1),[-20,16,0])
  steps(24,{strafe:1})
  floor()
  assert.ok(p.x>b.x-77&&p.x<b.x-76.25,'walk through the new cut only')
})

test('a rare crystal remains locked after release and receives a single credit',()=>{
  const {g,b,p,act,feed,steps,site}=setup('giant')
  const vein=rarePosition(b)
  Object.assign(p,{x:vein.x+7,y:vein.y-1.55,z:vein.z})
  act('orbitCut',{yaw:Math.PI/2,held:true})
  feed()
  assert.ok(g.extractors.pulling(p.id))
  steps(65)
  assert.equal(p.stock.iridium||p.stock.vanadium,3)
  assert.equal(site().cuts,undefined)
})

test('a suit standing underneath a rock fires from outside and can aim its drill upwards',()=>{
  const {g,b,p,act,steps,site}=setup()
  const contact=rockContact(b,{...b,x:b.x+3,y:b.y-b.r,z:1})
  const {x,y,z,normal}=contact
  Object.assign(p,{x,y,z,jet:false,bootSurface:{id:b.id,...normal}})
  act('fire',{pitch:-Math.PI/2})
  const {origin}=g.s.bombs[0]
  assert.equal(origin.y,y+1.6*normal.y)
  assert.equal(origin.x,x+1.6*normal.x)
  assert.equal(origin.z,z+1.6*normal.z)
  act('orbitCut',{pitch:Math.PI/2,held:true})
  const d=g.extractors.drills.get(p.id)
  assert.equal(d.origin.y,y+1.55*normal.y)
  steps(17)
  assert.equal(site().cuts.length,1)
  assert.equal(p.stock.ironOre,1)
})
