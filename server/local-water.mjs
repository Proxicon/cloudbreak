import {cell} from '../src/planet-fluids.js'
import {mirrorStorage} from '../src/flow.ts'

// The coordinator advances the finite shore, snow and cave system together.
// Publish one completed batch to the game. Use doubles for all face speeds
// and budgets, without transferring the solver graph or allocating row arrays.
export function localPacket(local,storage){
  if(!local.water.size)return
  const size=local.water.size*15
  const rows=mirrorStorage(size,storage)
  let i=0
  for(const c of local.water.values()){
    rows[i++]=c.x;rows[i++]=c.z;rows[i++]=c.bed;rows[i++]=c.h
    rows[i++]=c.pack;rows[i++]=c.wet;rows[i++]=c.foam
    rows[i++]=c.e;rows[i++]=c.s;rows[i++]=+c.lid;rows[i++]=+c.sea
    rows[i++]=c.north;rows[i++]=c.west;rows[i++]=c.u;rows[i++]=c.v
  }
  const {tick,remainder,input,output,precipitation}=local
  return {tick,remainder,input,output,precipitation,rows,...local.id===2&&{snowModel:2}}
}
// Rows are append-only between restores. The game can add a cell in a
// different order from the worker when an edit is in flight, so verify both
// coordinates before using a cached row. Rebuild after any save restore.
const mirrors=new WeakMap()
export function receiveLocal(local,packet,editsPending){
  const {rows,tick,remainder,input,output,precipitation}=packet
  Object.assign(local,{tick,remainder,input,output,precipitation})
  let mirror=mirrors.get(local)
  if(!mirror||mirror.map!==local.water||mirror.restored!==local.restored){
    mirror={map:local.water,restored:local.restored,cells:[]}
    mirrors.set(local,mirror)
  }
  const cells=mirror.cells
  for(let i=0,n=0;i<rows.length;i+=15,n++){
    const x=rows[i],z=rows[i+1]
    let c=cells[n]
    if(!c||c.x!==x||c.z!==z){
      const key=cell(x,z)
      c=local.water.get(key)
      if(!c){
        c={x,z,bed:rows[i+2]}
        local.water.set(key,c)
      }
      cells[n]=c
    }
    // A later dig has already lowered the collision surface on the game
    // thread. Its water volume is unchanged until that edit reaches us.
    if(!editsPending)c.bed=rows[i+2]
    c.h=rows[i+3];c.pack=rows[i+4];c.wet=rows[i+5];c.foam=rows[i+6]
    c.e=rows[i+7];c.s=rows[i+8];c.lid=!!rows[i+9];c.sea=!!rows[i+10]
    c.north=rows[i+11];c.west=rows[i+12];c.u=rows[i+13];c.v=rows[i+14]
  }
  local.flowing=local.dirty=true
  local.revision++
}

// Pressure lanes only need the bed and depth in the offshore Home columns
// they own. They never advance the grid or originate an independent tide.
// Shore cells and column assignments are append-only between restores
// and repartitions. Re-index when either grows. The bed and depth still
// come from the current surface on each pressure step.
const shoreColumns=new WeakMap()
export function pressureSurfaces(local,owners,n,active=-1){
  let c=shoreColumns.get(local)
  if(!c||c.map!==local.water||c.restored!==local.restored||c.size!==local.water.size||
     c.owners!==owners||c.count!==owners.size||c.lanes.length!==n){
    const lanes=Array.from({length:n},()=>[])
    for(const row of local.water.values()){
      const lane=owners.get(Math.floor(row.x/4)*160001+Math.floor(row.z/4))
      if(lane!==undefined)lanes[lane].push(row)
    }
    c={map:local.water,restored:local.restored,size:local.water.size,owners,count:owners.size,lanes}
    shoreColumns.set(local,c)
  }
  return c.lanes.map((lane,index)=>{
    if(!lane.length||!(active&(1<<index)))return
    const result=new Float64Array(4*lane.length)
    let i=0
    for(const row of lane){
      result[i++]=row.x;result[i++]=row.z;result[i++]=row.bed;result[i++]=row.h
    }
    return result
  })
}
export function receivePressure(local,rows){
  for(let i=0;i<rows.length;i+=4){
    const x=rows[i],z=rows[i+1],key=cell(x,z)
    let c=local.water.get(key)
    if(!c){c={x,z};local.water.set(key,c)}
    c.bed=rows[i+2];c.h=rows[i+3]
  }
}
