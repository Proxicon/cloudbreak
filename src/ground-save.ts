import {garageKinds,isGarage,type GarageKind} from './garage'
import {validDrive,type Drive} from './driving'
import type {State} from './expedition'

// The six ATV indices belong to the ship and the two forts. Keep garage
// identities separate so neither a crew change nor a restore can reassign a bay.
export type Site={x:number,y:number,z:number,yaw:number}
export type DeckAnchor=Site&{hull:'Alpha'|'Bravo'}
export type GroundVehicle={
  id:string, kind:GarageKind, place:number, body:Drive|null, deck?:DeckAnchor
}
export const deliveryTime={fetch:5,approach:3,deploy:3.4}
export type Arrival={kind:GarageKind,place:number,site:Site,elapsed:number}&(
  {stage:keyof typeof deliveryTime,from:Site}|{stage?:undefined,from?:undefined})
export type GarageSave={
  version:1, vehicles:GroundVehicle[], rider:GarageKind|null, pending:Arrival|null, atv:Drive|null
}

export function freshGarage():GarageSave {
  return {version:1,rider:null,atv:null,pending:null,
    vehicles:garageKinds.map(kind=>({kind,id:'solo-'+kind,place:-1,body:null}))}
}

const finiteSite=(s:Site)=>s&&[s.x,s.y,s.z,s.yaw].every(Number.isFinite)&&
  Math.max(Math.abs(s.x),Math.abs(s.y),Math.abs(s.z))<300000

export function validGarage(g:GarageSave|undefined,e:State,place:number,quads:{position:number[],yaw:number}[]){
  if(!g||g.version!==1||!Array.isArray(g.vehicles)||g.vehicles.length!==garageKinds.length)return false
  if((g.atv!==null)!==(e.carrier.rider>=0))return false
  if(g.atv!==null){
    const q=quads[e.carrier.rider]
    if(!q||!validDrive(g.atv,'ATV')||q.yaw!==g.atv.yaw||
      q.position?.[0]!==g.atv.x||q.position[1]!==g.atv.y||q.position[2]!==g.atv.z)return false
  }
  if(g.rider!==null||g.pending!==null){
    if(e.carrier.rider>=0||e.ride||e.sea.pilot>=0||e.sky.piloting||e.sky.level||e.rescue)return false
    if(g.rider!==null&&(!isGarage(g.rider)||g.pending!==null))return false
    const p=g.pending
    if(p!==null){
      if(!p||!isGarage(p.kind)||p.place!==place||!finiteSite(p.site)||!Number.isFinite(p.elapsed)||p.elapsed<0)return false
      if(p.stage===undefined){
        // The first version of ground calls saved only a two-second rift.
        if(p.from!==undefined||p.elapsed>2)return false
      }else if(!Object.hasOwn(deliveryTime,p.stage)||!finiteSite(p.from)||p.elapsed>deliveryTime[p.stage]||
        e.sky.shipPlace!==place||e.sky.shipBay||e.summon||e.flight!=='hover'||e.sky.route||e.sky.dispatch)return false
    }
  }
  const seen=new Set<string>()
  for(const v of g.vehicles){
    if(!v||!isGarage(v.kind)||v.id!=='solo-'+v.kind||seen.has(v.id))return false
    seen.add(v.id)
    if(g.pending?.stage&&g.pending.kind===v.kind&&(g.pending.stage==='fetch')!==!!v.body)return false
    if(v.body===null){
      if(v.place!==-1||v.deck||g.rider===v.kind)return false
      continue
    }
    if(!validDrive(v.body,v.kind)||!Number.isInteger(v.place)||v.place<0||v.place>7||
      v.place!==place&&v.place!==0&&!e.sea.worlds[v.place])return false
    if(v.kind===g.rider&&(v.place!==place||v.deck))return false
    const a=v.deck
    if(a!==undefined){
      if(!finiteSite(a)||!['Alpha','Bravo'].includes(a.hull)||Math.abs(a.x)>55||Math.abs(a.z)>59||
        a.y<1||a.y>40||v.place!==(e.bravo===(a.hull==='Bravo')?e.sky.fortPlace:e.reserve?.place))return false
    }
  }
  return true
}
