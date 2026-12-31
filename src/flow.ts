// Sparse 4 m finite volumes. A cell only exchanges water through a shared edge.
// Unmodified reaches of the stream act as prescribed upstream water levels.
export type Flood = { version: 1; ticks: number; inflow?:number; outflow?:number; cells: number[]; sources: number[] };
// Only private solver and worker buffers use spare capacity. The view ends
// at the last valid value, including after a one-cell extension.
export function mirrorStorage(length:number,prior?:Float64Array){
  if(prior?.length===length)return prior
  if(prior&&prior.byteOffset===0&&prior.buffer.byteLength>=8*length)
    return new Float64Array(prior.buffer,0,length)
  return new Float64Array(length+Math.floor(length/16)).subarray(0,length)
}
export const stride = 8192;
export const cell = (x: number, z: number) => Math.round(x / 4) + 4096 + (Math.round(z / 4) + 4096) * stride;
export const east = (i: number) => ((i % stride) - 4096) * 4;
export const south = (i: number) => ((i >> 13) - 4096) * 4;
export const channel = (z: number) => 660 + Math.sin(z / 310) * 110;
export function natural(x: number, z: number) {
  return Math.abs(x - channel(z)) <= 29;
}
// Cells directly inside the concrete garage can exchange water only through its open bays.
export function regional(x:number,z:number){
 if(z>=3684+180*Math.sin(x/480)+80*Math.sin(x/127))return true
 if(z< -2048&&z>=-4890&&Math.abs(x-channel(z))<117)return true
 return false
}
export function wall(x: number, z: number, u: number, v: number) {
  const inside = (a: number, b: number) => a >= -44 && a <= 4 && b >= -12 && b <= 12;
  if (inside(x, z) !== inside(u, v))
    return Math.max(z, v) !== 16 || x > -6 || Math.min(...[-39, -25, -11].map((a) => Math.abs(a - x))) > 5.7;
  if (x !== u && z > 1700 && z < 3100 && Math.abs(x + 160) <= 8 !== Math.abs(u + 160) <= 8) return true;
  return false;
}
// Preserve the original volume of water, not a prescribed level over a new hole.
export function channelDepths(x:number,z:number,r:number,vertex:(i:number,j:number)=>number){
  const depths:number[]=[]
  if(Math.abs(x-channel(z))<=r*1.4+42)
    for(let j=Math.floor((z-r)/4);j<=Math.ceil((z+r)/4);j++)
      for(let i=Math.floor((x-r)/4);i<=Math.ceil((x+r)/4);i++)
        if(natural(i*4,j*4)&&Math.hypot(i*4-x,j*4-z)<r)
          depths.push(cell(i*4,j*4),Math.max(0,.6-vertex(i,j)))
  return depths
}
type Field=number[]|Float64Array
// Sixteen 4 m cells per tile. Both halves of a packed key use a grid
// origin divisible by 16, including in the negative quadrants.
const tileMask=~(15+15*stride)
type FlowWindow={tiles:Set<number>,wet:number[],coast:number[],sources:number[]}
type Focus=readonly (readonly [number,number])[]
// Keep the shallow budget and the 10 m/s ceiling (one eighth of a 4 m
// cell per 50 ms pass). Above 3.04 m, carry the extra depth at 5 m/s.
// A fixed 38 cm cap throttled deep water to a trickle just inland of the
// coastal weirs. Small gradients still use the head limit. Match server/inland.ts.
function inlandLimit(d:number){
  return d>1.52?Math.min(.19+d*.0625,d*.125):Math.min(.19,d*.249)
}
type InlandKernel={
  reset():void
  bind(size:number,used:number,depth:Field,floor:Field,change:Field):{
    depth:Float64Array,floor:Float64Array,change:Float64Array
  }
  coast?(wet:number[],neighbors:number[],coastal:boolean[],fringe:(i:number)=>void):number
  commit(end:number):number
  run(wet:number[],interior:number[],
    neighbors:number[],fringe:(i:number,spills?:number[])=>void,
    keys:number[],spills:number[]|undefined,limit:number):number
}
export function basin(bed: (x: number, z: number) => number, source = natural,
                      swell?:(x:number,z:number,t:number)=>number,kernel?:InlandKernel) {
  // Sparse outside the flooded area. Within it, adjacent slots replace millions
  // of Map lookups, terrain samples and river tests on every pair of passes.
  const slots = new Map<number,number>(), sources = new Set<number>()
  const keys:number[]=[]
  let floor:Field=[],depth:Field=[],change:Field=[]
  let native=false,unlinked=0
  // Only an actively simulated large basin opts into shared views.
  // Browser, small world and pressure mirrors need no WASM allocation.
  function reserve(size:number){
    if(!kernel||native&&size<=depth.length)return
    const next=kernel.bind(size,keys.length,depth,floor,change)
    depth=next.depth;floor=next.floor;change=next.change;native=true
  }
  const coastalCell:boolean[]=[],channels:boolean[]=[], neighbors:number[]=[], water:number[]=[], incoming:number[]=[]
  const coastWater:number[]=[],interior:number[]=[]
  // Index wet journal positions, not the mutable depth or a generation
  // of the WASM field. Keep source insertion order through removals.
  const wetTiles=new Map<number,number[]>(),sourceTiles=new Map<number,Map<number,number>>()
  let sourceOrder=0
  const active=1,resting=2
  let trackRest=false
  let ticks=0, supplied=0, inflow=0,outflow=0,coastal=false

  function slot(k:number) {
    let i=slots.get(k)
    if(i!==undefined)return i
    i=keys.length
    const x=east(k),z=south(k)
    slots.set(k,i)
    if(native&&i>=depth.length)reserve(i+1)
    else if(!native&&depth instanceof Float64Array&&i>=depth.length){
      // A family mirror can discover a new cell from a local edit before
      // the matching worker publication arrives. Keep that slot writable.
      const next=new Float64Array(Math.max(64,i+(i>>>3)+1))
      next.set(depth);depth=next
    }
    keys.push(k)
    coastalCell.push(z>=3380)
    floor[i]=bed(x,z)
    if(source===natural&&z>=3380&&regional(x,z))coastal=true
    channels.push(source(x,z)||(source===natural&&regional(x,z)))
    depth[i]=-1 // dry fringe. A simulated zero-depth cell still owns its volume.
    change[i]=0
    neighbors.push(-1,-1,-1,-1)
    interior.push(0)
    return i
  }

  function fill(i:number,d:number) {
    if(depth[i]<0){
      if(neighbors[i*4]===-1)unlinked++
      const tile=keys[i]&tileMask
      let rows=wetTiles.get(tile)
      if(!rows)wetTiles.set(tile,rows=[])
      rows.push(water.length)
      water.push(i)
      if(coastalCell[i])coastWater.push(i)
    }
    depth[i]=d
  }

  // Topology depends only on grid coordinates and fixed barriers. Link lazily
  // so the fringe does not recursively allocate the rest of the world.
  function link(i:number) {
    if(depth[i]>=0)unlinked--
    const k=keys[i],x=east(k),z=south(k)
    let a=i*4
    for(const offset of [-1,1,-stride,stride]){
      const j=k+offset,u=east(j),v=south(j)
      const blocked=Math.abs(u)>9216||Math.abs(v)>8448||
        (source===natural&&x<12&&x> -178&&wall(x,z,u,v))
      neighbors[a++]=blocked?-2:slot(j)
    }
  }
  // An inland cell which offered no discharge cannot start flowing until
  // its surface rises or an adjacent surface drops. A change in either
  // direction is committed only after the whole sweep, never mid-pass.
  function wake(i:number,delta:number){
    if(!trackRest)return
    if(delta>0){
      if(interior[i]===resting)interior[i]=active
    }else if(delta<0){
      for(let a=i*4;a<i*4+4;a++){
        const j=neighbors[a]
        if(interior[j]===resting)interior[j]=active
      }
    }
  }
  function resumeAll(){
    if(!trackRest)return
    for(let i=0;i<interior.length;i++)if(interior[i]===resting)interior[i]=active
    trackRest=false
  }
  function addSource(k:number){
    if(sources.has(k))return
    sources.add(k)
    const tile=k&tileMask
    let mouths=sourceTiles.get(tile)
    if(!mouths)sourceTiles.set(tile,mouths=new Map())
    mouths.set(k,sourceOrder++)
  }
  function removeSource(k:number){
    if(sources.delete(k))sourceTiles.get(k&tileMask)!.delete(k)
  }
  function clearSources(){
    sources.clear();sourceTiles.clear();sourceOrder=0
  }
  function admitSource(k:number){
    addSource(k)
    // Source slots are allocated lazily. Choose the coastal clock before
    // the first transfer, including the first tick after deserialisation.
    const z=south(k)
    if(source===natural&&z>=3380&&regional(east(k),z))coastal=true
  }
  function breach(x:number,z:number,r:number,previous?:number[]) {
    if(previous)for(let n=0;n<previous.length;n+=2){
      const k=previous[n],i=slot(k)
      if(depth[i]<0)fill(i,previous[n+1])
      removeSource(k)
    }
    for(let b=Math.floor((z-r)/4)-2;b<=Math.ceil((z+r)/4)+2;b++)
      for(let a=Math.floor((x-r)/4)-2;a<=Math.ceil((x+r)/4)+2;a++){
        const k=cell(a*4,b*4),i=slots.get(k)
        if(i!==undefined){
          const next=bed(a*4,b*4)
          wake(i,next-floor[i]);floor[i]=next
        }
        if((source(a*4,b*4)||source===natural&&regional(a*4,b*4))&&(i===undefined||depth[i]<0))admitSource(k)
      }
  }
  // On an intervening step, solve each shared face touching a selected
  // tile exactly once per donor. The one-cell halo can both supply and
  // receive, but never moves a cell outside that halo. Rebuild the work
  // lists from nearby tiles so a new cut or moving pilot takes effect now.
  function nearbyWindow(focus:Focus):FlowWindow{
    const tiles=new Set<number>()
    for(const [x,z] of focus){
      for(let v=Math.max(-8448,Math.floor((z-300)/64)*64);v<=Math.min(8448,z+300);v+=64)
        for(let u=Math.max(-9216,Math.floor((x-300)/64)*64);u<=Math.min(9216,x+300);u+=64)
          tiles.add(cell(u,v))
    }
    const search=new Set(tiles)
    for(const tile of tiles){
      search.add(tile-16);search.add(tile+16)
      search.add(tile-16*stride);search.add(tile+16*stride)
    }
    const adjacent=(k:number)=>tiles.has((k-1)&tileMask)||tiles.has((k+1)&tileMask)||
      tiles.has((k-stride)&tileMask)||tiles.has((k+stride)&tileMask)
    const wet:number[]=[],coast:number[]=[],mouths:[number,number][]=[]
    for(const tile of search){
      const inner=tiles.has(tile)
      const rows=wetTiles.get(tile),feeds=sourceTiles.get(tile)
      if(rows)for(const n of rows)if(inner||adjacent(keys[water[n]]))wet.push(n)
      if(feeds)for(const entry of feeds)if(inner||adjacent(entry[0]))mouths.push(entry)
    }
    // Match the full pass's face, spill and floating-point debit order.
    wet.sort((a,b)=>a-b)
    for(let n=0;n<wet.length;n++){
      const i=water[wet[n]]
      wet[n]=i
      if(coastalCell[i])coast.push(i)
    }
    return {tiles,wet,coast,sources:mouths.sort((a,b)=>a[1]-b[1]).map(a=>a[0])}
  }
  // Inner cells may exchange through every face. A donor in the halo
  // has to face back into the selected tiles, even on the tidal route.
  function receiverTiles(i:number,tiles?:Set<number>){
    return tiles&&!tiles.has(keys[i]&tileMask)?tiles:undefined
  }
  // Only the open sea boundary supplies wave energy. Cache one sample
  // per mouth for all ten routing passes in this tick.
  let clock=0,spillLimit=Infinity
  // In a restored flood the first ocean slots can be hundreds of thousands
  // of cells into the journal. Avoid sparse property lookups on every face.
  let boundary=new Float64Array(0),sampled=new Float64Array(0)
  function seaLevel(i:number){
    if(!swell||!coastalCell[i])return .6
    if(i>=sampled.length){
      const size=Math.max(64,Math.ceil(keys.length*1.25))
      const levels=new Float64Array(size),times=new Float64Array(size)
      levels.set(boundary);times.set(sampled)
      boundary=levels;sampled=times
    }
    if(sampled[i]!==ticks){
      const k=keys[i]
      boundary[i]=.6+swell(east(k),south(k),clock)
      sampled[i]=ticks
    }
    return boundary[i]
  }
  function fringe(i:number,spills?:number[]){offer(i,false,spills)}
  function coastEdge(i:number){offer(i,false,undefined,true)}
  function offer(i:number,feed:boolean,spills?:number[],extra=false,tiles?:Set<number>) {
    if(extra&&!coastalCell[i])return
    const d=feed?1:depth[i],surface=feed ? seaLevel(i) : floor[i]+d
    const start=i*4
    if(neighbors[start]===-1)link(i)
    // A wet slot remains tracked even at zero volume. Let a growing
    // flood move its old fringe into the cheaper finite interior.
    if(!feed&&!coastalCell[i]&&depth[neighbors[start]]>=0&&depth[neighbors[start+1]]>=0&&
      depth[neighbors[start+2]]>=0&&depth[neighbors[start+3]]>=0)interior[i]=active
    if(!feed&&d*.249<.000001)return
    const allowed=receiverTiles(i,tiles)
    for(let n=start;n<start+4;n++){
      const j=neighbors[n]
      if(j<0||extra&&!coastalCell[j]||allowed&&!allowed.has(keys[j]&tileMask))continue
      const dry=depth[j]<0,outlet=dry&&channels[j]
      if(outlet&&feed)continue
      const downstream=outlet?Math.max(seaLevel(j),floor[j]):floor[j]+(dry?0:depth[j])
      const head=surface-downstream
      if(head<=.00005)continue
      // WateryJS network free/drowned weir, in metres per 4 m cell.
      // A face above the downstream surface spills over its actual sill.
      let q:number
      if(coastal&&coastalCell[i]){
        const aperture=surface-Math.max(floor[i],floor[j])
        if(aperture<=0)continue
        const drop=Math.min(aperture,head)
        const flux=.41*aperture*Math.sqrt(19.62*drop)*.05/4
        q=Math.min(flux,head*.225,feed?Infinity:d*.249)
      }else q=Math.min(inlandLimit(d),head*.225)
      if(q<.000001)continue
      if(spills&&head>.055&&q>.004&&spills.length<spillLimit)spills.push(keys[i],keys[j],head,q)
      if(feed){supplied+=q;inflow+=16*q}
      else change[i]-=q
      if(outlet){supplied-=q;outflow+=16*q}
      else {
        if(dry&&change[j]===0)incoming.push(j)
        change[j]+=q
      }
    }
  }
  // A mouth surrounded by four dry channels can neither feed a cell
  // nor enter the replenishment route. A dry channel cannot be wetted
  // by transfer itself. Recheck after edits and wakes on the next tick.
  function isolated(i:number){
    const start=4*i
    for(let a=start;a<start+4;a++){
      const j=neighbors[a]
      if(j>=0&&(!channels[j]||depth[j]>=0))return false
    }
    return true
  }
  // Source heights and beds are fixed through the routing passes. Keep
  // initial lazy linking and source order, then replay just the open slots.
  const feeds:number[]=[],coastFeeds:number[]=[]
  function transfer(spills?:number[],extra=false,first=false,area?:FlowWindow) {
    if(first){
      feeds.length=coastFeeds.length=0
      for(const k of area?.sources??sources){
        const i=slot(k)
        if(neighbors[4*i]!==-1&&isolated(i))continue
        if(floor[i]<seaLevel(i)){
          if(neighbors[4*i]===-1&&(!extra||coastalCell[i])){
            link(i)
            if(isolated(i))continue
          }
          feeds.push(i)
          if(coastalCell[i])coastFeeds.push(i)
          offer(i,true,spills,extra,area?.tiles)
        }
      }
    }else{
      const open=extra?coastFeeds:feeds
      for(let n=0;n<open.length;n++)offer(open[n],true,spills,extra,area?.tiles)
    }
    const wet=extra?(area?.coast??coastWater):(area?.wet??water)
    let end=0
    if(area){
      // The kernel caches the global journal prefix. A changing local
      // list must not replace its plan or its global rest heuristics.
      for(const i of wet)offer(i,false,spills,extra,area.tiles)
    }else if(extra){
      const start=native?kernel?.coast?.(wet,neighbors,coastalCell,coastEdge)??0:0
      for(let n=start;n<wet.length;n++)offer(wet[n],false,spills,true)
    }else{
      if(kernel&&(native||wet.length>=4096&&neighbors[4*wet[0]]!==-1)){
        // Each unlinked wet slot can discover at most four new fringe
        // slots. Reserve before either sweep so its views stay valid.
        reserve(keys.length+unlinked*4)
        if(!trackRest)end=kernel.run(wet,interior,neighbors,fringe,keys,spills,spillLimit)
      }
      if(end<wet.length)sweep(end,wet,depth,floor,change,interior,neighbors,spills)
    }
    // Commit only after every edge has seen the same initial water levels.
    if(area){
      for(const i of wet)if(change[i]!==0){
        wake(i,change[i]);depth[i]+=change[i];change[i]=0
      }
    }else commit(wet,depth,change,extra,end)
    for(const i of incoming){
      fill(i,change[i]);change[i]=0
      if(area){
        area.wet.push(i)
        if(coastalCell[i])area.coast.push(i)
      }
    }
    incoming.length=0
  }
  // Once visual collection ends, a moving flood can finish its pass
  // without per-face spill checks or tracking cells at rest. Preserve
  // the order and arithmetic of sweep, including its .000001 cutoff.
  function moving(n:number,wet:number[],depth:Field,floor:Field,change:Field,
                  interior:number[],neighbors:number[]){
    for(;n<wet.length;n++){
      const i=wet[n]
      if(!interior[i]){offer(i,false);continue}
      const d=depth[i],limit=inlandLimit(d)
      if(limit<.000001)continue
      const surface=floor[i]+d,start=i*4
      let delta=change[i]
      for(let a=start;a<start+4;a++){
        const j=neighbors[a],head=surface-(floor[j]+depth[j])
        if(head<=.00005)continue
        const q=Math.min(limit,head*.225)
        delta-=q
        change[j]+=q
      }
      change[i]=delta
    }
  }
  function sweep(n:number,wet:number[],depth:Field,floor:Field,change:Field,
                 interior:number[],neighbors:number[],spills?:number[]){
    for(;n<wet.length;n++){
      if(!trackRest&&(!spills||spills.length>=spillLimit))
        return moving(n,wet,depth,floor,change,interior,neighbors)
      const i=wet[n]
      if(interior[i]===resting)continue
      if(!interior[i]){offer(i,false,spills);continue}
      // Both the upstream volume and all four downstream slots are
      // finite. Retain face order and the same per-face cutoff as offer.
      const d=depth[i],limit=inlandLimit(d)
      if(limit<.000001){if(trackRest)interior[i]=resting;continue}
      const surface=floor[i]+d,start=i*4
      let delta=change[i],sent=false
      for(let a=start;a<start+4;a++){
        const j=neighbors[a],head=surface-(floor[j]+depth[j])
        if(head<=.00005)continue
        const q=Math.min(limit,head*.225)
        if(spills&&head>.055&&q>.004&&spills.length<spillLimit)spills.push(keys[i],keys[j],head,q)
        delta-=q
        change[j]+=q
        sent=true
      }
      if(trackRest&&!sent)interior[i]=resting
      change[i]=delta
    }
  }
  // In a moving flood it is cheaper to visit the finite faces than to
  // update four neighbours' rest flags for each changing cell. Switch
  // only after whole passes, with hysteresis. Both paths use every debit.
  function commit(wet:number[],depth:Field,change:Field,extra:boolean,end:number){
    let moved=0
    if(!trackRest){
      if(end)moved=kernel!.commit(end)
      for(let n=end;n<wet.length;n++){
        const i=wet[n],d=change[i]
        depth[i]+=d
        change[i]=0
        moved+=+(d!==0)
      }
      if(!extra&&moved*8<wet.length)trackRest=true
      return
    }
    for(let n=0;n<wet.length;n++){
      const i=wet[n]
      if(change[i]===0)continue
      wake(i,change[i])
      depth[i]+=change[i]
      change[i]=0
      moved++
    }
    if(!extra&&moved*4>wet.length)resumeAll()
  }
  // Adjacent weirs advance the wet front and drain isolated basins. Used
  // alone, their equilibration time grows roughly as length squared. Route
  // additional ocean discharge through the already wetted channel. A cell
  // forwards exactly what it receives on behalf of cells farther inland.
  const route:number[]=[]
  let hop=new Int32Array(0),parent=new Int32Array(0),upstream=new Int32Array(0)
  let capacity=new Float64Array(0),demand=new Float64Array(0),fraction=new Float64Array(0)
  function root(i:number){
    while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}
    return i
  }
  function share(i:number){
    return demand[i]>capacity[i]?capacity[i]/demand[i]:1
  }
  function replenish(tiles?:Set<number>){
    for(const i of coastFeeds){
      const k=keys[i]
      if(depth[i]<0&&regional(east(k),south(k)))route.push(i)
    }
    const mouths=route.length
    if(!mouths)return
    // Only the existing wet cells can join this route. Any fringe slots
    // created by link below are dry until a later transfer.
    if(keys.length>hop.length){
      const size=Math.max(64,Math.ceil(keys.length*1.25))
      hop=new Int32Array(size);parent=new Int32Array(size);upstream=new Int32Array(size)
      capacity=new Float64Array(size);demand=new Float64Array(size);fraction=new Float64Array(size)
    }
    for(let n=0;n<mouths;n++)hop[route[n]]=1
    // Follow only wet shared edges. The usual weirs still have to wet a
    // new trench before it can transmit pressure, even far below sea level.
    // Rebuild from the current depths so a closed cut stops on the same tick.
    for(let n=0;n<route.length;n++){
      const i=route[n],h=n<mouths ? seaLevel(i) : Math.min(.6,floor[i]+depth[i])
      const allowed=receiverTiles(i,tiles)
      if(neighbors[4*i]===-1)link(i)
      for(let a=4*i;a<4*i+4;a++){
        const j=neighbors[a]
        if(j<0||depth[j]<=0||(hop[j]&&hop[j]!==hop[i]+1)||allowed&&!allowed.has(keys[j]&tileMask))continue
        const opening=h-Math.max(floor[i],floor[j])
        if(opening<=0)continue
        if(!hop[j]){
          route.push(j);hop[j]=hop[i]+1;parent[j]=j;upstream[j]=-1
          capacity[j]=0
          // The diffusive delay grows quadratically. Blend in over 640 m
          // to preserve short breach timing. Cap each rise at 1.8 m per tick.
          const blend=Math.min(1,(hop[i]/160)**2)
          // transfer has cleared change. Reuse it for the local demand.
          demand[j]=change[j]=blend*Math.min(1.8,.12*Math.max(0,.6-floor[j]-depth[j]))
        }
        // Same free-flow limit as the ten coastal substeps, measured in
        // metres of depth over a 4 m square.
        const q=.41*opening*Math.sqrt(19.62*opening)*.5/4
        capacity[j]+=q
      }
    }
    // Sweep back toward the sea. Where the wet channel branches or
    // curves, collect all parallel feeder faces before limiting discharge.
    // parent is compressed for lookup, upstream keeps the distribution tree.
    for(let n=route.length-1;n>=mouths;n--){
      const i=route[n],h=Math.min(.6,floor[i]+depth[i])
      const allowed=receiverTiles(i,tiles)
      upstream[i]=i
      for(let a=4*i;a<4*i+4;a++){
        const j=neighbors[a]
        if(j<0||floor[j]>=h||allowed&&!allowed.has(keys[j]&tileMask))continue
        if(hop[j]===hop[i]){
          // Adjacent lanes round a bend together only if water can
          // cross in both directions. Visit each lateral link once.
          if(upstream[j]===-1||floor[j]+depth[j]<=floor[i])continue
        }else if(hop[j]!==hop[i]+1)continue
        const r=root(j)
        if(r===i)continue
        parent[r]=upstream[r]=i
        if(hop[r]===hop[i]){
          capacity[i]+=capacity[r];demand[i]+=demand[r]
          fraction[r]=1
        }else{
          demand[i]+=Math.min(capacity[r],demand[r])
          fraction[r]=share(r)
        }
      }
    }
    let delivered=0
    for(let n=mouths;n<route.length;n++){
      const i=route[n]
      if(upstream[i]===i)fraction[i]=share(i)
      else fraction[i]*=fraction[upstream[i]]
      const add=change[i]*fraction[i]
      wake(i,add)
      depth[i]+=add;delivered+=add;change[i]=0
    }
    for(let n=0;n<route.length;n++)hop[route[n]]=0
    route.length=0
    supplied+=delivered;inflow+=16*delivered
  }
  function step(spills?:number[],seconds?:number,limit=Infinity,focus?:Focus) {
    ticks++;clock=seconds??ticks*.1
    spillLimit=limit
    const area=focus?.length?nearbyWindow(focus):undefined
    // Five times real-time routing at the ocean rim, integrated in bounded
    // passes. Never speed up unrelated rivers in a mixed save.
    const rim=coastal
    if(rim)for(let i=0;i<8;i++)transfer(undefined,true,i===0,area)
    transfer(undefined,false,!rim,area)
    transfer(spills,false,false,area)
    if(spills&&spills.length>limit)spills.length=limit
    if(coastal)replenish(area?.tiles)
  }
  // A wake can turn untouched river into a finite reach. Its bordering
  // sources must accompany the next completed worker snapshot.
  let wakeRevision=0
  function push(x:number,z:number,yaw:number,amount:number) {
    function include(k:number) {
      const i=slot(k)
      if(depth[i]<0&&source(east(k),south(k))&&floor[i]<.6){
        fill(i,.6-floor[i])
        wakeRevision++
        removeSource(k)
        for(const d of [-1,1,stride,-stride]){
          const j=k+d,s=slots.get(j)
          if((s===undefined||depth[s]<0)&&source(east(j),south(j)))addSource(j)
        }
      }
      return i
    }
    const i=include(cell(x,z)),d=depth[i]
    if(d<=0)return
    for(const side of [-1,1]){
      const j=include(cell(x+4*side*Math.cos(yaw),z-4*side*Math.sin(yaw)))
      if(depth[j]>.04){
        const q=Math.min(d*.12,amount)
        wake(j,q);wake(i,-q)
        depth[j]+=q
        depth[i]-=q
      }
    }
  }
  function volumes<T extends number[]|Float64Array>(cells:T) {
    for(let n=0;n<water.length;n++){
      const i=water[n]
      cells[2*n]=keys[i]
      cells[2*n+1]=depth[i]
    }
    return {version:1 as const,ticks,inflow,outflow,cells}
  }
  function pack<T extends number[]|Float64Array>(cells:T) {
    return {...volumes(cells),sources:[...sources]}
  }
  // Older builds could repeatedly credit a stack of cave mouths against
  // one stale surface, creating kilometre-high columns. On load only,
  // return this impossible head to its own wet ocean-connected reach.
  // Never drain a sealed lake, a raised reservoir or a deep seabed.
  function recoverColumns(){
    if(!coastal||source!==natural)return
    const seen=new Set<number>()
    for(const start of water){
      if(floor[start]>=.6||floor[start]+depth[start]<256||seen.has(start))continue
      const patch=[start]
      seen.add(start)
      let sea=false,excess=0,room=0
      for(const i of patch){
        const gap=.6-floor[i]-depth[i]
        if(gap>0)room+=gap
        else excess-=gap
        if(neighbors[i*4]===-1)link(i)
        for(let n=i*4;n<i*4+4;n++){
          const j=neighbors[n]
          if(j<0||floor[j]>=.6||seen.has(j))continue
          if(depth[j]<=0){
            const k=keys[j]
            if(depth[j]<0&&sources.has(k)&&coastalCell[j]&&regional(east(k),south(k)))sea=true
            continue
          }
          // At least one face must overtop the common sill.
          if(Math.max(floor[i]+depth[i],floor[j]+depth[j])<=Math.max(floor[i],floor[j]))continue
          seen.add(j);patch.push(j)
        }
      }
      if(!sea)continue
      const fraction=room>excess?excess/room:1
      for(const i of patch){
        const gap=.6-floor[i]-depth[i]
        depth[i]=gap<0?.6-floor[i]:depth[i]+fraction*gap
      }
      const returned=Math.max(0,excess-room)
      outflow+=16*returned;supplied-=returned
    }
  }
  // The family server may sample the same flood for 16 pilots. Index
  // horizontal bounds once per journal block and retain insertion order.
  // Depths always come from the current tick. Solo never needs this index.
  const bounds:{left:number,right:number,near:number,far:number}[]=[]
  let indexed=0
  let mirror=water
  // The dedicated surface worker is seeded from packet() in journal order.
  // Only new cells need coordinates after that handoff. Map the sender's
  // order independently, since a cut can reach the game before a wave.
  function publishDepths(){
    let offset=water.length,linear=0
    return (reuse?:Float64Array)=>{
      const n=water.length,cells=mirrorStorage(n,reuse)
      const added=new Float64Array(n-offset)
      for(let j=offset;j<n;j++)added[j-offset]=keys[water[j]]
      while(linear<n&&water[linear]===linear)linear++
      if(depth instanceof Float64Array)cells.set(depth.subarray(0,linear))
      else for(let j=0;j<linear;j++)cells[j]=depth[j]
      for(let j=linear;j<n;j++)cells[j]=depth[water[j]]
      offset=n
      return {ticks,inflow,outflow,cells,added}
    }
  }
  function subscribeDepths(){
    const order=water.slice()
    let linear=0
    if(!native&&Array.isArray(depth))depth=Float64Array.from(depth)
    return (packet:{ticks:number,inflow:number,outflow:number,cells:Float64Array,added:Float64Array})=>{
      const {cells,added}=packet
      if(order.length+added.length!==cells.length)throw Error('Out-of-order surface journal')
      ticks=packet.ticks;inflow=packet.inflow;outflow=packet.outflow
      resumeAll()
      for(const key of added){
        const i=slot(key)
        fill(i,cells[order.length])
        order.push(i)
      }
      while(linear<order.length&&order[linear]===linear)linear++
      if(depth instanceof Float64Array)depth.set(cells.subarray(0,linear))
      else for(let j=0;j<linear;j++)depth[j]=cells[j]
      for(let j=linear;j<order.length;j++)depth[order[j]]=cells[j]
    }
  }
  function restore(s:Flood) {
    kernel?.reset()
    native=false;unlinked=0;depth=[];floor=[];change=[]
    ticks=s.ticks;sampled.fill(0);coastWater.length=interior.length=0;inflow=s.inflow??0;outflow=s.outflow??0
    mirror=water;trackRest=false
    bounds.length=indexed=0
    supplied=0
    slots.clear();coastalCell.length=0;coastal=false
    clearSources();wetTiles.clear()
    for(const a of [keys,channels,neighbors,water,incoming])a.length=0
    for(let j=0;j<s.cells.length;j+=2)fill(slot(s.cells[j]),s.cells[j+1])
    for(const i of s.sources)admitSource(i)
    recoverColumns()
  }
  return {
    push,step,breach,restore,kernel,publishDepths,subscribeDepths,
    get wakeRevision(){return wakeRevision},
    sourceKeys:()=>[...sources],
    syncSources(keys:number[]){
      clearSources()
      for(const k of keys)admitSource(k)
    },
    // Family simulation mirror. Wet slots are append-only. Breaches run
    // on both sides, so a completed step must not roll back newer sources.
    receive(packet:{ticks:number,inflow:number,outflow:number,cells:Float64Array}){
      ticks=packet.ticks;inflow=packet.inflow;outflow=packet.outflow
      const a=packet.cells
      resumeAll()
      // Usually the sender and receiver append the same cells in order.
      // Edits can get ahead of a packet, and pressure lanes may see only
      // a subset. Cache that ordering separately, verifying every key.
      for(let j=0,n=0;j<a.length;j+=2,n++){
        const k=a[j],i=mirror[n]
        if(keys[i]===k){depth[i]=a[j+1];continue}
        const id=slot(k)
        fill(id,a[j+1])
        if(id!==mirror[n]){
          if(mirror===water)mirror=water.slice(0,n)
          mirror[n]=id
        }
      }
    },
    waterline(x:number,z:number,site?:{empty?:number,slot?:number}) {
      const k=cell(x,z)
      // A wet slot is stable until restore. Check its key on reuse, and
      // always look up absent slots so a new wake or cut is seen at once.
      let i=site?.slot
      if(i===undefined||keys[i]!==k){
        i=slots.get(k)
        if(site)site.slot=i
      }
      if(i!==undefined&&depth[i]>=0&&(depth[i]>.003||channels[i]))return floor[i]+depth[i]
      if(site?.empty!==undefined)return site.empty
      const empty=natural(east(k),south(k))||regional(east(k),south(k))?.6:-10000
      if(site)site.empty=empty
      return empty
    },
    levelAt(x:number,z:number) {
      const i=slots.get(cell(x,z))
      return i===undefined||depth[i]<=0?-Infinity:floor[i]+depth[i]
    },
    // Signed cubic metres, positive from the surface into a passage.
    exchange(x:number,z:number,request:number,head?:number){
      const k=cell(x,z)
      let i=slots.get(k)
      if(i===undefined||depth[i]<0){
        // A cave can break out into a crater the river has never reached.
        // Store that first discharge in the finite basin. Only untouched
        // source reaches can absorb it without creating a new wet cell.
        if(request>=0||Math.abs(x)>9216||Math.abs(z)>8448)return request
        i=slot(k)
        if(channels[i])return request
        if(head!==undefined&&floor[i]>=head)return 0
        fill(i,0)
      }
      // A cave cannot raise a receiving surface above its own pressure
      // head. Pumps have no such limit and omit the optional bound.
      if(head!==undefined){
        const available=16*(floor[i]+depth[i]-head)
        request=request<0?Math.max(request,Math.min(0,available)):Math.min(request,Math.max(0,available))
      }
      const actual=Math.min(request,16*depth[i])
      wake(i,-actual)
      depth[i]=Math.max(0,depth[i]-actual/16)
      return actual
    },
    // Directly sample the front around an active viewer without a walk
    // over the rest of the river. Zero depth is an explicit dry update.
    get ticks(){return ticks},
    get wetCount(){return water.length},
    wetKey(n:number){return keys[water[n]]},
    // Read the published mirror directly in journal order. No terrain
    // sampling or Map lookups in the orbital coverage pass.
    wetSurface(n:number){
      const i=water[n]
      return depth[i]>.003?floor[i]+depth[i]:-Infinity
    },
    depthAt(k:number){
      const i=slots.get(k)
      return i===undefined||depth[i]<0?undefined:depth[i]
    },
    // Visible flood patch for network play. Checkpoints still include
    // every source and exact volume. Keep a margin for high-speed rail.
    nearby(x:number,z:number){
      const cells:number[]=[]
      for(;indexed<water.length;indexed++){
        const k=keys[water[indexed]],u=east(k),v=south(k)
        const b=bounds[indexed>>>10]??={left:u,right:u,near:v,far:v}
        b.left=Math.min(b.left,u);b.right=Math.max(b.right,u)
        b.near=Math.min(b.near,v);b.far=Math.max(b.far,v)
      }
      for(let n=0;n<bounds.length;n++){
        const b=bounds[n]
        if(b.right-x<=-1600||b.left-x>=1600||b.far-z<=-1600||b.near-z>=1600)continue
        const end=Math.min(water.length,(n+1)*1024)
        for(let j=n*1024;j<end;j++){
          const i=water[j],k=keys[i]
          if(Math.abs(east(k)-x)<1600&&Math.abs(south(k)-z)<1600)cells.push(k,depth[i])
        }
      }
      return {version:1 as const,ticks,cells,sources:[]}
    },
    snapshot:()=>pack(new Array<number>(water.length*2)),
    // Only pass an exclusively owned, retired buffer. Ordinary snapshots
    // and server checkpoints keep exact, independent storage.
    packet:(reuse?:Float64Array)=>pack(reuse?mirrorStorage(water.length*2,reuse):new Float64Array(water.length*2)),
    mirrorPacket:(reuse?:Float64Array)=>volumes(mirrorStorage(water.length*2,reuse)),
    get wet(){return new Map(water.map(i=>[keys[i],depth[i]] as const))},
    get supplied(){return supplied},
  }
}
