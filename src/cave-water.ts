import type {Module} from './habitat'
import type {TerrainData} from './terrain-data'
import type {VoidCell} from './caverns'

export type Exchange=(x:number,z:number,request:number,head?:number)=>number
const dry=-10000, eps=1e-7
// A second dry head identifies air caught by a rising Bubble cut. Keep it
// in the four-number row so saved worlds, pressure lanes and late arrivals
// agree even if the dig reaches them ahead of the next water tick.
export const trappedAir=-10001
const dirs=[[0,-1],[-1,0],[0,1],[1,0]]
// Save coordinates are integer cell indices in (-80000,80000). This
// packing is exact in a JS number, including one extra neighbour cell.
export const cellId=(x:number,y:number,z:number)=>(x*160001+z)*160001+y
// Pressure can exceed the top of a full cell. At a trapped interface the
// physical surface stops there, including when a hull sits on the seam.
export function waterSurface(cells:Map<number,VoidCell>,c:VoidCell){
  const [x,y,z,h]=c
  if(h===dry||h<=(y+1)*4&&h!==trappedAir)return h
  let id=cellId(x,y,z)
  if(h===trappedAir)return (cells.get(id-1)?.[3]??dry)>=y*4?y*4:dry
  for(let top=(y+1)*4;top<h;top+=4){
    const above=cells.get(++id)
    if(!above)break
    if(above[3]===trappedAir)return top
    if(above[3]<=top)break
  }
  return h
}

// Label the positive face of each 4 m cell whose centre-to-centre segment
// crosses a solid panel. Exact ties belong to the cell on the positive side.
export function walls(parts:Module[]){
  // Separate by axis so every key remains an exact integer. Testing
  // millions of faces on startup should not allocate one string per face.
  const blocked=[new Set<number>(),new Set<number>(),new Set<number>()]
  for(const m of parts){
    if(!m.hp||m.open||m.k>=11||[3,7,8,9].includes(m.k))continue
    const cap=m.k===0||m.k===2
    const [dx,dz]=dirs[m.r]
    const axis=cap?1:dx?0:2
    const centre=[m.x+(cap?0:6*dx),m.y+(cap?(m.k===2?6:0):3),m.z+(cap?0:6*dz)]
    // A fitted pressure collar meets rock at the outer edge of the
    // excavator's 4 m lattice. Include centres on BOTH panel borders.
    const collar=m.pump&&m.k===6?.001:0
    const half=(i:number)=>i===axis?0:(i===1?3:6)+collar
    const lo=centre.map((c,i)=>Math.ceil((c-2-half(i))/4)-(i===axis?1:0))
    const hi=centre.map((c,i)=>Math.ceil((c-2+half(i))/4))
    for(let x=lo[0];x<hi[0];x++)for(let y=lo[1];y<hi[1];y++)for(let z=lo[2];z<hi[2];z++)blocked[axis].add(cellId(x,y,z))
  }
  return blocked
}

