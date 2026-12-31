import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {volley} from '../server/weapons.mjs'

function shoot(g,kind,x,z=620,tool=0){
 const w=g.world(0),y=w.floor(x,z)+14
 volley(g.s,{}, {kind,x,y,z,yaw:0,planet:0,tool},0,-Math.PI/2,1,16)
 for(let i=0;i<17;i++)g.step()
}

test('paired Kestrel rounds share one crater and the live effects reach late observers only on that planet',()=>{
 const g=new Game(firstWorld()),w=g.world(0)
 shoot(g,'Kestrel',1050)
 assert.equal(w.p.changes.length,1)
 const [b,...edges]=w.fires.records
 assert.equal(b.y,w.floor(b.x,b.z))
 assert.equal(b.end-b.start,3)
 assert(edges.length>0&&edges.length<=3&&edges.every(p=>p.grass>0))
 const p=g.create('Observer','#6699ae',0)
 g.connect(p.id)
 const frame=g.frame(p.id)
 assert.deepEqual(frame.fires,w.fires.records)
 assert(frame.tick/20>b.start&&frame.tick/20<b.end)
 assert.equal(g.world(5).fires.records.length,0)
 const snapshot=structuredClone(g.snapshot())
 assert(!Object.hasOwn(snapshot.planets[0],'fires'))
 const restored=new Game(snapshot).world(0)
 assert.equal(restored.fires.records.length,0)
 assert.deepEqual(restored.p.changes,w.p.changes)
})

test('Sol and Nova refresh the same patch through all six contacts without extra cuts or saved visuals',()=>{
 const g=new Game(firstWorld()),w=g.world(0)
 for(const [kind,x] of [['Sol',-900],['Nova',-1100]]){
  const n=w.p.changes.length
  shoot(g,kind,x,620,2)
  assert.equal(w.p.changes.length,n+1)
  assert.equal(w.fires.records.length,n+1)
  const b=w.fires.records[n]
  assert(b.arc&&b.end>b.start+9&&b.end<=g.s.tick/20+9)
  assert.equal(b.fade-b.end,90)
  assert.equal(w.p.burns.length,n+1)
  assert.equal(w.p.burns[n].until,Math.round(b.start*20)+180)
 }
 const checkpoint=structuredClone(g.snapshot())
 const loaded=new Game(checkpoint).world(0)
 assert.deepEqual(loaded.p.burns,w.p.burns)
 assert.equal(loaded.fires.records.length,0)
})

test('unarmed terrain changes, protected hits and rounds that expire in air never ignite',()=>{
 const g=new Game(firstWorld()),w=g.world(0)
 w.dig(1050,620,6,3)
 shoot(g,'Nova',0,50,2)
 const p={x:-1100,z:620,y:180,planet:0,yaw:0}
 volley(g.s,p,null,0,Math.PI/2,1,16)
 g.s.bombs[0].remaining=1
 g.step()
 assert.equal(g.s.bombs.length,0)
 assert.equal(w.fires.records.length,0)
})
