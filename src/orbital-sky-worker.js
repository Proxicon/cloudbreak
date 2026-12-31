import {weatherField} from './orbital-fields.js'
import {planetFronts} from './fronts.js'
self.onmessage=({data:{air,generation}})=>{
  const result=weatherField(air,768,planetFronts(air.seed,air.radius,air.time))
  self.postMessage({...result,generation},[result.data.buffer])
}
