import {east,south} from '../src/flow.ts'
import {surfaceCell,packSurface} from '../src/orbital-surface.js'
import {receipts} from './receipts.mjs'

// Build the visible water coverage once per observed planet, outside the
// saved state. Both the ordinary solver and worker publish into Land.
// Keep the scan incremental, including on a cold join to a large flood.
const maps=new WeakMap()
const scanLimit=32768
function* sampleWater(land,beds,prior){
  const cells=new Map(),{flow,local,streams}=land
  let budget=scanLimit
  function add(x,z,h,wet){
    const key=surfaceCell(x,z)
    let bin=cells.get(key)
    if(!bin){bin={height:0,count:0};cells.set(key,bin)}
    if(wet){bin.height+=h;bin.count++}
  }
  // Rain, finite river reaches and craters. A drained 4 m square is
  // absent on the next pass, so a pond may recede as well as expand.
  if(flow){
    const n=flow.wetCount
    for(let i=0;i<n;i++){
      const h=flow.wetSurface(i)
      if(h!==-Infinity){
        const k=flow.wetKey(i)
        add(east(k),south(k),h,true)
      }
      if(!--budget){yield;budget=scanLimit}
    }
  }
  for(const c of local.water.values()){
    if(!c.sea&&!c.lid&&(c.h>.003||!local.inland&&c.bed<.6))
      add(c.x,c.z,c.bed+c.h,c.h>.003)
    if(!--budget){yield;budget=scanLimit}
  }
  if(streams)for(const k of streams.active){
    const d=streams.depth[k]
    if(d>.033)add(streams.wx(k),streams.wz(k),streams.read(k)+d,true)
    if(!--budget){yield;budget=scanLimit}
  }
  const packed=new Map()
  for(const [key,bin] of cells){
    packed.set(key,packSurface(bin.count?bin.height/bin.count:0,bin.count))
    if(!--budget){yield;budget=scanLimit}
  }
  // Beacon Reservoir and the dam wave are analytic surfaces, separate
  // from the finite grid. Cache only static bed samples, never water.
  if(flow){
    let cold=512
    for(const [x,z,h] of land.riverSurface()){
      const key=surfaceCell(x,z)
      let bed=beds.get(key)
      if(bed===undefined){
        bed=land.terrain.vertex(x/4,z/4)
        beds.set(key,bed)
        if(!--cold){yield;cold=512}
      }
      if(h>bed+.033)packed.set(key,packSurface(h,64))
      if(!--budget){yield;budget=scanLimit}
    }
  }
  // Identify an unchanged coverage map once. Sixteen stationary viewers
  // should not each have to compare the same dry or settled catchment.
  if(prior?.size===packed.size){
    for(const [key,value] of packed){
      if(prior.get(key)!==value)return packed
      if(!--budget){yield;budget=scanLimit}
    }
    return prior
  }
  return packed
}

function surface(land,tick,force){
  let s=maps.get(land)
  if(!s){
    s={tick:-Infinity,beds:new Map(),through:land.p.changes.length}
    maps.set(land,s)
  }
  if(s.tick===tick)return s.latest
  // The world keeps running without observers. A returning pilot must
  // not receive a stale flood while the new scan is still in progress.
  if(tick-s.tick>20){
    s.latest=undefined
    s.scan=undefined
  }
  const edits=land.p.changes
  if(!s.scan){
    if(!force&&tick-s.tick<5&&s.through===edits.length)return s.latest
    // Bed samples belong to the edited 4 m grid. A small blast should
    // not evict the rest of the reservoir during an active salvo.
    if(edits.length<s.through||edits.length-s.through>64)s.beds.clear()
    else if(s.beds.size)for(let i=s.through;i<edits.length;i++){
      const {x,z,radius}=edits[i]
      if(radius>1024){s.beds.clear();break}
      for(let a=Math.floor((x-radius)/32);a<=Math.floor((x+radius)/32);a++)
        for(let b=Math.floor((z-radius)/32);b<=Math.floor((z+radius)/32);b++)
          s.beds.delete(surfaceCell(a*32,b*32))
    }
    s.through=edits.length
    s.scan=sampleWater(land,s.beds,s.latest?.cells)
    s.processed=land.solver?land.waterSample?.edits??0:s.through
  }
  s.tick=tick
  const step=s.scan.next()
  if(step.done){
    s.latest={cells:step.value,tick,editsThrough:s.processed}
    s.scan=undefined
  }
  return s.latest
}

