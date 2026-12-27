// Staggered finite volumes. Each face is owned once, pointing east or south.
// Quantities are metres, seconds and metres squared per second per unit width.
export function flux(h,drop,velocity,dt,dx){
 if(h<=0)return 0
 const u=velocity+9.81*drop*dt/dx
 return u/(1+dt*(.0042*Math.abs(u)/h+.000006/(h*h)))
}
export function limiter(depth,discharge,dt,dx){
 return discharge>0?Math.min(1,depth*dx/(dt*discharge)):1
}
export function ageFoam(value,dt,decay=Math.exp(-dt/6)){
 const a=Math.max(0,value)*decay
 return Math.min(1.9,Math.max(0,a-.06*dt*a*a))
}
// Keep the face order and double precision of the checkpoint. Gather the
// object graph once per tick, then run the depth-dependent substeps over
// contiguous arrays. No view, cursor or scratch buffer enters the save.
export class Swash {
 capacity=0
 constructor(writeFaces){this.writeFaces=writeFaces}
 resize(n){
  if(n<=this.capacity)return
  this.capacity=Math.ceil(n*1.25)
  this.wallKey=undefined
  if(this.kernel)return this.kernel.resize(this)
  const cells=()=>new Float64Array(this.capacity)
  const faces=()=>new Float64Array(this.capacity*2)
  this.h=cells();this.bed=cells();this.delta=cells();this.scale=cells()
  this.foam=cells();this.wet=cells();this.transport=cells();this.div=cells()
  this.u=cells();this.v=cells()
  this.sea=new Uint8Array(this.capacity)
  this.a=new Int32Array(this.capacity*2);this.b=new Int32Array(this.capacity*2)
  this.axis=new Int8Array(this.capacity*2)
  this.speed=faces();this.q=faces()
 }
 // At the start of a planetary tick the deepest sample determines how
 // many substeps are needed. Gather while that cell is already in cache.
 // Exchanges, wakes and thaw can all change depth and foam even when
 // the face layout is unchanged.
 gather(cells,level){
  const {h,bed,foam,wet,sea}=this
  let max=0
  for(let i=0;i<cells.length;i++){
   const c=cells[i]
   if(level&&c.sea)c.h=level(c)
   if(level)max=Math.max(max,c.h)
   // A changed bed must invalidate the cached wall even on a dry tick.
   if(this.wallKey!==undefined&&bed[i]!==c.bed&&this.cells[i]===c)this.wallKey=undefined
   h[i]=c.h;bed[i]=c.bed;foam[i]=c.foam;wet[i]=c.wet??0;sea[i]=+!!c.sea
  }
  return max
 }
 step(cells,edges,dt,dx,friction,blocked,passes,budget,wallKey=undefined,gathered=false){
  const n=cells.length,m=edges.length
  if(!n)return
  const size=Math.max(n,Math.ceil(m/2))
  if(size>this.capacity){this.resize(size);gathered=false}
  if(!gathered)this.gather(cells)
  const {h,foam,wet,u,v,a,b,axis,speed}=this
  // PlanetFluids replaces both arrays on reconnection. Only an owner
  // that can identify every barrier change may reuse the face layout.
  const sameWalls=wallKey!==undefined&&wallKey===this.wallKey&&blocked===this.blocked
  const sameLayout=cells===this.cells&&edges===this.edges
  if(!sameLayout||!sameWalls){
   for(let i=0;i<n;i++)cells[i].index=i
   for(let i=0;i<m;i++){
    const e=edges[i]
    a[i]=e.a.index;b[i]=e.b.index;speed[i]=e.speed
    // Only PlanetFluids retains interior face objects when the boundary
    // grows. Fresh faces always sample the current barrier geometry.
    if(this.writeFaces&&sameWalls&&e.axis!==undefined)axis[i]=e.axis
    else{
     axis[i]=blocked?.(e.a,e.b)?0:e.east?1:e.pole?-2:2
     if(this.writeFaces)e.axis=axis[i]
    }
   }
   this.wallKey=wallKey
   if(wallKey!==undefined){this.cells=cells;this.edges=edges;this.blocked=blocked}
  }
  // Only the dedicated server supplies the optional 4 m kernel. Both
  // routes share wall invalidation, gathering and checkpoint writeback.
  if(this.kernel&&dx===4)this.kernel.step(n,m,dt,friction,passes,budget)
  else this.advance(n,m,dt,dx,friction,passes,budget)
  for(let i=0;i<n;i++){
   const c=cells[i]
   c.h=h[i];c.foam=foam[i];c.wet=wet[i];c.u=u[i];c.v=v[i]
  }
  if(this.writeFaces)this.writeFaces(edges,speed)
  else for(let i=0;i<m;i++)edges[i].speed=speed[i]
 }
 advance(n,m,dt,dx,friction,passes,budget){
  const {h,bed,delta,scale,foam,wet,transport,div,u,v,sea,a,b,axis,speed,q}=this
  const ratio=dt/dx,cap=.45/ratio,drag=1+dt*friction,decay=Math.exp(-dt/6)
  // Face speeds drive the next pass. Cell currents are sampled only
  // after the final pass, including the reversed face across a pole.
  u.fill(0,0,n);v.fill(0,0,n)
  for(let pass=0;pass<passes;pass++){
   const last=pass+1===passes
   scale.fill(0,0,n);delta.fill(0,0,n);transport.fill(0,0,n);div.fill(0,0,n)
   for(let i=0;i<m;i++){
    const l=a[i],r=b[i],sill=Math.max(bed[l],bed[r])
    const left=bed[l]+h[l],right=bed[r]+h[r]
    const depth=Math.max(left,right)-sill
    if(depth<=0||!axis[i]){speed[i]=q[i]=0;continue}
    // Retain the subtraction order for exact replay over shallow sills.
    const drop=left-bed[r]-h[r]
    const velocity=flux(depth,drop,speed[i],dt,dx)/drag
    const from=velocity>0?l:r
    const available=Math.min(h[from],(velocity>0?left:right)-sill)
    speed[i]=available<=0?0:Math.min(cap,Math.max(-cap,velocity))
    q[i]=speed[i]*Math.max(0,available)
    scale[from]+=Math.abs(q[i])
   }
   for(let i=0;i<n;i++)scale[i]=limiter(h[i],scale[i],dt,dx)
   for(let i=0;i<m;i++){
    const amount=q[i]
    if(!amount)continue
    const l=a[i],r=b[i],from=amount>0?l:r
    const gain=scale[from],velocity=speed[i]*gain
    speed[i]=velocity
    const volume=amount*gain*ratio,carried=foam[from]*velocity*ratio
    delta[l]-=volume;delta[r]+=volume
    transport[l]-=carried;transport[r]+=carried
    div[l]+=velocity/dx;div[r]-=velocity/dx
    if(!last)continue
    if(axis[i]===1){u[l]+=velocity*.5;u[r]+=velocity*.5}
    else{v[l]+=velocity*.5;v[r]+=(axis[i]<0?-.5:.5)*velocity}
   }
   for(let i=0;i<n;i++){
    if(!sea[i])h[i]=Math.max(0,h[i]+delta[i])
    else if(budget){
     if(delta[i]<0)budget.input-=16*delta[i]
     else budget.output+=16*delta[i]
    }
    foam[i]=ageFoam(foam[i]+transport[i]+dt*Math.max(0,-div[i]-.5),dt,decay)
    wet[i]=h[i]>.0001?1:wet[i]*decay
   }
  }
 }
}

export function swash(cells,edges,dt,dx=4,friction=0,blocked){
 new Swash().step(cells,edges,dt,dx,friction,blocked,1)
}
