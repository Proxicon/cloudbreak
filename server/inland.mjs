// Only the release server embeds a kernel. A source import shares the
// same JS fallback as solo and browsers.
const compiled=typeof __INLAND_WASM__==='string'&&typeof WebAssembly!=='undefined'
  ?new WebAssembly.Module(Buffer.from(__INLAND_WASM__,'base64')):undefined

export function inlandKernel(){
  if(!compiled)return
  let core,plan,bed,d,h,q,capacity=0,count=0,onEdge,kind,links
  let keys,spills,limit

  function record(n,i){
    const a=5*n
    plan[a]=kind[i]?i:~i
    for(let j=0;j<4;j++)plan[a+1+j]=links[4*i+j]
  }
  function spill(i,j,head,amount){
    spills.push(keys[i],keys[j],head,amount)
    return +(spills.length<limit)
  }
  function edge(n,i){
    // Only linked rows enter the kernel. A fringe can turn into an
    // interior cell, but an already tracked neighbour stays tracked.
    onEdge(i,spills)
    if(kind[i])record(n,i)
    return +(!!spills&&spills.length<limit)
  }
  function resize(size){
    core??=new WebAssembly.Instance(compiled,{env:{edge,spill}}).exports
    const {memory}=core
    capacity=Math.max(128,Math.ceil(size*1.25/8)*8)
    const start=Math.ceil(core.base()/8)*8
    // Five i32 indices and four f64 fields per slot. Growth detaches
    // every previous view, so rebuild the plan in journal order.
    const pages=Math.ceil((start+52*capacity-memory.buffer.byteLength)/65536)
    if(pages>0)memory.grow(pages)
    plan=new Int32Array(memory.buffer,start,capacity*5)
    const field=n=>new Float64Array(memory.buffer,start+capacity*(20+8*n),capacity)
    bed=field(0);d=field(1);h=field(2);q=field(3)
    count=0
  }
  return {
    reset(){count=0},
    bind(target,used,depth,floor,change){
      // Before memory.grow detaches any view, preserve the entire live
      // prefix, including pending source and spill credits for this pass.
      if(target>capacity){
        if(depth===d){
          depth=d.slice(0,used);floor=bed.slice(0,used);change=q.slice(0,used)
        }
        resize(target)
      }
      d.set(depth);bed.set(floor);q.set(change)
      return {depth:d,floor:bed,change:q}
    },
    commit(end){
      return core.commit(end,plan.byteOffset,d.byteOffset,q.byteOffset)
    },
    run(wet,interior,neighbors,fringe,ids,drops,max){
      // A new cut first visits the JS linker. Never let a callback
      // allocate neighbours mid-pass or invalidate the typed views.
      if(neighbors[4*wet[0]]===-1)return 0
      onEdge=fringe;kind=interior;links=neighbors
      while(count<wet.length&&neighbors[wet[count]*4]!==-1){
        record(count,wet[count])
        count++
      }
      keys=ids;spills=drops;limit=max
      core.advance(count,keys.length,plan.byteOffset,bed.byteOffset,d.byteOffset,h.byteOffset,q.byteOffset,
        +(!!spills&&spills.length<limit))
      spills=undefined
      return count
    }
  }
}
