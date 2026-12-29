import {parentPort,workerData} from 'node:worker_threads'

// Only finite, linked rows reach this worker. Each worker collects at
// most the visible budget in journal order. Indices refer to the owner's
// key table, which never needs to cross a worker boundary.
const {memory,compiled,done,events}=workerData
let used=0,budget=0
function invalid(){throw Error('Unexpected fringe in the inland worker')}
function spill(n,i,j,head,amount){
  events[used++]=n
  events[used++]=i
  events[used++]=j
  events[used++]=head
  events[used++]=amount
  return +(used<budget)
}
const core=new WebAssembly.Instance(compiled,{env:{memory,edge:invalid,coastEdge:invalid,spill}}).exports
parentPort.on('message',message=>{
  if(!message){parentPort.close();return}
  const [op,max,...args]=message
  try{
    used=0;budget=max
    const moved=core[op](...args)
    Atomics.store(done,0,1+(op==='lane'?used:moved??0))
  }catch(error){
    Atomics.store(done,0,-1)
    throw error
  }finally{
    Atomics.notify(done,0)
  }
})
