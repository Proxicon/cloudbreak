import {Worker} from 'node:worker_threads'
import {south} from '../src/flow.ts'
const coastMarker=-3
// Only the release server embeds a kernel. A source import shares the
// same JS fallback as solo and browsers.
const compiled=typeof __INLAND_WASM__==='string'&&typeof WebAssembly!=='undefined'
  ?new WebAssembly.Module(Buffer.from(__INLAND_WASM__,'base64')):undefined

export function inlandKernel(){
  if(!compiled)return
  let core,plan,bed,d,h,q,capacity=0,count=0,onEdge,kind,links
  let keys,spills,limit,memory,parallel=false,helper,order,planned=0,localCount=0,otherCount=0
  const done=new Int32Array(new SharedArrayBuffer(4))
  // A receiver can move off the coordinator only if all four donors
  // already have permanent, fully linked rows. Sources, dry fringes and
  // later appends therefore never need to write a remote delta.
  function partition(){
    const remote=new Uint8Array(capacity)
    for(let n=0;n<count;n++){
      const i=plan[n*5]
      if(i>=0)remote[i]=1
    }
    const stop=Math.floor(count*.68)
    for(let n=0;n<count;n++){
      const j=n*5,i=plan[j]
      if(i>=0&&n<stop&&remote[plan[j+1]]&&remote[plan[j+2]]&&remote[plan[j+3]]&&remote[plan[j+4]])remote[i]=2
    }
    // A work list uses the low 27 bits for the journal row and an
    // optional 5-bit destination mask for rows straddling the boundary.
    order=new Uint32Array(memory.buffer,q.byteOffset+q.byteLength,capacity*2)
    localCount=otherCount=0
    for(let n=0;n<count;n++){
      const j=n*5
      let mask=0
      if(plan[j]>=0)for(let k=0;k<5;k++)if(remote[plan[j+k]]===2)mask|=1<<k
      if(mask!==31)order[localCount++]=mask?n|((31^mask)<<27):n
      if(mask)order[capacity+otherCount++]=mask===31?n:n|(mask<<27)
    }
    planned=count
    if(otherCount&&!helper){
      helper=new Worker(new URL('./inland-lane.mjs',import.meta.url),{workerData:{memory,compiled,done}})
    }
  }
  function advance(capture){
    if(parallel&&count>=131072){
      if(!planned||count-planned>planned/8)partition()
      while(planned<count){order[localCount++]=planned++}
    }
    const args=[plan.byteOffset,d.byteOffset,h.byteOffset,q.byteOffset]
    const split=otherCount>0
    const first=core.advance(count,keys.length,plan.byteOffset,bed.byteOffset,d.byteOffset,h.byteOffset,q.byteOffset,capture,+split)
    if(!split||first===count)return
    Atomics.store(done,0,0)
    helper.postMessage([order.byteOffset+capacity*4,otherCount,first,...args])
    core.lane(order.byteOffset,localCount,first,...args)
    // This wait is on the hydrology worker only. Never expose partial
    // credits to the serial tail, pressure, checkpoint or game thread.
    Atomics.wait(done,0,0,30000)
    if(Atomics.load(done,0)!==1)throw Error('Incomplete inland water step')
  }

  function record(n,i){
    const a=5*n
    plan[a]=kind[i]?i:~i
    for(let j=0;j<4;j++)plan[a+1+j]=links[4*i+j]
    // The southern band uses a different weir. Flag it for JS even if
    // every neighbour is flooded. Keys encode z in 4 m steps.
    if(!kind[i]&&south(keys[i])>=3380)plan[a+1]=coastMarker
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
    memory??=new WebAssembly.Memory({initial:1,maximum:32768,shared:true})
    core??=new WebAssembly.Instance(compiled,{env:{memory,edge,spill}}).exports
    capacity=Math.max(128,Math.ceil(size*1.25/8)*8)
    const start=Math.ceil(core.base()/8)*8
    // Five indices, four f64 fields, and space for two work lists if
    // enabled. Rebuild all views together when their offsets change.
    const pages=Math.ceil((start+(parallel?60:52)*capacity-memory.buffer.byteLength)/65536)
    if(pages>0)memory.grow(pages)
    plan=new Int32Array(memory.buffer,start,capacity*5)
    const field=n=>new Float64Array(memory.buffer,start+capacity*(20+8*n),capacity)
    bed=field(0);d=field(1);h=field(2);q=field(3)
    count=planned=otherCount=0
  }
  return {
    parallel(){if(core)throw Error('Enable parallel flow before binding');parallel=true},
    async close(){if(helper)await helper.terminate()},
    reset(){count=planned=otherCount=0},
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
      onEdge=fringe;kind=interior;links=neighbors;keys=ids
      while(count<wet.length&&neighbors[wet[count]*4]!==-1){
        record(count,wet[count])
        count++
      }
      spills=drops;limit=max
      advance(+(!!spills&&spills.length<limit))
      spills=undefined
      return count
    }
  }
}
