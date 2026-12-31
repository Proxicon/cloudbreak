import './fixture.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
const {Game,firstWorld}=await import('../server/game.mjs')
const {spawnMiner}=await import('../server/shipyard.mjs')
const {cutterPose,cutRange}=await import('../src/cutter.ts')
const {cutAim}=await import('../src/cutter-sight.ts')
const {harvestTicks}=await import('../src/harvest.ts')

// Original Home tree and boulder. Aim from an offset chase camera, then
// send only angles and a lock. The server must reconstruct both contacts.
for(const site of [
  {name:'Kestrel',x:-384.171665,z:274.978258,item:'timber',kind:'tree'},
  {name:'Miner',x:868.800464,z:447.821648,item:'stone',kind:'ore'}
])test(site.name+' locks and collects a surface resource beyond 120 m',()=>{
  const g=new Game(firstWorld()),w=g.world(0),p=g.create('Pilot','#60c3ac',0)
  if(site.name==='Miner')spawnMiner(g,p)
  const ship=g.s.fleet[p.id+(site.name==='Miner'?'-Miner-1':'-Kestrel')]
  const {x,z}=site,y=w.terrain.height(x,z)+130
  Object.assign(ship,{x,y,z,planet:0,docked:null,yaw:0,air:true})
  g.connect(p.id)
  Object.assign(p,{x,y,z})
  g.board(p,ship)
  let seq=0
  const act=(op,extra)=>g.action(p.id,{op,seq:++seq,planet:0,seat:ship.id,epoch:ship.epoch,...extra})
  const input=(extra={})=>act('input',{move:0,lift:0,strafe:0,yaw:0,pitch:0,...extra})
  act('resume')
  const camera=new T.PerspectiveCamera()
  camera.position.set(x,y+20,z+12)
  camera.lookAt(x,y-130,z)
  const {hit,cutYaw,cutPitch,harvestOnly}=cutAim(camera,{prospect:w.prospect,rayHit:()=>null},ship.kind,ship)
  assert.equal(hit?.item,site.item)
  assert.equal(hit.kind,site.kind)
  assert(y+6.5-hit.y>120)
  input({cut:true,cutYaw,cutPitch,harvestOnly,lockHarvest:hit.id,lockKind:hit.kind})
  for(let i=0;i<hit.health*harvestTicks;i++){
    input();g.step()
    const beam=g.frame(p.id).cutters.find(c=>c.id===ship.id)
    assert.equal(beam?.reach,164)
    assert.equal(beam.harvest.id,hit.id)
    assert.equal(p.stock[site.item]??0,i<(hit.health-1)*harvestTicks?0:hit.amount)
  }
  assert.equal(w.cells.size,0)
})

test('the longer beam stops at its range and excavates at the contact',()=>{
  const w=new Game(firstWorld()).world(0),x=500,z=350,y=w.terrain.height(x,z)
  const aim=d=>cutterPose('Kestrel',{x,y:y+d-6.5,z},0,-Math.PI/2)
  assert.equal(cutRange('Pilot'),24)
  assert.equal(cutRange('Anchor'),41)
  assert.equal(cutRange('Alpha'),80)
  assert.equal(w.excavate(aim(165)),'')
  assert.equal(w.cells.size,0)
  const shot=aim(163)
  assert.equal(w.excavate(shot),'cut')
  assert(Math.abs(shot.strike[1]-y)<.001)
  assert(w.cells.size>0)
})
