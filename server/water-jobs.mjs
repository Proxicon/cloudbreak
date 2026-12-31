import {availableParallelism} from 'node:os'
import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
import {signature} from '../src/cave-water.ts'
import {receiveLocal} from './local-water.mjs'
import {packCaves} from './cave-runs.mjs'
import {advanceGate} from '../src/tides.ts'
import {waterSchedule} from './water-schedule.mjs'

// The game owns collisions, edits and saves. The worker owns both sides of
// water exchange. Publish a completed surface and its cave heads together.
// Never queue a copy of the whole planet for each tick.
export function waterJobs(land,lanes=land.cells.size>=16384&&land.p.id===0?
  Math.min(3,Math.max(1,availableParallelism()-1)):1,
  parallelShore=land.p.id===0&&land.flow.wetCount>=65536&&land.local.water.size>=8192&&availableParallelism()>=3){
  const p=land.p
  const large=p.id===0&&land.flow.wetCount>=131072
  const capacity=large?6:12,schedule=waterSchedule(land)
  let regional=0,regionalPressure=0
  const worker=new Worker(new URL('./hydrology.mjs',import.meta.url))
  const initial={id:p.id,seed:p.seed,geology:p.geology,changes:p.changes,fluids:land.local.save(),ice:p.ice,hydro:p.hydro,streams:land.streams?.save(),flood:land.flow?.packet()}
  worker.postMessage({initial,lanes,parallelShore},initial.flood?[initial.flood.cells.buffer]:[])
  const receiveDepths=land.flow?.subscribeDepths()
  let edits=p.changes.length,grades=0,count=0,panels
  const waiting=[],inFlight=[],spare=[]
  const queue=[],wakes=[],observations=[]
  // Keep gate time and player commands on the game clock. Even a long
  // stall needs only one run per change of release rate or pump command.
  const gates=[],pours=[]
  let drainUntil=-1
  let pumpEpoch=land.pumpEpoch
  let climate,cuts
  let running=0,completed=0,coalesced=0,lastProgress=Date.now(),batchMs=0
  let costs,applyMs=0,activeLanes=lanes
  // Bound both posted batches and work waiting here. If the simulation
  // outruns the worker, leave one live sample behind the accepted jobs.
  // Its cursors stay put until capture, so every cut, grade, observation
  // and wake since the last accepted job accompanies the latest clock.
  let processed,steps=0,pressureSteps=0
  let deferred=false,deferredCave=false,epoch=0
  // Only user changes invalidate the pending chamber simulation. A reply
  // to a prior door command must not open a newly closed door.
  const panelKey=()=>signature(p.modules||[])+';'+(p.modules||[]).filter(m=>m.k===6).map(m=>[m.cycle,m.leaf].join()).join('|')
  function capture(){
    const key=panelKey()
    const job={seconds:land.seconds,cave:deferredCave||land.waterTick%2===1}
    if(pours.length)job.pours=pours.splice(0)
    if(land.flow){
      job.focus=schedule(running+queue.length,job.cave)
      job.gates=gates.splice(0)
      job.lockHeight=p.hydro.lock.height
      job.pumpEpoch=pumpEpoch
    }
    job.hour=climate?.hour;job.wind=climate?.wind
    if(wakes.length)job.wakes=wakes.splice(0)
    if(observations.length)job.observations=observations.splice(0)
    if(p.id===2){
      if(cuts!==climate.cuts){cuts=climate.cuts;job.cuts=cuts}
      job.floes=climate.floes
    }
    if(key!==panels){job.parts=structuredClone(p.modules||[]);panels=key;epoch++}
    job.epoch=epoch
    if(edits<p.changes.length){
      job.edits=p.changes.slice(edits)
      edits=p.changes.length
    }
    if(grades<p.ramps?.length){
      job.ramps=p.ramps.slice(grades)
      grades=p.ramps.length
    }
    if(count<p.caves.length){
      job.runs=packCaves(p.caves,count,true)
      count=p.caves.length
    }
    job.editsThrough=edits
    job.rowsThrough=count;job.gradesThrough=grades
    job.queued=performance.now()
    queue.push(job)
  }
  // The game has applied these full snapshots before the next dispatch.
  // Give the worker their backing storage back, never a checkpoint buffer.
  // Queue at most one batch behind the current solve. Neither planet
  // needs to wait for the game's event loop to consume a large mirror
  // before starting its next step. The worker commits the batches in order.
  function dispatch(){
    if(inFlight.length>=2||!queue.length)return
    const jobs=queue.splice(0,large?2:4)
    const {shore,surface}=spare.pop()??{}
    running+=jobs.length
    inFlight.push({length:jobs.length,pressure:jobs.filter(j=>j.cave).length,
      focused:jobs.filter(j=>j.focus).length,focusedPressure:jobs.filter(j=>j.focus&&j.cave).length,
      through:jobs.at(-1),oldest:jobs[0].queued,started:performance.now()})
    const buffers=jobs.filter(j=>j.runs).map(j=>j.runs.buffer)
    if(shore)buffers.push(shore.buffer)
    if(surface)buffers.push(surface.buffer)
    worker.postMessage({jobs,shore,surface},buffers)
  }
  worker.on('message',({heads,flood,streams,spills,rooms,roomEpoch,local,unusedShore,editsThrough,cost,parallel})=>{
    const applying=performance.now()
    activeLanes=parallel?lanes:1
    costs=cost
    if(streams){
      land.streams.receive(streams)
      Object.assign(p.hydro,streams.river)
      if(land.pumpEpoch===inFlight[0].through.pumpEpoch)p.hydro.pump=streams.pump
    }
    if(local)receiveLocal(land.local,local,editsThrough<p.changes.length)
    if(rooms&&roomEpoch===epoch&&panels===panelKey()){
      let dirty=false
      for(let i=0;i<rooms.length;i++)for(const field of ['fill','cycle','leaf','pressure']){
        if(p.modules[i][field]!==rooms[i][field]){p.modules[i][field]=rooms[i][field];dirty=true}
      }
      panels=panelKey()
      if(dirty)p.revision++
    }
    if(flood){
      receiveDepths(flood)
      if(flood.sources&&editsThrough===p.changes.length)land.flow.syncSources(flood.sources)
      land.spills=spills
    }
    for(let j=0;j<heads.length;j+=3){
      const end=heads[j]+heads[j+1],h=heads[j+2]
      for(let i=heads[j];i<end;i++){
        p.caves[i][3]=h
        land.noteHead(i)
      }
    }
    if(heads.length)land.wetRevision++
    const {length,pressure,through,started,focused,focusedPressure}=inFlight.shift()
    regional+=focused;regionalPressure+=focusedPressure
    spare.push({shore:local?.rows??unusedShore,surface:flood?.cells})
    steps+=length;pressureSteps+=pressure
    processed={seconds:through.seconds,edits:through.editsThrough,rows:through.rowsThrough,grades:through.gradesThrough}
    land.waterSample={...processed,steps,pressureSteps,at:Date.now()}
    completed+=length;running-=length
    applyMs+=performance.now()-applying
    lastProgress=Date.now();batchMs=Math.round(performance.now()-started)
    if(deferred){capture();deferred=deferredCave=false}
    dispatch()
    if(!running)for(const resolve of waiting.splice(0))resolve()
  })
  // A worker failure must fail the server, never publish a partially
  // simulated save as a successful checkpoint.
  worker.on('error',error=>{throw error})
  land.graph=undefined
  return {
    wake(...args){wakes.push(args)},
    observe(...args){observations.push(args)},
    climate(hour,wind){
      climate={hour,wind}
      // Sample the lid before advanceIce moves floes or fractures a shelf.
      if(p.id===2){climate.cuts=p.ice.cuts;climate.floes=structuredClone(p.ice.floes)}
    },
    get busy(){return running>0},
    get editsPending(){return edits!==p.changes.length},
    acquire(){
      if(!running)return true
      // Hold new batches briefly. Continue accepting in-flight replies and
      // include any intervening edits at the next normal capture.
      drainUntil=land.waterTick+2
      return false
    },
    pour(x,z,q){pours.push([x,z,q])},
    stats(){return {planet:p.id,lanes:activeLanes,cost:{...costs,applyMs},capacity,regional,regionalPressure,pending:running+queue.length+Number(deferred),completed,coalesced,lastProgress,batchMs,pressureSteps,processed,
      oldestMs:running?Math.round(performance.now()-inFlight[0].oldest):0}},
    idle(){return running?new Promise(resolve=>waiting.push(resolve)):Promise.resolve()},
    async close(){
      await this.idle()
      const exit=once(worker,'exit')
      worker.postMessage(null)
      await exit
    },
    step(){
      if(land.flow){
        const rate=advanceGate(p.hydro),last=gates.at(-1)
        const pump=pumpEpoch!==land.pumpEpoch?p.hydro.pump:undefined
        pumpEpoch=land.pumpEpoch
        if(last&&last.rate===rate&&pump===undefined)last.count++
        else gates.push({rate,pump,count:1})
      }
      if(land.waterTick<=drainUntil)return
      if(running+queue.length>=capacity){
        if(deferred)coalesced++
        deferredCave||=land.waterTick%2===1
        deferred=true
        return
      }
      capture()
      dispatch()
    }
  }
}