export function network(list:VoidCell[],land:TerrainData,parts:Module[],changed?:(i:number)=>void,ramps?:Map<number,import('./cutter').Grade>){
  const bases:number[]=[]
  const blocked=walls(parts)
  // A voxel has six faces. Preserve connection order (it sets pressure
  // rounding) in pages so growing a gallery never copies the whole world.
  const pageBits=10,pageSize=1<<pageBits
  const pages:Uint32Array[]=[],extra=new Map<number,number[]>()
  // Each row stores a count followed by up to six adjacent row indices.
  const slot=(i:number)=>(i&(pageSize-1))*7
  const degree=(i:number)=>pages[i>>>pageBits][slot(i)]
  const faceAt=(i:number,n:number)=>n<6?pages[i>>>pageBits][slot(i)+1+n]:extra.get(i)![n-6]
  function addFace(i:number,j:number){
    const p=pages[i>>>pageBits],s=slot(i),n=++p[s]
    if(n<=6){p[s+n]=j;return}
    // Legacy saves can repeat coordinates. Keep any additional links
    // separate so an overlapping row cannot overwrite the next cell.
    if(n===7)extra.set(i,[])
    extra.get(i)!.push(j)
  }
  function linked(i:number,j:number){
    for(let k=0,n=degree(i);k<n;k++)if(faceAt(i,k)===j)return true
    return false
  }
  const index=new Map<number,number>(),outlets=new Set<number>()
  // Air escapes sideways or uphill. A path back down through a submerged
  // throat cannot vent the chamber. Use the actual open faces, so doors,
  // caps and breached walls obey the same topology as the water solver.
  const vents=new Map<number,boolean>()
  function trapped(i:number){
    if(list[i][3]!==trappedAir)return false
    if(vents.has(i))return !vents.get(i)
    const level=list[i][1],seen=new Set([i])
    let open=false
    for(const j of seen){
      if(outlets.has(j)||list[j][1]===level&&vents.get(j)){open=true;break}
      for(let k=0,n=degree(j);k<n;k++){
        const next=faceAt(j,k)
        if(list[next][1]>=level)seen.add(next)
      }
    }
    for(const j of seen)if(list[j][1]===level)vents.set(j,open)
    return !open
  }
  const beds:number[]=[],source:number[]=[]
  const heights=new Map<number,number>()
  let parent=new Int32Array(list.length).fill(-1),active=new Int32Array(list.length)
  let priorActive=0
  // One bit per wet cell or submerged inlet. Walk set bits in the same
  // order as the save, including when a previously dry room opens.
  let candidates=new Uint32Array(Math.ceil(list.length/32))
  // Adjacent cells at one head form an exact pressure volume. Retain its
  // floor histogram and exterior faces while every member remains wet.
  // A lowered sill, pump or newly dry member releases just that volume.
  type Basin={members:Uint32Array,levels:number[],rim:number[],faces?:Int32Array,high:number,mouths:number[],rest:boolean,balanced?:number}
  const basins=new Map<number,Basin>()
  let owners=new Int32Array(list.length),loose=0
  const owner=(i:number)=>owners[i]?owners[i]-1:i
  // A compact pressure volume can have thousands of cells along its
  // boundary. Retain just the directed faces leaving it in their original
  // order. Read sill heights, ownership and water heads live on each pass.
  function faces(id:number,basin:Basin){
    if(basin.faces)return basin.faces
    const edges:number[]=[]
    for(const i of basin.rim)for(let k=0,n=degree(i);k<n;k++){
      const j=faceAt(i,k)
      if(owner(j)!==id)edges.push(i,j)
    }
    return basin.faces=Int32Array.from(edges)
  }
  // The two transport passes share one pressure value per compact
  // chamber. Only its representative must change mid-tick. Publish all
  // member rows once, before release or the tick's external consumers.
  const pending=new Map<number,Basin>()
  function publishBasin(i:number,basin:Basin){
    const h=list[i][3]
    for(const j of basin.members){list[j][3]=h;changed?.(j)}
  }
  function release(i:number){
    const k=owner(i),basin=basins.get(k)
    if(!basin)return
    if(pending.delete(k))publishBasin(k,basin)
    basins.delete(k)
    for(const j of basin.members){owners[j]=0;mark(j)}
    loose+=basin.members.length
  }
  function compact(){
    // Only walk individual cells on initial load or after substantial
    // growth. Isolated droplets still use the ordinary face calculation.
    if(loose<256)return
    loose=0
    const todo:number[]=[]
    for(let word=0;word<candidates.length;word++)for(let bits=candidates[word];bits;bits&=bits-1){
      const i=word*32+31-Math.clz32(bits&-bits)
      if(owners[i]||list[i][3]<=bases[i]+eps)continue
      const h=list[i][3]
      todo.length=0;todo.push(i);owners[i]=i+1
      for(let q=0;q<todo.length;q++)for(let k=0,n=degree(todo[q]);k<n;k++){
        const j=faceAt(todo[q],k)
        if(owners[j]||list[j][3]!==h||h<=bases[j]+eps)continue
        owners[j]=i+1;todo.push(j)
      }
      if(todo.length<32){
        for(const j of todo)owners[j]=-1
        continue
      }
      const members=Uint32Array.from(todo).sort(),levels=new Map<number,number>(),rim:number[]=[]
      let high=-Infinity
      for(const j of members){
        const floor=bases[j]
        levels.set(floor,(levels.get(floor)??0)+1)
        high=Math.max(high,floor)
        for(let k=0,n=degree(j);k<n;k++)if(owners[faceAt(j,k)]!==i+1){rim.push(j);break}
        if(j!==i)candidates[j>>>5]&=~(1<<(j&31))
      }
      const mouths=[],bands:number[]=[]
      for(const [floor,n] of levels)bands.push(floor,n)
      for(const j of members)if(outlets.has(j))mouths.push(j)
      basins.set(i,{members,levels:bands,rim,high,mouths,rest:false})
    }
    for(let word=0;word<candidates.length;word++)for(let bits=candidates[word];bits;bits&=bits-1){
      const i=word*32+31-Math.clz32(bits&-bits)
      if(owners[i]<0)owners[i]=0
    }
  }
  function mark(i:number){
    if(owners[i]&&owners[i]!==i+1)return
    const c=list[i],mask=1<<(i&31)
    if(c[3]>bases[i]||source[i]>beds[i])candidates[i>>>5]|=mask
    else candidates[i>>>5]&=~mask
  }
  let settled=false, surfaceExchange:Exchange|undefined
  // Many vertical cells can intersect one surface column. Sample its
  // level once. Keep individual openings for the actual volume exchange.
  type Column={x:number,z:number,head:number,ids:number[]}
  const sources=new Map<number,Column>()
  function outlet(i:number,on:boolean){
    const [x,,z]=list[i],k=x*160001+z
    const was=outlets.has(i)
    if(!on&&!was)return
    let col=sources.get(k)
    if(!col){col={x:x*4+2,z:z*4+2,head:NaN,ids:[]};sources.set(k,col)}
    col.head=NaN
    if(on===was)return
    if(on){outlets.add(i);col.ids.push(i)}
    else{
      outlets.delete(i);col.ids.splice(col.ids.indexOf(i),1)
      if(!col.ids.length)sources.delete(k)
    }
    const basin=basins.get(owner(i))
    if(basin){
      basin.rest=false;basin.balanced=undefined
      if(on)basin.mouths.push(i)
      else basin.mouths.splice(basin.mouths.indexOf(i),1)
    }
  }
  const tiles=new Map<string,number[]>()
  function connect(i:number){
    const [x,y,z]=list[i]
    const id=cellId(x,y,z)
    index.set(id,i)
    bases[i]=index.has(id-1)?y*4:Math.min((y+1)*4,ramps?.get(id)?.[3]??y*4)
    const upper=index.get(id+1)
    if(upper!==undefined&&bases[upper]!==4*(y+1)){
      release(upper)
      const row=list[upper]
      if(row[3]>bases[upper]){row[3]+=(y+1)*4-bases[upper];changed?.(upper)}
      bases[upper]=(y+1)*4;mark(upper)
    }
    source[i]=dry
    if(!(i&(pageSize-1)))pages.push(new Uint32Array(pageSize*7))
    const key=Math.floor(x/32)+','+Math.floor(z/32)
    if(!tiles.has(key))tiles.set(key,[])
    tiles.get(key)!.push(i)
    const col=x*160001+z
    const h=beds[i]=heights.get(col)??land.height(x*4+2,z*4+2)
    heights.set(col,h)
    mark(i)
    if(list[i][3]>bases[i])loose++
    outlet(i,(y+1)*4>=h&&!blocked[1].has(id))
    for(let a=0;a<3;a++)for(let d=-1;d<=1;d+=2){
      const u=x+(a===0?d:0),v=y+(a===1?d:0),w=z+(a===2?d:0)
      const other=cellId(u,v,w),j=index.get(other)
      if(j===undefined||j===i)continue
      if(blocked[a].size&&blocked[a].has(d>0?id:other))continue
      addFace(i,j);addFace(j,i)
      if(owners[j]){
        const basin=basins.get(owner(j))!
        basin.faces=undefined
        if(!basin.rim.includes(j))basin.rim.push(j)
      }
    }
  }
  for(let i=0;i<list.length;i++)connect(i)
  // A drill adds voids without changing any existing terrain heights.
  // Refresh only columns whose corner heights could change. Edits can
  // wrap across a pole, and a tile's first vertex borders its predecessor.
  function refresh(changed:Set<string>){
    compartments.clear()
    vents.clear()
    const dirty=new Set<string>()
    for(const key of changed){
      const [x,z]=key.split(',').map(Number)
      for(const a of [x-1,x])for(const b of [z-1,z])dirty.add(a+','+b)
    }
    const updated=new Set<number>()
    for(const key of dirty)for(const i of tiles.get(key)??[]){
      const [x,y,z]=list[i],col=x*160001+z
      if(!updated.has(col)){
        updated.add(col)
        heights.set(col,land.height(x*4+2,z*4+2))
      }
      const h=beds[i]=heights.get(col)!
      source[i]=dry
      mark(i)
      outlet(i,(y+1)*4>=h&&!blocked[1].has(cellId(x,y,z)))
      settled=false
    }
  }
  // A shallower slice within a previously opened cell can move its
  // floor without adding a graph node. Keep water volume unchanged.
  function regrade(id:number){
    const i=index.get(id)
    if(i===undefined||index.has(id-1))return
    const c=list[i],y=c[1]
    const base=Math.min((y+1)*4,ramps?.get(id)?.[3]??y*4)
    if(base===bases[i])return
    release(i)
    if(c[3]>bases[i]){
      c[3]+=base-bases[i]
      changed?.(i)
    }
    bases[i]=base
    mark(i)
    settled=false
  }
  function append(c:VoidCell){
    compartments.clear()
    if(vents.size)vents.clear()
    const i=list.push(c)-1
    if(i>=parent.length){
      const size=Math.max(64,list.length*2)
      parent=new Int32Array(size).fill(-1);active=new Int32Array(size);priorActive=0
      const retained=new Int32Array(size);retained.set(owners);owners=retained
      const bits=new Uint32Array(Math.ceil(size/32));bits.set(candidates);candidates=bits
    }
    connect(i)
    settled=false
  }
  function root(i:number){
    while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}
    return i
  }
  // Volume in metres of head across one 16 m² cell. A full cell may
  // transmit pressure above its ceiling without storing extra liquid.
  // Only the inboard face of a commissioned airlock may drain a chamber.
  // Use the pressure solver's exact six-face connectivity, including rock,
  // bulkheads and caps. Invalidate the flood fill on excavation or erosion.
  const compartments=new Map<Module,{ids:number[],status?:string}>()
  function evacuate(m:Module,exchange:Exchange){
    const [a,b]=dirs[m.r]
    let region=compartments.get(m)
    if(!region){
      const first=index.get(cellId(Math.floor(m.x/4),Math.floor((m.y+1)/4),Math.floor(m.z/4)))
      if(first===undefined){m.pressure='Excavate behind lock';return}
      const ids=[first],seen=new Set(ids)
      let status:string|undefined
      for(const i of ids){
        if(outlets.has(i)){
          const [x,y,z]=list[i]
          status='Leak at '+[4*x+2,4*y+2,4*z+2].join(', ')
          break
        }
        if(ids.length>65536){status='Close a bulkhead · chamber too large';break}
        for(let k=0;k<degree(i);k++){
          const j=faceAt(i,k)
          if(!seen.has(j)){ids.push(j);seen.add(j)}
        }
      }
      region={ids,status}
      compartments.set(m,region)
    }
    if(region.status){m.pressure=region.status;return}
    const x=m.x+a*9,z=m.z+b*9,y=m.y+.5
    const out=index.get(cellId(Math.floor(x/4),Math.floor((y+.2)/4),Math.floor(z/4)))
    if(out!==undefined&&region.ids.includes(out)){m.pressure='Seal around airlock';return}
    let budget=360,remaining=0
    for(const i of region.ids){
      const c=list[i],amount=Math.max(0,Math.min(4,c[3]-bases[i]))*16
      if(amount<=eps)continue
      const ask=Math.min(amount,budget)
      const moved=ask>eps?-(transfer(x,y,z,-ask,exchange)??exchange(x,z,-ask)):0
      if(moved>eps){
        release(i)
        c[3]=amount-moved<eps?dry:bases[i]+(amount-moved)/16
        mark(i);changed?.(i);settled=false
        budget-=moved
      }
      remaining+=amount-moved
    }
    m.pressure=remaining<eps?'Pressurised':budget===360?'Discharge blocked':'Draining'
  }
  function tick(lake:(x:number,z:number,column?:Column)=>number,exchange?:Exchange,afterSupply?:()=>void){
    surfaceExchange=exchange
    if(exchange)for(const m of parts)if(m.hp&&m.pump&&m.k===6)evacuate(m,exchange)
    // A column has a fixed location even when an edit moves its outlets.
    // Bound optional sampling metadata independently of the excavation size.
    let sampled=0
    for(const col of sources.values()){
      const h=lake(col.x,col.z,sampled++<32768?col:undefined)
      if(col.head===h)continue
      col.head=h
      for(const i of col.ids)if(source[i]!==h){
        source[i]=h;mark(i);settled=false
        const basin=basins.get(owner(i))
        if(basin){basin.rest=false;basin.balanced=undefined}
      }
    }
    if(settled){afterSupply?.();return false}
    compact()
    spent.clear()
    const moved=advance(exchange,true)
    afterSupply?.()
    // A moving front can cross two 4 m faces in one 200 ms interval.
    // The second transport pass cannot draw another inlet allowance.
    if(exchange&&moved){advance(exchange,false);settled=false}
    if(pending.size){
      for(const [i,basin] of pending)publishBasin(i,basin)
      pending.clear()
    }
    return moved
  }
  // Both passes share the allowance at narrow lips. Check lateral
  // clearance before carrying extra flow into a wider channel.
  const spent=new Map<number,number>()
  // A compact chamber's floor counts are immutable. A pump or a regrade
  // first releases it. Reuse its group's integration order only if every
  // member is still the same chamber or loose cell at the same floor.
  type Profile={ids:number[],parts:(number[]|number)[],levels:Map<number,number>,edges:[number,number][]}
  let profiles=new Map<number,Profile>()
  // Identity of the immutable bands suffices. Never pin a chamber's full
  // list of wet cells or exterior faces after it is released.
  const part=(i:number)=>owners[i]?basins.get(i)!.levels:bases[i]
  function matches(ids:number[],previous:Profile){
    if(ids.length!==previous.ids.length)return false
    for(let j=0;j<ids.length;j++)
      if(ids[j]!==previous.ids[j]||part(ids[j])!==previous.parts[j])return false
    return true
  }
  function areaEdges(levels:Map<number,number>,previous?:Profile){
    // A different arrangement may have the same areas. Only the sorted
    // edges are interchangeable then. Keep the new capacity sum order.
    if(previous&&previous.levels.size===levels.size){
      let same=true
      for(const [h,n] of levels)if(previous.levels.get(h)!==n){same=false;break}
      if(same)return previous.edges
    }
    const edges=new Map<number,number>()
    for(const [floor,n] of levels){
      edges.set(floor,(edges.get(floor)??0)+n)
      edges.set(floor+4,(edges.get(floor+4)??0)-n)
    }
    return [...edges].sort(([a],[b])=>a-b)
  }
  function advance(exchange:Exchange|undefined,supply:boolean){
    // Only flooded cells, submerged mouths and their immediate frontier
    // participate. Dry rock galleries must not allocate one basin per cell.
    // All parent entries originate in the active list. In deep, mostly
    // dry worlds this avoids clearing millions of untouched rows per pass.
    if(priorActive>parent.length/8)parent.fill(-1)
    else for(let n=0;n<priorActive;n++)parent[active[n]]=-1
    let count=0
    for(let word=0;word<candidates.length;word++)for(let bits=candidates[word];bits;bits&=bits-1){
      const i=word*32+31-Math.clz32(bits&-bits)
      const cached=owners[i]?basins.get(i):undefined
      if(cached?.rest&&!cached.rim.length)continue
      const h=list[i][3]
      const empty=h<=bases[i]
      if(empty&&source[i]<=beds[i])continue
      if(parent[i]<0){parent[i]=i;active[count++]=i}
      if(empty)continue
      if(cached){
        const edges=faces(i,cached)
        for(let k=0;k<edges.length;k+=2)link(i,h,edges[k],edges[k+1])
      }else for(let k=0,n=degree(i);k<n;k++)link(i,h,i,faceAt(i,k))
    }
    function link(id:number,front:number,i:number,j:number){
      // Keep the first dry band of a newly vented column in the pressure
      // volume at an exactly full seam. Otherwise the supply pass lowers
      // the head to the seam and pass two restores pressure without ever
      // admitting the missing water.
      if(front<=bases[j]+eps&&(list[j][1]<=list[i][1]||front<bases[j]-eps)||trapped(j))return
      const to=owner(j)
      if(parent[to]<0){parent[to]=to;active[count++]=to}
      if(exchange&&list[j][1]===list[i][1]){
        const depth=Math.min(front,list[to][3])-Math.max(bases[j],bases[i])
        if(depth<=eps||(depth<4&&Math.abs(front-list[to][3])>.08))return
      }
      const a=root(id),b=root(to)
      if(a!==b)parent[a]=b
    }
    // Join the whole drop to its landing including empty shafts.
    if(exchange)for(let n=0;n<count;n++){
      const i=active[n]
      if(owners[i])continue // wet volumes already visited their entire rim
      for(let k=0,end=degree(i);k<end;k++){
        const j=faceAt(i,k)
        if(list[j][1]>=list[i][1]||trapped(j))continue
        const to=owner(j)
        if(parent[to]<0){parent[to]=to;active[count++]=to}
        const a=root(i),b=root(to)
        if(a!==b)parent[a]=b
      }
    }
    priorActive=count
    const groups=new Map<number,number[]>()
    for(let n=0;n<count;n++){
      const i=active[n],r=root(i)
      const group=groups.get(r)
      if(group)group.push(i)
      else groups.set(r,[i])
    }
    const spill=new Map<number,number>()
    // The fraction per face must leave enough water for the other three
    // faces. A high sill cannot transfer water below its own elevation.
    function flow(a:number,h:number,i:number,j:number){
      if(h<=bases[j]||list[j][1]!==list[i][1])return
      const to=owner(j)
      if(parent[to]<0)return
      const b=root(to)
      if(a===b)return
      const other=Math.max(bases[i],bases[j],list[to][3])
      if(other>=h||other>=bases[j]+4)return
      const face=Math.min(i,j)*list.length+Math.max(i,j)
      const used=supply?0:spent.get(face)??0
      const drained=used>0&&list[to][3]<=bases[j]
      let q=Math.min(.65,(h-other)*.2,(bases[j]+4-other)*.2)
      if(drained||used+q>.65){
        // A second parallel, open lane can sustain a broad current.
        // Never accelerate a single-cell lip, a wall or an isolated shaft.
        const [x,y,z]=list[i],dx=list[j][0]-x,dz=list[j][2]-z
        let broad=false
        for(const dir of [-1,1]){
          const u=index.get(cellId(x+dir*dz,y,z+dir*dx))
          const v=index.get(cellId(x+dx+dir*dz,y,z+dz+dir*dx))
          if(u!==undefined&&v!==undefined&&h>bases[u]&&h>bases[v]&&
            linked(i,u)&&linked(j,v)&&linked(u,v)){
            broad=true;break
          }
        }
        if(!broad)q=drained?0:.65-used
      }
      if(supply)spent.set(face,q)
      spill.set(a,(spill.get(a)??0)-q)
      spill.set(b,(spill.get(b)??0)+q)
    }
    if(exchange)for(let n=0;n<count;n++){
      const i=active[n],h=list[i][3]
      if(h<=bases[i])continue
      const a=root(i),basin=owners[i]?basins.get(i):undefined
      if(basin){
        const edges=faces(i,basin)
        for(let k=0;k<edges.length;k+=2)flow(a,h,edges[k],edges[k+1])
      }else for(let k=0,end=degree(i);k<end;k++)flow(a,h,i,faceAt(i,k))
    }
    // Preserve the individual debits of finite surfaces even when many
    // submerged mouths feed a common pressure volume.
    const mouths=new Map<number,number[]>()
    const balanced=new Map<number,number>()
    for(let n=0;n<count;n++){
      const i=active[n],basin=owners[i]?basins.get(i):undefined
      if(basin?!basin.mouths.length:!outlets.has(i))continue
      const id=root(i)
      if(basin){
        // A flooded offshore pressure volume can expose hundreds of
        // thousands of saturated faces. When every outside head already
        // equals the inside, no debit is possible. Retain the boundary
        // pressure until the sea, a sill or the common head changes.
        const h=list[i][3]
        if(basin.balanced!==h&&basin.mouths.every(j=>source[j]===h&&h>Math.max(beds[j],bases[j])))
          basin.balanced=h
        if(basin.balanced===h){
          balanced.set(id,Math.max(h,balanced.get(id)??dry))
          continue
        }
        if(groups.get(id)!.length===1){mouths.set(id,basin.mouths);continue}
      }
      let rows=mouths.get(id)
      if(!rows)mouths.set(id,rows=[])
      if(basin)for(const k of basin.mouths)rows.push(k)
      else rows.push(i)
    }
    settled=true
    const nextProfiles=new Map<number,Profile>()
    // Bound retained memory even if a dig separates thousands of pockets.
    let remainingFloors=16384
    for(const [id,ids] of groups){
      let volume=0,head=balanced.get(id)??dry,inlets=head>dry?1:0,drain=Infinity,vents=0
      const key=ids[0],previous=profiles.get(key)
      const shape=previous&&matches(ids,previous)?previous:undefined
      const levels=shape?.levels??new Map<number,number>()
      for(const i of ids){
        const h=list[i][3],basin=owners[i]?basins.get(i):undefined
        if(basin){
          // Fully saturated integer contributions can be combined exactly
          // before the first fractional volume enters the running sum.
          if(shape&&h-basin.high>=4&&Number.isInteger(volume)){
            volume+=basin.members.length*4
            continue
          }
          const bands=basin.levels
          for(let k=0;k<bands.length;k+=2){
            const floor=bands[k],n=bands[k+1]
            volume+=n*Math.max(0,Math.min(4,h-floor))
            if(!shape)levels.set(floor,(levels.get(floor)??0)+n)
          }
        }else{
          const floor=bases[i]
          volume+=Math.max(0,Math.min(4,h-floor))
          if(!shape)levels.set(floor,(levels.get(floor)??0)+1)
        }
      }
      for(const i of mouths.get(id)??[]){
        const floor=bases[i],h=list[owner(i)][3]
        if(source[i]>Math.max(beds[i],floor)){head=Math.max(head,source[i]);inlets++}
        if(h>Math.max(beds[i],source[i])+eps){drain=Math.min(drain,Math.max(beds[i],source[i]));vents++}
      }
      volume+=spill.get(id)??0
      const capacity=(top:number)=>{
        let sum=0
        for(const [floor,count] of levels)sum+=count*Math.max(0,Math.min(4,top-floor))
        return sum
      }
      // A submerged opening admits up to 28.8 m³ per tick. Exposed
      // openings drain down to their sill. A sealed pocket retains its water.
      const ceiling=inlets?capacity(head):0
      if(exchange&&(inlets||vents)){
        // Use each sill's own head. Alternating a full 1.8 m debit and
        // credit through a shallow mouth made whole pools flash dry.
        // A surface cell and a cave column each have 16 m² of storage.
        const minimum=vents?capacity(drain):Infinity
        if(supply)for(const i of mouths.get(id)??[]){
          const sill=Math.max(beds[i],bases[i])
          const inside=Math.max(list[owner(i)][3],bases[i])
          const diff=Math.max(sill,source[i])-Math.max(sill,inside)
          const q=source[i]>sill&&diff>eps&&volume<ceiling?
            Math.min(1.8,.36*(source[i]-inside),.48*diff,ceiling-volume):
            diff< -eps&&volume>minimum?Math.max(-1.8,.36*diff,minimum-volume):0
          // Stacked openings sample the same surface before any debit.
          // Bound repeated exchanges against the live column, including
          // its actual vertex height on a steep cut.
          if(q)volume+=exchange(list[i][0]*4+2,list[i][2]*4+2,q*16,q>0?source[i]-q:inside)/16
        }
      }else if(!exchange){
        if(inlets)volume=Math.max(volume,Math.min(volume+1.8*inlets,ceiling))
        if(vents)volume=Math.min(volume,Math.max(volume-1.8*vents,capacity(drain)))
      }
      const pressurized=inlets&&volume>=ceiling-eps
      let surface=dry
      // Graded floors can overlap in height. Integrate the open area
      // between consecutive floors and ceilings, not one layer at a time.
      if(volume>eps&&levels.size===1){
        for(const [floor,n] of levels)surface=floor+Math.min(4,volume/n)
      }else if(volume>eps){
        const edges=shape?.edges??areaEdges(levels,previous)
        if(levels.size>=8&&levels.size+ids.length<=remainingFloors){
          nextProfiles.set(key,shape??{ids,parts:ids.map(part),levels,edges})
          remainingFloors-=levels.size+ids.length
        }
        let area=0
        for(const [h,d] of edges){
          if(area&&volume<=(h-surface)*area){surface+=volume/area;break}
          volume-=(h-surface)*area
          area+=d;surface=h
        }
      }
      if(surface!==dry&&head>surface&&pressurized)surface=Math.max(surface,Math.min(head,drain))
      for(const i of ids){
        const basin=owners[i]?basins.get(i):undefined
        if(!basin){publish(i,surface);continue}
        basin.rest=supply&&!basin.rim.length&&Math.abs(list[i][3]-surface)<=eps
        if(surface<=basin.high+eps){
          release(i)
          for(const j of basin.members)publish(j,surface)
        }else if(Math.abs(list[i][3]-surface)>eps){
          settled=false
          list[i][3]=surface
          pending.set(i,basin)
        }
      }
    }
    profiles=nextProfiles
    function publish(i:number,surface:number){
      const c=list[i],next=surface>bases[i]+eps?surface:c[3]===trappedAir?trappedAir:dry
      if(Math.abs(next-c[3])>eps){
        c[3]=next;mark(i);changed?.(i);settled=false
        if(next!==dry)loose++
      }
    }
    return !settled
  }
  // A pump transfers actual volume. Never count pressure head above a cell
  // ceiling as stored water. The next tick redistributes the changed volume.
  function transfer(x:number,y:number,z:number,request:number,outlet=surfaceExchange){
    const i=index.get(cellId(Math.floor(x/4),Math.floor((y+.2)/4),Math.floor(z/4)))
    if(i===undefined)return undefined
    const c=list[i],base=bases[i]
    const volume=Math.min(4,Math.max(0,c[3]-base))*16
    const moved=Math.min(volume,Math.max(volume-64,request))
    if(moved){release(i);c[3]=volume===moved?dry:base+(volume-moved)/16;mark(i);changed?.(i);settled=false}
    if(request>=moved)return moved
    // Displace water through a saturated passage, respecting blocked faces.
    // A closed, completely full cavity has nowhere to discharge.
    const queue=[i],visited=new Set(queue)
    let total=moved
    for(const j of queue){
      if(outlets.has(j)){
        const [u,,v]=list[j],rest=request-total
        total+=outlet?outlet(4*u+2,4*v+2,rest):rest
        if(total<=request+eps)break
      }
      for(let n=0,end=degree(j);n<end;n++){
        const k=faceAt(j,n)
        if(visited.has(k)||trapped(k))continue
        visited.add(k)
        const t=list[k],floor=bases[k],level=Math.max(t[3],floor)
        if(level<floor+4){
          const add=Math.min((floor+4-level)*16,total-request)
          release(k);t[3]=level+add/16;total-=add;mark(k);changed?.(k);settled=false
          if(total<=request+eps)return total
        }
        queue.push(k)
      }
    }
    return total
  }
  return {transfer,refresh,regrade,tick,degree,faceAt,outlets,append,at:(x:number,y:number,z:number)=>{
    const i=index.get(cellId(Math.floor(x/4),Math.floor((y+.2)/4),Math.floor(z/4)))
    return i===undefined?undefined:list[owner(i)][3]
  }}
}

export function signature(parts:Module[]){
  return parts.map(m=>[m.x,m.y,m.z,m.r,m.k,+!!m.hp,+m.open,+!!m.pump].join()).join('|')
}
