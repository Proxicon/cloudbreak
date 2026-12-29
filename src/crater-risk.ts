import {radii} from './globe'
import {planet,type TerrainData} from './terrain-data'

type Box={x:number,y:number,z:number,w?:number,h:number,d?:number}

// Mirror TerrainData.deform, including repeated chart stamps at a seam.
// Each modified vertex affects the four adjacent quads. Include the highest
// possible lip and lowest fractured floor, even for a charge fired off-world.
export function unsafeCrater(land:TerrainData,x:number,z:number,radius:number,depth:number,
  guarded:(q:Box,r?:number)=>boolean){
  const half=Math.round(Math.PI*radii[planet(land.seed)])
  const stamp=(u:number,v:number)=>{
    if(!guarded({x:u,z:v,y:0,h:100000},radius+6))return false
    for(let i=Math.floor((u-radius)/4)*4;i<=u+radius;i+=4)
      for(let k=Math.floor((v-radius)/4)*4;k<=v+radius;k+=4){
        if(Math.hypot(i-u,k-v)>=radius||land.protected(i,k))continue
        const h=land.height(i,k),lo=h-1.12*depth,hi=h+1.4
        if(guarded({x:i,z:k,y:(lo+hi)/2,w:4,d:4,h:(hi-lo)/2}))return true
      }
    return false
  }
  const seam=(a:number,b:number)=>stamp(a,b)||Math.abs(a)+radius+4>=half&&stamp(a-Math.sign(a)*2*half,b)
  return seam(x,z)||Math.abs(z)+radius+4>=half/2&&seam(x+(x<0?half:-half),Math.sign(z)*half-z)
}
