import {TerrainData} from './terrain-data'
import {patch} from './globe-patch'
import type {IceState} from './pack'
let land:TerrainData,ice:IceState|undefined
self.onmessage=({data:m})=>{
 if(m.home){
  land=new TerrainData(m.seed,m.home,m.geology)
  land.edits=m.edits
  ice=m.ice
  return
 }
 const p=patch(land,m.tile,m.n,ice)
 self.postMessage({...p,generation:m.generation,revision:m.revision},{
  transfer:[p.positions.buffer,...p.albedo.map(x=>x.data.buffer),...p.normals.map(x=>x.data.buffer)]
 })
}
