import {east,south} from '../src/flow.ts'

// Keep the strongest visible spill edges, as in the whitewater renderer.
function nearbySpills(edges,x,z){
  const order=[],spills=[]
  for(let i=0;i<edges.length;i+=4){
    const dx=east(edges[i])-x,dz=south(edges[i])-z
    if(Math.abs(dx)<430&&Math.abs(dz)<430)
      order.push({i,score:edges[i+2]*edges[i+3]/(500+dx*dx+dz*dz)})
  }
  for(const {i} of order.sort((a,b)=>b.score-a.score).slice(0,88))
    spills.push(edges[i],edges[i+1],edges[i+2],edges[i+3])
  return spills
}

// Remember the depth actually delivered to this browser. Slow changes
// accumulate, and crossing a wet/dry boundary always reaches the renderer.
export function surfaceLink(){
  let patch,depths=new Map(),waiting=new Map(),pending=[],offset=0,hadSpills=false
  return (f,land,pilot,reset)=>{
    if(!land.flow)return
    const {x,z}=pilot,edits=land.p.changes.length
    const moved=!patch||Math.abs(x-patch.x)>640||Math.abs(z-patch.z)>640
    if(moved||edits!==patch.edits||f.tick-patch.tick>=40){
      const {cells,ticks}=land.flow.nearby(x,z)
      const next=new Map(),rings=new Map(),queued=new Map()
      const changes=land.p.changes.slice(patch?.edits??edits)
      for(let i=0;i<cells.length;i+=2){
        const k=cells[i],d=cells[i+1],old=depths.get(k)
        const u=east(k),v=south(k)
        // A changed bed needs a fresh height even at identical depth.
        if(old!==undefined&&!changes.some(e=>Math.abs(u-e.x)<=e.radius+8&&Math.abs(v-e.z)<=e.radius+8)){
          next.set(k,old)
          if(Math.abs(d-old)<.001&&(d>.003)===(old>.003)&&(d===0)===(old===0))continue
        }
        // Age unsent cells through the distance bands. A constantly changing
        // river underfoot cannot prevent the outer banks from ever arriving.
        const since=moved?f.tick:waiting.get(k)??f.tick
        queued.set(k,since)
        const ring=Math.floor(Math.max(Math.abs(u-x),Math.abs(v-z))/64)-Math.floor((f.tick-since)/10)
        let bucket=rings.get(ring)
        if(!bucket)rings.set(ring,bucket=[])
        bucket.push(k,d)
      }
      depths=next
      waiting=queued
      pending=[]
      let nearby=0
      for(const i of [...rings.keys()].sort((a,b)=>a-b)){
        for(const value of rings.get(i))pending.push(value)
        if(i<7)nearby=pending.length
      }
      offset=0
      const spills=nearbySpills(land.spills,x,z)
      if(!patch||spills.length||hadSpills)f.spills=spills
      hadSpills=!!spills.length
      patch={x,z,edits,ticks,tick:f.tick,nearby}
    }
    if(offset>=pending.length&&!f.spills)return
    // Small independent patches can be drawn immediately during descent.
    // Start with the closest cells within the 448 m spray margin. Bring the
    // remaining 1.6 km patch in behind movement, even on a flooded landing.
    const limit=reset?Math.min(patch.nearby,8192):f.spills?.length?128:480
    const cells=pending.slice(offset,offset+limit)
    for(let i=0;i<cells.length;i+=2){
      depths.set(cells[i],cells[i+1])
      waiting.delete(cells[i])
    }
    offset+=cells.length
    if(offset===pending.length){pending=[];offset=0}
    f.flood={version:1,ticks:patch.ticks,cells,sources:[]}
  }
}

// Solver partitions discover rows in different orders. Sort the append-only
// membership once per change, shared by all pilots, to recover contiguous runs.
const sorted=new WeakMap()
function ordered(land){
  let rows=sorted.get(land.wetRows)
  if(rows?.length!==land.wetRows.size){
    rows=Uint32Array.from(land.wetRows).sort()
    sorted.set(land.wetRows,rows)
  }
  return rows
}

// Water pressure is common to thousands of cells in a connected basin.
// Send the membership once, then only the changing levels. A new layout
// (including an empty one) atomically replaces the last on this socket.
export function waterLink(){
  let revision=-1,x=Infinity,z=Infinity,tick=-Infinity
  let previous=[],levels=[]
  return (f,land,pilot)=>{
    if(f.tick-tick<10||!land.wetRows.size)return
    if(revision===land.wetRevision&&Math.abs(pilot.x-x)<=256&&Math.abs(pilot.z-z)<=256)return
    revision=land.wetRevision;x=pilot.x;z=pilot.z;tick=f.tick
    const groups=new Map(),runs=[],heads=[]
    for(const i of ordered(land)){
      const row=land.p.caves[i]
      if(Math.abs(4*row[0]-x)>1600||Math.abs(4*row[2]-z)>1600)continue
      const h=row[3]
      let id=groups.get(h)
      if(id===undefined){id=heads.length;groups.set(h,id);heads.push(h)}
      const n=runs.length
      if(n&&runs[n-1]===id&&runs[n-3]+runs[n-2]===i)runs[n-2]++
      else runs.push(i,1,id)
    }
    if(runs.length!==previous.length||runs.some((v,i)=>v!==previous[i])){
      f.waterRuns=previous=runs
    }else if(heads.every((v,i)=>v===levels[i]))return
    f.waterHeads=levels=heads
  }
}

// A single large WebSocket message blocks all later poses, even if the
// server's TCP buffer drains into a proxy. Alternate surface patches with
// receipt-paced fragments of a complete, atomic cave pressure update.
export const waterBudget=8192
export function waterStream(){
  const surface=surfaceLink(),caves=waterLink()
  let pending='',preferCaves=false
  function pressure(frame,land,pilot){
    if(!pending){
      const data={tick:frame.tick}
      caves(data,land,pilot)
      if(!data.waterHeads)return
      delete data.tick
      const encoded=JSON.stringify(data)
      if(encoded.length<=waterBudget){
        Object.assign(frame,data)
        return
      }
      pending=encoded
    }
    frame.waterPart=pending.slice(0,waterBudget)
    pending=pending.slice(waterBudget)
    if(!pending)frame.waterEnd=true
  }
  return (frame,land,pilot,reset)=>{
    if(preferCaves&&!reset)pressure(frame,land,pilot)
    if(!frame.waterPart&&!frame.waterHeads)surface(frame,land,pilot,reset)
    if(!preferCaves&&!frame.flood&&!reset)pressure(frame,land,pilot)
    preferCaves=!!frame.flood
  }
}
