import {lunarChart,type LunarInput} from './lunar-map'

let chart:ReturnType<typeof lunarChart>|undefined
self.onmessage=({data:m}:{data:LunarInput})=>{
 if(!chart||m.reset||chart.width!==m.width)chart=lunarChart(m.width,m.geology)
 const map=chart.update(m.changes)
 self.postMessage(map,{transfer:[map.heights.buffer,...map.mipmaps.map(m=>m.data.buffer)]})
}