// Iterate over complete, immutable scans. A slow observer can skip to
// the newest scan after finishing a delta without losing dry updates.
function* difference(before,after){
  for(const [k,v] of after)yield before?.get(k)===v?null:[k,v]
  if(before)for(const k of before.keys())yield after.has(k)?null:[k,0]
}
function waterDelta(cursor,latest,capacity,part){
  if(!latest||latest===cursor.sent)return
  if(!cursor.delta){
    if(cursor.sent?.cells===latest.cells){
      cursor.sent=latest
      return
    }
    cursor.target=latest
    cursor.delta=difference(cursor.sent?.cells,latest.cells)
  }
  const rows=[]
  for(let i=0;i<4096&&rows.length<capacity*2;i++){
    const step=cursor.delta.next()
    if(step.done){
      cursor.sent=cursor.target
      cursor.delta=undefined
      break
    }
    if(step.value)rows.push(...step.value)
  }
  if(rows.length){
    part.cells=rows
    part.sample=cursor.target.tick
    part.editsThrough=cursor.target.editsThrough
  }
}

function remoteData(cursor,p,part){
  // Only the remote surface, never that body's pilots, sites, fleet,
  // underground map or inventory. Preserve the order of erosion pairs.
  if(part.start)part.generator=p.geology.version
  if(cursor.preserved<p.geology.preserved.length){
    part.from=cursor.preserved
    part.preserved=p.geology.preserved.slice(cursor.preserved,cursor.preserved+192)
    cursor.preserved+=part.preserved.length
    if(cursor.preserved<p.geology.preserved.length)part.preserving=true
  }
  // Replay the journal once against the completed legacy preservation mask.
  if(!part.preserving&&cursor.edits<p.changes.length){
    part.offset=cursor.edits
    part.changes=[]
    for(const e of p.changes.slice(cursor.edits,cursor.edits+24))
      part.changes.push([e.x,e.z,e.radius,e.depth,...(e.drift??[])])
    cursor.edits+=part.changes.length
  }
  const sky=p.sky
  if(cursor.sky!==sky){
    const {tick,windTicks,hour,cycle,paused,wind}=sky
    part.sky={tick,windTicks,hour,cycle,paused,wind}
    cursor.sky=sky
  }
}

// A separate receipt window lets movement, local water and the visual
// overlay each keep advancing if one of the other queues is backed up.
export function orbitalLink(){
  const credit=receipts(),cursors=new Map()
  return {
    ack(id){credit.ack(id,id,true)},
    publish(frame,lands,pilot,reset=false){
      if(reset){credit.clear();cursors.clear()}
      if(!credit.available(true))return
      const active=frame.planet,targets=[]
      if(pilot.y>=1500)targets.push(active)
      // Looking across the lunar route must not create an unvisited world.
      if(active===7)targets.push(0)
      else if(active===0&&lands.has(7))targets.push(7)
      const drop=[]
      for(const id of cursors.keys())if(!targets.includes(id)){
        drop.push(id);cursors.delete(id)
      }
      if(!targets.length&&!drop.length&&!reset)return
      const bodies=[]
      for(const id of targets){
        const land=lands.get(id)
        if(!land)continue
        const p=land.p,remote=active!==id
        let cursor=cursors.get(id)
        const part={id,seed:p.seed}
        if(!cursor||cursor.land!==land||cursor.edits>p.changes.length){
          cursor={land,edits:0,preserved:0}
          cursors.set(id,cursor)
          part.start=true
        }
        if(remote)remoteData(cursor,p,part)
        else{
          // The regular map already carries all local terrain changes.
          cursor.edits=p.changes.length;cursor.preserved=p.geology.preserved.length
          cursor.sky=undefined
        }
        const latest=surface(land,frame.tick,reset)
        if(!part.preserving&&(!remote||cursor.delta||cursor.edits>=(latest?.editsThrough??0)))
          waterDelta(cursor,latest,targets.length===1?288:144,part)
        if(cursor.sent&&cursor.reported!==cursor.sent.editsThrough&&part.sample==null){
          part.sample=cursor.sent.tick
          part.editsThrough=cursor.sent.editsThrough
        }
        if(part.editsThrough!=null)cursor.reported=part.editsThrough
        if(id===0&&latest&&latest!==cursor.hydro){
          const {stored,wave,lock}=p.hydro
          const hydro={stored:Math.round(stored/250000)*250000,
            wave:wave.map(v=>Math.round(v/2500)*2500),lock:{height:Math.round(lock.height*4)/4}}
          const key=JSON.stringify(hydro)
          if(key!==cursor.profile)part.hydro=hydro
          cursor.hydro=latest;cursor.profile=key
        }
        if(!cursor.ready&&cursor.sent&&cursor.edits===p.changes.length&&cursor.preserved===p.geology.preserved.length)
          part.ready=cursor.ready=true
        if(part.start||part.ready||part.sample!=null||part.changes||part.preserved||part.sky||part.hydro)bodies.push(part)
      }
      if(!reset&&!bodies.length&&!drop.length)return
      const packet={base:credit.base,reset:reset||undefined,drop:drop.length?drop:undefined,bodies}
      packet.update=credit.send(JSON.stringify(packet).length)
      frame.orbitalSurface=packet
    }
  }
}
