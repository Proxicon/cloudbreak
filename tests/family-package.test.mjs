import assert from 'node:assert/strict'
import {test} from 'node:test'
import {cpSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'
import {store,token} from '../server/storage.mjs'

// Simulate operations/package.sh without a checkout next to the worker.
// --check alone never launches the background SQLite writer.
test('isolated release persists planetary fluids on its first periodic checkpoint',async t=>{
  const root=mkdtempSync(join(tmpdir(),'cloudbreak-package-'))
  const dir=join(root,'world')
  t.after(()=>rmSync(root,{force:true,recursive:true}))
  cpSync('dist-server',join(root,'dist-server'),{recursive:true})
  cpSync('node_modules/ws',join(root,'node_modules/ws'),{recursive:true,dereference:true})
  const {Game,firstWorld,run}=await import(pathToFileURL(join(root,'dist-server/index.mjs')).href)
  const g=new Game(firstWorld())
  g.s.tick=199
  g.world(0).dig(12000,100,8,4)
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
    assert.ok(state.tick>=200,'writer must commit before shutdown')
    assert.ok(state.planets[0].fluids.water.length)
    assert.ok(state.planets[0].fluids.tick>0)
  }finally{
    reader.close()
    await server.close()
  }
})
