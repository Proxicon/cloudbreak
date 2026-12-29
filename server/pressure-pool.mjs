import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
import {cell} from '../src/flow.ts'
import {streamRegion} from '../src/headwaters.ts'
import {homeRegion} from '../src/globe.ts'
import {pressureSurfaces} from './local-water.mjs'
import {packCaves} from './cave-runs.mjs'

// A vertical column owns exactly one exchange with the surface. Never
// split a column or a face-connected passage between pressure solvers.
const column=([x,,z])=>x*160001+z
const offsets=[1,-1,160001,-160001]
function partition(rows,n,reserve){
  const columns=new Map(),owners=new Map(),groups=[]
  for(const row of rows){
    const key=column(row)
    columns.set(key,(columns.get(key)||0)+(row[3]>4*row[1]?8:1))
  }
  for(const start of columns.keys()){
    const keys=[start]
    let weight=columns.get(start)
    columns.delete(start)
    for(const key of keys)for(const off of offsets){
      const k=key+off,w=columns.get(k)
      if(w){columns.delete(k);keys.push(k);weight+=w}
    }
    groups.push({keys,weight})
  }
  // On very large Home saves leave one of the existing three lanes
  // light. A new breach then joins small islands instead of waiting for
  // millions of old rows. Cap their aggregate weight too, so a fragmented
  // mine can't move all work to the same solver.
  const load=Array(reserve?n-1:n).fill(0)
  let spare=131072
  for(const {keys,weight} of groups.sort((a,b)=>b.weight-a.weight)){
    let lane
    if(reserve&&weight<4096&&weight<=spare){
      lane=n-1
      spare-=weight
    }else{
      lane=load.indexOf(Math.min(...load))
      load[lane]+=weight
    }
    for(const key of keys)owners.set(key,lane)
  }
  return owners
}

// Resolve the entire incoming footprint before choosing a solver. Leading
// rows often arrive first when travelling north or west. Assigning those
// rows to lane zero prematurely forced a full rebuild on the next row.
export function extendOwners(owners,rows,offset,assign=()=>0,assigned){
  const fresh=new Set()
  for(let i=offset;i<rows.length;i++){
    const k=column(rows[i])
    if(!owners.has(k))fresh.add(k)
  }
  for(const start of fresh){
    const keys=[start]
    fresh.delete(start)
    let owner
    for(const key of keys)for(const d of offsets){
      const k=key+d
      if(fresh.delete(k)){keys.push(k);continue}
      const near=owners.get(k)
      if(near===undefined)continue
      if(owner!==undefined&&owner!==near)return false
      owner=near
    }
    owner??=assign(keys)
    for(const k of keys){
      owners.set(k,owner)
      assigned?.(k,owner)
    }
  }
  return true
}

// A new island should not default to the busiest lane. When a bridge
// changes ownership, rebuild only the lanes that actually exchange rows.
// Preserve journal order in each, including a newly inserted older row.
export function distributor(lanes,home=true){
  let owners,offset=0
  const n=lanes.length
  // A 64 m tile is only a lookup into whole lanes. It never crops the
  // pressure graph. A long passage touching the focus still exchanges
  // water with every cell and outlet at its distant end.
  const tiles=new Map(),all=(1<<n)-1
  function activeLanes(focus){
    if(!home||!focus?.length)return all
    let mask=0
    for(const [x,z] of focus){
      if(!Number.isSafeInteger(Math.floor(x))||!Number.isSafeInteger(Math.floor(z)))return all
      for(let i=Math.floor((x-300)/64);i<=Math.floor((x+300)/64);i++)
        for(let k=Math.floor((z-300)/64);k<=Math.floor((z+300)/64);k++){
          mask|=tiles.get(i*160001+k)??0
          if(mask===all)return mask
        }
    }
    return mask
  }
  // The graph samples and exchanges at the centre of each 4 m column.
  // Use the basin's rounding here (including negative half cells), once
  // per column, rather than walking the whole flood every pressure tick.
  let surfaceKeys=lanes.map(()=>[]),streamKeys=lanes.map(()=>[])
  function assigned(key,lane){
    if(!home)return
    const u=Math.round(key/160001),x=4*u+2,z=4*(key-u*160001)+2
    const tile=Math.floor(x/64)*160001+Math.floor(z/64)
    tiles.set(tile,(tiles.get(tile)??0)|(1<<lane))
    if(homeRegion(x,z)){
      // The sampled basin centre is two metres east and south. A face
      // on a tile edge must wake for either side of the exchange.
      const sampled=Math.floor((x+2)/64)*160001+Math.floor((z+2)/64)
      if(sampled!==tile)tiles.set(sampled,(tiles.get(sampled)??0)|(1<<lane))
      surfaceKeys[lane].push(cell(x,z))
    }
    if(streamRegion(x,z))streamKeys[lane].push(cell(x,z))
  }
  function distribute(rows,focus){
    const load=lanes.map(l=>l.ids.length)
    function assign(keys){
      const id=load.indexOf(Math.min(...load))
      load[id]+=keys.length
      return id
    }
    const reset=new Set()
    if(!owners||!extendOwners(owners,rows,offset,assign,assigned)){
      const next=partition(rows,n,home&&n>=3&&rows.length>=1_000_000)
      tiles.clear()
      surfaceKeys=lanes.map(()=>[])
      streamKeys=lanes.map(()=>[])
      if(!owners)for(let i=0;i<n;i++)reset.add(i)
      for(const [key,to] of next){
        assigned(key,to)
        const from=owners?.get(key)
        if(from!==undefined&&from!==to){reset.add(from);reset.add(to)}
      }
      owners=next
    }
    const add=lanes.map(()=>[])
    for(const i of reset)lanes[i].ids.length=0
    for(let j=reset.size?0:offset;j<rows.length;j++){
      const row=rows[j],lane=owners.get(column(row))
      if(j<offset&&!reset.has(lane))continue
      lanes[lane].ids.push(j)
      add[lane].push(row)
    }
    offset=rows.length
    return {owners,surfaceKeys,streamKeys,active:activeLanes(focus),
      updates:add.map((batch,i)=>({reset:reset.has(i),runs:batch.length?packCaves(batch,0,true):undefined}))}
  }
  return distribute
}

