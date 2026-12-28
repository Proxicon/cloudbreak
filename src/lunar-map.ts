import {landscape,radii,field} from './globe'
import {lunarColour} from './lunar-surface.js'

// Texture coordinates coincide with Three's sphere meridians. The near face
// has (0,0) at u=1/4, v=1/2. The same sampler supplies the collision lattice.
const tau=2*Math.PI
const saturate=(n:number)=>Math.min(1,Math.max(0,n))
export function bodyMap(id:0|7,width:number){
  const height=width/2,R=radii[id],step=tau*R/width
  const relief=new Float32Array(width*height)
  const data=new Uint8Array(4*width*height)
  const latitude=(j:number)=>Math.PI*(.5-(j+.5)/height)
  const longitude=(i:number)=>tau*((i+.5)/width-.25)
  for(let j=0;j<height;j++){
    const z=latitude(j)*R
    for(let i=0;i<width;i++){
      const x=(longitude(i)+(id?0:1.8))*R
      relief[j*width+i]=landscape(x,z,id?-7707:2841,id)
    }
  }
  for(let j=0;j<height;j++){
    const lat=latitude(j),cl=Math.cos(lat),sl=Math.sin(lat)
    for(let i=0;i<width;i++){
      const index=i+j*width,k=4*index
      const lon=longitude(i),a=Math.sin(lon),b=Math.cos(lon)
      const x=a*cl,y=-sl,z=b*cl,h=relief[index]
      let red,green,blue
      if(id===7){
        // Light the folded crater walls from the upper left. A little
        // reflected light keeps the unlit edge readable against space.
        const east=(relief[j*width+(i+1)%width]-relief[j*width+(i+width-1)%width])/(2*step*Math.max(.04,cl))
        const south=(relief[index+(j+1<height?width:0)]-relief[index-(j?width:0)])/(2*step)
        const nx=x-east*b+south*sl*a,ny=y+south*cl,nz=z+east*a+south*sl*b
        const light=Math.max(.025,(-.68*nx+.46*ny+.57*nz)/Math.sqrt(1+east*east+south*south))
        const [r,g,b1]=lunarColour(h)
        const lit=.16+1.96*light
        red=r*lit;green=g*lit;blue=b1*lit+.016
      }else{
        const light=.095+1.19*Math.max(0,-.63*x+.34*y+.70*z)
        const sea=h<.6,ice=saturate((Math.abs(y)-.89)*19)
        const shoal=sea?Math.exp(h/56):0
        const warp=.11*field(x*5,y*5,z*5,3101)
        const n=(k:number)=>field(k*(x+warp+y*.18),k*(y+warp),k*z,2888)
        const cloud=n(7)+.56*n(18)+.29*n(41)+.16*n(86)
        const white=Math.max(ice,.89*saturate((cloud-.21)*1.86))
        const limb=(1-Math.max(0,z))**4
        red=light*((sea?.01:.11)+(white*.82))+.04*limb
        green=light*((sea?.10+.19*shoal:.28)+(white*.75))+.27*limb
        blue=light*((sea?.29+.2*shoal:.115)+(white*.77))+.52*limb
      }
      data[k]=255*saturate(red)
      data[k+1]=255*saturate(green)
      data[k+2]=255*saturate(blue)
      data[k+3]=255
    }
  }
  return {id,data,width,height}
}
