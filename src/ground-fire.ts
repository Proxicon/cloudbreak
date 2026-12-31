// A fire is local to one impact. The server owns its clock, location and wind.
// Moving a camera never injects heat and an ember cannot start a second patch.
const dt=1/60, unit=(x:number)=>Math.min(1,Math.max(0,x))
export function jitter(seed:number){
 const u=Math.imul(seed^(seed>>>16),0x21f0aaad)
 const v=Math.imul(u^(u>>>15),0x735a2d97)
 return ((v^(v>>>15))>>>0)/4294967296
}

export function heatGrid(cols:number,rows:number,h:number,seed?:number){
 const n=cols*rows,field=(v=0)=>new Float32Array(n).fill(v)
 const fuel=field(.82),char=field(),elevation=field(),moisture=field(),rate=field(1),variation=field(1)
 if(seed!==undefined)for(let i=0;i<n;i++)variation[i]=.92+.16*jitter(seed^Math.imul(i+1,0x9e3779b1))
 let heat=field(),smoke=field(),after=field(),haze=field(),ticks=0
 const directions=Array.from({length:9},(_,i)=>{
  const x=i%3-1,z=Math.floor(i/3)-1
  return {x,z,offset:z*cols+x,scale:x*z?.7071:1}
 }).filter(p=>p.offset||p.x||p.z)
 const weights=new Float32Array(directions.length)
 const stats={burning:0,active:0,consumed:0}
 function tap(x:number,z:number){return x<0||z<0||x>=cols||z>=rows?0:smoke[x+z*cols]}
 function step(wx=0,wz=0,rain=0,contact=1){
  const drift=.82/Math.max(6,Math.hypot(wx,wz))
  for(let j=0;j<directions.length;j++){
   const p=directions[j]
   weights[j]=p.scale*(1-(p.x*wx+p.z*wz)*drift*p.scale)
  }
  const u=-.22*dt*wx/h,v=-.22*dt*wz/h,a=Math.floor(u),b=Math.floor(v),fx=u-a,fz=v-b
  const cool=Math.exp(-(.3+1.1*rain)*dt),clear=Math.exp(-.62*dt)
  stats.burning=stats.active=stats.consumed=0
  for(let i=0;i<n;i++){
   const x=i%cols,z=Math.floor(i/cols),m=moisture[i],r=rate[i]
   let value=heat[i]*cool,spent=0
   if(fuel[i]>1e-6&&r>0){
    let flux=0
    for(let j=0;j<directions.length;j++){
     const p=directions[j],k=i+p.offset
     if(x+p.x<0||x+p.x>=cols||z+p.z<0||z+p.z>=rows||!heat[k])continue
     const slope=(elevation[i]-elevation[k])*p.scale/h
     flux=Math.max(flux,heat[k]*weights[j]*Math.max(.72,Math.min(1.38,1+.12*slope)))
    }
    const dry=1-.88*m
    value=value*Math.exp(-.58*m*dt)+1.05*contact*flux*dry*Math.sqrt(r)*dt
    const excess=value-(.18+.48*m)
    if(excess>0){
     spent=Math.min(fuel[i],(excess+.14)*.28*dry*r*variation[i]*dt)
     fuel[i]-=spent
     char[i]+=spent
     stats.consumed+=spent
     stats.burning++
     value=unit(value+1.35*spent)
    }
   }
   after[i]=value
   if(value>.035)stats.active++
   moisture[i]=unit(m+.2*rain*dt-.24*heat[i]*dt-.45*spent)
   const sx=x+a,sz=z+b
   const retained=(1-fz)*((1-fx)*tap(sx,sz)+fx*tap(sx+1,sz))+fz*((1-fx)*tap(sx,sz+1)+fx*tap(sx+1,sz+1))
   haze[i]=unit(retained*clear+1.05*spent)
  }
  const last=heat;heat=after;after=last
  const old=smoke;smoke=haze;haze=old
  ticks++
  return stats
 }
 return {fuel,moisture,char,elevation,rate,step,get heat(){return heat},get smoke(){return smoke},get ticks(){return ticks}}
}

// Nine cells across leave a hard 2 m firebreak, including the width
// of the outer flames. Contact is stronger at this sub-metre scale.
// Only solve the outward front. The confirmed end time controls sustain
// and cooling, so even a very late join has finite reconstruction work.
export const pitch=.4,centre=40
type Origin={seed:number,grass:number,windX:number,windZ:number,rain:number}
export function spread(origin:Origin,ground:(x:number,z:number)=>number){
 const {grass,seed,windX,windZ,rain}=origin
 const grid=heatGrid(9,9,pitch,seed)
 const cells:number[]=[]
 const height=Math.min(1,grass/1.6)
 const radius=grass?1.46+.26*jitter(seed):.3
 for(let i=0;i<81;i++){
  const x=(i%9-4)*pitch,z=(Math.floor(i/9)-4)*pitch
  grid.fuel[i]=0
  if(Math.hypot(x,z)>radius)continue
  const y=ground(x,z)
  if(!Number.isFinite(y))continue
  cells.push(i)
  grid.elevation[i]=y
  grid.fuel[i]=.73+.26*jitter(seed+i)
  grid.rate[i]=1.13-.29*height
  grid.moisture[i]=.025+.085*jitter(seed-i)
 }
 if(grid.fuel[centre])grid.heat[centre]=1
 function block(i:number){
  grid.fuel[i]=grid.heat[i]=grid.char[i]=grid.smoke[i]=0
 }
 function advance(age:number){
  const until=Math.min(120,Math.floor(age*60+1e-6))
  while(grid.ticks<until)grid.step(windX,windZ,rain,2.38-.65*height)
 }
 return {grid,cells,advance,block}
}
