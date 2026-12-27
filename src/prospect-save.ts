// Directly importable by Node storage validation, without loading a renderer.
type Point={x:number,y:number,z:number}
export type Cut=Point & {id:string,wear:number,cut?:number,removed?:boolean,when:number,angle:number}
export type Mark={i:number,k:number,wear:number[],opened?:boolean,due?:number,retry?:number,extra?:boolean,skip?:boolean}
export type ProspectState={seed:number,ore:Mark[],trees:Cut[]}
export const validTime=(n:number)=>Number.isFinite(n)&&n>=0&&n<1e12
const index=(n:number)=>Number.isInteger(n)&&Math.abs(n)<5000
const flag=(x:unknown)=>x===undefined||typeof x==='boolean'
export function validProspect(v:unknown):v is ProspectState{
  if(!v||typeof v!=='object')return false
  const s=v as ProspectState
  return Number.isSafeInteger(s.seed)&&Array.isArray(s.ore)&&s.ore.length<=100000&&
    Array.isArray(s.trees)&&s.trees.length<=100000&&s.ore.every(m=>m&&index(m.i)&&index(m.k)&&
      Array.isArray(m.wear)&&m.wear.length<=16&&m.wear.every(w=>Number.isInteger(w)&&w>=0&&w<=32)&&
      flag(m.extra)&&flag(m.opened)&&flag(m.skip)&&(m.due===undefined||validTime(m.due))&&
      (m.retry===undefined||Number.isSafeInteger(m.retry)&&m.retry>=0))&&
    s.trees.every(t=>t&&typeof t.id==='string'&&t.id.length<80&&/^\d:-?\d+:-?\d+,-?\d+:forest:[0-3]$/.test(t.id)&&
      [t.x,t.y,t.z,t.angle].every(n=>Number.isFinite(n)&&Math.abs(n)<500000)&&
      flag(t.removed)&&Number.isInteger(t.wear)&&t.wear>=0&&t.wear<=32&&
      validTime(t.when)&&(t.cut===undefined||validTime(t.cut)))&&
    new Set(s.trees.map(t=>t.id)).size===s.trees.length&&new Set(s.ore.map(m=>m.i+","+m.k)).size===s.ore.length
}
