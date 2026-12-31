// Shared by the local workshop and the authoritative family server.
// A hold is a distinct bag. It follows its hull through crew changes.
import type {Stock} from './industry'

export type Gear={range?:boolean,speed?:boolean,scan?:boolean}
export function miningModifiers(gear?:Gear){
  return {reach:gear?.range?1.5:1,speed:gear?.speed?1.5:1,scan:gear?.scan?1.5:1}
}
export const equipment:Record<keyof Gear,{name:string,description:string,cost:Stock}>={
  range:{name:'Beam reach',description:'50% longer range',cost:{vanadium:1,copper:2}},
  speed:{name:'Extraction speed',description:'50% faster cutting',cost:{iridium:1,iron:2}},
  scan:{name:'Survey lens',description:'50% farther scans',cost:{iridium:1,vanadium:1}}
}
export const minerCost:Stock={iron:28,copper:17,titanium:8}
export type Order={owner:string,name:string,paid:Stock}
export type Hull={id:string,name:string,gear:Gear,hold:Stock,own:boolean,unload:boolean,stowed:boolean,free:boolean}
export type YardView={
  present:boolean, orders:Order[], ships:Hull[], source?:string, seated?:string,
  hand:Gear, board:boolean,solo?:boolean,calls?:{id:string,name:string}[]
}
export const yardCommands=new Set(['deliver','construct','fit','stow','boardHull','takeCargo'])
export const yardSound=(op:string)=>op==='deliver'?'stardock':op==='construct'?'starforge':op==='fit'?'craft':'transfer'
export function takeCargo(pack:Stock,hold:Stock,max:number){
  const pairs=Object.entries(hold)
  if(!pairs.length||pairs.some(([k,n])=>(pack[k]??0)+n>max))return false
  for(const [k,n] of pairs){
    pack[k]=(pack[k]??0)+n
    delete hold[k]
  }
  return true
}
export type SoloYard={
  version:1,paid:Stock,hand:Gear,active:number,
  // Index 0 is always the original Kestrel. The active ship uses the
  // expedition's flight pose. Each reserve berth is local to Meridian.
  ships:{hold:Stock,gear:Gear,relics?:number[]}[]
}
export function newYard():SoloYard{
  return {version:1,active:0,hand:{},paid:{},ships:[{hold:{},gear:{}}]}
}
export const validGear=(g:Gear)=>!!g&&typeof g==='object'&&!Array.isArray(g)&&
  Object.entries(g).every(([k,v])=>Object.hasOwn(equipment,k)&&typeof v==='boolean')
export const validOrder=(paid:Stock)=>!!paid&&typeof paid==='object'&&!Array.isArray(paid)&&
  Object.entries(paid).every(([k,n])=>Object.hasOwn(minerCost,k)&&Number.isSafeInteger(n)&&n>0&&n<=minerCost[k])
export function validYard(y:SoloYard,valid:(s:Stock)=>boolean){
  return y?.version===1&&Array.isArray(y.ships)&&y.ships.length>0&&y.ships.length<=64&&
    Number.isInteger(y.active)&&y.active>=0&&y.active<y.ships.length&&validGear(y.hand)&&
    validOrder(y.paid)&&y.ships.every((h,i)=>h&&valid(h.hold)&&validGear(h.gear)&&
      (h.relics===undefined||i!==y.active&&Array.isArray(h.relics)&&h.relics.length<=3&&
        h.relics.every(k=>Number.isInteger(k)&&k>=0&&k<18)))
}
export const funded=(paid:Stock)=>Object.entries(minerCost).every(([k,n])=>paid[k]===n)
export function deliveryPlan(paid:Stock,pack:Stock,hold?:Stock){
  return Object.entries(minerCost).map(([metal,required])=>{
    const ore=metal+'Ore',delivered=paid[metal]??0
    const count=(id:string)=>(pack[id]??0)+(hold===pack?0:hold?.[id]??0)
    const bars=count(metal),raw=count(ore),ilmenite=metal==='titanium'?count('ilmenite'):0
    const refine=Math.floor(raw/2)+ilmenite
    const short=Math.max(0,required-delivered-bars-refine)
    return {metal,required,ore,delivered,bars,raw,ilmenite,refine,short,
      ready:required-delivered-short}
  })
}
// Spend ingots first, ordinary ore in pairs, then one ilmenite per
// outstanding titanium ingot. Never spend loose ore or surplus.
export function deliver(paid:Stock,pack:Stock,hold?:Stock){
  const rows=deliveryPlan(paid,pack,hold)
  const take=(key:string,n:number)=>{
    if(!n)return
    const inHold=hold?.[key]??0
    if(hold&&inHold){
      if(inHold>n)hold[key]-=n
      else delete hold[key]
      n-=Math.min(inHold,n)
    }
    if(n){
      if(pack[key]===n)delete pack[key]
      else pack[key]-=n
    }
  }
  let credited=0
  for(const {metal,ore,delivered,ready,bars,raw} of rows){
    if(!ready)continue
    const stocked=Math.min(bars,ready),pairs=Math.min(Math.floor(raw/2),ready-stocked)
    take(metal,stocked)
    take(ore,2*pairs)
    if(metal==='titanium')take('ilmenite',ready-stocked-pairs)
    paid[metal]=delivered+ready
    credited+=ready
  }
  return credited
}
export function fit(gear:Gear,key:string,pack:Stock){
  if(typeof key!=='string'||!Object.hasOwn(equipment,key))return false
  const k=key as keyof Gear,cost=equipment[k].cost
  if(gear[k]||Object.entries(cost).some(([id,n])=>(pack[id]??0)<n))return false
  for(const [id,n] of Object.entries(cost)){
    pack[id]-=n
    if(!pack[id])delete pack[id]
  }
  gear[k]=true
  return true
}
