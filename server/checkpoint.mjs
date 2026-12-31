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
      if(packed.length%15)throw Error('Incomplete shore row')
      const rows=p.fluids.water=new Array(packed.length/15)
      for(let i=0;i<rows.length;i++){
        const row=rows[i]=new Array(15)
        for(let j=0;j<15;j++)row[j]=packed[15*i+j]
      }
    }
    if(p.caves?.runs){
      let journal=caves.get(p.id)
      if(!journal||p.caves.reset)caves.set(p.id,journal=new CheckpointCaves())
      p.caves=journal.apply(p.caves,true)
    }
  }
  db.periodic(snapshot,through,yieldToActions)
  parentPort.postMessage({tick:snapshot.tick,ms:performance.now()-start})
})
