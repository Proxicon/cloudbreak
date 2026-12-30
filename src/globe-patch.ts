import {planet,surfaceColor,oceanAt,groundTint,biome,clamp,smooth,hash,key,type TerrainData} from './terrain-data'
import {radii} from './globe'
import {mineral,exposure} from './strata'
import {iceTop,freshIce,type IceState} from './pack'

// Four by four roots per cube face. Adjacent faces agree exactly on the
// boundary rays. Coordinates are independent of the camera and longitude wrap.
export function direction(tile:number,u:number,v:number){
 const a=(tile%4+u)*.5-1,b=((tile>>2)%4+v)*.5-1
 switch(tile>>4){
   case 0:return [1,a,b]
   case 1:return [-1,b,a]
   case 2:return [b,1,a]
   case 3:return [a,-1,b]
   case 4:return [a,b,1]
   default:return [b,a,-1]
 }
}

// Use one sample coordinate system for every mesh and every texture level.
// The centre 3/4 of a power-of-two map covers the patch. Its apron gives
// mip filtering room on both sides of the exact same shared boundary.
export const apron=1/8
export const coarseMesh=24
export const previewMesh=6
export type Level={data:Uint8Array<ArrayBuffer>,width:number,height:number}
const byte=(v:number)=>clamp(Math.round(255*v),0,255)
const level=(width:number):Level=>({width,height:width,data:new Uint8Array(width*width*4)})

function* texture(grid:Uint8Array,n:number){
 const w=n+1,N=n*4/3,margin=N*apron
 const first=level(N),levels=[first]
 // Resample vertex-centred colour/normal values at the half-texel centres.
 // Duplicate the last vertex in the gutter to keep the border exact.
 for(let j=0;j<N;j++){
  const y=clamp(j-margin,0,n),b=j<=margin||y>=n-1?0:w*4
  for(let i=0;i<N;i++){
   const x=clamp(i-margin,0,n),a=i<=margin||x>=n-1?0:4
   const src=4*((j>=margin+n-1?n:y)*w+(i>=margin+n-1?n:x)),target=(j*N+i)*4
   for(let c=0;c<4;c++){
    const k=src+c
    const centre=grid[k]+grid[k+a]+grid[k+b]+grid[k+a+b]
    if(!a||!b||x<1||y<1||x>=n-1||y>=n-1)first.data[target+c]=(centre+2)>>2
    else{
     // Reconstruct the half-texel sample with a small negative outer lobe.
     // An additional box filter here would blur small headlands, strata and
     // adjacent ridge faces even before hardware mip and bilinear filtering.
     const outer=grid[k-a]+grid[k-a+b]+grid[k+2*a]+grid[k+2*a+b]+
      grid[k-b]+grid[k-b+a]+grid[k+2*b]+grid[k+2*b+a]
     first.data[target+c]=clamp((6*centre-outer+8)>>4,0,255)
    }
   }
  }
  if(!(j%8))yield
 }
 for(let size=N/2;size>=1;size/=2){
  const {data}=levels[levels.length-1],dst=level(size),s=8*size
  for(let j=0;j<size;j++){
   for(let i=0;i<size;i++)for(let c=0;c<4;c++){
    const k=8*(j*2*size+i)+c
    dst.data[4*(j*size+i)+c]=(data[k]+data[k+4]+data[k+s]+data[k+s+4]+2)>>2
   }
   if(!(j%8))yield
  }
  levels.push(dst)
 }
 return levels
}

function ground(data:TerrainData,id:number,x:number,z:number,y:number,flat:number){
 // Match the playable substrate, biome, cut faces and soil exposure. Keep
 // visible ridge tones on broad slopes, above the scale of individual trees.
 const region=biome(x,z),t=clamp(y/120,0,1)
 const edited=Number.isFinite(data.edits[key(Math.floor(x/128),Math.floor(z/128))]?.[
  ((z/4)&31)*32+((x/4)&31)])
 const delta=edited?data.raw(x,z)-y:0
 const substrate=id?surfaceColor(id,id===4&&y<16&&y+delta>=16?16:y)
    :region==='Sunrise Coast'||region==='Beacon Reservoir'?surfaceColor(6,y)
    :region==='Riverlands'?[.25,.3,.22]
    :region==='Desert valley'?[.63+.3*t,.4+.17*t,.24+.16*t]
    :[.24+.3*t,.34+.17*t,.16+.18*t]
 const colour=groundTint(x,z,data.seed,y,region,substrate)
 const cliff=smooth(.005,.12,1-flat),cut=smooth(.012,.24,Math.abs(delta))
 const rock=Math.max(cliff,cut,.56*smooth(155,315,y))
 if(rock>0){
  let face=mineral(id,region,x,y,z)
  if(cut)face=exposure(id,region,data.seed,x,y,z,delta,face)
  for(let c=0;c<3;c++)colour[c]+=(face[c]-colour[c])*rock
 }
 const grain=.72+.30*hash(x,z,data.seed)
 for(let c=0;c<3;c++)colour[c]*=grain*(1-.11*cliff-.07*cut)
 return colour
}

