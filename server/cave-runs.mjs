import {columnWriter} from '../src/crew-caves.js'

// A bore visits successive heights within each column. Preserve insertion
// order exactly because live water updates address cells by absolute index.
// Format is [x, firstY, z, waterHead, count, ...]. No head quantization.
function visitRuns(rows,start,add){
  for(let i=start;i<rows.length;){
    const c=rows[i]
    let j=i+1
    for(;j<rows.length;j++){
      const b=rows[j]
      if(b[0]!==c[0]||b[1]!==c[1]+(j-i)||b[2]!==c[2]||b[3]!==c[3])break
    }
    if(!add(c[0],c[1],c[2],c[3],j-i))return false
    i=j
  }
  return true
}

export function packCaves(rows,start=0,transfer=false){
  // A transfer moves the entire backing buffer even for a short subarray.
  // Count very large journals before allocating a worst-case five doubles
  // per cell on each of the checkpoint, coordinator and pressure workers.
  let size=rows.length-start
  if(transfer&&size>=262144){
    size=0
    visitRuns(rows,start,()=>{size++;return true})
  }
  const runs=transfer?new Float64Array(size*5):[]
  let n=0
  visitRuns(rows,start,(x,y,z,h,count)=>{
    runs[n++]=x;runs[n++]=y;runs[n++]=z;runs[n++]=h;runs[n++]=count
    return true
  })
  return transfer?runs.subarray(0,n):runs
}

// Joining a large world used to materialise a second multi-million-number
// run array immediately before JSON encoding the pilot's entire map.
export function wireCaves(rows,start=0){
  if(rows.length-start>1000){
    const {add,columns}=columnWriter()
    if(visitRuns(rows,start,add)&&columns.counts.length>1000)return {caveColumns:columns}
  }
  return {caveRuns:packCaves(rows,start)}
}

export function unpackCaves(runs){
  if(!(Array.isArray(runs)||runs instanceof Float64Array)||runs.length%5)throw Error('Incomplete cave run')
  const rows=[]
  for(let i=0;i<runs.length;i+=5){
    const count=runs[i+4]
    if(!Number.isSafeInteger(count)||count<1||count>160001)throw Error('Invalid cave run')
    for(let n=0;n<count;n++)rows.push([runs[i],runs[i+1]+n,runs[i+2],runs[i+3]])
  }
  return rows
}

// A single checkpoint worker sees every batch in order. The initial
// snapshot seeds its copy, then only new coordinates and water changes
// cross the thread boundary. SQLite still gets a complete world each time.
export function caveDelta(rows,offset,wet){
  const runs=packCaves(rows,offset,true)
  if(wet instanceof HeadChanges)return {offset,runs,heads:wet.pack(rows),ranges:true}
  const heads=new Float64Array(offset?wet.size*2:0)
  let n=0
  if(offset)for(const i of wet)if(i<offset){
    heads[n++]=i
    heads[n++]=rows[i][3]
  }
  return {offset,runs,heads:heads.subarray(0,n)}
}

export function applyCaveDelta(rows,{offset,runs,heads,ranges}){
  if(offset!==rows.length)throw Error('Checkpoint cave sequence mismatch')
  for(const row of unpackCaves(runs))rows.push(row)
  if(ranges)for(let i=0;i<heads.length;i+=3){
    const end=heads[i]+heads[i+1]
    for(let k=heads[i];k<end;k++)rows[k][3]=heads[i+2]
  }
  else for(let i=0;i<heads.length;i+=2)rows[heads[i]][3]=heads[i+1]
  return rows
}

// Checkpoint coordinates never change. Keep the original column runs
// plus a dense head per row instead of a second graph of boxed arrays.
// Adjacent runs may merge after a water change, including across batches.
export class CheckpointCaves {
  columns=[]
  heads=new Float64Array(0)
  size=0
  update({offset,runs,heads,ranges}){
    if(offset!==this.size)throw Error('Checkpoint cave sequence mismatch')
    if(runs.length%5)throw Error('Incomplete cave run')
    let size=offset
    for(let i=4;i<runs.length;i+=5){
      const n=runs[i]
      if(!Number.isSafeInteger(n)||n<1||n>160001)throw Error('Invalid cave run')
      size+=n
    }
    if(size>this.heads.length){
      const next=new Float64Array(Math.max(64,Math.ceil(size*1.125)))
      next.set(this.heads);this.heads=next
    }
    const depth=this.heads,cols=this.columns
    for(let i=0;i<runs.length;i+=5){
      const x=runs[i],y=runs[i+1],z=runs[i+2],end=this.size+runs[i+4]
      const k=cols.length-4
      if(k>=0&&cols[k]===x&&cols[k+2]===z&&cols[k+1]+cols[k+3]===y)cols[k+3]+=runs[i+4]
      else cols.push(x,y,z,runs[i+4])
      depth.fill(runs[i+3],this.size,end)
      this.size=end
    }
    for(let i=0;i<heads.length;i+=ranges?3:2){
      const start=heads[i],end=start+(ranges?heads[i+1]:1)
      if(start<0||end>size||end<=start)throw Error('Invalid cave head range')
      depth.fill(heads[i+(ranges?2:1)],start,end)
    }
  }
  apply(delta,paged=false){
    this.update(delta)
    if(paged&&this.size>1024)return {runs:this}
    const packed=this.pages(Infinity).next().value??[]
    return this.size>1024?{runs:packed}:unpackCaves(packed)
  }
  // The periodic writer consumes each page before the next batch can
  // change heads. Keep consecutive cells in one run across page edges.
  *pages(limit=65535){
    const {heads:depth,columns:cols}=this
    let packed=[]
    for(let i=0,start=0;i<cols.length;i+=4){
      const end=start+cols[i+3]
      for(let j=start;j<end;){
        let k=j+1
        while(k<end&&depth[k]===depth[j])k++
        packed.push(cols[i],cols[i+1]+(j-start),cols[i+2],depth[j],k-j)
        if(packed.length>=limit){yield packed;packed=[]}
        j=k
      }
      start=end
    }
    if(packed.length)yield packed
  }
}

// Record dirty indices once per publication, even during substeps. A common
// head on a million cells should cross a worker boundary in a handful of
// ranges, without allocating a million JS Set entries per batch.
export class HeadChanges {
  bits=new Uint32Array(0)
  first=Infinity
  last=-1
  add(i){
    const word=i>>>5
    if(word>=this.bits.length){
      const bits=new Uint32Array(Math.max(64,word+1,this.bits.length*2))
      bits.set(this.bits);this.bits=bits
    }
    this.bits[word]|=1<<(i&31)
    if(word<this.first)this.first=word
    if(word>this.last)this.last=word
  }
  pack(rows){
    const out=[]
    let end=-1,head=0
    for(let w=this.first;w<=this.last;w++){
      for(let bits=this.bits[w];bits;bits&=bits-1){
        const i=w*32+31-Math.clz32(bits&-bits),h=rows[i][3]
        if(i===end&&h===head)out[out.length-2]++
        else out.push(i,1,h)
        head=h;end=i+1
      }
      this.bits[w]=0
    }
    this.first=Infinity;this.last=-1
    return Float64Array.from(out)
  }
}
