import {parentPort} from 'node:worker_threads'
import {network} from '../src/cave-water.ts'
import {Land} from './land.mjs'

// Keep the pressure graph off the 20 Hz movement thread. Coordinates are
// append-only in save order. A job transfers only newly excavated columns.
const cells=[],changed=new Set()
const unlimited=(_x,_z,q)=>q
let land,parts=[]
function advance({hydro,cave,edits,runs,parts:updated}){
  if(updated){parts=updated;land.graph=undefined}
  if(edits)for(const e of edits)land.deform(e.x,e.z,e.radius,e.depth)
  if(runs)for(let n=0;n<runs.length;n+=5){
    for(let j=0;j<runs[n+4];j++){
      const row=[runs[n],runs[n+1]+j,runs[n+2],runs[n+3]]
      if(land.graph)land.graph.append(row)
      else cells.push(row)
    }
  }
  if(land.flow){
    land.p.hydro=hydro
    land.streams.step()
    land.surfaceStep()
  }
  if(cave){
    land.graph??=network(cells,land.terrain,parts,i=>changed.add(i))
    land.graph.tick((x,z)=>land.water(x,z),land.flow?.exchange??unlimited)
  }
}
parentPort.on('message',message=>{
  if(!message)return parentPort.close()
  if(message.initial){land=new Land(message.initial);return}
  for(const job of message.jobs)advance(job)
  const heads=new Float64Array(changed.size*2)
  let j=0
  for(const i of changed){heads[j++]=i;heads[j++]=cells[i][3]}
  changed.clear()
  const flood=land.flow?.packet()
  const buffers=[heads.buffer]
  if(flood)buffers.push(flood.cells.buffer)
  parentPort.postMessage({heads,flood,spills:land.spills},buffers)
})
