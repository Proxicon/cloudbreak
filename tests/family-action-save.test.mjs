import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {actionSave,cursors} from '../server/action-save.mjs'
import {CheckpointCaves,caveDelta} from '../server/cave-runs.mjs'
import {store,token} from '../server/storage.mjs'

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'cloudbreak-actions-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const game=new Game(firstWorld()),w=game.world(0)
  const pilot=game.create('Fixture','#abcdef',0)
  game.connect(pilot.id)
  const ship=game.s.fleet[pilot.id+'-Kestrel']
  Object.assign(pilot,{x:ship.x,z:ship.z+12,y:ship.y})
  w.append(Array.from({length:32000},(_,i)=>[800+(i>>>8),-350+(i%256),800,-10000]))
  w.p.gradeVersion=1
  w.p.ramps=[[800,-350,800,-1400,0,0]]
  const db=store(dir,{admin:token(),world:game.snapshot()})
  const base=cursors(game.s)
  assert.equal(db.startPlay(),false)
  return {dir,game,w,pilot,ship,db,base}
}

test('an older worker cannot retire a later action at the same tick or duplicate its bore',t=>{
  const {game,w,pilot,ship,base,db,dir}=fixture(t)
  const worker=store(dir)
  try{
    w.append([[1,-51,2,-10000]])
    w.p.ramps.push([800,-350,800,-1399,0,0])
    pilot.stock.stone=1
    db.action(actionSave(game,base),1)
    const batch=structuredClone(game.snapshot())
    w.append([[1,-51,3,-10000]])
    w.p.ramps.push([800,-350,800,-1398,0,0])
    game.board(pilot,ship)
    pilot.stock.stone++
    const action=actionSave(game,base)
    assert.equal(action.planets[0].caves.length,2)
    assert(!action.planets[0].flood&&!action.planets[0].streams)
    // Commit a foreground action while the worker stages the older
    // checkpoint. The first read is before the pointer switch.
    let written=false
    worker.periodic(batch,1,()=>{
      if(written)return
      written=true
      db.action(action,2)
      assert.equal(db.read().players[pilot.id].stock.stone,2)
    })
    const saved=db.read()
    assert.equal(saved.players[pilot.id].seat,ship.id)
    assert.equal(saved.fleet[ship.id].epoch,ship.epoch)
    assert.equal(saved.players[pilot.id].stock.stone,2)
    assert.deepEqual(saved.planets[0].caves,w.p.caves)
    assert.deepEqual(saved.planets[0].ramps,[w.p.ramps.at(-1)])
    assert.throws(()=>db.endPlay(),/Uncheckpointed actions/)
    // A crash after staging blocks must not move the pointer.
    let n=0
    assert.throws(()=>worker.periodic(game.snapshot(),2,()=>{
      if(++n===2)throw Error('interrupted')
    }),/interrupted/)
    assert.equal(db.read().players[pilot.id].stock.stone,2)
    assert.throws(()=>db.endPlay(),/Uncheckpointed actions/)
    worker.periodic(game.snapshot(),2)
    assert.throws(()=>db.endPlay(),/Unmerged checkpoint/)
    assert.deepEqual(db.read(),saved)
    db.save(game.snapshot())
    db.endPlay()
    assert.deepEqual(db.read(),saved)
  }finally{worker.close();db.close()}
})

