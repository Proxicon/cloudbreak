import {lunarHeight} from './lunar-surface.js'

// Longitudes and latitudes are stored as signed arc metres from the original base.
// A local east/up/south frame keeps the old simulation and the cockpit right handed.
import {radii} from './planet-scale.js'
export {circuits,radii} from './planet-scale.js'
export const homeRegion = (x:number,z:number) => Math.abs(x)<=9216 && Math.abs(z)<=8448
const tau=2*Math.PI
const wrap=(a:number)=>a-tau*Math.floor((a+Math.PI)/tau)
export function canonical(x:number,z:number,R:number){
  let lat=wrap(z/R),lon=x/R
  if(Math.abs(lat)>Math.PI/2){lat=Math.sign(lat)*Math.PI-lat;lon+=Math.PI}
  return {x:wrap(lon)*R,z:lat*R}
}

// Exponential map. Parallel-transport the pilot's heading across meridians,
// including the 180 degree change of local north when crossing a pole.
export function advance(x:number,z:number,east:number,south:number,R:number,altitude=0){
  const distance=Math.hypot(east,south)
  if(distance<1e-9)return {x,z,turn:0}
  const a=distance/(R+Math.max(0,altitude)),c=Math.cos(a),s=Math.sin(a)
  const cl=Math.cos(z/R),sl=Math.sin(z/R),u=east/distance,v=south/distance
  const along=cl*c-sl*v*s,cross=u*s
  const dLon=Math.atan2(cross,along)
  const lat=Math.atan2(sl*c+cl*v*s,Math.hypot(along,cross))
  const e=u*cl,n=v*cl*c-sl*s
  return {x:wrap(x/R+dLon)*R,z:lat*R,turn:wrap(Math.atan2(e,n)-Math.atan2(u,v))}
}
// Keep a nearby settlement in its original metre grid across the date line
// or a pole. Only the pilot changes chart. Buildings, vehicles and flooded
// cells keep a single identity and a single saved transform.
export function flightStep(x:number,z:number,east:number,south:number,R:number,alt:number,yaw:number,
  nearest:(x:number,z:number)=>number){
  const half=Math.round(Math.PI*R),pole=half/2
  const reflected=Math.abs(z)>pole
  const origin=reflected?canonical(x,z,R):{x,z}
  const at=advance(origin.x,origin.z,east,reflected?-south:south,R,alt)
  const heading=(reflected?Math.PI-yaw:yaw)+at.turn
  let flip=false
  if(alt<6000&&(Math.abs(at.x)>half-3600||Math.abs(at.z)>pole-3600)){
    const u=at.x,v=at.z
    let best=nearest(u,v)
    function consider(a:number,b:number,reverse:boolean){
      const d=nearest(a,b)
      if(d>=best)return
      best=d;at.x=a;at.z=b;flip=reverse
    }
    if(Math.abs(u)>half-3600)consider(u-Math.sign(u)*2*half,v,false)
    if(Math.abs(v)>pole-3600){
      const b=Math.sign(v)*half-v
      consider(u-half,b,true);consider(u+half,b,true)
    }
  }
  if(flip||reflected)at.turn=wrap((flip?Math.PI-heading:heading)-yaw)
  return at
}
export function rangeBearing(x:number,z:number,u:number,v:number,R:number){
  const a=z/R,b=v/R,d=(u-x)/R
  const east=Math.cos(b)*Math.sin(d),south=Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(d)
  const dot=Math.sin(a)*Math.sin(b)+Math.cos(a)*Math.cos(b)*Math.cos(d)
  return {range:R*Math.atan2(Math.hypot(east,south),dot),bearing:Math.atan2(east,-south)}
}

// Smooth noise on the unit sphere. Sampling a 3-D field avoids stripes at
// the poles, and keeps the same coastline on both sides of the date line.
export function field(x:number,y:number,z:number,k:number){
  const i=Math.floor(x),j=Math.floor(y),l=Math.floor(z)
  const fade=(t:number)=>t*t*(3-2*t)
  const a=fade(x-i),b=fade(y-j),c=fade(z-l)
  function hash(i:number,j:number,l:number){
    let h=Math.imul(i,374761393)^Math.imul(j,668265263)^Math.imul(l,1274126177)^k
    h=Math.imul(h^(h>>>13),1274126177)
    return ((h^(h>>>16))>>>0)/2147483648-1
  }
  const row=(j:number,l:number)=>hash(i,j,l)*(1-a)+hash(i+1,j,l)*a
  const plane=(l:number)=>row(j,l)*(1-b)+row(j+1,l)*b
  return plane(l)*(1-c)+plane(l+1)*c
}
export function landscape(x:number,z:number,seed:number,planet:number,legacyIce=false){
  const R=radii[planet],lat=z/R,lon=x/R,q=Math.cos(lat)
  const a=q*Math.sin(lon),b=Math.sin(lat),c=q*Math.cos(lon)
  const f=(n:number)=>field(a*n,b*n,c*n,seed+Math.round(n*17))
  if(planet===7)return lunarHeight(a,b,c,f)
  const continental=f(3.2)+.48*f(7)+.22*f(17)+.10*f(45)
  const detail=23*f(R/300)+5*f(R/65)
  const ridges=Math.pow(1-Math.abs(f(27)),4)*Math.max(0,f(12))
  if(planet===6)return -235+255*continental+detail+158*ridges
  if(planet===2&&legacyIce)return 41+Math.abs(continental)*230+ridges*240+detail
  if(planet===2)return -157+continental*219+ridges*214+detail
  if(planet)return 41+Math.abs(continental)*130+ridges*240+detail
  const d=Math.min(1,Math.max(0,(Math.hypot(x,z)-12400)/12500))
  const edge=.26-.75*Math.min(1,Math.max(0,(z-3200)/1150))
  const land=continental*d+edge*(1-d)
  return Math.max(-640,land*315+detail+Math.max(0,Math.min(1,land*3))*265*ridges)
}
