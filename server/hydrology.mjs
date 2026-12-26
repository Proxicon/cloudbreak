import {parentPort,workerData} from 'node:worker_threads'
import {floodRooms} from '../src/modules.ts'
import {gradeKey} from '../src/cutter.ts'
import {network,cellId} from '../src/cave-water.ts'
import {Land} from './land.mjs'
import {localPacket,receivePressure} from './local-water.mjs'
import {HeadChanges} from './cave-runs.mjs'
import {pressurePool} from './pressure-pool.mjs'

// The coordinator owns the surface. Each pressure worker mirrors its
// current water levels and returns only the amounts actually exchanged.
const pressure=workerData?.pressure
const cells=[],changed=new HeadChanges(),transfers=[]
let land,parts=[],pool
function exchange(x,z,request,head){
  const newCell=pressure&&land.local.owns(x,z)&&!land.local.lookup(x,z)
  const q=land.exchange(x,z,request,head)
  if(pressure&&(q||newCell))transfers.push(x,z,q)
  return q
}
async function advance(job){
  const {hydro,cave,edits,runs,parts:updated,reset,surface}=job
  if(reset){cells.length=0;land.cells.clear();land.graph=undefined}
  if(updated){land.p.modules=parts=updated;land.graph=undefined}
  if(job.cuts){land.p.ice.cuts=job.cuts;land.iceNodes?.clear()}
  if(job.floes)land.p.ice.floes=job.floes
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
  if(pressure){
    if(job.offshore)receivePressure(land.local,job.offshore)
  }else{
    for(const [x,z,yaw,force] of job.wakes??[]){
      if(land.local.owns(x,z))land.local.disturb(x,z,force/.04)
      else land.flow?.push(x,z,yaw,force)
    }
    for(const args of job.observations??[])land.local.observe(...args)
    land.local.step(.1,job.seconds,job.hour,job.wind)
  }
  if(land.flow){
    land.seconds=job.seconds
    land.p.hydro=hydro
    land.streams.step()
    if(!pressure)land.surfaceStep()
    else if(surface)land.flow.receive(surface)
  }
  // Pumps and airlocks may transfer across a lane boundary. Use the
  // coordinator's current heads for a single writer in these worlds.
  if(pool&&parts.length){await pool.close();pool=undefined}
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
    land=new Land(message.initial,{mirror:true})
    return
  }
  for(const job of message.jobs)await advance(job)
  const heads=changed.pack(cells)
  const buffers=[heads.buffer]
  if(pressure){
    const amounts=Float64Array.from(transfers)
    transfers.length=0
    parentPort.postMessage({heads,transfers:amounts},[heads.buffer,amounts.buffer])
  }else{
    const local=localPacket(land.local,message.shore),editsThrough=message.jobs.at(-1).editsThrough
    if(local)buffers.push(local.rows.buffer)
    const flood=land.flow?.mirrorPacket(message.surface)
    if(flood)buffers.push(flood.cells.buffer)
    parentPort.postMessage({heads,local,editsThrough,flood,spills:land.spills,roomEpoch:message.jobs.at(-1).epoch,rooms:parts.length?parts:undefined},buffers)
  }
})
