import {parentPort,workerData} from 'node:worker_threads'
import {floodRooms} from '../src/modules.ts'
import {gradeKey} from '../src/cutter.ts'
import {network,cellId} from '../src/cave-water.ts'
import {Land} from './land.mjs'
import {pressurePool} from './pressure-pool.mjs'

// The coordinator owns the surface. Each pressure worker mirrors its
// current water levels and returns only the amounts actually exchanged.
const pressure=workerData?.pressure
const cells=[],changed=new Set(),transfers=[]
let land,parts=[],pool
function exchange(x,z,request,head){
  if(!land.flow)return request
  const q=land.flow.exchange(x,z,request,head)
  if(pressure&&q)transfers.push(x,z,q)
  return q
}
async function advance(job){
  const {hydro,cave,edits,runs,parts:updated,reset,surface}=job
  if(reset){cells.length=0;land.cells.clear();land.graph=undefined}
  if(updated){parts=updated;land.graph=undefined}
  if(edits)for(const e of edits)land.deform(e.x,e.z,e.radius,e.depth)
  for(const g of job.ramps||[]){
    const id=gradeKey(g)
    land.ramps.set(id,g)
    land.graph?.regrade(id)
  }
  if(runs)for(let n=0;n<runs.length;n+=5){
    for(let j=0;j<runs[n+4];j++){
      const row=[runs[n],runs[n+1]+j,runs[n+2],runs[n+3]]
      land.cells.set(cellId(...row),row)
      if(land.graph)land.graph.append(row)
      else cells.push(row)
    }
  }
  if(land.flow){
    if(!pressure)for(const wake of job.wakes??[])land.flow.push(...wake)
    land.seconds=job.seconds
    land.p.hydro=hydro
    land.streams.step()
    if(!pressure)land.surfaceStep()
    else if(surface)land.flow.receive(surface)
  }
  if(!pressure&&cave&&parts.length){
    // The surface and room transfer must be part of the same worker step.
    floodRooms(parts,(x,y,z)=>land.passage(x,y,z)?.water??land.water(x,z),undefined,
      (x,y,z,q)=>land.graph?.transfer(x,y,z,q)??land.exchange(x,z,q))
  }
  if(pool)return pool.advance(job,land,cells,changed)
  if(cave){
    land.graph??=network(cells,land.terrain,parts,i=>changed.add(i),land.ramps)
    land.graph.tick((x,z)=>land.water(x,z),exchange)
  }
}
parentPort.on('message',async message=>{
  if(!message){await pool?.close();parentPort.close();return}
  if(message.initial){
    if(message.lanes>1)pool=pressurePool(message.initial,message.lanes)
    land=new Land(message.initial)
    return
  }
  for(const job of message.jobs)await advance(job)
  const heads=new Float64Array(changed.size*2)
  let j=0
  for(const i of changed){heads[j++]=i;heads[j++]=cells[i][3]}
  changed.clear()
  const buffers=[heads.buffer]
  if(pressure){
    const amounts=Float64Array.from(transfers)
    transfers.length=0
    parentPort.postMessage({heads,transfers:amounts},[heads.buffer,amounts.buffer])
  }else{
    const flood=land.flow?.packet()
    if(flood)buffers.push(flood.cells.buffer)
    parentPort.postMessage({heads,flood,spills:land.spills,roomEpoch:message.jobs.at(-1).epoch,rooms:parts.length?parts:undefined},buffers)
  }
})
