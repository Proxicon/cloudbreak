import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
import {pressureSurfaces} from './local-water.mjs'
import {packCaves} from './cave-runs.mjs'

// A vertical column owns exactly one exchange with the surface. Never
// split a column or a face-connected passage between pressure solvers.
const column=([x,,z])=>x*160001+z
const offsets=[1,-1,160001,-160001]
function partition(rows,n){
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
  const load=Array(n).fill(0)
  for(const {keys,weight} of groups.sort((a,b)=>b.weight-a.weight)){
    const lane=load.indexOf(Math.min(...load))
    load[lane]+=weight
    for(const key of keys)owners.set(key,lane)
  }
  return owners
}

// Resolve the entire incoming footprint before choosing a solver. Leading
// rows often arrive first when travelling north or west. Assigning those
// rows to lane zero prematurely forced a full rebuild on the next row.
export function extendOwners(owners,rows,offset){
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
    for(const k of keys)owners.set(k,owner??0)
  }
  return true
}

export function pressurePool(initial,n){
  const lanes=Array.from({length:n},()=>{
    const worker=new Worker(new URL('./hydrology.mjs',import.meta.url),{workerData:{pressure:true}})
    worker.postMessage({initial:{...initial,fluids:undefined}})
    return {worker,ids:[]}
  })
  let owners,offset=0
  function distribute(rows){
    const reset=!owners||!extendOwners(owners,rows,offset)
    if(reset){
      owners=partition(rows,n)
      offset=0
      for(const lane of lanes)lane.ids.length=0
    }
    const add=lanes.map(()=>[])
    for(;offset<rows.length;offset++){
      const row=rows[offset],lane=owners.get(column(row))
      lanes[lane].ids.push(offset)
      add[lane].push(row)
    }
    return add.map(batch=>({reset,runs:batch.length?packCaves(batch,0,true):undefined}))
  }
  return {
    async advance(job,land,rows,changed){
      const updates=distribute(rows)
      const surface=job.cave&&land.flow?land.flow.packet():undefined
      const shores=job.cave&&land.local.water.size?pressureSurfaces(land.local,owners,n):[]
      const replies=await Promise.all(lanes.map(async({worker},i)=>{
        const local={...job,...updates[i],surface,offshore:shores[i]}
        const reply=once(worker,'message')
        worker.postMessage({jobs:[local]},[local.runs,local.offshore].filter(Boolean).map(a=>a.buffer))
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
