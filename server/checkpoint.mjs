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
  db.save(snapshot,null,true)
  parentPort.postMessage({tick:snapshot.tick,ms:performance.now()-start})
})
