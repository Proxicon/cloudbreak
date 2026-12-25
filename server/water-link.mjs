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
  return (f,land,pilot,reset,fast=false)=>{
    if(!land.flow)return
    const {x,z}=pilot,edits=land.p.changes.length
    const moved=!patch||Math.abs(x-patch.x)>640||Math.abs(z-patch.z)>640
    if(moved||edits!==patch.edits||f.tick-patch.tick>=(fast&&offset>=pending.length?4:40)){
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
    const limit=reset?Math.min(patch.nearby,fast?960:8192):f.spills?.length?128:480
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

// Split the append-only journal into small blocks with spatial bounds.
// Uniform heads in a block remain one run even for 16 different viewers.
// A wet or dry change only invalidates the blocks containing those rows.
const indices=new WeakMap()
function pressureBlocks(land){
  let cache=indices.get(land)
  if(!cache){cache={blocks:[],revision:-1};indices.set(land,cache)}
  if(cache.revision===land.wetRevision)return cache.blocks
  cache.revision=land.wetRevision
  const rows=land.p.caves
  for(let b=0;b*1024<rows.length;b++){
    if(cache.blocks[b]&&land.dirtyBlocks&&!land.dirtyBlocks.has(b))continue
    const runs=[],end=Math.min(rows.length,(b+1)*1024)
    let left=Infinity,right=-Infinity,near=Infinity,far=-Infinity
    for(let i=b*1024;i<end;i++){
      if(!(land.knownHeads?land.knownHeads[i]:land.wetRows.has(i)))continue
      const [x,,z,h]=rows[i]
      left=Math.min(left,x);right=Math.max(right,x)
      near=Math.min(near,z);far=Math.max(far,z)
      const n=runs.length
      if(n&&runs[n-1]===h&&runs[n-3]+runs[n-2]===i)runs[n-2]++
      else runs.push(i,1,h)
    }
    cache.blocks[b]={left,right,near,far,runs}
  }
  land.dirtyBlocks?.clear()
  return cache.blocks
}

export function waterLink(){
  let revision=-1,x=Infinity,z=Infinity,tick=-Infinity
  let previous=[],levels=[]
  return (f,land,pilot)=>{
    if(f.tick-tick<2||!land.wetRows.size)return
    if(revision===land.wetRevision&&Math.abs(pilot.x-x)<=256&&Math.abs(pilot.z-z)<=256)return
    revision=land.wetRevision;x=pilot.x;z=pilot.z;tick=f.tick
    const groups=new Map(),runs=[],heads=[]
    function add(i,count,h){
      let id=groups.get(h)
      if(id===undefined){id=heads.length;groups.set(h,id);heads.push(h)}
      const n=runs.length
      if(n&&runs[n-1]===id&&runs[n-3]+runs[n-2]===i)runs[n-2]+=count
      else runs.push(i,count,id)
    }
    for(const b of pressureBlocks(land)){
      if(b.right*4<x-1600||b.left*4>x+1600||b.far*4<z-1600||b.near*4>z+1600)continue
      const all=b.left*4>=x-1600&&b.right*4<=x+1600&&b.near*4>=z-1600&&b.far*4<=z+1600
      for(let j=0;j<b.runs.length;j+=3){
        const i=b.runs[j],n=b.runs[j+1],h=b.runs[j+2]
        if(all)add(i,n,h)
        else for(let k=i;k<i+n;k++){
          const row=land.p.caves[k]
          if(Math.abs(4*row[0]-x)<=1600&&Math.abs(4*row[2]-z)<=1600)add(k,1,h)
        }
      }
    }
    if(runs.length!==previous.length||runs.some((v,i)=>v!==previous[i])){
      f.waterRuns=previous=runs
    }else if(heads.length===levels.length&&heads.every((v,i)=>v===levels[i]))return
    f.waterHeads=levels=heads
  }
}

// A single large WebSocket message blocks all later poses, even if the
// server's TCP buffer drains into a proxy. Alternate surface patches with
// receipt-paced fragments of a complete, atomic cave pressure update.
export const waterBudget=8192
export function waterStream(){
  const surface=surfaceLink()
  let caves=waterLink()
  let pending='',preferCaves=false,version=0,part=0,revision
  function pressure(frame,land,pilot){
    if(!pending){
      const data={tick:frame.tick}
      caves(data,land,pilot)
      if(!data.waterHeads)return
      delete data.tick
      data.waterVersion=++version
      data.waterRevision=revision=land.p.revision
      part=0
      const encoded=JSON.stringify(data)
      if(encoded.length<=waterBudget){
        Object.assign(frame,data)
        return
      }
      pending=encoded
    }
    frame.waterVersion=version;frame.waterIndex=part++;frame.waterRevision=revision
    frame.waterPart=pending.slice(0,waterBudget)
    pending=pending.slice(waterBudget)
    if(!pending)frame.waterEnd=true
  }
  return (frame,land,pilot,reset,fast=false)=>{
    if(pending&&land.p.revision!==revision){
      pending='';caves=waterLink();frame.waterDiscard=true
    }
    if((fast||preferCaves)&&!reset)pressure(frame,land,pilot)
    if((!frame.waterPart&&!frame.waterHeads)||fast&&!frame.waterPart)surface(frame,land,pilot,reset,fast)
    if(!fast&&!preferCaves&&!frame.flood&&!reset)pressure(frame,land,pilot)
    preferCaves=!!frame.flood
  }
}
