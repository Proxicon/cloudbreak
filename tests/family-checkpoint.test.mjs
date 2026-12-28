import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {test} from 'node:test'
import {Worker} from 'node:worker_threads'
import {inflateRawSync} from 'node:zlib'
import {firstWorld} from '../dist-server/index.mjs'
import {store,token} from '../server/storage.mjs'

test('periodic worker preserves the exact foreground JSON and checksum across numeric transfers',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'cloudbreak-checkpoint-'))
  const world=firstWorld(),home=world.planets[0]
  world.players.fixture={id:'fixture',name:'Étoile 東'}
  home.flood={version:1,ticks:12,cells:[-107,Math.PI,219,0,300,Number.MIN_VALUE],sources:[12]}
  home.streams={cells:[3,1/3,5,0],momentum:[-2.3,0,1e-14,Number.EPSILON]}
  home.fluids={version:1,tick:14,remainder:.09,input:1,output:2,precipitation:0,injected:0,mined:0,lava:[],
    water:[[-2,6,-15,1/3,.75,.25,.5,3,-4,0,1,-.5,.1,3.25,1e-7],
           [2,-6,-2,Math.PI,0,0,0,-1,2,1,0,.75,0,1,-2.75]]}
  const db=store(dir,{admin:token(),world})
  const reader=new DatabaseSync(join(dir,'family.sqlite'),{readOnly:true})
  const foreground=new Int32Array(new SharedArrayBuffer(4))
  let writer
  t.after(async()=>{
    await writer?.terminate()
    reader.close()
    db.close()
    rmSync(dir,{recursive:true,force:true})
  })
  const baseline=reader.prepare('SELECT data, checksum FROM world').get()
  db.startPlay()
  const snapshot=structuredClone(world),p=snapshot.planets[0]
  p.fluids.water=Float64Array.from(p.fluids.water.flat())
  p.flood.cells=Float64Array.from([0,...p.flood.cells,0]).subarray(1,-1)
  for(const k of ['cells','momentum'])p.streams[k]=Float64Array.from(p.streams[k])
  writer=new Worker(new URL('../server/checkpoint.mjs',import.meta.url),{workerData:{dir,foreground}})
  const done=once(writer,'message')
  writer.postMessage({snapshot,through:0},[p.fluids.water.buffer,p.flood.cells.buffer,p.streams.cells.buffer,p.streams.momentum.buffer])
  await done
  const {slot,checksum}=reader.prepare('SELECT slot, checksum FROM latest').get()
  const blocks=reader.prepare('SELECT data FROM blocks WHERE slot=? ORDER BY part').all(slot)
  assert.equal(checksum,baseline.checksum)
  assert.deepEqual(inflateRawSync(Buffer.concat(blocks.map(b=>b.data))),Buffer.from(baseline.data))
  assert.deepEqual(db.read(),JSON.parse(baseline.data))
})
