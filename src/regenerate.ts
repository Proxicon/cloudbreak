import type {Playground} from './saves'
import {checkpointIssue} from './saves'
import {addStock} from './industry'
import {CX,CZ,FLOOR} from './orbital'
import {TerrainData} from './terrain-data'
import type {createWorld} from './world'
type Ground=ReturnType<ReturnType<typeof createWorld>['snapshot']>
type Vehicle={position:number[];yaw:number;attached:boolean;deck?:boolean}

// Plan the complete move on an isolated checkpoint before committing anything.
export function evacuate(input:Playground,id:number,heights:Float32Array){
  const candidate=structuredClone(input),s=candidate.expedition
  if(!Number.isInteger(id)||id<1||id>6)throw Error('Home is protected')
  if(!s||!s.sea.worlds[id]||s.visit&&-s.visit.seed%10===id)throw Error('Select a visited, unoccupied world')
  const a=s.sky,r=s.reserve,sea=s.sea
  if(a.reserveETA||a.route||a.follow||a.portal||a.ignition||s.summon||s.rescue||a.dispatch)throw Error('Finish travel and recovery first')
  if(s.charges.some(v=>v.place===id))throw Error('Wait for all impacts before regenerating')
  if(a.meridian===id)throw Error('Summon Meridian away with M first')
  const [cx,cz]=a.anchor??[CX,CZ]
  const home=candidate.world as Ground,land=new TerrainData(home.seed,heights,home.geology)
  land.edits=home.edits
  const occupied:number[][]=[]
  const garage=candidate.garage
  if(garage?.pending)throw Error('Finish the ground fleet call before regenerating')
  for(const v of garage?.vehicles??[])if(v.place===0&&v.body)occupied.push([v.body.x,v.body.y,v.body.z])
  const vehicles=candidate.vehicles as Vehicle[]
  for(const [i,v] of vehicles.entries())if(!v.attached&&sea.atvs[i]===0)occupied.push(v.position)
  for(const v of [...sea.craft,...(r?.machines??[])])if(!v.place)occupied.push([v.x,v.y,v.z])
  if(r)for(const v of r.atvs)if(!v.attached&&!v.place)occupied.push(v.position)
  const hull=candidate.fortress as {position:number[];yaw:number}
  for(const pos of [hull.position,r?.hull.position,s.ship])if(pos)occupied.push(pos)
  function reserve(sea=false){
    for(let n=0;n<300;n++){
      const x=(n%20)*26-250,z=Math.floor(n/20)*28+(sea?4460:227),y=land.height(x,z)
      if(sea?y> -9:y<1||Math.abs(x+160)<17)continue
      if(occupied.some(([u,,v])=>Math.hypot(u-x,v-z)<32))continue
      if(home.modules?.some(m=>Math.hypot(m.x-x,m.z-z)<23))continue
      if(home.caves?.some(([u,,v])=>Math.hypot(u*4-x,v*4-z)<12))continue
      if(!sea&&[[-4,-4],[4,-4],[-4,4],[4,4]].some(([u,v])=>Math.abs(land.height(x+u,z+v)-y)>1))continue
      const pos=[x,sea?.6:y,z];occupied.push(pos);return pos
    }
    throw Error('No safe Home parking • original world retained')
  }
  const berth=(bravo:boolean)=>{
    const x=cx+(bravo?300:0),z=cz+174
    const blocks=([u,y,v]:number[])=>Math.abs(y-FLOOR)<64&&Math.hypot(u-x,v-z)<74
    if(a.meridian===(s.visit?-s.visit.seed%10:0)&&blocks(candidate.player as number[])
      ||(a.shipPlace===a.meridian&&blocks(s.ship))
      ||garage?.vehicles.some(v=>v.place===a.meridian&&v.body&&blocks([v.body.x,v.body.y,v.body.z]))
      ||vehicles.some((v,i)=>!v.attached&&sea.atvs[i]===a.meridian&&!(s.carrier.stowed&&s.carrier.slot===i)&&blocks(v.position))
      ||r?.atvs.some((v,i)=>!v.attached&&v.place===a.meridian&&r.stowed!==i+3&&blocks(v.position))
      ||[...sea.craft,...(r?.machines??[])].some(v=>v.place===a.meridian&&blocks([v.x,v.y,v.z]))
      ||a.fortPlace===a.meridian&&blocks(hull.position)||r?.place===a.meridian&&blocks(r.hull.position))
      throw Error('Meridian berth obstructed • original world retained')
    return [x,FLOOR,z]
  }
  const dockShip=(position:number[],slot:number)=>{
    s.ship=[position[0]+(slot?3:27)*.84,position[1]+16,position[2]+(slot?38:34)]
    s.yaw=slot?-Math.PI/2:0
    a.shipPlace=a.meridian
  }
  if(a.shipPlace===id&&s.dock<0&&!(r&&r.dock>=0&&r.place===id)){
    const x=cx-300,z=cz+308
    if(s.ride==='ship'||s.flight!=='park'||a.shipBay)throw Error('Park the ship before evacuation')
    const blocked=(p:number[])=>Math.hypot(p[0]-x,p[1]-FLOOR,p[2]-z)<32
    if(a.meridian===(s.visit?-s.visit.seed%10:0)&&blocked(candidate.player as number[])||
       garage?.vehicles.some(v=>v.place===a.meridian&&v.body&&blocked([v.body.x,v.body.y,v.body.z]))||
       vehicles.some((v,i)=>!v.attached&&sea.atvs[i]===a.meridian&&blocked(v.position))||
       r?.atvs.some(v=>!v.attached&&v.place===a.meridian&&blocked(v.position))||
       [...sea.craft,...(r?.machines??[])].some(v=>v.place===a.meridian&&blocked([v.x,v.y,v.z]))||
       a.fortPlace===a.meridian&&blocked(hull.position)||r?.place===a.meridian&&blocked(r.hull.position))
      throw Error('Ship bay occupied • clear the pad first')
    a.shipPlace=a.meridian;a.shipBay=true;sea.afloat=false
    s.ship=[x,FLOOR,z];s.yaw=0;s.velocity=0
  }
  if(a.fortPlace===id){
    hull.position=berth(s.bravo);hull.yaw=0
    a.fortPlace=a.meridian;a.fortBay=true;a.flying=a.floating=false
    if(s.dock>=0)dockShip(hull.position,s.dock)
  }
  if(r&&r.place===id){
    r.hull.position=berth(!s.bravo);r.hull.yaw=0;r.place=a.meridian;r.bay=true;r.wet=false
    if(r.dock>=0)dockShip(r.hull.position,r.dock)
  }
  for(const [i,v] of vehicles.entries())if(sea.atvs[i]===id){
    if(s.carrier.stowed&&s.carrier.slot===i){sea.atvs[i]=0;continue}
    if(v.deck){sea.atvs[i]=a.fortPlace;continue}
    v.position=reserve();v.attached=false;sea.atvs[i]=0
  }
  if(r)for(const [i,v] of r.atvs.entries())if(v.place===id){
    if(r.stowed===i+3){v.place=0;continue}
    v.place=v.attached?r.place:0
    if(!v.attached)v.position=reserve()
  }
  for(const [i,v] of [...sea.craft,...(r?.machines??[])].entries())if(v.place===id){
    const [x,y,z]=reserve(i===0||i===1||i===4)
    Object.assign(v,{x,y,z,place:0})
  }
  sea.burns=sea.burns.filter(v=>v.place!==id)
  for(const v of garage?.vehicles??[])if(v.place===id&&v.body){
    if(v.deck){
      v.place=a.meridian
      const dest=v.deck.hull===(s.bravo?'Bravo':'Alpha')?hull:r!.hull
      v.body.x=dest.position[0]+v.deck.x
      v.body.y=dest.position[1]+v.deck.y
      v.body.z=dest.position[2]+v.deck.z
      v.body.yaw=v.deck.yaw
    }else{
      // Returning to storage preserves ownership even if Home is crowded.
      v.place=-1
      v.body=null
    }
  }
  if(candidate.industry)for(const [key,bag] of Object.entries(candidate.industry.stores)){
    if(!key.startsWith('crate-'+id+'-'))continue
    if(Object.keys(bag).length)throw Error('Empty the storage crates on this planet first')
    delete candidate.industry.stores[key]
  }
  if(candidate.industry?.lights){
    const kit=candidate.industry
    const remaining=kit.lights!.filter(l=>l.planet!==id)
    const returned=kit.lights!.length-remaining.length
    if(returned&&!addStock(kit.stock,'helios',returned))throw Error('Make room for the retrieved lights first')
    kit.lights=remaining
  }
  delete sea.worlds[id]
  candidate.savedAt=Date.now()
  const issue=checkpointIssue(candidate)
  if(issue)throw Error('Evacuation paused • '+issue)
  return candidate
}
