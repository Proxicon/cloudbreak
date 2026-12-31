// Shared by WebGL geometry, Gelatin geometry and headless buoyancy.
// Bake a periodic travelling spectrum once. The texture-sized table stays
// in CPU memory, avoiding a device readback and quality dependent motion.
const tau=2*Math.PI
const wrap=(x,n)=>x-n*Math.floor(x/n)
const byte=x=>Math.min(255,Math.max(0,Math.round(x)))
export const temporal=(l,c,r,f)=>c+.5*((.5-f)**2*(l-c)+(.5+f)**2*(r-c))

function inverse(n){
 const reverse=new Uint16Array(n),cos=new Float64Array(n),sin=new Float64Array(n)
 for(let i=0;i<n;i++){
  reverse[i]=(reverse[i>>1]>>1)|((i&1)*(n>>1))
  cos[i]=Math.cos(tau*i/n);sin[i]=Math.sin(tau*i/n)
 }
 return (a,b,start,stride)=>{
  for(let i=0;i<n;i++){
   if(reverse[i]<=i)continue
   const j=start+i*stride,k=start+reverse[i]*stride
   let t=a[j];a[j]=a[k];a[k]=t
   t=b[j];b[j]=b[k];b[k]=t
  }
  for(let half=1;half<n;half*=2)for(let i=0;i<n;i+=2*half){
   for(let d=0;d<half;d++){
    const j=start+(i+d)*stride,k=j+stride*half,w=d*n/(2*half)
    const u=cos[w]*a[k]-sin[w]*b[k],v=cos[w]*b[k]+sin[w]*a[k]
    a[k]=a[j]-u;b[k]=b[j]-v;a[j]+=u;b[j]+=v
   }
  }
 }
}

export function bakeField(n,length,frames,seconds,modes){
 if(!Number.isInteger(n)||n<8||n>256||(n&(n-1))||!Number.isInteger(frames)||frames<1||frames>512||
    ![length,seconds].every(v=>Number.isFinite(v)&&v>0))throw RangeError('Wave field size')
 for(const [x,z,r,i,cycles] of modes)if(![x,z,cycles].every(Number.isSafeInteger)||
   !Number.isFinite(r)||!Number.isFinite(i))throw RangeError('Wave coefficient')
 const size=n*n,table=new Float32Array(size*frames),a=new Float64Array(size),b=a.slice(),line=inverse(n)
 for(let f=0;f<frames;f++){
  a.fill(0);b.fill(0)
  for(const [x,z,r,i,cycles] of modes){
   const k=wrap(x,n)+n*wrap(z,n),phase=tau*f*cycles/frames
   a[k]+=r*Math.cos(phase)+i*Math.sin(phase)
   b[k]+=i*Math.cos(phase)-r*Math.sin(phase)
  }
  for(let j=0;j<n;j++)line(a,b,j*n,1)
  for(let j=0;j<n;j++)line(a,b,j,n)
  table.set(a,f*size)
 }
 function height(x,z,t){
  const u=wrap(x*n/length,n),v=wrap(z*n/length,n),i=Math.floor(u),j=Math.floor(v)
  const p=u-i,q=v-j,k=wrap(t*frames/seconds,frames),f=Math.floor(k+.5)
  const east=(i+1)%n,low=j*n,high=(j+1)%n*n
  function at(s){
   const offset=wrap(s,frames)*size
   return (1-q)*((1-p)*table[offset+low+i]+p*table[offset+low+east])+
     q*((1-p)*table[offset+high+i]+p*table[offset+high+east])
  }
  return temporal(at(f-1),at(f),at(f+1),k-f)
 }
 // Project refracted rays into a periodic irradiance map. No caustic
 // contribution is added to the elevation used by the hull.
 function packed(f,scale,focus=0){
  if(!Number.isInteger(f)||f<0||f>=frames||!Number.isFinite(focus)||!(scale>0))throw RangeError('Wave layer')
  const out=new Uint8Array(size*4),light=new Float32Array(size)
  const idx=(x,z)=>wrap(x,n)+n*wrap(z,n)
  const h=(x,z)=>table[f*size+idx(x,z)]
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
   const gx=(h(x+1,z)-h(x-1,z))*n/(2*length),gz=(h(x,z+1)-h(x,z-1))*n/(2*length)
   const b=4*idx(x,z)
   out[b]=byte(128+346*gx);out[b+1]=byte(128+346*gz);out[b+2]=byte(128+scale*h(x,z))
   const u=x-focus*gx,v=z-focus*gz,i=Math.floor(u),j=Math.floor(v)
   for(let dx=0;dx<2;dx++)for(let dz=0;dz<2;dz++)
    light[idx(i+dx,j+dz)]+=(1-Math.abs(u-i-dx))*(1-Math.abs(v-j-dz))
  }
  for(let i=0;i<size;i++)out[4*i+3]=byte(light[i]*52)
  return out
 }
 return {height,packed,table}
}

export function oceanField(spectrum,bake=bakeField){
 const modes=[],data=spectrum.modes,span=spectrum.stats.bands[0].length
 const duration=32
 for(let i=0;i<32*32*8;i+=8){
  if(data[i+7]===0)continue
  const k=data[i+7]*span/tau
  modes.push([Math.round(data[i+5]*k),Math.round(data[i+6]*k),
    2*(data[i]+data[i+2]),2*(data[i+1]+data[i+3]),Math.round(data[i+4]*duration/tau)])
 }
 try{return bake(64,span,128,duration,modes)}
 catch(error){
  // Preserve a bounded CPU path if allocating the full texture fails.
  // Use the same periodic coefficients for the mesh and all hull probes.
  if(!(error instanceof RangeError))throw error
  const energy=m=>m[2]*m[2]+m[3]*m[3]
  const active=modes.sort((a,b)=>energy(b)-energy(a)).slice(0,12)
  return {height(x,z,t){
   let h=0
   for(const [u,v,r,i,c] of active){
    const phase=tau*((u*x+v*z)/span-c*t/duration)
    h+=r*Math.cos(phase)-i*Math.sin(phase)
   }
   return h
  }}
 }
}
