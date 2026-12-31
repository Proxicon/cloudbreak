import assert from 'node:assert/strict'
import {test} from 'node:test'
import {execFileSync} from 'node:child_process'
import {cpSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'
import {store,token} from '../server/storage.mjs'

test('updater compares the stored schema before and after the first writable upgrade',async t=>{
  const root=mkdtempSync(join(tmpdir(),'cloudbreak-upgrade-'))
  t.after(()=>rmSync(root,{force:true,recursive:true}))
  const old=join(root,'old'),copy=join(root,'copy'),backup=join(root,'backup')
  const inspect=(dir,...args)=>JSON.parse(execFileSync(process.execPath,['dist-server/index.mjs',...args],
    {env:{...process.env,CLOUDBREAK_DATA:dir}}))
  const storedSchema=dir=>{
    const reader=store(dir)
    try{return reader.read().schema}finally{reader.close()}
  }
  const {firstWorld,run}=await import('../dist-server/index.mjs')
  const world=firstWorld()
  world.schema=3
  world.tick=17823
  const db=store(old,{admin:token(),world})
  db.close()
  // The previous release reports schema 3. Comparing only two calls to
  // the new CLI could miss an in-memory migration in both commands.
  const prior={world:world.id,tick:world.tick,schema:3}
  const original=inspect(old,'--backup',copy)
  const checked=inspect(copy,'--check')
  assert.deepEqual(original,prior)
  assert.deepEqual(checked,prior)
  assert.equal(storedSchema(copy),3)
  writeFileSync(join(copy,'closed'),'')
  const server=await run(copy,0,'http://127.0.0.1')
  await server.close()
  const upgraded={...prior,schema:6}
  assert.equal(storedSchema(copy),6)
  assert.deepEqual(inspect(copy,'--backup',backup),upgraded)
  assert.deepEqual(inspect(backup,'--check'),upgraded)
  assert.deepEqual(inspect(old,'--check'),prior)
})

// Simulate operations/package.sh without a checkout next to the worker.
// --check alone never launches the background SQLite writer.
test('isolated release persists industry and planetary fluids on its first periodic checkpoint',async t=>{
  const root=mkdtempSync(join(tmpdir(),'cloudbreak-package-'))
  const dir=join(root,'world')
  t.after(()=>rmSync(root,{force:true,recursive:true}))
  cpSync('dist-server',join(root,'dist-server'),{recursive:true})
  cpSync('node_modules/ws',join(root,'node_modules/ws'),{recursive:true,dereference:true})
  const {Game,firstWorld,run}=await import(pathToFileURL(join(root,'dist-server/index.mjs')).href)
  const g=new Game(firstWorld())
  const pilot=g.create('Test','#33bbdd',0)
  g.connect(pilot.id)
  pilot.stock.ironOre=2
  g.action(pilot.id,{op:'craft',seq:1,planet:0,rev:0,cmd:'test-first-smelt',recipe:'iron',
    stationId:g.frame(pilot.id).industry.stationId})
  g.disconnect(pilot.id)
  g.world(0).dig(10002,9002,8,4)
  // Large and mixed saves must activate both workers in the same package.
  g.world(0).append(Array.from({length:16384},(_,i)=>[800+(i>>8),-350+(i%256),800,-10000]))
  g.s.tick=198
  const db=store(dir,{admin:token(),world:g.snapshot()})
  db.close()
  const server=await run(dir,0,'http://127.0.0.1')
  const reader=store(dir)
  try{
    const end=Date.now()+15000
    let state
    do{
      await wait(100)
      state=reader.read()
    }while(state.tick<200&&Date.now()<end)
    assert.equal(state.id,g.s.id)
    assert.equal(state.schema,6)
    assert.deepEqual(state.players[pilot.id].stock,{iron:1})
    assert.equal(state.industry.history[pilot.id][0].cmd,'test-first-smelt')
    assert.ok(state.tick>=200,'writer must commit before shutdown')
    assert.ok(state.planets[0].fluids.water.length)
    assert.equal(state.planets[0].caves.length,16384)
    const w=server.game.world(0)
    assert.ok(w.solver)
    await w.solver.idle()
    assert.ok(w.local.tick>0)
  }finally{
    reader.close()
    await server.close()
  }
})
