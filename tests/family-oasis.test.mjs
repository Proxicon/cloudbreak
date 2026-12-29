import './fixture.mjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Game,firstWorld,waterJobs} from '../dist-server/index.mjs'
import {store,token} from '../server/storage.mjs'
import {actionSave,cursors} from '../server/action-save.mjs'
const {water}=await import('../server/oasis-water.mjs')

function site(count=1){
  const g=new Game(firstWorld()),w=g.world(7)
  const crew=Array.from({length:count},(_,i)=>{
    const p=g.create('Grove '+i,'#66bb88',i)
    g.connect(p.id)
    Object.assign(p,{x:102,y:w.floor(102,102),z:102,yaw:0,planet:7})
    const a=g.active.get(p.id)
    a.held=false
    const send=(action,fields={})=>g.action(p.id,{op:'oasis',seq:a.seq+1,planet:p.planet,action,...fields})
    return {p,a,send}
  })
  return {g,w,crew,...crew[0]}
}
const balance=w=>[...w.local.water.values()].reduce((n,c)=>n+c.h*16000,0)
const close=(x,y)=>assert.ok(Math.abs(x-y)<.005, x+' != '+y)

test('two players share only the remaining 180 litres and recover both ends of the transaction',t=>{
  const {g,w,p,crew,send}=site(2)
  const dir=mkdtempSync(join(tmpdir(),'ford-oasis-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  assert.equal(w.dig(102,102,7,2.3),true)
  const db=store(dir,{admin:token(),world:g.snapshot()})
  try{
    const base=cursors(g.s)
    db.startPlay()
    assert.equal(water.transfer(g,7,102,p.y,102,180,'pipe'),180)
    close(balance(w),180)
    for(const q of crew)q.p.y=w.floor(102,102)
    for(let i=0;i<4;i++){
      for(const q of crew)q.send('refill')
      g.s.tick+=4
    }
    close(balance(w),0)
    assert.equal(p.packL+crew[1].p.packL,180)
    assert.throws(()=>send('refill'),/water/)
    assert.throws(()=>send('refill',{planet:0}),/Planet/)
    db.action(actionSave(g,base),1)
    const recovered=new Game(db.read())
    close(balance(recovered.world(7)),0)
    assert.equal(recovered.s.schema,8)
    assert.equal(Object.values(recovered.s.players).reduce((n,q)=>n+q.packL,0),180)
    p.packL=251
    assert.throws(()=>db.action(actionSave(g,base),2),/First Oasis/)
    assert.ok(db.read().players[p.id].packL<=250)
  }finally{db.close()}
})

test('activity ownership, opt-in, solo progress, individual reminders and replay protection',()=>{
  const {g,p,send,crew}=site(3)
  const [,b,c]=crew
  send('start')
  b.send('start')
  g.oasisCredit(b.p.id,'water',1000)
  b.send('join',{pilot:p.id})
  b.send('pin',{step:3})
  g.oasisCredit(b.p.id,'water',65000)
  g.oasisCredit(c.p.id,'roots',5)
  assert.deepEqual(g.frame(p.id).oasis.activity,{leader:p.id,pin:null,counts:[0,5000,0,0,0]})
  assert.equal(g.frame(b.p.id).oasis.activity.pin,3)
  assert.throws(()=>b.send('start',{seq:b.a.seq}),/Old/)
  assert.equal(g.frame(c.p.id).oasis.activity,null)
  b.send('start')
  assert.deepEqual(b.p.oasisGoals,[0,1000,0,0,0])
  assert.throws(()=>send('join',{pilot:p.id}))
})

test('reverse beam gradually repairs a crater free and charges only for new terrain',()=>{
  const {g,w,p,send}=site()
  Object.assign(p,{x:100,z:100,y:w.terrain.height(100,100)+12,stock:{}})
  const fill=()=>send('restore',{yaw:0,pitch:-Math.PI/2})
  const height=()=>w.terrain.vertex(25,25)
  const natural=height()
  assert.ok(w.dig(100,100,5,2.6))
  const bottom=height()
  assert.ok(fill())
  assert.ok(bottom<height()&&height()<natural)
  assert.equal(fill(),false)
  for(let i=0;i<2;i++){g.s.tick+=4;assert.ok(fill())}
  close(height(),natural)
  g.s.tick+=4
  assert.throws(fill,/Stone/)
  p.stock.stone=2
  assert.ok(fill())
  assert.ok(height()>natural)
  assert.equal(p.stock.stone,1)
  const restored=new Game(structuredClone(g.snapshot())).world(7)
  close(restored.terrain.height(100,100),height())
  assert.ok(restored.refilled(100,natural,100))
  g.s.tick+=4
  assert.throws(()=>send('restore',{pitch:NaN,yaw:0}),/aim/)
})

test('seal a tunnel, preserving occupied cells and retiring the old cave row cursor',()=>{
  const {g,w,p,send,crew}=site(2)
  const base=w.terrain.height(102,102),j=Math.floor((base-.02)/4)
  w.append([[25,j-1,25,-10000],[25,j,25,-10000]])
  const before=cursors(g.s)
  p.y=base+7
  Object.assign(crew[1].p,{x:102,y:(j-1)*4,z:102})
  const seal=()=>send('restore',{yaw:0,pitch:-Math.PI/2})
  assert.throws(seal,/Clear/)
  crew[1].p.x=152
  assert.ok(seal())
  assert.equal(w.p.caves.length,1)
  assert.equal(w.p.caveEpoch,1)
  assert.equal(w.cells.size,1)
  assert.ok(w.rock(102,(j-1)*4+2,102))
  assert.ok(actionSave(g,before).planets[7].pairedWater)
  const restored=new Game(structuredClone(g.snapshot())).world(7)
  assert.equal(restored.cells.size,1)
  assert.equal(restored.p.caveEpoch,1)
})

test('a worker round trip cannot replace a fresh delivery or duplicate a withdrawal',async()=>{
  const {g}=site(),w=g.world(6)
  // Choose a naturally dry column on the real ocean planet.
  let x=2,z=2
  outer:for(x=2;x<10002;x+=64)for(z=2;z<10002;z+=64)if(w.floor(x,z)>5)break outer
  assert.ok(x<10002)
  w.dig(x,z,7,2.3)
  w.p.caves??=[]
  const y=w.floor(x,z)+3
  const solver=w.solver=waterJobs(w,1,false)
  try{
    const step=async()=>{w.step(g.s.tick+=2,[]);await solver.idle()}
    await step()
    const before=balance(w)
    assert.equal(water.transfer(g,6,x,y,z,5000,'pipe'),5000)
    await step()
    close(balance(w)-before,5000)
    assert.equal(water.transfer(g,6,x,y,z,-250,'pack'),-250)
    await step()
    close(balance(w)-before,4750)
  }finally{await solver.close()}
})

test('a lone tree draws on a worker world, including a late reply on its scheduled tick',async()=>{
  const {g,w,p,send}=site()
  w.dig(102,102,7,2.3)
  assert.equal(water.transfer(g,7,102,100,102,5000,'pipe'),5000)
  Object.assign(p,{x:102,z:109,y:w.floor(102,109),roots:{oak:1}})
  assert.ok(send('plant',{species:'oak',yaw:0}))
  w.p.caves??=[]
  // Exercise the exact same worker protocol as a large Home save against
  // an isolated pond without ocean input or terrain-specific drift.
  const solver=w.solver=waterJobs(w,1,false)
  try{
    g.disconnect(p.id)
    const t=w.p.grove.trees[0]
    for(let n=0;n<201;n++){
      if(g.s.tick!==158&&g.s.tick!==159)await solver.idle()
      g.step()
    }
    await solver.idle()
    assert.equal(t.age,10)
    close(t.litres,1)
    close(balance(w),4999)
  }finally{await solver.close()}
})

test('a two-row shaft exposes a deep pool, seals from below and displaces water through its mouth',()=>{
  const {g,p,w,send}=site()
  const top=w.terrain.height(102,102),j=Math.floor((top-.001)/4)
  w.append([[25,j-1,25,-10000],[25,j,25,-10000]])
  p.y=top+8
  assert.equal(water.transfer(g,7,102,p.y,102,50000,'pipe'),50000)
  const y=4*(j-1)+3.125
  close(water.level(g,7,102,102),y)
  const copy=new Game(structuredClone(g.snapshot()))
  close(water.level(copy,7,102,102),y)
  assert.equal(water.transfer(g,7,102,y,102,-250,'pack'),-250)
  assert.ok(send('restore',{yaw:0,pitch:-Math.PI/2}))
  assert.equal(w.p.caves.length,1)
  close(balance(w),49750)
  assert.equal(water.transfer(g,7,102,0,102,-50000,'pack'),-49750)
  close(balance(w),0)
})

test('a sub-litre film remains physical but cannot keep a tree alive or capture the refill prompt',()=>{
  const {g,w}=site()
  w.local.ensure(102,102).h=.5/16000
  assert.equal(water.level(g,7,102,102),-Infinity)
  assert.equal(water.transfer(g,7,102,0,102,-25,'pack'),0)
  close(balance(w),.5)
})
