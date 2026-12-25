import {parentPort,workerData} from 'node:worker_threads'
import {store} from './storage.mjs'
import {applyCaveDelta} from './cave-runs.mjs'

const db=store(workerData)
const caves=new Map()
parentPort.on('message',snapshot=>{
  if(!snapshot){
    db.close()
    parentPort.close()
    return
  }
  const start=performance.now()
  for(const p of Object.values(snapshot.planets)){
    if(p.fluids?.water instanceof Float64Array){
      const packed=p.fluids.water
      p.fluids.water=[]
      for(let i=0;i<packed.length;i+=15)p.fluids.water.push(Array.from(packed.subarray(i,i+15)))
    }
    if(p.flood?.cells instanceof Float64Array)p.flood.cells=Array.from(p.flood.cells)
    if(p.streams)for(const k of ['cells','momentum'])p.streams[k]=Array.from(p.streams[k])
    if(p.caves?.runs){
      p.caves=applyCaveDelta(caves.get(p.id)??[],p.caves)
      caves.set(p.id,p.caves)
    }
  }
  db.save(snapshot,null,true)
  parentPort.postMessage({tick:snapshot.tick,ms:performance.now()-start})
})
