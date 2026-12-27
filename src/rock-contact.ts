import * as T from 'three'

// A stone face clipped to a ground triangle has at most six corners. Keep
// (ground u, ground v, vertical gap) throughout, including along cut edges.
const first=new Float64Array(18),second=new Float64Array(18)
let projected=new Float64Array(0),outside=new Uint8Array(0)

function clip(src:Float64Array,dst:Float64Array,end:number,side:number){
 let written=0
 for(let prev=end-3,i=0;i<end;prev=i,i+=3){
  const a=side===2?1-src[prev]-src[prev+1]:src[prev+side]
  const b=side===2?1-src[i]-src[i+1]:src[i+side]
  if(a*b<0){
   const t=a/(a-b)
   for(let k=0;k<3;k++)dst[written++]=src[prev+k]+t*(src[i+k]-src[prev+k])
  }
  if(b>=0){
   dst[written++]=src[i];dst[written++]=src[i+1];dst[written++]=src[i+2]
  }
 }
 return written
}

// World Y for the instance origin. The caller supplies the rendered, single
// valued ground patch. A hole with no support returns NaN. The prototype is
// shared by every instance, so only the scratch buffers above change.
export function rockLift(geometry:T.BufferGeometry,x:number,z:number,yaw:number,scale:number,
 terrain:T.Vector3[][],embed:number,contacts?:T.Vector3[]):number{
 const p=geometry.getAttribute('position'),index=geometry.getIndex()
 const c=Math.cos(yaw)*scale,s=Math.sin(yaw)*scale
 if(p.count>outside.length){
  projected=new Float64Array(p.count*3)
  outside=new Uint8Array(p.count)
 }
 const hits=contacts?[] as number[]:undefined
 let best=-Infinity
 for(const [a,b,d] of terrain){
  const bx=b.x-a.x,bz=b.z-a.z,by=b.y-a.y,dx=d.x-a.x,dz=d.z-a.z,dy=d.y-a.y
  const det=bx*dz-bz*dx
  if(Math.abs(det)<1e-14)continue
  // Compose the field instance's yaw and scale with the inverse XZ basis
  // of this face. No per-vertex world matrix or repeated height queries.
  const u0=((x-a.x)*dz-(z-a.z)*dx)/det,ux=(c*dz+s*dx)/det,uz=(s*dz-c*dx)/det
  const v0=((z-a.z)*bx-(x-a.x)*bz)/det,vx=(-s*bx-c*bz)/det,vz=(c*bx-s*bz)/det
  function check(u:number,v:number,lift:number){
   if(lift>best)best=lift
   if(hits&&lift>=best-1e-6)hits.push(lift,a.x+bx*u+dx*v,a.y+by*u+dy*v-embed,a.z+bz*u+dz*v)
  }
  let any=0,common=7
  for(let i=0;i<p.count;i++){
   const X=p.getX(i),Z=p.getZ(i),u=u0+ux*X+uz*Z,v=v0+vx*X+vz*Z
   const gap=a.y+by*u+dy*v-embed-scale*p.getY(i)
   const bits=(u<0?1:0)|(v<0?2:0)|(u+v>1?4:0)
   outside[i]=bits;any|=bits;common&=bits
   projected[3*i]=u;projected[3*i+1]=v;projected[3*i+2]=gap
   if(!bits)check(u,v,gap)
  }
  // The gap is linear on each overlap. A single triangle covering the
  // whole stone needs only the vertex pass above. Otherwise clip only
  // faces that straddle a boundary, including those above a narrow ridge.
  if(!any)break
  if(common)continue
  const count=index?.count??p.count
  for(let i=0;i<count;i+=3){
   const j=index?index.getX(i):i,k=index?index.getX(i+1):i+1,l=index?index.getX(i+2):i+2
   const mask=outside[j]|outside[k]|outside[l]
   if(!mask||(outside[j]&outside[k]&outside[l]))continue
   // Clipping can only reduce a linear function's maximum.
   const limit=Math.max(projected[3*j+2],projected[3*k+2],projected[3*l+2])
   if(hits?limit<best-1e-6:limit<=best)continue
   for(let t=0;t<3;t++){
    first[t]=projected[3*j+t];first[t+3]=projected[3*k+t];first[t+6]=projected[3*l+t]
   }
   let input=first,output=second,end=9
   for(let side=0;side<3&&end;side++)if(mask&(1<<side)){
    end=clip(input,output,end,side)
    const swap=input;input=output;output=swap
   }
   for(let t=0;t<end;t+=3)check(input[t],input[t+1],input[t+2])
  }
 }
 // Resolve ties against the final height, even if a series of small
 // improvements raised it. Ordinary field draws request only the lift.
 if(contacts&&hits){
  contacts.length=0
  for(let i=0;i<hits.length;i+=4){
   if(hits[i]<best-1e-6)continue
   const x=hits[i+1],z=hits[i+3]
   if(!contacts.some(q=>(q.x-x)**2+(q.z-z)**2<=1e-12))contacts.push(new T.Vector3(x,hits[i+2],z))
  }
 }
 return best===-Infinity?NaN:best
}
