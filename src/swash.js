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
export function swash(cells,edges,dt,dx=4,friction=0,blocked){
 const scale=dt/dx
 for(const c of cells){
  c.out=c.delta=c.transport=c.div=c.u=c.v=0
 }
 for(const e of edges){
  const {a,b}=e,drop=a.bed+a.h-b.bed-b.h
  const sill=Math.max(a.bed,b.bed)
  let depth=Math.max(a.bed+a.h,b.bed+b.h)-sill
  if(depth<=0||blocked?.(a,b)){e.speed=e.q=0;continue}
  const u=flux(depth,drop,e.speed,dt,dx)/(1+dt*friction)
  const donor=u>0?a:b
  depth=Math.min(donor.h,donor.h+donor.bed-sill)
  // Never overshoot a dry front in one substep.
  e.speed=depth<=0?0:Math.min(.45/scale,Math.max(-.45/scale,u))
  e.q=e.speed*Math.max(0,depth)
  donor.out+=Math.abs(e.q)
 }
 for(const c of cells)c.limit=limiter(c.h,c.out,dt,dx)
 for(const e of edges){
  if(!e.q)continue
  const {a,b}=e,donor=e.q>0?a:b
  e.speed*=donor.limit;e.q*=donor.limit
  const volume=e.q*scale,foam=donor.foam*e.speed*scale
  a.delta-=volume;b.delta+=volume
  a.transport-=foam;b.transport+=foam
  a.div+=e.speed/dx;b.div-=e.speed/dx
  if(e.east){a.u+=e.speed*.5;b.u+=e.speed*.5}
  else if(e.pole){a.v+=e.speed*.5;b.v-=e.speed*.5}
  else{a.v+=e.speed*.5;b.v+=e.speed*.5}
 }
 for(const c of cells){
  if(!c.sea)c.h=Math.max(0,c.h+c.delta)
  c.foam=ageFoam(c.foam+c.transport+dt*Math.max(0,-c.div-.5),dt)
  c.wet=c.h>.0001?1:c.wet*Math.exp(-dt/6)
 }
}