// Wet slots are append-only. Zero is a real, depleted slot, whereas an
// absent slot still uses the natural river or sea level. Only the coordinator
// steps the basin and tracks its inflow and outflow.
export function pressureSurface(flow,keys){
  let cells,n=0
  for(const key of keys){
    const depth=flow.depthAt(key)
    if(depth===undefined)continue
    cells??=new Float64Array(keys.length*2)
    cells[n++]=key
    cells[n++]=depth
  }
  if(n)return {ticks:flow.ticks,inflow:0,outflow:0,cells:cells.subarray(0,n)}
}

// Each coordinator owns one append-only basin until shutdown. Track the
// intersection incrementally: most cave columns never touch a finite
// surface. Repartitioning replaces the lane key arrays and resets the index.
export function pressureIndex(){
  let columns,offset=0,seen=0
  const owned=new Set(),wet=[]
  return (flow,keys)=>{
    if(keys!==columns){
      columns=keys;offset=0;seen=flow.wetCount
      owned.clear();wet.length=0
    }
    for(;seen<flow.wetCount;seen++){
      const k=flow.wetKey(seen)
      if(owned.has(k))wet.push(k)
    }
    for(;offset<keys.length;offset++){
      const k=keys[offset]
      owned.add(k)
      if(flow.depthAt(k)!==undefined)wet.push(k)
    }
    return pressureSurface(flow,wet)
  }
}

export function pressurePool(initial,n){
  const lanes=Array.from({length:n},()=>{
    const worker=new Worker(new URL('./hydrology.mjs',import.meta.url),{workerData:{pressure:true}})
    worker.postMessage({initial:{...initial,fluids:undefined,flood:undefined}})
    return {worker,ids:[],index:pressureIndex(),springs:pressureIndex()}
  })
  const distribute=distributor(lanes,initial.id===0)
  let offshore=false,columns,previous=0
  return {
    async advance(job,land,rows,changed){
      const {updates,owners,surfaceKeys,streamKeys,active}=distribute(rows,job.focus)
      if(columns!==owners||previous!==owners.size){
        columns=owners;previous=owners.size
        offshore=!land.flow||surfaceKeys.reduce((sum,keys)=>sum+keys.length,0)<owners.size
      }
      const shores=job.cave&&active&&offshore&&land.local.water.size?pressureSurfaces(land.local,owners,n,active):[]
      const replies=await Promise.all(lanes.map(async({worker,index,springs},i)=>{
        // Even a sleeping lane must apply topology and door changes,
        // and return any dirty heads from its last overlapped pass.
        // Only a real pressure solve can send early surface debits.
        const cave=job.cave&&!!(active&(1<<i))
        const surface=cave&&land.flow?index(land.flow,surfaceKeys[i]):undefined
        const tributaries=cave&&streamKeys[i].length?springs(land.streams,streamKeys[i])?.cells:undefined
        const local={...job,...updates[i],cave,overlap:cave&&job.overlap,surface,tributaries,offshore:cave?shores[i]:undefined}
        const reply=once(worker,'message')
        worker.postMessage({jobs:[local]},[local.runs,local.offshore,surface?.cells,tributaries].filter(Boolean).map(a=>a.buffer))
        return (await reply)[0]
      }))
      // Commit in stable order, never in OS completion order. Lanes saw
      // the same pre-exchange surface and have disjoint surface writers.
      for(const [lane,{heads,transfers}] of replies.entries()){
        for(let i=0;i<transfers.length;i+=3){
          const q=transfers[i+2]
          if(land.exchange(transfers[i],transfers[i+1],q)!==q)throw Error('Inconsistent water transfer')
        }
        const ids=lanes[lane].ids
        for(let i=0;i<heads.length;i+=3){
          const end=heads[i]+heads[i+1],h=heads[i+2]
          for(let j=heads[i];j<end;j++){
            const id=ids[j]
            rows[id][3]=h
            changed.add(id)
          }
        }
      }
    },
    async close(){
      await Promise.all(lanes.map(async({worker})=>{
        const done=once(worker,'exit')
        worker.postMessage(null)
        await done
      }))
    }
  }
}
