import {planetFrontRows} from './fronts.js'
import {stormCover} from './storm-structure.js'
import {column} from './regions.js'

// Canonical points use east and south in metres, including the horizontal
// wrap. Heights, wind and camera position never enter the inverse mapping.
export function chartPoint(x,y,z,radius){
  return [Math.atan2(x,y)*radius,Math.atan2(z,Math.hypot(x,y))*radius]
}

// The overview carries the same cover, form and storm channels as weatherChart.
// The moving volume is sampled per fragment. Do not bake it into the ground.
export function weatherField(air,width,storms=[]){
  const rows=weatherRows(air,width,storms)
  let step
  do{step=rows.next()}while(!step.done)
  return step.value
}

// Include every front on a worker failure. Yield between rows and between
// groups of cells to bound work per animation frame even on Ocean World.
export function* weatherRows(air,width,storms){
  if(!storms)storms=yield* planetFrontRows(air.seed,air.radius,air.time)
  const height=width/2,data=new Uint8Array(width*height*4),s={}
  const sample={...air,near:[]},step=Math.PI*air.radius/height
  for(let i=0;i<height;i++){
    const z=(i+.5-height/2)*step
    for(let j=0;j<width;j++){
      const x=(j+.5-width/2)*step,k=4*(i*width+j)
      column(sample,x,z,s)
      data[k]=Math.round(s.cover*255);data[k+1]=Math.round(s.form*255)
    }
    yield
  }
  // Rasterise each front only over the pixels it can affect. Wrap columns
  // at the date line, and do not count the polar column more than once.
  let batches=0
  for(const c of storms){
    if(++batches%12===0)yield
    const cx=c.x/step+width/2-.5,cy=c.z/step+height/2-.5
    const r=c.r/step,span=r*(c.shape?.extent??1),rx=Math.min(width/2,span/c.scale)
    for(let i=Math.max(0,Math.ceil(cy-span));i<=Math.min(height-1,cy+span);i++){
      for(let j=Math.ceil(cx-rx);j<=cx+rx;j++){
        const w=stormCover(c.shape,(j-cx)*c.scale/r,(i-cy)/r)
        if(!w)continue
        const strength=Math.round(255*c.strength*w)
        const k=4*(i*width+(j%width+width)%width)
        data[k]=Math.max(data[k],strength);data[k+2]=Math.max(data[k+2],strength)
      }
    }
  }
  return {width,height,data}
}

// A 512 x 512 directory spans every world. Each entry addresses a 1,024 m
// page at 32 m spacing. Bake a one-sample apron so bilinear filtering cannot
// leak the next physical page into a river. Empty pages use the terrain mask.
export function floodAtlas(){
  const size=1024,stride=34,cols=30,rows=22
  const data=new Uint8Array(size*size*4)
  let used=0,limited=false,focusX=0,focusZ=0
  function refocus(x,z){
    return limited&&(Math.floor(x/1024)!==focusX||Math.floor(z/1024)!==focusZ)
  }
  function rebuild(water,cx=0,cz=0){
    data.fill(0,0,4*size*(256+Math.ceil(used/cols)*stride))
    const pages=new Map()
    for(const {x,z} of water.values()){
      const ix=Math.floor(x/1024)+256,iz=Math.floor(z/1024)+256
      if(ix<0||ix>=512||iz<0||iz>=512)continue
      const id=iz*512+ix
      if(!pages.has(id))pages.set(id,{id,ix,iz})
    }
    const order=[...pages.values()]
    limited=order.length>cols*rows
    focusX=Math.floor(cx/1024);focusZ=Math.floor(cz/1024)
    if(limited){
      const dist=p=>(p.ix-256-cx/1024)**2+(p.iz-256-cz/1024)**2
      order.sort((a,b)=>dist(a)-dist(b))
    }
    used=Math.min(cols*rows,order.length)
    data.fill(0,0,4*size*(256+Math.ceil(used/cols)*stride))
    for(let i=0;i<used;i++){
      const {id,ix,iz}=order[i]
      const a=i%cols,b=Math.floor(i/cols)
      data[id*4]=a+1;data[id*4+1]=b
      const x0=(ix-256)*32-1,z0=(iz-256)*32-1
      for(let z=0;z<stride;z++){
        let k=4*((256+b*stride+z)*size+a*stride)
        for(let x=0;x<stride;x++,k+=4){
          const s=water.get((x0+x)*32768+z0+z)
          if(!s)continue
          data[k]=Math.round(255*s.coverage);data[k+1]=255
          const h=Math.max(0,Math.min(65535,Math.round((s.level+1024)*16)))
          data[k+2]=h>>8;data[k+3]=h&255
        }
      }
    }
    return 256+Math.ceil(used/cols)*stride
  }
  return {data,size,rebuild,refocus}
}
