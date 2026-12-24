// The same shafts repeat coordinates and water levels across many columns.
// Put like values together for WebSocket deflate. Preserve exact heads and
// insertion order because subsequent pressure messages use absolute indices.
export function caveColumns(runs){
  const x=[],y=[],z=[],counts=[],heads=[],levels=[],ids=new Map()
  let u=0,v=0
  for(let i=0;i<runs.length;i+=5){
    x.push(runs[i]-u);z.push(runs[i+2]-v)
    u=runs[i];v=runs[i+2]
    y.push(runs[i+1]);counts.push(runs[i+4])
    const h=runs[i+3]
    let id=ids.get(h)
    if(id===undefined){
      // Bound the dictionary even if every shaft has a different pressure.
      if(ids.size===4096)return null
      ids.set(h,id=levels.length)
      levels.push(h)
    }
    heads.push(id)
  }
  return {x,y,z,counts,heads,levels}
}

export function expandColumns({x,y,z,counts,heads,levels}){
  const runs=[]
  let u=0,v=0
  for(let i=0;i<x.length;i++){
    u+=x[i];v+=z[i]
    runs.push(u,y[i],v,levels[heads[i]],counts[i])
  }
  return runs
}
