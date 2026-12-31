// Exercise a real application and SQLite pair from before schema 6.
// Run after building both checkouts. Use only new temporary directories.
import assert from 'node:assert/strict'
import {copyFileSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {store,token} from '../server/storage.mjs'
import {run} from '../dist-server/index.mjs'

assert.ok(process.env.PREVIOUS_ROOT,'Set PREVIOUS_ROOT to the old clean build')
const previous=resolve(process.env.PREVIOUS_ROOT)
const old=await import(pathToFileURL(join(previous,'dist-server/index.mjs')))
const prior=await import(pathToFileURL(join(previous,'server/storage.mjs')))
const dir=mkdtempSync(join(tmpdir(),'cloudbreak-geology-'))
try{
  const source=join(dir,'original'),stage=join(dir,'check'),restore=join(dir,'rollback')
  const world=new old.Game(old.firstWorld())
  const p=world.world(0)
  assert.equal(world.s.schema,5)
  assert.ok(p.dig(1324,1608,138,122))
  world.s.tick=6200
  const expected=p.terrain.height(1324,1608)
  const db=prior.store(source,{world:world.snapshot(),admin:token()})
  db.close()
  const inspect=(root,path,...args)=>JSON.parse(execFileSync(process.execPath,
    [join(root,'dist-server/index.mjs'),...args],{env:{...process.env,CLOUDBREAK_DATA:path}}))
  const identity=inspect(previous,source,'--backup',stage)
  assert.equal(identity.tick,6200)
  assert.deepEqual(inspect('.',stage,'--check'),identity)
  writeFileSync(join(stage,'closed'),'')
  const server=await run(stage,0,'http://127.0.0.1')
  assert.equal(server.game.world(0).terrain.height(1324,1608),expected)
  await server.close()
  assert.deepEqual(inspect('.',stage,'--check'),{...identity,schema:6})
  const upgraded=store(stage)
  try{
    const damaged=upgraded.read()
    damaged.planets[0].geology.spent=99999
    assert.throws(()=>upgraded.save(damaged),/geology/)
    assert.equal(upgraded.read().planets[0].geology.spent,0)
  }finally{upgraded.close()}
  mkdirSync(restore)
  copyFileSync(join(stage,'before-geology.sqlite'),join(restore,'family.sqlite'))
  assert.deepEqual(inspect(previous,restore,'--check'),identity)
  const saved=prior.store(restore)
  try{
    const recovered=new old.Game(saved.read())
    assert.equal(recovered.world(0).terrain.height(1324,1608),expected)
    assert.equal(recovered.s.tick,6200)
  }finally{saved.close()}
  assert.deepEqual(inspect(previous,source,'--check'),identity)
  console.log('Old schema 5 pair, migration, rejected save and schema 5 rollback retained tick 6200 and the exact cut')
}finally{rmSync(dir,{recursive:true,force:true})}
