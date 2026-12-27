import {TerrainData} from './terrain-data'
import {patch} from './globe-patch'
let land:TerrainData
self.onmessage=({data:m})=>{
 if(m.home){land=new TerrainData(m.seed,m.home,m.geology);land.edits=m.edits;return}
 const p=patch(land,m.tile,m.n)
 self.postMessage({...p,generation:m.generation},{transfer:[p.positions.buffer,p.colors.buffer]})
}
