import {parentPort,workerData,Worker} from 'node:worker_threads'
import {availableParallelism} from 'node:os'
import {once} from 'node:events'
import {floodRooms} from '../src/modules.ts'
import {gradeKey} from '../src/cutter.ts'
import {network,cellId} from '../src/cave-water.ts'
import {routeWave} from '../src/tides.ts'
import {Land} from './land.mjs'
import {localPacket,receiveLocal,receivePressure} from './local-water.mjs'
import {HeadChanges} from './cave-runs.mjs'
import {pressurePool} from './pressure-pool.mjs'

// The coordinator owns the surface. Each pressure worker mirrors its
// current water levels and returns only the amounts actually exchanged.
const pressure=workerData?.pressure
const cells=[],changed=new HeadChanges(),transfers=[]
let land,parts=[],pool,shore,publishDepths
// Only living foundations and cycling airlocks use floodRooms' cross-column
// sample/transfer callbacks. Passive panels still block pressure faces, but
// can be replicated to the disjoint solvers without a second full cell map.
let rooms=false
// Cumulative coordinator wall times. Sample differences across a window
// so cold graph construction stays separate from steady-state physics.
// Shore work runs concurrently. Only its remaining wait is charged here.
const cost={prepareMs:0,surfaceMs:0,shoreWaitMs:0,pressureMs:0,publishMs:0}
// Large Home worlds have two disjoint grids. Advance the offshore grid
// while the coordinator routes the river. Join before pressure or pumps.
// Replay the previous step's committed offshore debits before any new edit.
function shoreLane(initial){
  const worker=new Worker(new URL('./hydrology.mjs',import.meta.url),{workerData:{shore:true}})
  worker.postMessage({initial:{...initial,flood:undefined,streams:undefined}})
  const debits=[]
  const local=land.local,apply=local.exchange.bind(local)
  local.exchange=(x,z,q,head)=>{
    const actual=apply(x,z,q,head)
    debits.push(x,z,actual)
    return actual
  }
  let rows,dirty=false
  return {
    // On a regional inland step, leave distant shore cells on the
    // global clock. Do not skip edits, hulls, equipment or an outstanding
    // pressure debit. The guard covers the entire 1.6 km pressure view.
    advance(job){
      const {focus,edits,wakes}=job
      if(focus?.length&&!rooms&&!job.parts&&!edits&&!debits.length&&
         !wakes?.some(([x,z])=>local.owns(x,z))&&
         focus.every(([x,z])=>!local.owns(Math.abs(x)+1600,Math.abs(z)+1600)))return
      return this.step(job)
    },
    publish(storage){
      // A connected passage can reach the offshore grid even when the
      // surface didn't step. Publish those exchanges in this same batch.
      if(!dirty&&!debits.length)return
      dirty=false
      return localPacket(local,storage)
    },
    async step({edits,wakes,seconds,hour,wind}){
      const reply=once(worker,'message')
      worker.postMessage({edits,wakes,seconds,hour,wind,parts,debits,rows},rows?[rows.buffer]:[])
      debits.length=0
      const [packet]=await reply
      receiveLocal(local,packet,false)
      dirty=true
      rows=packet.rows
    },
    async close(){
      const done=once(worker,'exit')
      worker.postMessage(null)
      await done
    }
  }
}
function advanceShore({debits,parts,edits,wakes,seconds,hour,wind,rows}){
  const local=land.local
  for(let i=0;i<debits.length;i+=3){
    if(local.exchange(debits[i],debits[i+1],debits[i+2])!==debits[i+2])throw Error('Inconsistent offshore exchange')
  }
  land.p.modules=parts
  if(edits)for(const e of edits)land.deform(e.x,e.z,e.radius,e.depth,e.drift)
  for(const [x,z,,force] of wakes??[])if(local.owns(x,z))local.disturb(x,z,force/.04)
  local.step(.1,seconds,hour,wind)
  const packet=localPacket(local,rows)
  parentPort.postMessage(packet,[packet.rows.buffer])
}
function exchange(x,z,request,head){
  const newCell=pressure&&land.local.owns(x,z)&&!land.local.lookup(x,z)
  const q=land.exchange(x,z,request,head)
  if(pressure&&(q||newCell))transfers.push(x,z,q)
  return q
}
async function advance(job){
  const start=performance.now()
  const {hydro,cave,edits,runs,parts:updated,reset,surface}=job
  // The game has reserved these exact amounts at an idle batch boundary.
  // Apply before advancing either shore or pressure. Never replay in a lane.
  if(!pressure&&job.pours)for(const [x,z,q] of job.pours){
    const actual=land.exchange(x,z,q)
    if(Math.abs(actual-q)>1e-7)throw Error('Inconsistent tanker transfer')
  }
  if(reset){cells.length=0;land.cells.clear();land.graph=undefined}
  if(updated){
    land.p.modules=parts=updated
    land.graph=undefined
    // Only the room solver calls passage(). Avoid a second coordinate
    // map for millions of rows on planets with no pumps or doors.
    rooms=parts.some(m=>m.hp&&(m.k===0||m.k===6&&(m.cycle||m.leaf||m.pump)))
    if(!rooms)land.cells.clear()
    else if(!pressure&&!land.cells.size)for(const c of cells)land.cells.set(cellId(...c),c)
  }
  if(job.cuts){land.p.ice.cuts=job.cuts;land.iceNodes?.clear()}
  if(job.floes)land.p.ice.floes=job.floes
  if(edits)for(const e of edits)land.deform(e.x,e.z,e.radius,e.depth,e.drift)
  for(const g of job.ramps||[]){
    const id=gradeKey(g)
    land.ramps.set(id,g)
    land.graph?.regrade(id)
  }
  if(runs)for(let n=0;n<runs.length;n+=5){
    for(let j=0;j<runs[n+4];j++){
      const row=[runs[n],runs[n+1]+j,runs[n+2],runs[n+3]]
      if(!pressure&&rooms)land.cells.set(cellId(...row),row)
      if(land.graph)land.graph.append(row)
      else cells.push(row)
    }
  }
  const ready=performance.now()
  cost.prepareMs+=ready-start
  const offshore=shore?.advance(job)
  if(pressure){
    if(job.offshore)receivePressure(land.local,job.offshore)
  }else{
    for(const [x,z,yaw,force] of job.wakes??[]){
      if(land.local.owns(x,z)){if(!shore)land.local.disturb(x,z,force/.04)}
      else land.flow?.push(x,z,yaw,force)
    }
    for(const args of job.observations??[])land.local.observe(...args)
    if(!shore)land.local.step(.1,job.seconds,job.hour,job.wind)
  }
  if(land.flow){
    land.seconds=job.seconds
    if(pressure){
      land.p.hydro=hydro
      if(job.tributaries)land.streams.receivePressure(job.tributaries)
      if(surface)land.flow.receive(surface)
    }else{
      const d=land.p.hydro
      d.lock.height=job.lockHeight
      // A coalesced interval has a spring sample only on its last tick.
      // Keep releasing and transporting existing water on every tick.
      for(const run of job.gates){
        if(run.pump!==undefined)d.pump=run.pump
        for(let i=1;i<=run.count;i++)
          routeWave(d,run.rate,run===job.gates.at(-1)&&i===run.count?land.streams.step():undefined)
      }
      job.hydro=d
      land.surfaceStep(job.focus)
    }
  }
  const surfaceDone=performance.now()
  cost.surfaceMs+=surfaceDone-ready
  if(offshore)await offshore
  const joined=performance.now()
  cost.shoreWaitMs+=joined-surfaceDone
  // Pumps and airlocks may transfer across a lane boundary. Use the
  // coordinator's current heads for a single writer in these worlds.
  if(pool&&rooms){await pool.close();pool=undefined}
  if(!pressure&&cave&&rooms){
    // The surface and room transfer must be part of the same worker step.
    floodRooms(parts,(x,y,z)=>land.passage(x,y,z)?.water??land.water(x,z),undefined,
      (x,y,z,q)=>land.graph?.transfer(x,y,z,q)??land.exchange(x,z,q))
  }
  if(pool)await pool.advance(job,land,cells,changed)
  else if(cave){
    land.graph??=network(cells,land.terrain,parts,i=>changed.add(i),land.ramps)
    land.graph.tick((x,z,col)=>land.water(x,z,true,col),exchange,pressure&&job.overlap?sendDebits:undefined)
  }
  cost.pressureMs+=performance.now()-joined
}
function sendDebits(heads=new Float64Array(0)){
  const amounts=Float64Array.from(transfers)
  transfers.length=0
  parentPort.postMessage({heads,transfers:amounts},[heads.buffer,amounts.buffer])
}
// The game can post the next batch while this one awaits pressure.
// A second message must never advance the shared graph before that join.
let ordered=Promise.resolve()
parentPort.on('message',message=>{ordered=ordered.then(()=>handle(message))})
async function handle(message){
  if(!message){await Promise.all([pool?.close(),shore?.close(),land.flow?.kernel?.close()]);parentPort.close();return}
  if(message.initial){
    if(message.lanes>1)pool=pressurePool(message.initial,message.lanes)
    land=new Land(message.initial,{mirror:true})
    if(workerData?.shore)land.flow=land.streams=undefined
    if(!pressure){
      publishDepths=land.flow?.publishDepths()
      if(availableParallelism()>=3)land.flow?.kernel?.parallel()
    }
    if(message.parallelShore&&land.flow&&land.local.water.size)shore=shoreLane(message.initial)
    // The worker owns mutable grids now. Never retain a second startup snapshot.
    delete land.p.flood;delete land.p.fluids;delete land.p.streams
    return
  }
  if(workerData?.shore)return advanceShore(message)
  const wakeRevision=land.flow?.wakeRevision
  for(let i=0;i<message.jobs.length;i++){
    const job=message.jobs[i],next=message.jobs[i+1]
    // Pass two moves water only between caves. Give the coordinator
    // the final surface debits after pass one. The next surface step
    // can start even when it too needs pressure (catch-up). Each lane
    // serializes requests and keeps its dirty heads until the last join
    // before a topology change, publication or checkpoint.
    if(pool&&job.cave&&next&&!next.parts&&!next.runs&&!next.edits&&!next.ramps)job.overlap=true
    await advance(job)
    // Each pressure request contains one job. The next request is queued
    // behind this handler, so it cannot read the graph mid-pass.
    if(pressure&&job.overlap)return
  }
  const publishing=performance.now()
  const heads=changed.pack(cells)
  if(pressure)sendDebits(heads)
  else{
    const buffers=[heads.buffer]
    const local=shore?shore.publish(message.shore):localPacket(land.local,message.shore)
    const editsThrough=message.jobs.at(-1).editsThrough
    const unusedShore=local?undefined:message.shore
    if(unusedShore)buffers.push(unusedShore.buffer)
    if(local)buffers.push(local.rows.buffer)
    const flood=publishDepths?.(message.surface)
    if(flood){
      buffers.push(flood.cells.buffer,flood.added.buffer)
      // An older reply can be overtaken by a dig on the main thread.
      // Resend the ordered boundary on the batch that catches that dig,
      // even when the dig was offshore and left the basin unchanged.
      if(land.flow.wakeRevision!==wakeRevision||message.jobs.some(job=>job.edits))
        flood.sources=land.flow.sourceKeys()
    }
    const streams=land.streams?.packet()
    if(streams){
      const {ticks,stored,entered,spill,wave,exited,pump}=land.p.hydro
      streams.river={ticks,stored,entered,spill,wave,exited}
      streams.pump=pump
      buffers.push(streams.rows.buffer)
    }
    cost.publishMs+=performance.now()-publishing
    parentPort.postMessage({heads,local,unusedShore,editsThrough,flood,streams,cost,parallel:!!pool,spills:land.spills,roomEpoch:message.jobs.at(-1).epoch,rooms:parts.length?parts:undefined},buffers)
  }
}
