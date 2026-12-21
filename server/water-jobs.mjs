import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
import {signature} from '../src/cave-water.ts'
import {packCaves} from './cave-runs.mjs'

// The game owns collisions, edits and saves. The worker owns both sides of
// water exchange. Publish a completed surface and its cave heads together.
// Never queue a copy of the whole planet for each tick.
export function waterJobs(land){
  const p=land.p
  const worker=new Worker(new URL('./hydrology.mjs',import.meta.url))
  const initial={id:p.id,seed:p.seed,changes:p.changes,streams:land.streams?.save(),flood:land.flow?.packet()}
  worker.postMessage({initial},initial.flood?[initial.flood.cells.buffer]:[])
  let edits=p.changes.length,count=0,panels,busy=false
  const waiting=[]
  const queue=[]
  function dispatch(){
    if(busy||!queue.length)return
    busy=true
    // Limit each publication batch even after a large graph rebuild.
    const jobs=queue.splice(0,4)
    worker.postMessage({jobs},jobs.filter(j=>j.runs).map(j=>j.runs.buffer))
  }
  worker.on('message',({heads,flood,spills})=>{
    if(flood){
      land.flow.receive(flood)
      land.spills=spills
    }
    for(let j=0;j<heads.length;j+=2){
      const i=heads[j]
      p.caves[i][3]=heads[j+1]
      land.wetRows.add(i)
    }
    if(heads.length)land.wetRevision++
    busy=false
    dispatch()
    if(!busy)for(const resolve of waiting.splice(0))resolve()
  })
  // A worker failure must fail the server, never publish a partially
  // simulated save as a successful checkpoint.
  worker.on('error',error=>{throw error})
  land.graph=undefined
  return {
    get busy(){return busy},
    idle(){return busy?new Promise(resolve=>waiting.push(resolve)):Promise.resolve()},
    async close(){
      await this.idle()
      const exit=once(worker,'exit')
      worker.postMessage(null)
      await exit
    },
    step(){
      const key=signature(p.modules||[])
      const job={hydro:structuredClone(p.hydro),cave:land.waterTick%2===1}
      if(key!==panels){job.parts=structuredClone(p.modules||[]);panels=key}
      if(edits<p.changes.length){
        job.edits=p.changes.slice(edits)
        edits=p.changes.length
      }
      if(count<p.caves.length){
        job.runs=packCaves(p.caves,count,true)
        count=p.caves.length
      }
      queue.push(job)
      dispatch()
    }
  }
}
