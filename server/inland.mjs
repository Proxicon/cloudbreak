import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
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
  const events=new Float64Array(new SharedArrayBuffer(320*5*8))
  const rows=[],localDrops=[]
  let linear=0,coastPlan,coastCount=0,onCoast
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
    const stop=Math.floor(count*.57)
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
      helper=new Worker(new URL('./inland-lane.mjs',import.meta.url),{workerData:{memory,compiled,done,events}})
    }
  }
  function join(){
    // Only the dedicated hydrology worker waits. Do not expose partial
    // credits to the serial tail, pressure, checkpoints or the game.
    // A previous store can become visible before its notify. If that
    // notify wakes our next wait, check the current completion word again.
    let result=Atomics.load(done,0)
    while(!result){
      if(Atomics.wait(done,0,0,30000)==='timed-out')throw Error('Inland water step timed out')
      result=Atomics.load(done,0)
    }
    if(result<1)throw Error('Incomplete inland water step')
    return result-1
  }
  function advance(capture){
    if(parallel&&count>=131072){
      if(!planned||count-planned>planned/8)partition()
      while(planned<count){order[localCount++]=planned++}
    }
    const args=[plan.byteOffset,bed.byteOffset,d.byteOffset,h.byteOffset,q.byteOffset]
    const budget=capture?Math.ceil((limit-spills.length)/4)*5:0
    if(!otherCount||budget>events.length){
      core.prepare(0,keys.length,bed.byteOffset,d.byteOffset,h.byteOffset)
      core.advance(count,...args,capture)
      return
    }
    const mid=keys.length>>>1
    Atomics.store(done,0,0)
    helper.postMessage(['prepare',0,mid,keys.length,bed.byteOffset,d.byteOffset,h.byteOffset])
    core.prepare(0,mid,bed.byteOffset,d.byteOffset,h.byteOffset)
    join()
    const out=spills
    if(capture){
      rows.length=localDrops.length=0
      spills=localDrops
    }
    Atomics.store(done,0,0)
    helper.postMessage(['lane',budget,order.byteOffset+capacity*4,otherCount,...args,capture,0])
    core.lane(order.byteOffset,localCount,...args,capture,1)
    const end=join()
    if(!capture)return
    // Merge only the visible prefix. A shared face reports on the
    // coordinator, so equal row numbers can only occur in one list.
    let a=0,b=0
    while((a<rows.length||b<end)&&out.length<limit){
      if(b===end||a<rows.length&&rows[a]<events[b]){
        const start=a++*4
        out.push(spills[start],spills[start+1],spills[start+2],spills[start+3])
      }else{
        out.push(keys[events[b+1]],keys[events[b+2]],events[b+3],events[b+4])
        b+=5
      }
    }
    spills=out
  }

  function record(n,i){
    const a=5*n
    plan[a]=kind[i]?i:~i
    for(let j=0;j<4;j++)plan[a+1+j]=links[4*i+j]
    // The southern band uses a different weir. Flag it for JS even if
    // every neighbour is flooded. Keys encode z in 4 m steps.
    if(!kind[i]&&south(keys[i])>=3380)plan[a+1]=coastMarker
  }
  function spill(n,i,j,head,amount){
    if(spills===localDrops)rows.push(n)
    spills.push(keys[i],keys[j],head,amount)
    return +(spills.length<limit)
  }
  function edge(n,i){
    // Only linked rows enter the kernel. A fringe can turn into an
    // interior cell, but an already tracked neighbour stays tracked.
    onEdge(i,spills)
    if(spills===localDrops)while(rows.length*4<spills.length)rows.push(n)
    if(kind[i])record(n,i)
    return +(!!spills&&spills.length<limit)
  }
  function resize(size){
    memory??=new WebAssembly.Memory({initial:1,maximum:32768,shared:true})
    core??=new WebAssembly.Instance(compiled,{env:{memory,edge,spill,coastEdge:i=>onCoast(i)}}).exports
    capacity=Math.max(128,Math.ceil(size*1.25/8)*8)
    const start=Math.ceil(core.base()/8)*8
    // Five indices, four f64 fields, and space for two work lists if
    // enabled. Rebuild all views together when their offsets change.
    const pages=Math.ceil((start+(parallel?60:52)*capacity-memory.buffer.byteLength)/65536)
    if(pages>0)memory.grow(pages)
    plan=new Int32Array(memory.buffer,start,capacity*5)
    const field=n=>new Float64Array(memory.buffer,start+capacity*(20+8*n),capacity)
    bed=field(0);d=field(1);h=field(2);q=field(3)
    coastCount=linear=count=planned=otherCount=0;coastPlan=undefined
  }
  return {
    parallel(){if(core)throw Error('Enable parallel flow before binding');parallel=true},
    async close(){
      if(!helper)return
      // Every scheduled job has joined before close. Let the helper
      // release its shared memory and leave the event loop normally.
      const done=once(helper,'exit')
      helper.postMessage(null)
      helper=undefined
      planned=otherCount=0
      const [status]=await done
      if(status!==0)throw Error('Inland water worker failed on shutdown')
    },
    reset(){coastCount=linear=count=planned=otherCount=0;coastPlan=undefined},
    bind(target,used,depth,floor,change){
      // Growth moves every field's offset. Preserve the entire live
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
    coast(wet,neighbors,coastal,fringe){
      if(!core||!wet.length)return 0
      if(!coastPlan||wet.length*5>coastPlan.length){
        const offset=q.byteOffset+q.byteLength+(parallel?capacity*8:0)
        const length=Math.ceil(wet.length*1.25)*5
        const pages=Math.ceil((offset+length*4-memory.buffer.byteLength)/65536)
        if(pages>0)memory.grow(pages)
        coastPlan=new Int32Array(memory.buffer,offset,length)
        coastCount=0
      }
      // No callback may link new neighbours while WASM owns its views.
      // Keep open faces in JS even if they become fully wet later.
      while(coastCount<wet.length){
        const i=wet[coastCount]
        if(neighbors[4*i]===-1)break
        const p=5*coastCount++
        coastPlan[p]=i
        for(let k=0;k<4;k++){
          const j=neighbors[4*i+k]
          coastPlan[p+k+1]=coastal[j]?j:-1
          if(coastal[j]&&d[j]<0)coastPlan[p]=~i
        }
      }
      onCoast=fringe
      core.coast(coastPlan.byteOffset,coastCount,bed.byteOffset,d.byteOffset,q.byteOffset)
      return coastCount
    },
    commit(end){
      const args=[linear,plan.byteOffset,d.byteOffset,q.byteOffset]
      if(!otherCount)return core.commit(0,end,...args)
      const mid=end>>>1
      Atomics.store(done,0,0)
      helper.postMessage(['commit',0,mid,end,...args])
      return core.commit(0,mid,...args)+join()
    },
    run(wet,interior,neighbors,fringe,ids,drops,max){
      // A new cut first visits the JS linker. Never let a callback
      // allocate neighbours mid-pass or invalidate the typed views.
      if(neighbors[4*wet[0]]===-1)return 0
      onEdge=fringe;kind=interior;links=neighbors;keys=ids
      while(count<wet.length&&neighbors[wet[count]*4]!==-1){
        if(count===linear&&wet[count]===count)linear++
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
