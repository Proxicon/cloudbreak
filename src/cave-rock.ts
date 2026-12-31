import {grain,lithologies,sediment,stream} from '../vendor/geolojs/geology.js'
import {biome,hash,noise,planet,smooth} from './terrain-data'
import {exposure} from './strata'
import {minerals} from './relief.js'
import * as T from 'three'

const rocks=[
  ['sandstone','gohrisch','limestone','granite'],['badland','sandstone','basalt'],
  ['limestone','granite'],['granite','gohrisch','karst'],['basalt','granite'],
  ['karst','limestone','sandstone'],['limestone','basalt'],['granite','basalt','gohrisch','basalt']
] as const
const tint=[
  [1,1,1],[1.17,.82,.69],[.69,.94,1.19],[1,.78,1.22],
  [.72,.61,.64],[.84,1,.76],[.94,1,1.1],[.78,.9,1.19]
]

// Follow a dipping, gently folded sedimentary column across the whole map.
// Each contact moves independently by up to 17 m. Consecutive intervals
// are 30–98 m thick before folding, with no repeating stack of colours.
export function caveRock(seed:number){
  const id=planet(seed),palette=rocks[id]
  const offset=stream(seed,'geology','beds')()*257
  const contact=(i:number)=>64*i+34*(hash(i,1,seed)-.5)
  const rock=(i:number)=>{
    const parity=i&1
    const n=Math.floor(hash(i,2,seed)*Math.ceil((palette.length-parity)/2))
    return palette[2*n+parity]
  }
  return (x:number,y:number,z:number,depth:number)=>{
    const fold=10*Math.sin(x*.008+z*.006+offset)+4*Math.sin(z*.017-x*.011)
    const h=sediment(x/84,(y+fold)/84,z/84)*84+offset
    const i=Math.round(h/64),d=h-contact(i),bed=d<0?i-1:i
    const a=lithologies[rock(i-1)].color,b=lithologies[rock(i)].color
    const w=smooth(-5,5,d)
    const seam=(1-smooth(0,7,Math.abs(d)))*.17
    const weather=noise((x+.37*y)/51,(z-.54*y)/51,seed)
    const lens=noise((x-.53*z)/34,h/10+weather*.91,seed+37)
    const wash=.73+.19*hash(bed,3,seed)+.3*weather+.12*lens-seam
    const mineral=grain(rock(bed),x/46,y/51,z/46)
    const value=wash*(.42+.58*mineral)
    const rgb=[0,0,0]
    for(let j=0;j<3;j++)rgb[j]=(a[j]+(b[j]-a[j])*w)*tint[id][j]*value
    return depth<3.8?exposure(id,biome(x,z),seed,x,y,z,depth,rgb):rgb
  }
}

// Three's standard material has no Gelatin relief pass. One mipmapped
// fracture field serves all fallback sections and planets. Keep it separate
// from the 4 m sky samples so the wall remains detailed beside a lamp.
export function fallbackMinerals(){
  const {field,seam,rand}=minerals(),n=256,data=new Uint8Array(n*n*4)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const u=i/n,v=j/n
    const x=u+.047*field(u,v,8,7),y=v+.038*field(u,v,8,31)
    const joint=Math.exp(-seam(x,y,8)*20)
    const tone=.66+.32*field(x,y,32,95)+.25*field(x,y,128,28)+.16*rand(i,j,18)-.21*joint
    const k=(i+n*j)*4
    data[k]=data[k+1]=data[k+2]=Math.min(255,Math.round(tone*219))
    data[k+3]=255
  }
  const map=new T.DataTexture(data,n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.channel=1
  map.generateMipmaps=true
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.needsUpdate=true
  return map
}
