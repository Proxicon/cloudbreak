import {parentPort,workerData} from 'node:worker_threads'
import {store} from './storage.mjs'

const db=store(workerData)
parentPort.on('message',snapshot=>{
  if(!snapshot){
    db.close()
    parentPort.close()
    return
  }
  const start=performance.now()
  for(const p of Object.values(snapshot.planets)){
    if(p.flood?.cells instanceof Float64Array)p.flood.cells=Array.from(p.flood.cells)
    if(p.streams)for(const k of ['cells','momentum'])p.streams[k]=Array.from(p.streams[k])
    if(p.caves?.runs)p.caves.runs=Array.from(p.caves.runs)
  }
  db.save(snapshot,null,true)
  parentPort.postMessage({tick:snapshot.tick,ms:performance.now()-start})
})
