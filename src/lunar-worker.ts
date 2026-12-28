import {bodyMap} from './lunar-map'

// The chart is immutable and generated just once per browser session.
// Send the Moon first, so it appears before the distant reverse view.
for(const id of [7,0] as const){
  const map=bodyMap(id,id?1536:768)
  self.postMessage(map,{transfer:[map.data.buffer]})
}
