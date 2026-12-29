// Moving inland cells only. The coordinator owns all depths and budgets.
// Each packed row is the donor followed by west, east, north and south.
// An inverted donor denotes a linked fringe handled by the shared weir.
// Never reassociate these f64 debits or collect the four amounts in a sum.
@inline function value(p:usize,i:i32):f64{return load<f64>(p+(<usize>i<<3))}
@inline function put(p:usize,i:i32,v:f64):void{store<f64>(p+(<usize>i<<3),v)}
@external("env", "edge")
declare function edge(n:i32,i:i32):i32
@external("env", "spill")
declare function spill(n:i32,i:i32,j:i32,head:f64,q:f64):i32
export function base():usize{return __heap_base}
let writing:i32=0

// Match inlandLimit in src/flow.ts, including the higher cap for deep cuts.
@inline function allowance(depth:f64):f64{
  return depth>1.52?min(.19+depth*.0625,depth*.125):min(.19,depth*.249)
}
@inline function send(n:i32,i:i32,j:i32,s:f64,cap:f64,h:usize,q:usize,record:bool):f64{
  const head=s-value(h,j)
  if(head<=.00005)return 0.
  const a=head*.225
  const moved=a<cap?a:cap
  if(record&&head>.055&&moved>.004&&writing!=0)writing=spill(n,i,j,head,moved)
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
  const depth=value(d,i)
  if(depth*.249<.000001)return
  const limit=allowance(depth),top=value(h,i)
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
    if((blocked&(1<<k))==0)delta-=send(n,i,load<i32>(p+(k<<2)),top,limit,h,q,record)
  }
  put(q,i,delta)
}
@inline function row(n:i32,plan:usize,d:usize,h:usize,q:usize,record:bool):void{
  const p=plan+<usize>n*20,i=load<i32>(p)
  if(i<0){fringe(n,~i,p,d,h,q,record);return}
  const depth=value(d,i)
  if(depth*.249<.000001)return
  const limit=allowance(depth)
  const top=value(h,i)
  let delta=value(q,i)
  delta-=send(n,i,load<i32>(p,4),top,limit,h,q,record)
  delta-=send(n,i,load<i32>(p,8),top,limit,h,q,record)
  delta-=send(n,i,load<i32>(p,12),top,limit,h,q,record)
  delta-=send(n,i,load<i32>(p,16),top,limit,h,q,record)
  put(q,i,delta)
}
export function prepare(start:i32,size:i32,bed:usize,d:usize,h:usize):void{
  for(let i=start;i<size;i++)put(h,i,value(bed,i)+value(d,i))
}
export function advance(end:i32,plan:usize,bed:usize,d:usize,h:usize,q:usize,capture:i32):void{
  floors=bed
  writing=capture
  // Compile the common remainder without a spill branch on any face.
  let n=0
  while(n<end&&writing!=0)row(n++,plan,d,h,q,true)
  for(;n<end;n++)row(n,plan,d,h,q,false)
}

// At the cut between lanes the same donor can touch both sets of cells.
// Keep exactly one writer per delta, including the four ordered debits.
function boundary(n:i32,p:usize,mask:u32,d:usize,h:usize,q:usize,record:bool):void{
  const i=load<i32>(p),depth=value(d,i)
  if(depth*.249<.000001)return
  const limit=allowance(depth),top=value(h,i)
  let delta=(mask&1)!=0?value(q,i):0.
  for(let k:u32=1;k<=4;k++){
    const j=load<i32>(p+(k<<2)),head=top-value(h,j)
    if(head<=.00005)continue
    const a=head*.225,moved=a<limit?a:limit
    if(record&&head>.055&&moved>.004&&writing!=0)writing=spill(n,i,j,head,moved)
    if((mask&(1<<k))!=0)put(q,j,value(q,j)+moved)
    delta-=moved
  }
  if((mask&1)!=0)put(q,i,delta)
}

export function lane(order:usize,count:i32,plan:usize,bed:usize,d:usize,h:usize,q:usize,capture:i32,local:i32):void{
  floors=bed
  writing=capture
  // Only the coordinator records spills on shared rows. No boundary
  // donor is counted twice, even when the two lists fill independently.
  let k=0
  for(;k<count&&writing!=0;k++){
    const code=load<u32>(order+(<usize>k<<2)),n=<i32>(code&0x07ffffff),mask=code>>27
    if(mask==0)row(n,plan,d,h,q,true)
    else boundary(n,plan+<usize>n*20,mask,d,h,q,local!=0)
  }
  for(;k<count;k++){
    const code=load<u32>(order+(<usize>k<<2)),n=<i32>(code&0x07ffffff),mask=code>>27
    if(mask==0)row(n,plan,d,h,q,false)
    else boundary(n,plan+<usize>n*20,mask,d,h,q,false)
  }
}

// The JS tail may still have offered water back into this prefix.
// Commit only when both paths have finished every face.
export function commit(start:i32,end:i32,linear:i32,plan:usize,d:usize,q:usize):i32{
  let moved:i32=0,n=start
  for(;n<end&&n<linear;n++){
    const amount=value(q,n)
    put(d,n,value(d,n)+amount)
    put(q,n,0.)
    moved+=<i32>(amount!=0.)
  }
  for(;n<end;n++){
    const code=load<i32>(plan+<usize>n*20)
    const i=code<0?~code:code
    const amount=value(q,i)
    put(d,i,value(d,i)+amount)
    put(q,i,0.)
    moved+=<i32>(amount!=0.)
  }
  return moved
}

// Eight additional passes use the coastal weir only, with no splash
// output. Open sea and newly wetted boundaries retain JS accounting.
@external("env","coastEdge")
declare function coastEdge(i:i32):void
export function coast(plan:usize,end:i32,bed:usize,d:usize,q:usize):void{
  for(let n=0;n<end;n++){
    const p=plan+<usize>n*20,i=load<i32>(p)
    if(i<0){coastEdge(~i);continue}
    const depth=value(d,i),cap=depth*.249
    if(cap<.000001)continue
    const floor=value(bed,i),surface=floor+depth
    let delta=value(q,i)
    for(let k:u32=1;k<=4;k++){
      const j=load<i32>(p+(k<<2))
      if(j<0)continue
      const bottom=value(bed,j),head=surface-(bottom+value(d,j))
      if(head<=.00005)continue
      const aperture=surface-max(floor,bottom)
      if(aperture<=0)continue
      const flux=.41*aperture*Math.sqrt(19.62*min(aperture,head))*.05/4
      const moved=min(min(flux,head*.225),cap)
      if(moved<.000001)continue
      delta-=moved
      put(q,j,value(q,j)+moved)
    }
    put(q,i,delta)
  }
}
