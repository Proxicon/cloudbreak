import type {Module} from './habitat'
import type {TerrainData} from './terrain-data'
import type {VoidCell} from './caverns'

export type Exchange=(x:number,z:number,request:number,head?:number)=>number
const dry=-10000, eps=1e-7
const dirs=[[0,-1],[-1,0],[0,1],[1,0]]
// Save coordinates are integer cell indices in (-80000,80000). This
// packing is exact in a JS number, including one extra neighbour cell.
export const cellId=(x:number,y:number,z:number)=>(x*160001+z)*160001+y
const edge=(x:number,y:number,z:number,axis:number)=>[x,y,z,axis].join()

// Label the positive face of each 4 m cell whose centre-to-centre segment
// crosses a solid panel. Exact ties belong to the cell on the positive side.
function walls(parts:Module[]){
  const blocked=new Set<string>()
  for(const m of parts){
    if(!m.hp||m.open||[3,7,8,9].includes(m.k))continue
    const cap=m.k===0||m.k===2
    const [dx,dz]=dirs[m.r]
    const axis=cap?1:dx?0:2
    const centre=[m.x+(cap?0:6*dx),m.y+(cap?(m.k===2?6:0):3),m.z+(cap?0:6*dz)]
    const lo=centre.map((c,i)=>Math.ceil((c-2-(i===axis?0:i===1?3:6))/4)-(i===axis?1:0))
    const hi=centre.map((c,i)=>Math.ceil((c-2+(i===axis?0:i===1?3:6))/4))
    for(let x=lo[0];x<hi[0];x++)for(let y=lo[1];y<hi[1];y++)for(let z=lo[2];z<hi[2];z++)blocked.add(edge(x,y,z,axis))
  }
  return blocked
}

