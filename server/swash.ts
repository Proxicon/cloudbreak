// Server-only AssemblyScript counterpart to Swash.advance, for the 4 m
// planetary grid. Keep face order and f64 expression order identical,
// including the running ocean budget and the subtraction at shallow sills.
// Pointers refer to the aligned views in server/swash.mjs. Only the
// solver's own indexed cells and faces are read, never client data.
@inline function at(p:usize,i:i32):f64 { return load<f64>(p+(<usize>i<<3)) }
@inline function put(p:usize,i:i32,x:f64):void { store<f64>(p+(<usize>i<<3),x) }
@inline function add(p:usize,i:i32,x:f64):void { put(p,i,at(p,i)+x) }
@inline function sub(p:usize,i:i32,x:f64):void { put(p,i,at(p,i)-x) }
@inline function cell(p:usize,i:i32):i32 { return load<i32>(p+(<usize>i<<2)) }
@inline function clear(p:usize,n:i32):void { memory.fill(p,0,<usize>n<<3) }

export function base():usize { return __heap_base }

export function advance(n:i32,m:i32,passes:i32,dt:f64,friction:f64,decay:f64,
  h:usize,bed:usize,delta:usize,scale:usize,foam:usize,wet:usize,transport:usize,div:usize,
  u:usize,v:usize,sea:usize,a:usize,b:usize,axis:usize,speed:usize,q:usize,budget:usize):void {
  let input=at(budget,0),output=at(budget,1)
  const ratio=dt/4.,cap=.45/ratio,drag=1.+dt*friction
  clear(u,n);clear(v,n)
  for(let pass=0;pass<passes;pass++){
    const last=pass+1==passes
    clear(scale,n);clear(delta,n);clear(transport,n);clear(div,n)
    for(let i=0;i<m;i++){
      const l=cell(a,i),r=cell(b,i),bl=at(bed,l),br=at(bed,r)
      const hl=at(h,l),hr=at(h,r),left=bl+hl,right=br+hr
      const sill=Math.max(bl,br),depth=Math.max(left,right)-sill
      if(depth<=0||!load<i8>(axis+i)){put(speed,i,0.);put(q,i,0.);continue}
      // Keep the pressure drop separate from the reconstructed head.
      const drop=left-br-hr
      const current=at(speed,i)+9.81*drop*dt/4.
      const velocity=current/(1.+dt*(.0042*Math.abs(current)/depth+.000006/(depth*depth)))/drag
      const from=velocity>0?l:r
      const available=Math.min(velocity>0?hl:hr,(velocity>0?left:right)-sill)
      const sp=available<=0?0.:Math.min(cap,Math.max(-cap,velocity))
      const volume=sp*Math.max(0.,available)
      put(speed,i,sp);put(q,i,volume)
      add(scale,from,Math.abs(volume))
    }
    // Limit all outgoing faces together by the donor cell depth.
    for(let i=0;i<n;i++){
      const discharge=at(scale,i)
      put(scale,i,discharge>0?Math.min(1.,at(h,i)*4./(dt*discharge)):1.)
    }
    for(let i=0;i<m;i++){
      const amount=at(q,i)
      if(!amount)continue
      const l=cell(a,i),r=cell(b,i),from=amount>0?l:r
      const gain=at(scale,from),velocity=at(speed,i)*gain
      put(speed,i,velocity)
      const volume=amount*gain*ratio,carried=at(foam,from)*velocity*ratio
      sub(delta,l,volume);add(delta,r,volume)
      sub(transport,l,carried);add(transport,r,carried)
      add(div,l,velocity/4.);sub(div,r,velocity/4.)
      // Currents are sampled on the final pass, mirrored at a pole.
      if(!last)continue
      const where=load<i8>(axis+i)
      if(where==1){add(u,l,velocity*.5);add(u,r,velocity*.5)}
      else{add(v,l,velocity*.5);add(v,r,(where<0?-.5:.5)*velocity)}
    }
    for(let i=0;i<n;i++){
      const diff=at(delta,i)
      if(!load<u8>(sea+i))put(h,i,Math.max(0.,at(h,i)+diff))
      else if(diff<0)input-=16.*diff
      else output+=16.*diff
      const aged=Math.max(0.,at(foam,i)+at(transport,i)+dt*Math.max(0.,-at(div,i)-.5))*decay
      put(foam,i,Math.min(1.9,Math.max(0.,aged-.06*dt*aged*aged)))
      put(wet,i,at(h,i)>.0001?1.:at(wet,i)*decay)
    }
  }
  put(budget,0,input);put(budget,1,output)
}
