// Ordered WebSocket frames contain the local view. The solver and SQLite
// checkpoint retain the four face speeds and all unrounded values.
import {cell as key} from './planet-fluids.js'
const layer=row=>row[0]+' '+row[1]+' '+row[2]
const display=v=>Math.round(v*1000)
function waterRow(c){
 return [c.x,c.z,c.bed,c.h,c.pack,display(c.wet),display(c.foam),+c.lid,display(c.u),display(c.v)]
}
function same(row,c){
 return row&&row[2]===c.bed&&row[3]===c.h&&row[4]===c.pack&&row[5]===display(c.wet)&&
  row[6]===display(c.foam)&&row[7]===+c.lid&&row[8]===display(c.u)&&row[9]===display(c.v)
}
// Keep references to the live cells, not copies of each pressure sample.
// The simulation only appends shore cells. Restores and regrades replace
// topology and invalidate the corresponding spatial index.
const tileKey=(x,z)=>x*200001+z
const indices=new WeakMap()
function tiles(store){
 let index=indices.get(store)
 if(!index){index={};indices.set(store,index)}
 function partition(list){
  const map=new Map()
  for(const c of list){
   const tile=tileKey(Math.floor(c.x/96),Math.floor(c.z/96))
   if(!map.has(tile))map.set(tile,[])
   map.get(tile).push(c)
  }
  return map
 }
 if(index.size!==store.water.size||index.restore!==store.restored){
  index.size=store.water.size;index.restore=store.restored
  index.water=partition(store.water.values())
 }
 if(index.topology!==store.rock.topology){
  index.topology=store.rock.topology
  index.lava=partition(store.rock.layers)
 }
 return index
}
function visit(map,x,z,distance,send){
 const r=Math.ceil(distance/96)
 for(let i=-r;i<r;i++)for(let j=-r;j<r;j++){
  const cells=map.get(tileKey(x/96+i,z/96+j))
  if(cells)for(const c of cells)if(Math.abs(c.x-x)<distance&&Math.abs(c.z-z)<distance)send(c)
 }
}
// The liquid surface and colour are drawn from the remote view. Use
// 0.1 mm and 0.01% increments there, keeping solid collision geometry,
// reservoir geometry and the server's simulation/checkpoint exact.
const surface=v=>Math.round(v*10000)/10000
function lavaRow(c){
 const row=[c.x,c.z,c.low,c.high===Infinity?null:c.high,+c.source,surface(c.depth),c.rock,surface(c.heat),display(c.u),display(c.v)]
 if(c.vent)row.push(1)
 return row
}
export function nearby(store,ws,point,reset,revision){
 if(!store.water.size&&!store.rock.layers.length&&!ws.liquid)return
 const x=Math.round(point.x/96)*96,z=Math.round(point.z/96)*96
 reset=reset||!ws.liquid||ws.liquid.x!==x||ws.liquid.z!==z
 if(reset)ws.liquid={x,z,water:new Map(),lava:new Map(),waiting:new Map(),serial:0}
 const cache=ws.liquid,index=tiles(store)
 const water=[],gone=[],rock=[],removed=[]
 // Priority is distance in 48 m bands, aged every two packets. Do not
 // advance a viewer's baseline until that row is actually sent.
 const buckets=new Map(),waiting=new Map(),present=new Set()
 const serial=++cache.serial
 function offer(id,c){
  const since=cache.waiting.get(id)??serial
  const band=Math.floor(Math.max(Math.abs(c.x-point.x),Math.abs(c.z-point.z))/48)
  const rank=band-Math.floor((serial-since)/2)
  if(!buckets.has(rank))buckets.set(rank,[])
  buckets.get(rank).push(id,c)
  waiting.set(id,since)
 }
 // Include both the 48 m snap and the mesh's own hysteresis plus neighbours.
 visit(index.water,x,z,368,c=>{
  const id=key(c.x,c.z)
  if(!same(cache.water.get(id),c))offer(id,c)
 })
 for(const id of cache.water.keys())if(!store.water.has(id)){
  gone.push(id);cache.water.delete(id)
 }
 visit(index.lava,x,z,480,c=>{
  const id=c.x+' '+c.z+' '+c.low,last=cache.lava.get(id)
  present.add(id)
  if(!last||last[3]!== (c.high===Infinity?null:c.high)||last[4]!==+c.source||
     last[5]!==surface(c.depth)||last[6]!==c.rock||last[7]!==surface(c.heat)||
     last[8]!==display(c.u)||last[9]!==display(c.v)||!!last[10]!==c.vent)offer(id,c)
 })
 for(const id of cache.lava.keys())if(!present.has(id)){
  removed.push(id);cache.lava.delete(id)
 }
 let budget=ws.melt?Math.min(32768,65536-ws.melt.bytes)-256:Infinity
 for(const r of [...buckets.keys()].sort((a,b)=>a-b)){
  const rows=buckets.get(r)
  for(let i=0;i<rows.length&&budget>256;i+=2){
   const id=rows[i],c=rows[i+1],molten=typeof id==='string'
   const row=molten?lavaRow(c):waterRow(c)
   budget-=JSON.stringify(row).length+1
   if(molten){cache.lava.set(id,row);rock.push(row)}
   else{cache.water.set(id,row);water.push(row)}
   waiting.delete(id)
  }
  if(budget<=256)break
 }
 cache.waiting=waiting
 if(reset||water.length||gone.length||rock.length||removed.length)
  return {reset,revision,tick:store.tick,water:[water,gone],lava:[rock,removed]}
}

