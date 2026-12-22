import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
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

export function pressurePool(initial,n){
  const lanes=Array.from({length:n},()=>{
    const worker=new Worker(new URL('./hydrology.mjs',import.meta.url),{workerData:{pressure:true}})
    worker.postMessage({initial})
    return {worker,ids:[]}
  })
  let owners,offset=0
  function distribute(rows){
    let reset=!owners
    // A new cut can join two formerly independent basins. Repartition
    // from the last published heads before running any more exchanges.
    for(let i=offset;!reset&&i<rows.length;i++){
      const k=column(rows[i])
      if(owners.has(k))continue
      let owner
      for(const d of offsets){
        const near=owners.get(k+d)
        if(near===undefined)continue
        if(owner!==undefined&&owner!==near){reset=true;break}
        owner=near
      }
      owners.set(k,owner??0)
    }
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
      const replies=await Promise.all(lanes.map(async({worker},i)=>{
        const local={...job,...updates[i],surface}
        const reply=once(worker,'message')
        worker.postMessage({jobs:[local]},local.runs?[local.runs.buffer]:[])
        return (await reply)[0]
      }))
      // Commit in stable order, never in OS completion order. Lanes saw
      // the same pre-exchange surface and have disjoint surface writers.
      for(const [lane,{heads,transfers}] of replies.entries()){
        for(let i=0;i<transfers.length;i+=3){
          const q=transfers[i+2]
          if(land.flow.exchange(transfers[i],transfers[i+1],q)!==q)throw Error('Inconsistent water transfer')
        }
        for(let i=0;i<heads.length;i+=2){
          const id=lanes[lane].ids[heads[i]]
          rows[id][3]=heads[i+1]
          changed.add(id)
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