export function network(list:VoidCell[],land:TerrainData,parts:Module[],changed?:(i:number)=>void,ramps?:Map<number,import('./cutter').Grade>){
  const bases:number[]=[]
  const blocked=walls(parts),neighbors:number[][]=[]
  const index=new Map<number,number>(),outlets=new Set<number>()
  const beds:number[]=[],source:number[]=[]
  const heights=new Map<number,number>()
  let parent=new Int32Array(list.length),active=new Int32Array(list.length)
  // One bit per wet cell or submerged inlet. Walk set bits in the same
  // order as the save, including when a previously dry room opens.
  let candidates=new Uint32Array(Math.ceil(list.length/32))
  function mark(i:number){
    const c=list[i],mask=1<<(i&31)
    if(c[3]>bases[i]||source[i]>beds[i])candidates[i>>>5]|=mask
    else candidates[i>>>5]&=~mask
  }
  let settled=false, surfaceExchange:Exchange|undefined
  const tiles=new Map<string,number[]>()
  function connect(i:number){
    const [x,y,z]=list[i]
    const id=cellId(x,y,z)
    index.set(id,i)
    bases[i]=index.has(id-1)?y*4:Math.min((y+1)*4,ramps?.get(id)?.[3]??y*4)
    const upper=index.get(id+1)
    if(upper!==undefined)bases[upper]=(y+1)*4
    source[i]=dry
    neighbors.push([])
    const key=Math.floor(x/32)+','+Math.floor(z/32)
    if(!tiles.has(key))tiles.set(key,[])
    tiles.get(key)!.push(i)
    const col=x*160001+z
    const h=beds[i]=heights.get(col)??land.height(x*4+2,z*4+2)
    heights.set(col,h)
    mark(i)
    if((y+1)*4>=h&&(!blocked.size||!blocked.has(edge(x,y,z,1))))outlets.add(i)
    for(let a=0;a<3;a++)for(let d=-1;d<=1;d+=2){
      const u=x+(a===0?d:0),v=y+(a===1?d:0),w=z+(a===2?d:0)
      const j=index.get(cellId(u,v,w))
      if(j===undefined||j===i)continue
      if(blocked.size&&blocked.has(d>0?edge(x,y,z,a):edge(u,v,w,a)))continue
      neighbors[i].push(j);neighbors[j].push(i)
    }
  }
  for(let i=0;i<list.length;i++)connect(i)
  // A drill adds voids without changing any existing terrain heights.
  // Refresh only columns whose corner heights could change. Edits can
  // wrap across a pole, and a tile's first vertex borders its predecessor.
  function refresh(changed:Set<string>){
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
      if((y+1)*4>=h&&(!blocked.size||!blocked.has(edge(x,y,z,1))))outlets.add(i)
      else outlets.delete(i)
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
    if(c[3]>bases[i]){
      c[3]+=base-bases[i]
      changed?.(i)
    }
    bases[i]=base
    mark(i)
    settled=false
  }
  function append(c:VoidCell){
    const i=list.push(c)-1
    if(i>=parent.length){
      const size=Math.max(64,list.length*2)
      parent=new Int32Array(size);active=new Int32Array(size)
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
  function tick(lake:(x:number,z:number)=>number,exchange?:Exchange){
    surfaceExchange=exchange
    for(const i of outlets){
      const [x,,z]=list[i],h=lake(x*4+2,z*4+2)
      if(source[i]!==h){source[i]=h;mark(i);settled=false}
    }
    if(settled)return false
    // Only flooded cells, submerged mouths and their immediate frontier
    // participate. Dry rock galleries must not allocate one basin per cell.
    parent.fill(-1)
    let count=0
    for(let word=0;word<candidates.length;word++)for(let bits=candidates[word];bits;bits&=bits-1){
      const i=word*32+31-Math.clz32(bits&-bits)
      const h=list[i][3]
      const empty=h<=bases[i]
      if(empty&&source[i]<=beds[i])continue
      if(parent[i]<0){parent[i]=i;active[count++]=i}
      if(empty)continue
      const front=h
      for(const j of neighbors[i]){
        if(front<=bases[j]+eps)continue
        if(parent[j]<0){parent[j]=j;active[count++]=j}
        // A thin lip of water over a ledge cannot instantly equalize
        // the reservoirs on either side. Join fully submerged faces or
        // nearly level free surfaces. Route the remaining flow below.
        if(exchange&&list[j][1]===list[i][1]){
          const floor=bases[j],other=list[j][3]
          const depth=Math.min(front,other)-floor
          if(depth<=eps||(depth<4&&Math.abs(front-other)>.08))continue
        }
        const a=root(i),b=root(j)
        if(a!==b)parent[a]=b
      }
    }
    // Gravity connects the whole fall to its landing cell. A stream
    // crosses an empty shaft without leaving one floating pool per step.
    if(exchange)for(let n=0;n<count;n++){
      const i=active[n]
      for(const j of neighbors[i]){
        if(list[j][1]>=list[i][1])continue
        if(parent[j]<0){parent[j]=j;active[count++]=j}
        const a=root(i),b=root(j)
        if(a!==b)parent[a]=b
      }
    }
    const groups=new Map<number,number[]>()
    for(let n=0;n<count;n++){
      const i=active[n],r=root(i)
      if(!groups.has(r))groups.set(r,[])
      groups.get(r)!.push(i)
    }
    const spill=new Map<number,number>()
    if(exchange){
      // At most four horizontal faces can feed a cell. Bound the debit
      // by the depth *above that face*, and the credit by its free space.
      for(let n=0;n<count;n++){
        const i=active[n],a=root(i),floor=bases[i],h=list[i][3]
        if(h<=floor)continue
        for(const j of neighbors[i]){
          if(list[j][1]!==list[i][1]||parent[j]<0)continue
          const b=root(j)
          const other=Math.max(floor,list[j][3])
          if(a===b||other>=h||other>=floor+4)continue
          const q=Math.min(.65,(h-other)*.2,(floor+4-other)*.2)
          spill.set(a,(spill.get(a)??0)-q)
          spill.set(b,(spill.get(b)??0)+q)
        }
      }
    }
    settled=true
    for(const [id,ids] of groups){
      let volume=0,head=dry,inlets=0,drain=Infinity,vents=0
      const levels=new Map<number,number>()
      for(const i of ids){
        const [,y,,h]=list[i],floor=bases[i]
        volume+=Math.max(0,Math.min(4,h-floor))
        levels.set(floor,(levels.get(floor)??0)+1)
        if(source[i]>Math.max(beds[i],floor)){head=Math.max(head,source[i]);inlets++}
        if(outlets.has(i)&&h>Math.max(beds[i],source[i])+eps){drain=Math.min(drain,Math.max(beds[i],source[i]));vents++}
      }
      volume+=spill.get(id)??0
      const capacity=(top:number)=>{
        let sum=0
        for(const [floor,count] of levels)sum+=count*Math.max(0,Math.min(4,top-floor))
        return sum
      }
      // A submerged opening admits up to 28.8 m³ per tick. Exposed
      // openings drain down to their sill. A sealed pocket retains its water.
      if(exchange&&(inlets||vents)){
        // Use each sill's own head. Alternating a full 1.8 m debit and
        // credit through a shallow mouth made whole pools flash dry.
        // A surface cell and a cave column each have 16 m² of storage.
        const ceiling=inlets?capacity(head):0,minimum=vents?capacity(drain):Infinity
        for(const i of ids){
          if(!outlets.has(i))continue
          const [x,y,z]=list[i],sill=Math.max(beds[i],bases[i])
          const inside=Math.max(list[i][3],bases[i])
          const diff=Math.max(sill,source[i])-Math.max(sill,inside)
          const q=source[i]>sill&&diff>eps&&volume<ceiling?
            Math.min(1.8,.36*(source[i]-inside),.48*diff,ceiling-volume):
            diff< -eps&&volume>minimum?Math.max(-1.8,.36*diff,minimum-volume):0
          // Stacked openings sample the same surface before any debit.
          // Bound repeated exchanges against the live column, including
          // its actual vertex height on a steep cut.
          if(q)volume+=exchange(x*4+2,z*4+2,q*16,q>0?source[i]-q:inside)/16
        }
      }else{
        if(inlets)volume=Math.max(volume,Math.min(volume+1.8*inlets,capacity(head)))
        if(vents)volume=Math.min(volume,Math.max(volume-1.8*vents,capacity(drain)))
      }
      const pressurized=inlets&&volume>=capacity(head)-eps
      let surface=dry
      for(const [floor,count] of [...levels].sort(([a],[b])=>a-b)){
        if(volume<=eps)break
        surface=floor+Math.min(4,volume/count)
        volume-=4*count
      }
      if(surface!==dry&&head>surface&&pressurized)surface=Math.max(surface,Math.min(head,drain))
      for(const i of ids){
        const c=list[i],next=surface>bases[i]+eps?surface:dry
        if(Math.abs(next-c[3])>eps){c[3]=next;mark(i);changed?.(i);settled=false}
      }
    }
    return !settled
  }
  // A pump transfers actual volume. Never count pressure head above a cell
  // ceiling as stored water. The next tick redistributes the changed volume.
  function transfer(x:number,y:number,z:number,request:number){
    const i=index.get(cellId(Math.floor(x/4),Math.floor((y+.2)/4),Math.floor(z/4)))
    if(i===undefined)return undefined
    const c=list[i],base=bases[i]
    const volume=Math.min(4,Math.max(0,c[3]-base))*16
    const moved=Math.min(volume,Math.max(volume-64,request))
    if(moved){c[3]=volume===moved?dry:base+(volume-moved)/16;mark(i);changed?.(i);settled=false}
    if(request>=moved)return moved
    // Displace water through a saturated passage, respecting blocked faces.
    // A closed, completely full cavity has nowhere to discharge.
    const queue=[i],visited=new Set(queue)
    let total=moved
    for(const j of queue){
      if(outlets.has(j)){
        const [u,,v]=list[j],rest=request-total
        total+=surfaceExchange?surfaceExchange(4*u+2,4*v+2,rest):rest
        if(total<=request+eps)break
      }
      for(const k of neighbors[j]){
        if(visited.has(k))continue
        visited.add(k)
        const t=list[k],floor=bases[k],level=Math.max(t[3],floor)
        if(level<floor+4){
          const add=Math.min((floor+4-level)*16,total-request)
          t[3]=level+add/16;total-=add;mark(k);changed?.(k);settled=false
          if(total<=request+eps)return total
        }
        queue.push(k)
      }
    }
    return total
  }
  return {transfer,refresh,regrade,tick,neighbors,outlets,append,at:(x:number,y:number,z:number)=>{
    const i=index.get(cellId(Math.floor(x/4),Math.floor((y+.2)/4),Math.floor(z/4)))
    return i===undefined?undefined:list[i][3]
  }}
}

export function signature(parts:Module[]){
  return parts.map(m=>[m.x,m.y,m.z,m.r,m.k,m.hp,+m.open].join()).join('|')
}
