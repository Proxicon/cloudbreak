import {parentPort,workerData} from 'node:worker_threads'
import {store} from './storage.mjs'
import {CheckpointCaves} from './cave-runs.mjs'

const db=store(workerData.dir)
function yieldToActions(){
  // SQLite retries busy writers with growing sleeps. Yield between
  // blocks so the worker cannot keep winning the lock during a cut.
  Atomics.wait(workerData.foreground,0,1)
}
const caves=new Map()
parentPort.on('message',message=>{
  if(!message){
    db.close()
    parentPort.close()
    return
  }
  if(message.initial){
    const journal=new CheckpointCaves()
    journal.update(message.initial)
    caves.set(message.id,journal)
    return
  }
  const {snapshot,through}=message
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
      let journal=caves.get(p.id)
      if(!journal||p.caves.reset)caves.set(p.id,journal=new CheckpointCaves())
      p.caves=journal.apply(p.caves)
    }
  }
  db.periodic(snapshot,through,yieldToActions)
  parentPort.postMessage({tick:snapshot.tick,ms:performance.now()-start})
})
