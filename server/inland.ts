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
@inline function row(n:i32,plan:usize,d:usize,h:usize,q:usize,record:bool):void{
  const p=plan+<usize>n*20,i=load<i32>(p)
  if(i<0){writing=edge(n,~i);return}
  // Keep the per-pass donor budget identical to inlandLimit in src/flow.ts.
  const depth=value(d,i)
  const limit=depth>1.52?min(.38,depth*.125):min(.19,depth*.249)
  if(limit<.000001)return
  const top=value(h,i)
  let delta=value(q,i)
  delta-=send(i,load<i32>(p,4),top,limit,h,q,record)
  delta-=send(i,load<i32>(p,8),top,limit,h,q,record)
  delta-=send(i,load<i32>(p,12),top,limit,h,q,record)
  delta-=send(i,load<i32>(p,16),top,limit,h,q,record)
  put(q,i,delta)
}
export function advance(end:i32,size:i32,plan:usize,bed:usize,d:usize,h:usize,q:usize,capture:i32):void{
  for(let i=0;i<size;i++)put(h,i,value(bed,i)+value(d,i))
  writing=capture
  // Compile the common remainder without a spill branch on any face.
  let n=0
  while(n<end&&writing!=0)row(n++,plan,d,h,q,true)
  for(;n<end;n++)row(n,plan,d,h,q,false)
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
