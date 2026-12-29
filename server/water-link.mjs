import {cell,east,south} from '../src/flow.ts'
import {nearStreams} from '../src/headwaters.ts'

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
  let patch,hadSpills=false,front=-Infinity,frontStep=-1,cut
  const same=(d,old)=>Math.abs(d-old)<.001&&(d>.003)===(old>.003)&&(d===0)===(old===0)
  // Store 32 adjacent cells together. Two presence masks distinguish
  // this scan from the last one, even when only part of a row leaves
  // the view. Zero is a delivered depth and a valid first wait tick.
  const rows=new Map()
  function row(k){
    const id=k>>>5
    let r=rows.get(id)
    if(!r){
      r={before:0,now:0,depth:new Float64Array(32),since:new Float64Array(32)}
      rows.set(id,r)
    }
    return r
  }
  // Link [key, sampled depth, next] records in journal order within
  // each band, then join the bands by rank without copying their cells.
  let pending=new Float64Array(0),offset=-1
  return (f,land,pilot,reset,fast=false)=>{
    if(!land.flow)return
    const {x,z}=pilot,changes=land.p.changes,edits=changes.length,start=patch?.edits??edits
    // A ship can open a bank well beyond the patch under its hull. Track
    // one recent impact per viewer for the duration of a wide crater fill.
    // Both sources are authoritative. Joining never replays the edit history.
    const live=fast&&land.flow.depthAt
    if(live){
      const visible=(u,v)=>Math.abs(x-u)<=256&&Math.abs(z-v)<=256
      if(cut&&(f.tick-cut.tick>=600||!visible(cut.x,cut.z)))cut=undefined
      for(let i=edits-1;i>=start;i--){
        const e=changes[i]
        if(e.drift||!visible(e.x,e.z))continue
        cut={x:e.x,z:e.z,tick:f.tick}
        break
      }
      const hit=f.confirmed
      if(hit?.contact&&hit.strike&&!hit.harvest&&(!cut||hit.hitTick>=cut.tick)){
        const [u,,v]=hit.strike
        if(visible(u,v))cut={x:u,z:v,tick:hit.hitTick}
      }
    }
    const moved=!patch||Math.abs(x-patch.x)>640||Math.abs(z-patch.z)>640
    if(moved||edits!==patch.edits||f.tick-patch.tick>=(fast&&offset<0?4:40)){
      const {cells,ticks}=land.flow.nearby(x,z)
      for(const r of rows.values()){r.before=r.now;r.now=0}
      const rings=new Map()
      // On first sight every cell queues. Reserve some room for a growing
      // bank, and release a large buffer when the viewer moves to dry land.
      const capacity=3*Math.ceil(cells.length/2*1.125)
      if(!patch)pending=new Float64Array(capacity)
      else if(pending.length>Math.max(1536,cells.length*3))pending=new Float64Array(0)
      let n=0,nearby=0
      for(let i=0;i<cells.length;i+=2){
        const k=cells[i],d=cells[i+1],r=row(k),j=k&31,bit=1<<j
        const u=east(k),v=south(k),prior=r.before&bit
        r.now|=bit
        // A changed bed needs a fresh height even at identical depth.
        if(!prior)r.depth[j]=NaN
        else for(let a=start;a<edits;a++){
          const e=changes[a]
          if(Math.abs(u-e.x)<=e.radius+8&&Math.abs(v-e.z)<=e.radius+8){r.depth[j]=NaN;break}
        }
        if(same(d,r.depth[j])){r.since[j]=NaN;continue}
        // Age unsent cells through the distance bands. A constantly changing
        // river underfoot cannot prevent the outer banks from ever arriving.
        if(moved||!prior||Number.isNaN(r.since[j]))r.since[j]=f.tick
        const since=r.since[j]
        const ring=Math.floor(Math.max(Math.abs(u-x),Math.abs(v-z))/64)-Math.floor((f.tick-since)/10)
        if(ring<7)nearby+=2
        if(n===pending.length){
          const larger=new Float64Array(Math.min(capacity,Math.max(1536,n*2)))
          larger.set(pending);pending=larger
        }
        const bucket=rings.get(ring)
        if(bucket){pending[bucket.last+2]=n;bucket.last=n}
        else rings.set(ring,{first:n,last:n})
        pending[n]=k;pending[n+1]=d;n+=3
      }
      for(const [id,r] of rows)if(!r.now)rows.delete(id)
      offset=-1
      for(const rank of [...rings.keys()].sort((a,b)=>b-a)){
        const bucket=rings.get(rank)
        pending[bucket.last+2]=offset
        offset=bucket.first
      }
      const spills=nearbySpills(land.spills,x,z)
      if(!patch||spills.length||hadSpills)f.spills=spills
      hadSpills=!!spills.length
      patch={x,z,edits,ticks,tick:f.tick,nearby}
    }
    const cells=[]
    function put(k,d){
      cells.push(k,d)
      const r=row(k),j=k&31
      r.now|=1<<j
      r.depth[j]=d
      r.since[j]=NaN
    }
    function foreground(x,z,radius){
      for(let a=-radius;a<=radius;a++)for(let b=-radius;b<=radius;b++){
        const k=cell(x+a*4,z+b*4),d=land.flow.depthAt(k)
        if(d===undefined)continue
        const r=row(k),j=k&31
        if(!(r.now&1<<j)||!same(d,r.depth[j]))put(k,d)
      }
    }
    // A full scan can be two seconds apart. Read the 44 m square at the
    // pilot and 28 m at the cut every water step, sharing delivered depths.
    // A rescan or first packet can land on the opposite phase to the
    // solver. Follow its committed tick so a 10 Hz flow doesn't alternate
    // 50 and 150 ms deliveries. Retain the periodic read for stationary
    // solvers while the pilot changes position.
    if(live&&!reset&&(land.flow.ticks!==frontStep||f.tick-front>=2)){
      front=f.tick
      frontStep=land.flow.ticks
      foreground(x,z,5)
      if(cut&&(Math.abs(x-cut.x)>8||Math.abs(z-cut.z)>8))foreground(cut.x,cut.z,3)
    }
    // Start with the closest water on descent. Re-read pending depths
    // on send so a late packet cannot undo a newer foreground sample.
    // Keep the old spill cap of 121+64 cells. At most 121+49 are live,
    // leaving at least 15 slots for old banks, or 70 without spill data.
    const limit=reset?Math.min(patch.nearby,fast?960:8192):f.spills?.length?Math.min(cells.length+128,370):480
    while(offset>=0&&cells.length<limit){
      const k=pending[offset],d=pending[offset+1]
      offset=pending[offset+2]
      if(!Number.isNaN(row(k).since[k&31]))put(k,live?land.flow.depthAt(k)??d:d)
    }
    if(!cells.length&&!f.spills)return
    f.flood={version:1,ticks:live?land.flow.ticks:patch.ticks,cells,sources:[]}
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
      if(!land.knownHeads[i])continue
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
    if(f.tick-tick<2||!land.knownHeads.length)return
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
// Tributaries have their own finite volume and elevations. Never send
// the simulation's momentum array or start a fresh spring on each client.
// Prioritise a new view and reserve half of every patch for older changes.
export function tributaryLink(){
  const sent=new Map(),pending=new Set()
  let anchor,tick=-Infinity,hadEdges=false
  return (f,streams,{x,z})=>{
    if(!streams||f.tick-tick<4)return
    tick=f.tick
    if(!nearStreams(x,z,960)){
      if(anchor){sent.clear();pending.clear();anchor=undefined;hadEdges=false;f.tributaries={cells:[],edges:[],reset:true}}
      return
    }
    const moved=!anchor||Math.abs(x-anchor.x)>512||Math.abs(z-anchor.z)>512
    if(moved){sent.clear();pending.clear();anchor={x,z}}
    const {depth,active,wx,wz}=streams
    const near=[]
    for(const k of active){
      const d=Math.max(Math.abs(wx(k)-x),Math.abs(wz(k)-z))
      if(d>960)continue
      const h=depth[k]>.033?Math.max(34,Math.round(depth[k]*1000)):0
      if(h===(sent.get(k)??0)){pending.delete(k);continue}
      pending.add(k)
      if(d<192)near.push([k,d])
    }
    const cells=[]
    function put(k){
      pending.delete(k)
      const h=depth[k]>.033?Math.max(34,Math.round(depth[k]*1000)):0
      sent.set(k,h);cells.push(k,h)
    }
    for(const [k] of near.sort((a,b)=>a[1]-b[1])){
      if(cells.length>=(moved?512:256))break
      put(k)
    }
    for(const k of pending){
      if(cells.length>=512)break
      put(k)
    }
    const edges=nearbySpills(streams.edges,x,z).slice(0,4*40)
    for(let i=2;i<edges.length;i+=4){
      edges[i]=Math.round(edges[i]*100)/100
      edges[i+1]=Math.round(edges[i+1]*1000)/1000
    }
    if(cells.length||edges.length||hadEdges||moved)f.tributaries={cells,edges,reset:moved}
    hadEdges=!!edges.length
  }
}
export function waterStream(){
  const surface=surfaceLink()
  const tributaries=tributaryLink()
  let caves=waterLink()
  let pending='',preferCaves=false,version=0,part=0,revision,appended,edits,rows,history,rowCount
  function pressure(frame,land,pilot,budget=waterBudget){
    if(!pending){
      const data={tick:frame.tick}
      caves(data,land,pilot)
      if(!data.waterHeads)return
      delete data.tick
      data.waterVersion=++version
      revision=land.p.revision
      appended=land.appended;history=land.p.changes;edits=history.length
      rows=land.p.caves;rowCount=rows.length
      part=0
      const encoded=JSON.stringify(data)
      if(encoded.length<=waterBudget){
        Object.assign(frame,data,{waterRevision:revision})
        return
      }
      pending=encoded
    }
    frame.waterVersion=version;frame.waterIndex=part++;frame.waterRevision=revision
    frame.waterPart=pending.slice(0,budget)
    pending=pending.slice(budget)
    if(!pending)frame.waterEnd=true
  }
  return (frame,land,pilot,reset,fast=false,outstanding)=>{
    tributaries(frame,land.streams,pilot)
    if(pending&&land.p.revision!==revision){
      // A cut can both lower the surface and append cave rows. Neither
      // operation renumbers an existing row. Restarting a long snapshot
      // on every cut prevents either viewer from ever applying its heads.
      // The current map arrives before this fragment on the ordered wire.
      const more=land.p.changes.length
      if(!reset&&rows===land.p.caves&&rows.length>=rowCount&&history===land.p.changes&&
         (more>edits||more===edits&&land.p.revision-revision===land.appended-appended)){
        revision=land.p.revision;appended=land.appended;edits=more;rowCount=rows.length
      }else{
        pending='';caves=waterLink();frame.waterDiscard=true
      }
    }
    // Keep surface credit separate from partial pressure receipts.
    // If the surface has no changes, use the slot for another fragment.
    if(fast&&pending&&!preferCaves){
      surface(frame,land,pilot,reset,true)
      if(frame.flood){preferCaves=true;return}
    }
    // Only use the larger fragment when a windowed client has already
    // acknowledged every previous byte. A slow peer keeps small pieces
    // and surface turns. Never put a large pressure layout and flood
    // patch on the same frame, even if the layout now fits one piece.
    if((fast||preferCaves)&&!reset)pressure(frame,land,pilot,fast&&outstanding===0?3*waterBudget:waterBudget)
    if((!frame.waterPart&&!frame.waterHeads)||fast&&!frame.waterPart)surface(frame,land,pilot,reset,fast)
    if(!fast&&!preferCaves&&!frame.flood&&!reset)pressure(frame,land,pilot)
    preferCaves=!!frame.flood
  }
}
