import {radii,field,landscape} from './globe'
import {TerrainData,type Geology} from './terrain-data'
import {lunarColour} from './lunar-surface.js'
import {MOON_SEED} from './lunar.js'

const R=radii[7],tau=Math.PI*2
const saturate=(n:number)=>Math.min(1,Math.max(0,n))
export const lunarSegments=192
type Change={x:number,z:number,radius:number,depth:number,drift?:number[]}
export type LunarInput={geology?:Geology,changes:Change[],reset:boolean,width:number}
type Level={data:Uint8Array<ArrayBuffer>,width:number,height:number}

function levels(first:Level){
 const result=[first]
 let {width,height,data}=first
 while(width>1){
  const w=width/2,h=Math.max(1,height/2),next=new Uint8Array(w*h*4)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let c=0;c<4;c++){
   const i=8*(y*width+x)+c,j=height>1?i+4*width:i
   next[4*(y*w+x)+c]=(data[i]+data[i+4]+data[j]+data[j+4]+2)>>2
  }
  width=w;height=h;data=next
  result.push({data,width,height})
 }
 return result
}

// Three's sphere has the central landing shelf at u=1/4, v=1/2. Wrap
// longitude into the same signed chart used by TerrainData and digging.
const gx=(u:number)=>Math.round((u-.25-Math.floor(u+.25))*tau*R/4)
const gz=(v:number)=>Math.round((.5-v)*Math.PI*R/4)

export function lunarChart(width:number,geology?:Geology){
 const height=width/2,step=tau*R/width
 const land=new TerrainData(MOON_SEED,new Float32Array(),geology)
 const relief=new Float32Array(width*height),data=new Uint8Array(4*width*height)
 const rows=new Uint8Array(height).fill(1)
 const n=lunarSegments,heights=new Float32Array((n+1)*(n/2+1))
 const update=(changes:Change[])=>{
  // Only revisit touched latitude bands. Deform returns every copy of a
  // footprint, including mirrored polar edits and the date-line wrap.
  const touched=new Set<number>()
  for(const e of changes){
   for(const k of land.deform(e.x,e.z,e.radius,e.depth,e.drift))touched.add(Number(k.split(',')[1]))
  }
  for(let j=0;j<height;j++){
   const z=gz((j+.5)/height)
   if(!rows[j]&&!touched.has(Math.floor(z/32)))continue
   rows[j]=1
   for(let i=0;i<width;i++)relief[j*width+i]=land.vertex(gx((i+.5)/width),z)
  }
  for(let j=0;j<height;j++){
   if(!rows[j]&&!rows[j-1]&&!rows[j+1])continue
   const lat=Math.PI*(.5-(j+.5)/height),cl=Math.cos(lat),sl=Math.sin(lat)
   for(let i=0;i<width;i++){
    const index=i+j*width,k=4*index,lon=tau*((i+.5)/width-.25)
    const a=Math.sin(lon),b=Math.cos(lon),x=a*cl,y=-sl,z=b*cl
    const east=(relief[j*width+(i+1)%width]-relief[j*width+(i+width-1)%width])/(2*step*Math.max(.04,cl))
    const south=(relief[index+(j+1<height?width:0)]-relief[index-(j?width:0)])/(2*step)
    const nx=x-east*b+south*sl*a,ny=y+south*cl,nz=z+east*a+south*sl*b
    const light=Math.max(.025,(-.68*nx+.46*ny+.57*nz)/Math.sqrt(1+east*east+south*south))
    const [red,green,blue]=lunarColour(relief[index]),lit=.16+1.96*light
    data[k]=255*saturate(red*lit)
    data[k+1]=255*saturate(green*lit)
    data[k+2]=255*saturate(blue*lit+.016)
    data[k+3]=255
   }
  }
  rows.fill(0)
  for(let j=0;j<=n/2;j++)for(let i=0;i<=n;i++){
   const x=j===0||j===n/2?0:gx(i/n)
   heights[j*(n+1)+i]=land.vertex(x,gz(1-2*j/n))
  }
  // Keep the base chart in this worker for incremental updates and transfer
  // the finished pyramid to the renderer without another structured clone.
  return {mipmaps:levels({data:data.slice(),width,height}),heights:heights.slice()}
 }
 return {width,update}
}

// Standalone lunar navigation preview only. In the game the live orbital
// terrain group supplies Home, including its own clouds and surface edits.
export function previewHome(width:number){
 const height=width/2,data=new Uint8Array(4*width*height)
 for(let j=0;j<height;j++){
  const lat=Math.PI*(.5-(j+.5)/height),cl=Math.cos(lat),sl=Math.sin(lat)
  for(let i=0;i<width;i++){
   const k=4*(i+j*width),lon=tau*((i+.5)/width-.25)
   const x=Math.sin(lon)*cl,y=-sl,z=Math.cos(lon)*cl
   const h=landscape((lon+1.8)*radii[0],lat*radii[0],2841,0)
   const light=.095+1.19*Math.max(0,-.63*x+.34*y+.70*z)
   const sea=h<.6,ice=saturate((Math.abs(y)-.89)*19),shoal=sea?Math.exp(h/56):0
   const warp=.11*field(x*5,y*5,z*5,3101)
   const n=(k:number)=>field(k*(x+warp+y*.18),k*(y+warp),k*z,2888)
   const cloud=n(7)+.56*n(18)+.29*n(41)+.16*n(86)
   const white=Math.max(ice,.89*saturate((cloud-.21)*1.86)),limb=(1-Math.max(0,z))**4
   data[k]=255*saturate(light*((sea?.01:.11)+(white*.82))+.04*limb)
   data[k+1]=255*saturate(light*((sea?.10+.19*shoal:.28)+(white*.75))+.27*limb)
   data[k+2]=255*saturate(light*((sea?.29+.2*shoal:.115)+(white*.77))+.52*limb)
   data[k+3]=255
  }
 }
 return {data,width,height}
}
