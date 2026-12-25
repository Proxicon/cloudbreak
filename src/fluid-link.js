// Ordered family frames carry a neighbourhood, not the planet checkpoint.
// Terrain revision is checked by the receiver before applying these deltas.
const key=(row,rock)=>rock?row[0]+' '+row[1]+' '+row[2]:row[0]+' '+row[1]
function table(rows,rock){
 return new Map(rows.map(r=>[key(r,rock),r]))
}
export function nearby(store,ws,point,reset,revision){
 const x=Math.round(point.x/96)*96,z=Math.round(point.z/96)*96
 const state=store.save(c=>Math.abs(c.x-x)<=240&&Math.abs(c.z-z)<=240)
 if(!state&&!ws.liquid)return
 reset=reset||!ws.liquid||ws.liquid.x!==x||ws.liquid.z!==z
 if(reset)ws.liquid={x,z,water:new Map(),lava:new Map()}
 const cache=ws.liquid
 const {water=[],lava=[],...header}=state??{}
 const result={reset,revision,header}
 let changed=reset
 for(const [name,rows] of [['water',water],['lava',lava]]){
  const entries=table(rows,name==='lava')
  const prev=cache[name],added=[],removed=[]
  for(const [id,row] of entries){
   const last=prev.get(id)
   if(!last||row.some((value,i)=>value!==last[i]))added.push(row)
  }
  for(const id of prev.keys())if(!entries.has(id))removed.push(id)
  cache[name]=entries
  if(added.length||removed.length)changed=true
  result[name]=[added,removed]
 }
 if(changed)return result
}
export function receiveNearby(store,msg){
 const state=msg.reset?{}:store.save()??{}
 for(const name of ['water','lava']){
  const rows=table(state[name]??[],name==='lava')
  const [changes,removed]=msg[name]
  for(const id of removed)rows.delete(id)
  for(const row of changes)rows.set(key(row,name==='lava'),row)
  state[name]=Array.from(rows.values())
 }
 if(msg.header.version)store.restore({...state,...msg.header})
}
