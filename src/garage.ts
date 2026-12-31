import type {Driver} from './driving'

export const garageKinds=['Kudu','Springbok','Pangolin'] as const
export const heavyBays=4
export type GarageKind=typeof garageKinds[number]
export function isGarage(kind:string):kind is GarageKind {
  return garageKinds.some(k=>k===kind)
}

type Site={x:number,y:number,z:number,yaw:number}
type Sample=Driver['sample']
type Clear=Driver['clear']

// Use one generous parking pad for all three models, including clearance for
// the driver. Search and arrival use exactly the same floor and occupancy rules.
export function validGarageSite(kind:GarageKind,site:Site,sample:Sample,clear:Clear){
  const {x,y,z,yaw}=site
  if(!isGarage(kind)||![x,y,z,yaw].every(Number.isFinite))return false
  const s=Math.sin(yaw),c=Math.cos(yaw)
  function point(u:number,v:number){
    const h=sample(x+u*c+v*s,y,z-u*s+v*c)
    return Number.isFinite(h.floor)&&!h.deck&&!h.unstable&&!h.lava&&!h.solid&&
      (h.ice||(h.water??-Infinity)<=h.floor+.08)&&
      Math.abs(h.floor-y)<((u||v) ? .56 : .10)&&(h.roof??Infinity)-Math.max(h.floor,y)>=3.1
  }
  if(!point(0,0)||!point(3,0)||!point(-3,0))return false
  for(const v of [-3.2,3.2,-2.1,2.1,0,-1,1]){
    for(const u of [-2,2,-1.35,1.35,0]){
      if((u||v)&&!point(u,v))return false
    }
  }
  return clear(x,y,z,yaw)
}

export function findGarageSite(kind:GarageKind,from:Site,sample:Sample,clear:Clear):Site|null{
  if(!isGarage(kind)||![from.x,from.y,from.z,from.yaw].every(Number.isFinite))return null
  for(const r of [7,11,16,21,26,32]){
    const count=Math.ceil(r*1.6)
    for(let i=0;i<count;i++){
      const a=from.yaw+2*Math.PI/count*(i%2?-1:1)*Math.ceil(i/2)
      const x=from.x+r*Math.sin(a),z=from.z+r*Math.cos(a)
      const y=sample(x,from.y,z).floor
      if(!Number.isFinite(y)||Math.abs(y-from.y)>Math.min(4,1+r*.2))continue
      const site={x,y,z,yaw:from.yaw}
      if(validGarageSite(kind,site,sample,clear))return site
    }
  }
  return null
}
