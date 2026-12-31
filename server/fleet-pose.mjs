// Shared by the server and muzzle prediction without importing the terrain solver.
export const pose=({x,y,z,planet,yaw})=>({x,y,z,planet,yaw})
export const heavy=k=>['Bubble','Sol','Nova','Anchor'].includes(k)
export const mech=k=>k==='Sol'||k==='Nova'
export const fort=k=>['Alpha','Bravo','Delta'].includes(k)
export function relative(v,x,y,z){
  const c=Math.cos(v.yaw),s=Math.sin(v.yaw)
  return {...pose(v),x:v.x+x*c+z*s,y:v.y+y,z:v.z-x*s+z*c}
}
export function local(v,q){
  const c=Math.cos(v.yaw),s=Math.sin(v.yaw)
  return {x:(q.x-v.x)*c-(q.z-v.z)*s,z:(q.x-v.x)*s+(q.z-v.z)*c}
}
export function hangar(v,p){
  if(v.planet!==p.planet)return false
  const {x,z}=local(v,p)
  return Math.abs(x)<440&&z>=72&&z<=452&&p.y>v.y+10&&p.y<v.y+150
}

// All fleet manoeuvres use the same saved pose, timing and controls reset.
export function approach(g,v,to,kind,seconds,extra={}){
  if(v.task)throw Error('Manoeuvre in progress')
  delete v.dockPilot
  delete v.pad
  if(extra.dock&&v.kind==='Kestrel')extra.dockPilot=v.driver??v.owner
  if(fort(v.kind))v.trackSpeed=0
  Object.assign(v,{cruise:false,velocity:0,vertical:0,side:0,orbit:0,spool:0,shield:false,boost:false,pitch:0,bank:0,rollStart:null,docked:null,
    task:{kind,start:g.s.tick,duration:Math.ceil(seconds*20),from:pose(v),to:pose(to),...extra}})
}
