// Meridian's root is the lower keel. Each pressure-hull station stores
// axial position, half width and half height in the carrier's local metres.
export const spine=[[-1590,60,34],[-1510,195,76],[-1210,362,138],[-850,370,137],[-660,240,110],[-450,224,112],[-295,330,140],[40,400,132]]
export const bow=[[-1585,64,12],[-1485,195,44],[-1200,357,88],[-870,364,90],[-720,270,68]]
export const shoulder=[[-753,165,32],[-650,222,44],[-436,195,54],[-235,340,76],[40,385,52]]
export const nacelle=[[-1170,21,16],[-996,86,67],[-844,107,82],[196,105,85],[373,75,62]]
export const section=Array.from({length:20},(_,i)=>{
  const c=Math.cos(i*Math.PI/10),s=Math.sin(i*Math.PI/10)
  return [Math.sign(c)*Math.abs(c)**.61,Math.sign(s)*Math.abs(s)**.68]
})
const mix=(a,b,t)=>a+(b-a)*t
// Cross the same diagonal as the rendered triangles, including sections
// whose height and width taper at different rates.
function shell(x,z,base,stations){
  if(z<stations[0][0])return -Infinity
  for(let i=1;i<stations.length;i++){
    const [end,w,h]=stations[i]
    if(z>end)continue
    const [start,width,height]=stations[i-1],t=(z-start)/(end-start)
    const span=mix(width,w,t),rise=mix(height,h,t)
    if(Math.abs(x)>span)return -Infinity
    for(let j=0;j<10;j++){
      const [a,b]=section[j],[c,d]=section[j+1]
      if(x<c*span)continue
      const diagonal=mix(c*width,a*w,t),y=mix(d*height,b*h,t)
      return base+(x===diagonal?y:x<diagonal?
        mix(d*rise,y,(x-c*span)/(diagonal-c*span)):mix(y,b*rise,(x-diagonal)/(a*span-diagonal)))
    }
  }
  return -Infinity
}
function height(x,z){
  const u=Math.abs(x)
  if(u>645||z< -1590||z>450)return -Infinity
  let y=Math.max(shell(x,z,88,spine),shell(x,z,134,bow),shell(x,z,177,shoulder),
    shell(u-530,z,46,nacelle))
  // Forward bridge, crown plates and longitudinal ribs.
  for(let n=0;n<4;n++)if(u<=(225-n*26)/2&&Math.abs(z+930)<=(354-n*35)/2)y=Math.max(y,255+n*13)
  const plate=-1340+123*Math.round((z+1340)/123)
  if(plate>=-1340&&plate<=259&&u<=116&&Math.abs(z-plate)<=55){
    const band=Math.abs(u-75)<=4&&Math.abs(z-plate)<=45.5
    y=Math.max(y,(plate< -800?239.5:229.5)+(band?3:0))
  }
  // The three aft hangars have a continuous outside roof and raised
  // access panels. Bridge the narrow seams between adjacent panels.
  if(u<=446.5&&z>=-335&&z<=67)y=Math.max(y,156)
  if(u<=455&&z>=50){
    y=Math.max(y,180.5)
    const lane=u-Math.round(u/300)*300,rib=42*Math.round(lane/42)
    if(Math.abs(rib)<=126&&Math.abs(lane-rib)<=21&&Math.abs(z-249)<=173)y=Math.max(y,183)
    const row=106+46*Math.round((z-106)/46)
    if(row>=106&&row<=382&&Math.abs(rib)<=126&&Math.abs(lane-rib)<=21){
      y=Math.max(y,187)
      if(Math.abs(rib)===84&&Math.abs(lane-rib)<=10.5&&Math.abs(z-row)<=13)y=Math.max(y,194.5)
    }
  }
  // Spar tops and radiator banks outboard of the pressure hull.
  if(u>=155&&u<=529&&[-806,-385,-35].some(at=>Math.abs(at-z)<=62))
    y=Math.max(y,103-(u-344)*Math.tan(.22)+16/Math.cos(.22))
  const bank=Math.round((z+956)/57)
  if(bank>=0&&bank<=21&&Math.abs(u-530)<=.94*Math.min(108,90+bank*6,96+(21-bank)*4))y=Math.max(y,129.5)
  return y
}
function local(ark,p){
  const x=p.x-ark.x,z=p.z-ark.z,c=Math.cos(ark.yaw),s=Math.sin(ark.yaw)
  return {x:x*c-z*s,z:x*s+z*c}
}
// Check the *start* of a falling step. A whole step can finish below the
// thickness of the roof. A pilot already inside still has the hangar floor.
export function meridianRoof(ark,from,to=from){
  if(!ark||from.planet!==undefined&&ark.planet!==undefined&&from.planet!==ark.planet||
     from.y<ark.y+45||Math.abs(to.x-ark.x)>1800||Math.abs(to.z-ark.z)>1800)return -Infinity
  const {x,z}=local(ark,to)
  const roof=ark.y+height(x,z)
  if(from.y>=roof-1.6)return roof
  if(from.x===to.x&&from.z===to.z)return -Infinity
  // A higher armour plate ahead is a step or a wall, never a trapdoor.
  const prior=local(ark,from)
  return from.y>=ark.y+height(prior.x,prior.z)-1.6&&from.y>=ark.y+150?roof:-Infinity
}

export function meridianCeiling(ark,from,to=from){
  if(!ark||from.planet!==undefined&&ark.planet!==undefined&&from.planet!==ark.planet||
    from.y<ark.y||from.y>ark.y+149.5)return Infinity
  const {x,z}=local(ark,to)
  return Math.abs(x)<455&&z>=50&&z<=450?ark.y+149.5:Infinity
}

export function onMeridianRoof(ark,p){
  return !p.jet&&!p.seat&&Math.abs(p.y-meridianRoof(ark,p))<.3
}

// A pickup can hover over a clear roof but never materialise in the hull.
export function nearMeridianHull(ark,p){
  if(!ark||p.planet!==undefined&&ark.planet!==undefined&&p.planet!==ark.planet||
    p.y>ark.y+310||p.y<ark.y-110)return false
  const {x,z}=local(ark,p)
  if(Math.abs(x)>670||z< -1615||z>475)return false
  for(const u of [-22,0,22])for(const v of [-22,0,22]){
    if(p.y<ark.y+height(x+u,z+v)+3)return true
  }
  return false
}
