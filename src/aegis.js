import {radii} from './planet-scale.js'
export const costs={pump:{iron:6,copper:4,titanium:2},core:{iron:24,copper:12,titanium:16},tower:{iron:12,copper:16,titanium:12}}
export const domeRadius=2000,gridHeight=3000
export const regions=['East','West','South','North','Prime','Far side']
export function unit(p,id){
  const r=radii[id],lat=p.z/r,lon=p.x/r,c=Math.cos(lat)
  return [Math.sin(lon)*c,Math.sin(lat),Math.cos(lon)*c]
}
export function sector(p,id){
  const d=unit(p,id),major=Math.max(...d.map(Math.abs))
  const i=d.findIndex(x=>Math.abs(x)===major)
  return 2*i+Number(d[i]<0)
}
export function ray(i,u,v){
  switch(i){
    case 0:return [1,u,v]
    case 1:return [-1,v,u]
    case 2:return [v,1,u]
    case 3:return [u,-1,v]
    case 4:return [u,v,1]
    default:return [v,u,-1]
  }
}
export function geo(d,id){
  return {x:radii[id]*Math.atan2(d[0],d[2]),z:radii[id]*Math.atan2(d[1],Math.hypot(d[0],d[2]))}
}
export function arc(a,b,id){
  const d=unit(a,id),e=unit(b,id)
  return 2*radii[id]*Math.asin(Math.min(1,Math.hypot(d[0]-e[0],d[1]-e[1],d[2]-e[2])/2))
}
export function footprint(p,core){
  const step=core?4:1,dist=core?28:10,angle=Math.round(p.yaw/(Math.PI/2))*Math.PI/2
  return {x:Math.round((p.x-dist*Math.sin(angle))/step)*step,z:Math.round((p.z-dist*Math.cos(angle))/step)*step}
}
export function within(p,id,field){
  if(field.mask)return p.y<=gridHeight&&!!(field.mask&(1<<sector(p,id)))
  const d=arc(p,field,id)/domeRadius
  return d<=1&&p.y<=field.y+1200*Math.sqrt(1-d*d)
}
// Traverse a spherical arc, not the long way round a planet's longitude seam.
export function crossing(from,to,id,field){
  if(!from)return within(to,id,field)?to:null
  const a=unit(from,id),b=unit(to,id)
  const n=Math.max(1,Math.ceil(Math.hypot(arc(from,to,id),to.y-from.y)/12))
  let inside=within(from,id,field)
  for(let i=1;i<=n;i++){
    const t=i/n
    const p=i===n?to:{...geo(a.map((x,j)=>x+(b[j]-x)*t),id),y:from.y+(to.y-from.y)*t}
    const hit=within(p,id,field)
    if(!inside&&hit)return p
    inside=hit
  }
  return null
}
