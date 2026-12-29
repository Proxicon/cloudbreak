// The same shafts repeat coordinates and water levels across many columns.
// Put like values together for WebSocket deflate. Preserve exact heads and
// insertion order because subsequent pressure messages use absolute indices.
export function columnWriter(){
  const x=[],y=[],z=[],counts=[],heads=[],levels=[],ids=new Map()
  let u=0,v=0
  function add(a,b,c,h,n){
    let id=ids.get(h)
    if(id===undefined){
      // Bound the dictionary even if every shaft has a different pressure.
      if(ids.size===4096)return false
      ids.set(h,id=levels.length)
      levels.push(h)
    }
    x.push(a-u);z.push(c-v)
    u=a;v=c
    y.push(b);counts.push(n)
    heads.push(id)
    return true
  }
  return {add,columns:{x,y,z,counts,heads,levels}}
}

export function caveColumns(runs){
  const {add,columns}=columnWriter()
  for(let i=0;i<runs.length;i+=5)
    if(!add(runs[i],runs[i+1],runs[i+2],runs[i+3],runs[i+4]))return null
  return columns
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

// On the return trip the server sends a complete Home checkpoint while
// the pilot is still above the belt. Feed its shafts straight into the
// cave index in small slices, without building a second array of runs.
// Check append offsets against the entire checkpoint, including the rows
// still in transit to the index. Apply live digs in order after the base.
export function caveReplay({caveColumns:columns,caveRuns:runs}){
  if(!columns&&!runs)return
  if(!columns&&runs.length%5)throw Error('Incomplete cave run')
  const count=columns?columns.counts.length:runs.length/5
  let total=0
  for(let i=0;i<count;i++){
    const n=columns?columns.counts[i]:runs[5*i+4]
    if(!Number.isSafeInteger(n)||n<1||n>160001)throw Error('Invalid cave run')
    total+=n
  }
  const tail=[]
  let length=total,i=0,x=0,y=0,z=0,head,left=0
  return {
    get length(){return length},
    append(rows,ramps){
      length+=rows.length
      tail.push({rows,ramps})
    },
    step(cells,world){
      if(cells.length<total){
        const first=cells.length,end=Math.min(total,first+256)
        while(cells.length<end){
          if(!left){
            if(columns){
              x+=columns.x[i];z+=columns.z[i];y=columns.y[i]
              head=columns.levels[columns.heads[i]]
              left=columns.counts[i]
            }else{
              const j=5*i
              x=runs[j];y=runs[j+1];z=runs[j+2];head=runs[j+3];left=runs[j+4]
            }
            i++
          }
          cells.push([x,y++,z,head])
          left--
        }
        world.caves.restoreSlice(cells,first)
        return false
      }
      if(tail.length){
        const {rows,ramps}=tail.shift()
        for(const c of rows)cells.push(c)
        world.extendCaves(rows,ramps)
        return false
      }
      return world.caves.finishSlice()
    }
  }
}
