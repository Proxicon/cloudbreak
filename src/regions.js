import {stormCover} from './storm-structure.js'
import {presets} from '../vendor/allweatherjs/weather.js'

// Lower edge, depth, horizontal scale, moisture bias, convective fraction
// and the strength of the separate ice-crystal layer. Distances are metres.
export const climates=[
  // Home • broken cumulus with spring showers
  [510,350,4260,3740,.00,.75,.38],
  // Ember • narrow wind-stretched streamers
  [960,235,6840,1620,-.21,.19,.81],
  // Frostfall • banks of stratocumulus under a pearly veil
  [620,270,5750,4550,.11,.29,.68],
  // Lumina • high ribbons and isolated turrets
  [835,405,1920,5940,-.07,.62,.93],
  // Inferno • dense rising columns, deep ash shelves
  [740,550,2800,2350,-.09,.94,.12],
  // Verdara • deep tropical convection
  [555,530,3620,3860,.10,.89,.48],
  // Ocean World • broad bands of marine stratocumulus
  [475,360,5120,2920,.035,.51,.46],
  // The Moon has no atmosphere. Keep a valid empty chart when switching worlds.
  [510,350,4260,3740,-2,0,0]
]
const clamp=x=>Math.min(1,Math.max(0,x))
const mix=(a,b,t)=>a+(b-a)*t
function smooth(t){return t*t*(3-2*t)}
function hash(i,j,seed){
  let k=Math.imul(i,0x1f123bb5)^Math.imul(j,0x5f356495)^seed
  k=Math.imul(k^(k>>>16),0x7feb352d)
  k=Math.imul(k^(k>>>15),0x846ca68b)
  return ((k^(k>>>16))>>>0)/4294967296
}
// Sample a slowly travelling volume in planet coordinates. Position and
// derivatives agree at the date line and the polar caps, even after months
// of accumulated wind. Long-running advection never changes the latitude.
function band(seed,east,north,radial,spacing){
  const x=east/spacing,y=north/spacing,z=radial/spacing
  const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z)
  const u=smooth(x-i),v=smooth(y-j)
  const layer=(s)=>mix(
    mix(hash(i,j,s),hash(i+1,j,s),u),
    mix(hash(i,j+1,s),hash(i+1,j+1,s),u),v)
  return mix(layer(seed^Math.imul(k,72893)),layer(seed^Math.imul(k+1,72893)),smooth(z-k))
}

export function column(air,x,z,out={cover:0,form:0,storm:0,precip:0,base:0,depth:0,top:0,mist:0}){
  const {planet,seed,radius,layout}=air
  const ring=radius*Math.cos(z/radius)
  const east=ring*Math.sin(x/radius)+air.x*.71,north=radius*Math.sin(z/radius)+air.z*.71
  const radial=ring*Math.cos(x/radius)-radius
  const moist=band(seed^782461,east+1750,north+2600,radial,2650)
  const local=band(seed^3569,east+air.z*.17,north,radial,1170)
  const form=band(seed^47701,east,north,radial,3140)
  // Planet-spanning moisture bands connect groups of local clouds. The
  // sampled volume wraps the globe and is advected by the shared wind.
  const broad=band(seed^4221,east+.31*north,north*1.7+.28*radial,radial,11800)
  const humidity=clamp(.365+1.24*(moist-.5)+.64*(local-.5)+1.13*(broad-.5)+layout[4]+air.heating)
  const cumulus=clamp(layout[5]+(form-.5)*1.08+(local-.5)*.45)
  let storm=0,precip=0
  for(const c of air.near){
    const u=(x-c.x)*c.scale/c.r,v=(z-c.z)/c.r,d2=u*u+v*v
    if(d2>=(c.shape?.extent??1)**2)continue
    storm=Math.max(storm,c.strength*stormCover(c.shape,u,v))
    if(d2<1)precip=Math.max(precip,c.rate*smooth(clamp((.82-Math.sqrt(d2))/.4)))
  }
  // A low mist can change visibility without putting the cloud deck on
  // the ground. Dry interiors and frozen coasts have their own precipitation.
  const mist=planet!==1&&planet!==4?clamp((humidity-.63)*3)*air.dawn*(1-storm):0
  const cover=Math.max(humidity,storm) // Storm anvils can extend over a dry column.
  out.cover=cover;out.form=cumulus;out.storm=storm;out.precip=precip
  out.base=layout[0]+layout[1]*(.24*(1-cover)-.12*storm)
  out.depth=layout[1]*(.34+.66*cumulus+.88*storm)
  out.top=out.base+out.depth
  out.mist=mist
  return out
}

export function forecast(air,x,z){
  const s=column(air,x,z)
  const name=s.precip>.025?
    air.snow?'snow':air.dust?'dust':s.storm>.86&&s.precip>.61?'storm':s.precip>.36?'rain':'drizzle':
    s.mist>.42?'fog':s.cover<.18?'clear':s.cover<.63?'fair':'cloudy'
  const preset=presets[name]??presets.cloudy
  const fog=.08*preset.fog+.43*s.mist+.08*s.storm+.22*air.rain+.38*air.snow+.46*air.dust
  return {...s,name,fog}
}

// One world-aligned 16 KiB chart for the whole view, with no new allocations
// per texel. The same function drives local precipitation and distant shafts.
export const chartSize=64,chartSpan=16384
export function weatherChart(){
  const data=new Uint8Array(chartSize*chartSize*4),sample={},cell=chartSpan/chartSize
  let last='',version=0
  const chart={data,x:0,z:0,version}
  return (air,x,z)=>{
    const i=Math.round(x/cell),j=Math.round(z/cell)
    const key=[air.seed,i,j,Math.floor(air.time*3),Math.round(air.heating*150)].join('/')
    if(last===key)return chart
    last=key
    chart.x=i*cell;chart.z=j*cell;chart.version=++version
    for(let a=0,k=0;a<chartSize;a++)for(let b=0;b<chartSize;b++){
      column(air,chart.x+(b+.5-chartSize/2)*cell,chart.z+(a+.5-chartSize/2)*cell,sample)
      data[k++]=Math.round(255*sample.cover)
      data[k++]=Math.round(255*sample.form)
      data[k++]=Math.round(255*sample.storm)
      data[k++]=Math.round(255*sample.precip)
    }
    return chart
  }
}
