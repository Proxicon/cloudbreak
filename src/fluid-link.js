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
export function nearby(store,ws,point,reset,revision){
 if(!store.water.size&&!store.rock.layers.length&&!ws.liquid)return
 const x=Math.round(point.x/96)*96,z=Math.round(point.z/96)*96
 reset=reset||!ws.liquid||ws.liquid.x!==x||ws.liquid.z!==z
 if(reset)ws.liquid={x,z,water:new Map(),lava:new Map()}
 const cache=ws.liquid,near=c=>Math.abs(c.x-x)<=240&&Math.abs(c.z-z)<=240
 const water=[],gone=[],rock=[],removed=[]
 // Within a fixed window, unchanged cells need no allocation or encoding.
 for(const c of store.water.values()){
  if(!near(c))continue
  const id=key(c.x,c.z)
  if(same(cache.water.get(id),c))continue
  const row=waterRow(c)
  cache.water.set(id,row);water.push(row)
 }
 for(const id of cache.water.keys())if(!store.water.has(id)){
  gone.push(id);cache.water.delete(id)
 }
 const layers=new Map()
 for(const row of store.rock.rows(near)){
  const id=layer(row),last=cache.lava.get(id)
  if(!last||row.some((v,i)=>v!==last[i]))rock.push(row)
  layers.set(id,row)
 }
 for(const id of cache.lava.keys())if(!layers.has(id))removed.push(id)
 cache.lava=layers
 if(reset||water.length||gone.length||rock.length||removed.length)
  return {reset,revision,tick:store.tick,water:[water,gone],lava:[rock,removed]}
}

export function receiveNearby(store,msg){
 const [water,gone]=msg.water,[rock,removed]=msg.lava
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
  c.bed=bed;c.h=h;c.pack=pack;c.lid=!!lid;c.wet=wet/1000;c.foam=foam/1000;c.u=u/1000;c.v=v/1000
 }
 if(msg.reset||rock.length||removed.length){
  const layers=new Map()
  if(!msg.reset)for(const row of store.rock.rows())layers.set(layer(row),row)
  for(const id of removed)layers.delete(id)
  for(const row of rock)layers.set(layer(row),row)
  store.rock.restore(layers.values())
 }
 store.tick=msg.tick;store.dirty=true;store.revision++
}