// A stepper allows the main thread to finish a failed worker job in small
// slices. Both paths evaluate the same edited 4 m lattice, never a new seed.
export function* patchRows(data:TerrainData,tile:number,n:number,ice:IceState=freshIce()){
 const id=planet(data.seed),R=radii[id],span=n+3,count=span*span
 const points=new Float64Array(count*3),bed=new Float32Array(count)
 const wet=new Uint8Array(count),X=new Int32Array(count),Z=new Int32Array(count)
 const pixels=(n+1)*(n+1)*4
 const tint=new Uint8Array(pixels),relief=new Uint8Array(pixels)
 // A one-sample halo for central differences avoids flat edge lighting.
 const margin=n===previewMesh?0:1
 for(let j=-margin;j<=n+margin;j++){
  for(let i=-margin;i<=n+margin;i++){
   const k=i+1+(j+1)*span
   const [a,b,c]=direction(tile,i/n,j/n),length=Math.sqrt(a*a+b*b+c*c)
   const x=X[k]=4*Math.round(R*Math.atan2(a,b)/4)
   const z=Z[k]=4*Math.round(R*Math.asin(c/length)/4)
   const h=bed[k]=data.vertex(x/4,z/4)
   let top=h
   if(h<.6&&oceanAt(id,x,z)){
    top=.6;wet[k]=1
    if(id===2||!id&&Math.abs(z)>=1.28*R){
     const shelf=iceTop(data,ice,x,z)
     if(shelf>.6){wet[k]=2;top=shelf}
    }
   }
   const r=(R+top)/length
   points[3*k]=a*r;points[3*k+1]=b*r;points[3*k+2]=c*r
  }
  yield
 }
 for(let j=0;j<=n;j++){
  for(let i=0;i<=n;i++){
   const k=i+1+(j+1)*span,p=k*3,q=4*(j*(n+1)+i),s=3*span
   const a=!margin&&i===0?p:p-3,b=!margin&&i===n?p:p+3
   const c=!margin&&j===0?p:p-s,d=!margin&&j===n?p:p+s
   const ux=points[b]-points[a],uy=points[b+1]-points[a+1],uz=points[b+2]-points[a+2]
   const vx=points[d]-points[c],vy=points[d+1]-points[c+1],vz=points[d+2]-points[c+2]
   let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx
   const length=Math.sqrt(nx*nx+ny*ny+nz*nz)
   nx/=length;ny/=length;nz/=length
   const h=bed[k],flat=(nx*points[p]+ny*points[p+1]+nz*points[p+2])/(R+Math.max(.6,h))
   let color:number[]
   if(wet[k]===1){
    const shelf=Math.exp((h-.6)/44),shoal=Math.exp((h-.6)/9)
    color=[.008+.035*shoal,.040+.117*shelf+.179*shoal,.098+.153*shelf+.119*shoal]
   }else if(wet[k]===2)color=[.62,.84,.94]
   else{
    color=ground(data,id,X[k],Z[k],h,flat)
    // Darken sheltered valleys relative to their ridges. Use actual relief
    // from the same metre chart, never screen coordinates or shifting noise.
    const around=bed[k-1]+bed[k+1]+bed[k-span]+bed[k+span]
    const contrast=margin?clamp(.94+(h-.25*around)*.012,.54,1.28):1
    color[0]*=contrast;color[1]*=contrast;color[2]*=contrast
   }
   tint[q]=byte(color[0]);tint[q+1]=byte(color[1]);tint[q+2]=byte(color[2])
   tint[q+3]=wet[k]===1?255:0
   relief[q]=byte(.5+.5*nx);relief[q+1]=byte(.5+.5*ny);relief[q+2]=byte(.5+.5*nz)
   relief[q+3]=wet[k]===2?255:0
  }
  yield
 }
 // Geometry is only needed for displacement and skyline. Fine detail in
 // the maps remains independent of triangle count. Every preview point
 // coincides with a finer sample, even on a shared cube edge.
 const meshN=Math.min(n,96),positions=new Float32Array(3*(meshN+1)**2)
 for(let j=0;j<=meshN;j++){
  for(let i=0;i<=meshN;i++){
   const k=3*(i+j*(meshN+1)),at=3*(1+i*n/meshN+span*(1+j*n/meshN))
   positions[k]=points[at];positions[k+1]=points[at+1];positions[k+2]=points[at+2]
  }
  yield
 }
 const albedo=yield* texture(tint,n)
 const normals=yield* texture(relief,n)
 return {tile,n,meshN,positions,albedo,normals}
}
export function patch(data:TerrainData,tile:number,n:number,ice?:IceState){
 const job=patchRows(data,tile,n,ice)
 for(;;){
  const step=job.next()
  if(step.done)return step.value
 }
}
