// Moving inland cells only. The coordinator owns all depths and budgets.
// Each packed row is the donor followed by west, east, north and south.
// An inverted donor denotes a linked fringe handled by the shared weir.
// Never reassociate these f64 debits or collect the four amounts in a sum.
@inline function value(p:usize,i:i32):f64{return load<f64>(p+(<usize>i<<3))}
@inline function put(p:usize,i:i32,v:f64):void{store<f64>(p+(<usize>i<<3),v)}
@external("env", "edge")
declare function edge(n:i32,i:i32):i32
@external("env", "spill")
declare function spill(i:i32,j:i32,head:f64,q:f64):i32
export function base():usize{return __heap_base}
let writing:i32=0

@inline function send(i:i32,j:i32,s:f64,cap:f64,h:usize,q:usize,record:bool):f64{
  const head=s-value(h,j)
  if(head<=.00005)return 0.
  const a=head*.225
  const moved=a<cap?a:cap
  if(record&&head>.055&&moved>.004&&writing!=0)writing=spill(i,j,head,moved)
  put(q,j,value(q,j)+moved)
  return moved
}
// A linked dry neighbour can only take water when its floor is below
// the donor. Leave new wet slots, outlets, and coastal routing to JS.
// A dry slot holds depth -1, so h[j] + 1 is only an estimate. Use
// the actual floor when testing a face close to its sill.
let floors:usize=0
function fringe(n:i32,i:i32,p:usize,d:usize,h:usize,q:usize,record:bool):void{
  if(load<i32>(p,4)==-3){writing=edge(n,i);return}
  const depth=value(d,i)*.249
  if(depth<.000001)return
  const limit=depth<.19?depth:.19,top=value(h,i)
  let blocked:u32=0
  for(let k:u32=1;k<=4;k++){
    const j=load<i32>(p+(k<<2))
    if(j<0)blocked|=1<<k
    else if(value(d,j)<0.){
      if(top>value(floors,j)){writing=edge(n,i);return}
      blocked|=1<<k
    }
  }
  if(!blocked){writing=edge(n,i);return}
  let delta=value(q,i)
  for(let k:u32=1;k<=4;k++){
    if((blocked&(1<<k))==0)delta-=send(i,load<i32>(p+(k<<2)),top,limit,h,q,record)
  }
  put(q,i,delta)
}
@inline function row(n:i32,plan:usize,d:usize,h:usize,q:usize,record:bool):void{
  const p=plan+<usize>n*20,i=load<i32>(p)
  if(i<0){fringe(n,~i,p,d,h,q,record);return}
  const depth=value(d,i)*.249
  if(depth<.000001)return
  const limit=depth<.19?depth:.19
  const top=value(h,i)
  let delta=value(q,i)
  delta-=send(i,load<i32>(p,4),top,limit,h,q,record)
  delta-=send(i,load<i32>(p,8),top,limit,h,q,record)
  delta-=send(i,load<i32>(p,12),top,limit,h,q,record)
  delta-=send(i,load<i32>(p,16),top,limit,h,q,record)
  put(q,i,delta)
}
export function advance(end:i32,size:i32,plan:usize,bed:usize,d:usize,h:usize,q:usize,capture:i32,split:i32):i32{
  for(let i=0;i<size;i++)put(h,i,value(bed,i)+value(d,i))
  floors=bed
  writing=capture
  // Compile the common remainder without a spill branch on any face.
  let n=0
  while(n<end&&writing!=0)row(n++,plan,d,h,q,true)
  if(split!=0)return n
  for(;n<end;n++)row(n,plan,d,h,q,false)
  return n
}

// At the cut between lanes the same donor can touch both sets of cells.
// Keep exactly one writer per delta, including the four ordered debits.
function boundary(p:usize,mask:u32,d:usize,h:usize,q:usize):void{
  const i=load<i32>(p),depth=value(d,i)*.249
  if(depth<.000001)return
  const limit=depth<.19?depth:.19,top=value(h,i)
  let delta=(mask&1)!=0?value(q,i):0.
  for(let k:u32=1;k<=4;k++){
    const j=load<i32>(p+(k<<2)),head=top-value(h,j)
    if(head<=.00005)continue
    const a=head*.225,moved=a<limit?a:limit
    if((mask&(1<<k))!=0)put(q,j,value(q,j)+moved)
    delta-=moved
  }
  if((mask&1)!=0)put(q,i,delta)
}

export function lane(order:usize,count:i32,first:i32,plan:usize,d:usize,h:usize,q:usize):void{
  // The serial prefix has already written any visible spills. The two
  // lists are immutable subsequences of the original journal.
  let lo=0,hi=count
  while(lo<hi){
    const mid=(lo+hi)>>1
    if((load<i32>(order+(<usize>mid<<2))&0x07ffffff)<first)lo=mid+1
    else hi=mid
  }
  for(let k=lo;k<count;k++){
    const code=load<u32>(order+(<usize>k<<2)),n=<i32>(code&0x07ffffff),mask=code>>27
    if(mask==0)row(n,plan,d,h,q,false)
    else boundary(plan+<usize>n*20,mask,d,h,q)
  }
}

// The JS tail may still have offered water back into this prefix.
// Commit only when both paths have finished every face.
export function commit(end:i32,plan:usize,d:usize,q:usize):i32{
  let moved:i32=0
  for(let n=0;n<end;n++){
    const code=load<i32>(plan+<usize>n*20)
    const i=code<0?~code:code
    const amount=value(q,i)
    put(d,i,value(d,i)+amount)
    put(q,i,0.)
    moved+=<i32>(amount!=0.)
  }
  return moved
}
