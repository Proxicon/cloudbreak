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

// Old shorelines can retain thousands of subnormal foam values. The
// low bits of a nonnegative subnormal count units of 2^-1074. For a
// donor of at most 256 units and |velocity| <= 1/16 the first product
// rounds to at most 16 units. A further factor dt/4 <= .025 makes
// the transfer round to zero, even though the donor can stay nonzero.
@inline function carriesFoam(value:f64,velocity:f64,dt:f64):bool {
  const units=reinterpret<u64>(value)
  return units!=0 && (units>256 || Math.abs(velocity)>.0625 || dt>.1)
}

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
      // Beds and depths are finite. Both signs of zero take the dry
      // branch. Select the higher side without NaN or signed-zero work.
      const sill=select<f64>(bl,br,bl>br)
      const depth=select<f64>(left,right,left>right)-sill
      if(depth<=0||!load<i8>(axis+i)){put(speed,i,0.);put(q,i,0.);continue}
      // Keep the pressure drop separate from the reconstructed head.
      const drop=left-br-hr
      const current=at(speed,i)+9.81*drop*dt/4.
      const velocity=current/(1.+dt*(.0042*Math.abs(current)/depth+.000006/(depth*depth)))/drag
      const forward=velocity>0,from=select<i32>(l,r,forward)
      const water=select<f64>(hl,hr,forward),above=select<f64>(left,right,forward)-sill
      const available=select<f64>(water,above,water<above)
      if(available<=0){put(speed,i,0.);put(q,i,0.);continue}
      const sp=select<f64>(cap,select<f64>(-cap,velocity,velocity< -cap),velocity>cap)
      const volume=sp*available
      put(speed,i,sp);put(q,i,volume)
      add(scale,from,Math.abs(volume))
    }
    // Limit all outgoing faces together by the donor cell depth.
    for(let i=0;i<n;i++){
      const discharge=dt*at(scale,i),supply=at(h,i)*4.
      put(scale,i,discharge>supply?supply/discharge:1.)
    }
    for(let i=0;i<m;i++){
      const amount=at(q,i)
      if(!amount)continue
      const l=cell(a,i),r=cell(b,i),from=select<i32>(l,r,amount>0)
      const gain=at(scale,from),velocity=at(speed,i)*gain
      if(gain<1.)put(speed,i,velocity)
      const volume=amount*gain*ratio,froth=at(foam,from)
      sub(delta,l,volume);add(delta,r,volume)
      if(carriesFoam(froth,velocity,dt)){
        const carried=froth*velocity*ratio
        sub(transport,l,carried);add(transport,r,carried)
      }
      add(div,l,velocity/4.);sub(div,r,velocity/4.)
      // Currents are sampled on the final pass, mirrored at a pole.
      if(!last)continue
      const where=load<i8>(axis+i)
      if(where==1){add(u,l,velocity*.5);add(u,r,velocity*.5)}
      else{add(v,l,velocity*.5);add(v,r,(where<0?-.5:.5)*velocity)}
    }
    for(let i=0;i<n;i++){
      const diff=at(delta,i)
      if(!load<u8>(sea+i)){
        const updated=at(h,i)+diff
        put(h,i,select<f64>(updated,0.,updated>0.))
      }
      else if(diff<0)input-=16.*diff
      else output+=16.*diff
      const source=-at(div,i)-.5
      const bubbles=at(foam,i)+at(transport,i)+dt*select<f64>(source,0.,source>0.)
      // At dt <= .02, 150 * (1 - exp(-dt/6)) < .5. In this range
      // decay rounds back to the exact same unit and the quadratic
      // term rounds to zero. Recheck after transport on every pass.
      if(reinterpret<u64>(bubbles)<=150 && dt<=.02)put(foam,i,bubbles)
      else if(bubbles>0.){
        const aged=bubbles*decay,value=aged-.06*dt*aged*aged
        put(foam,i,select<f64>(1.9,select<f64>(value,0.,value>0.),value>1.9))
      }else put(foam,i,0.)
      put(wet,i,at(h,i)>.0001?1.:at(wet,i)*decay)
    }
  }
  put(budget,0,input);put(budget,1,output)
}