const received=new WeakMap()
export function receiveNearby(store,msg){
 const [water,gone]=msg.water,[rock,removed]=msg.lava
 // Changes in current speed and water height leave powder untouched.
 // A new or removed cell switches between local and background snow.
 let snowChanged=msg.reset||gone.length>0
 if(msg.reset||gone.length)store.lidsChanged++
 if(msg.reset)store.water.clear()
 for(const id of gone)store.water.delete(id)
 for(const [x,z,bed,h,pack,wet,foam,lid,u,v] of water){
  const id=key(x,z)
  let c=store.water.get(id)
  if(!c){
   c={x,z,sea:false,e:0,s:0,north:0,west:0}
   store.water.set(id,c)
  }
  if(c.lid!==!!lid)store.lidsChanged++
  if(c.pack!==pack)snowChanged=true
  c.bed=bed;c.h=h;c.pack=pack;c.lid=!!lid;c.wet=wet/1000;c.foam=foam/1000;c.u=u/1000;c.v=v/1000
 }
 if(store.id===2&&snowChanged)store.snowRevision=(store.snowRevision??store.revision)+1
 if(msg.reset||rock.length||removed.length){
  let layers=received.get(store)
  // Retain links and animation phase on an ordinary depth/velocity delta.
  if(msg.reset||!layers||removed.length||rock.some(row=>{
   const s=layers.get(layer(row))
   return !s||s.high!==(row[3]??Infinity)||s.source!==!!row[4]||s.vent!==!!row[10]
  })){
   const merged=new Map()
   if(!msg.reset)for(const c of store.rock.layers){
    const row=lavaRow(c);merged.set(layer(row),row)
   }
   for(const id of removed)merged.delete(id)
   for(const row of rock)merged.set(layer(row),row)
   store.rock.restore(merged.values())
   layers=new Map()
   for(const c of store.rock.layers)layers.set(layer([c.x,c.z,c.low]),c)
   received.set(store,layers)
  }else{
   for(const row of rock){
    const s=layers.get(layer(row))
    if(s.rock!==row[6])store.rock.stoneRevision++
    s.depth=row[5];s.rock=row[6];s.heat=row[7]
    s.u=(row[8]??0)/1000;s.v=(row[9]??0)/1000
   }
   store.rock.revision++
  }
 }
 store.tick=msg.tick;store.dirty=true;store.revision++
}