test('paged checkpoints keep the original JSON checksum and never publish partial blocks',t=>{
  const dir=mkdtempSync(join(tmpdir(),'cloudbreak-checkpoint-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const s=firstWorld(),p=s.planets[0]
  const cells=[]
  for(let i=0;i<160000;i++)cells.push(25000000+i,2+Math.sin(i))
  p.flood={version:1,ticks:3,sources:[],cells}
  p.streams={cells:[42,1.75],momentum:[]}
  p.caves=Array.from({length:30000},(_,i)=>[i,-7,122,i%10?-10000:Math.sin(i)])
  const db=store(dir,{admin:token(),world:s})
  const check=new DatabaseSync(join(dir,'family.sqlite'),{readOnly:true})
  try{
    const prior=check.prepare('SELECT checksum FROM world').get().checksum
    db.startPlay()
    const journal=new CheckpointCaves()
    const packet={...p,caves:journal.apply(caveDelta(p.caves,0,new Set()),true),
      flood:{...p.flood,cells:Float64Array.from(cells)},
      streams:{cells:Float64Array.from(p.streams.cells),momentum:new Float64Array()}}
    const incoming={...s,planets:{...s.planets,0:packet}}
    db.periodic(incoming,0)
    const {checksum,count}=check.prepare('SELECT checksum,count FROM latest').get()
    assert.ok(count>1)
    assert.equal(checksum,prior)
    const restored=db.read().planets[0]
    assert.deepEqual(restored.caves,p.caves)
    assert.deepEqual(restored.flood,p.flood)
    assert.deepEqual(restored.streams,p.streams)
    incoming.tick++
    packet.flood.cells[1]=.625
    let writes=0
    assert.throws(()=>db.periodic(incoming,0,()=>{
      if(++writes===2)throw Error('lost writer')
    }),/lost writer/)
    const retained=db.read()
    assert.equal(retained.tick,s.tick)
    assert.equal(retained.planets[0].flood.cells[1],cells[1])
    db.periodic(incoming,0)
    assert.equal(db.read().planets[0].flood.cells[1],.625)
  }finally{check.close();db.close()}
})

test('live backup and crash recovery preserve stone, cut, wet beds and mineable lava together',async t=>{
  const {dir,game,w,pilot,db,base}=fixture(t)
  const copy=join(dir,'copy')
  mkdirSync(copy)
  const hot=game.world(4)
  hot.local.rock.add(2,2,4,8,false,0,2,0)
  hot.local.rock.injected=32
  const first=structuredClone(game.snapshot())
  db.periodic(first,0)
  w.dig(10002,9002,14,4)
  w.dig(615,3804,33,21)
  w.append([[275,-51,88,-10000]])
  const newCells=w.p.caves.length
  w.p.caves.at(-1)[3]=-201
  w.p.hydro.stored-=10
  w.p.hydro.gate=2
  pilot.stock.stone=11
  game.s.tick++
  try{
    db.action(actionSave(game,base),1)
    db.backup(join(copy,'family.sqlite'))
  }finally{db.close()}
  const backup=store(copy)
  try{
    const state=backup.read(),p=state.planets[0]
    assert.equal(p.caves.length,newCells)
    assert.equal(p.caves.at(-1)[3],-10000)
    assert.equal(p.hydro.stored,first.planets[0].hydro.stored)
    assert.equal(p.hydro.gate,2)
    assert.equal(state.players[pilot.id].stock.stone,11)
    assert.equal(state.planets[4].fluids.lava[0][6],2)
    const recovered=new Game(state).world(0)
    assert.deepEqual(recovered.flow.snapshot(),w.flow.snapshot())
    assert.deepEqual(recovered.local.save(),w.local.save())
    assert.equal(recovered.solid(1102,-202,354),false)
  }finally{backup.close()}
  const server=await run(dir,0,'http://127.0.0.1')
  try{
    assert.equal(server.game.s.players[pilot.id].stock.stone,11)
    assert.equal(server.game.world(0).p.caves.length,newCells)
  }finally{await server.close()}
  const clean=store(dir)
  try{
    const saved=clean.read()
    assert.equal(saved.players[pilot.id].stock.stone,11)
    assert.equal(saved.planets[0].caves.length,newCells)
    assert(!Object.hasOwn(saved.planets[0],'waterEditsThrough'))
  }finally{clean.close()}
})

test('corrupt action data fails closed instead of reverting an acknowledged reward',t=>{
  const {dir,game,pilot,db,base}=fixture(t)
  pilot.stock.stone=1
  db.action(actionSave(game,base),1)
  db.close()
  const raw=new DatabaseSync(join(dir,'family.sqlite'))
  try{raw.exec("UPDATE actions SET data='{}'")}finally{raw.close()}
  const reader=store(dir)
  try{assert.throws(()=>reader.read(),/checksum/)}finally{reader.close()}
})

test('erosion before and after a water checkpoint replays both banks just once',t=>{
  const {game,w,db}=fixture(t)
  try{
    function wash(x){
      const e={x,z:1536,radius:12,depth:0,volume:1,drift:[x+4,1536,18,17]}
      w.deform(e.x,e.z,e.radius,e.depth,e.drift)
      const g=w.p.geology
      g.revision++;g.wear[x+',1536']=-64;g.wear[(x+4)+',1536']=64
      w.p.changes.push(e)
    }
    wash(1256)
    db.periodic(game.snapshot(),1)
    const base=cursors(game.s)
    wash(1280)
    db.action(actionSave(game,base),2)
    const recovered=new Game(db.read()).world(0)
    assert.equal(recovered.p.geology.revision,2)
    assert.deepEqual(recovered.p.changes,w.p.changes)
    assert.deepEqual(recovered.terrain.edits,w.terrain.edits)
    const bad=actionSave(game,base)
    bad.planets[0].changes=[]
    db.action(bad,3)
    assert.throws(()=>db.read(),/geology/)
  }finally{db.close()}
})
