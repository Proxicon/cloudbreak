import {parentPort,workerData} from 'node:worker_threads'

// Only finite, linked rows reach this worker. The coordinator handles
// every fringe, source and spill in its original order.
const {memory,compiled,done}=workerData
function invalid(){throw Error('Unexpected fringe in the inland worker')}
const core=new WebAssembly.Instance(compiled,{env:{memory,edge:invalid,spill:invalid}}).exports
parentPort.on('message',args=>{
  try{
    core.lane(...args)
    Atomics.store(done,0,1)
  }catch(error){
    Atomics.store(done,0,-1)
    throw error
  }finally{
    Atomics.notify(done,0)
  }
})
