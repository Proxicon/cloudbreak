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
export function ageFoam(value,dt){
 const a=Math.max(0,value)*Math.exp(-dt/6)
 return Math.min(1.9,Math.max(0,a-.06*dt*a*a))
}
// Keep the face order and double precision of the checkpoint. Gather the
// object graph once per tick, then run the depth-dependent substeps over
// contiguous arrays. No view, cursor or scratch buffer enters the save.
export class Swash {
 capacity=0
 resize(n){
  if(n<=this.capacity)return
  this.capacity=Math.ceil(n*1.25)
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
 step(cells,edges,dt,dx,friction,blocked,passes,budget,wallKey=undefined){
  const n=cells.length,m=edges.length
  if(!n)return
  this.resize(Math.max(n,Math.ceil(m/2)))
  const {h,bed,delta,scale,foam,wet,transport,div,u,v,sea,a,b,axis,speed,q}=this
  // PlanetFluids replaces both arrays on reconnection. Only an owner
  // that can identify every barrier change may reuse the face layout.
  let reuse=wallKey!==undefined&&wallKey===this.wallKey&&cells===this.cells&&edges===this.edges&&blocked===this.blocked
  for(let i=0;i<n;i++){
   const c=cells[i]
   if(bed[i]!==c.bed)reuse=false
   c.index=i;h[i]=c.h;bed[i]=c.bed;foam[i]=c.foam;wet[i]=c.wet??0;sea[i]=+!!c.sea
  }
  if(!reuse){
   for(let i=0;i<m;i++){
    const e=edges[i]
    a[i]=e.a.index;b[i]=e.b.index;speed[i]=e.speed
    axis[i]=blocked?.(e.a,e.b)?0:e.east?1:e.pole?-2:2
   }
   this.wallKey=wallKey
   if(wallKey!==undefined){this.cells=cells;this.edges=edges;this.blocked=blocked}
  }
  const ratio=dt/dx,cap=.45/ratio,drag=1+dt*friction,decay=Math.exp(-dt/6)
  for(let pass=0;pass<passes;pass++){
   scale.fill(0,0,n);delta.fill(0,0,n);transport.fill(0,0,n);div.fill(0,0,n)
   u.fill(0,0,n);v.fill(0,0,n)
   for(let i=0;i<m;i++){
    const l=a[i],r=b[i],sill=Math.max(bed[l],bed[r])
    const depth=Math.max(bed[l]+h[l],bed[r]+h[r])-sill
    if(depth<=0||!axis[i]){speed[i]=q[i]=0;continue}
    const drop=bed[l]+h[l]-bed[r]-h[r]
    const velocity=flux(depth,drop,speed[i],dt,dx)/drag
    const from=velocity>0?l:r
    const available=Math.min(h[from],h[from]+bed[from]-sill)
    speed[i]=available<=0?0:Math.min(cap,Math.max(-cap,velocity))
    q[i]=speed[i]*Math.max(0,available)
    scale[from]+=Math.abs(q[i])
   }
   for(let i=0;i<n;i++)scale[i]=limiter(h[i],scale[i],dt,dx)
   for(let i=0;i<m;i++){
    if(!q[i])continue
    const l=a[i],r=b[i],from=q[i]>0?l:r
    speed[i]*=scale[from];q[i]*=scale[from]
    const volume=q[i]*ratio,carried=foam[from]*speed[i]*ratio
    delta[l]-=volume;delta[r]+=volume
    transport[l]-=carried;transport[r]+=carried
    div[l]+=speed[i]/dx;div[r]-=speed[i]/dx
    if(axis[i]===1){u[l]+=speed[i]*.5;u[r]+=speed[i]*.5}
    else{v[l]+=speed[i]*.5;v[r]+=(axis[i]<0?-.5:.5)*speed[i]}
   }
   for(let i=0;i<n;i++){
    if(!sea[i])h[i]=Math.max(0,h[i]+delta[i])
    else if(budget){
     if(delta[i]<0)budget.input-=16*delta[i]
     else budget.output+=16*delta[i]
    }
    foam[i]=ageFoam(foam[i]+transport[i]+dt*Math.max(0,-div[i]-.5),dt)
    wet[i]=h[i]>.0001?1:wet[i]*decay
   }
  }
  for(let i=0;i<n;i++){
   const c=cells[i]
   c.h=h[i];c.foam=foam[i];c.wet=wet[i];c.u=u[i];c.v=v[i]
  }
  for(let i=0;i<m;i++)edges[i].speed=speed[i]
 }
}

export function swash(cells,edges,dt,dx=4,friction=0,blocked){
 new Swash().step(cells,edges,dt,dx,friction,blocked,1)
}
