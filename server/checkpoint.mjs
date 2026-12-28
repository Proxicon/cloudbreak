import {parentPort,workerData} from 'node:worker_threads'
import {store} from './storage.mjs'
import {CheckpointCaves} from './cave-runs.mjs'

const db=store(workerData.dir)
// Preserve the plain numeric arrays in saved JSON. A checkpoint can contain
// millions of doubles. Copy by index to avoid creating an iterator and a
// typed subarray for each 15-value shore cell.
function numbers(values,start=0,count=values.length){
  const result=new Array(count)
  for(let i=0;i<count;i++)result[i]=values[start+i]
  return result
}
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
      const rows=new Array(packed.length/15)
      for(let i=0;i<rows.length;i++)rows[i]=numbers(packed,i*15,15)
      p.fluids.water=rows
    }
    if(p.flood?.cells instanceof Float64Array)p.flood.cells=numbers(p.flood.cells)
    if(p.streams)for(const k of ['cells','momentum'])p.streams[k]=numbers(p.streams[k])
    if(p.caves?.runs){
      let journal=caves.get(p.id)
      if(!journal)caves.set(p.id,journal=new CheckpointCaves())
      p.caves=journal.apply(p.caves)
    }
  }
  db.periodic(snapshot,through,yieldToActions)
  parentPort.postMessage({tick:snapshot.tick,ms:performance.now()-start})
})
