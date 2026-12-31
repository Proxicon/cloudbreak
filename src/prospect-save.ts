// Directly importable by Node storage validation, without loading a renderer.
import {validSpecimens} from './test-sites.js'
type Point={x:number,y:number,z:number}
// A vehicle can flatten a regrowing tree. Keep its size at impact so peers
// can draw the same fall without reconstructing the previous cut.
export type Cut=Point & {id:string,wear:number,cut?:number,removed?:boolean,when:number,angle:number,crushed?:number}
// Positions refer to the original shard index, just like wear. Keeping the
// release time lets a late joiner sample the same descent without pose traffic.
export type Drop={n:number,start:number,from:number,rest:number}
export type Mark={i:number,k:number,wear:number[],drops?:Drop[],opened?:boolean,due?:number,retry?:number,extra?:boolean,skip?:boolean}
// A site has one ledger, even after several falls. The destination is
// relative to its original rock. A spent site keeps its tombstone.
export type Fracture={i:number,k:number,wear:number,rest?:{dx:number,y:number,dz:number}}
export const release=4,depleted=8,fractureLimit=100000
export type Specimen=Point & {kind:'tree'|'rock'|'formation',name:string}
// The original slot survives instance compaction, slope and water changes.
// Zero is a permanent removal, positive values count unfinished strokes.
export type StoneMark=[id:string,wear:number]
export type ProspectState={seed:number,ore:Mark[],trees:Cut[],fractures?:Fracture[],specimens?:Specimen[],stones?:StoneMark[]}
export const validTime=(n:number)=>Number.isFinite(n)&&n>=0&&n<1e12
const index=(n:number)=>Number.isInteger(n)&&Math.abs(n)<5000
const flag=(x:unknown)=>x===undefined||typeof x==='boolean'
export const stoneLimit=100000
function validStones(list:StoneMark[]){
  if(!Array.isArray(list)||list.length>stoneLimit)return false
  const seen=new Set<string>()
  for(const row of list){
    if(!Array.isArray(row)||row.length!==2)return false
    const [id,wear]=row
    if(typeof id!=='string'||id.length>24||seen.has(id)||!Number.isInteger(wear)||wear<0||wear>7)return false
    const m=/^([fhcr]):(-?\d{1,5}),(-?\d{1,5}):(\d{1,3})$/.exec(id)
    if(!m||id!==m[1]+':'+Number(m[2])+','+Number(m[3])+':'+Number(m[4])||
      +m[4]>=(m[1]==='f'?64:m[1]==='h'?35:m[1]==='c'?660:10))return false
    seen.add(id)
  }
  return true
}
function validDrops(d:Drop[]){
  return Array.isArray(d)&&d.length<=13&&d.every(v=>v&&Number.isInteger(v.n)&&v.n>=0&&v.n<13&&
    validTime(v.start)&&Number.isFinite(v.from)&&Number.isFinite(v.rest)&&v.from>=v.rest&&
    v.from<10000&&v.rest> -10000)&&new Set(d.map(v=>v.n)).size===d.length
}
function validFractures(marks:Fracture[]){
  if(!Array.isArray(marks)||marks.length>fractureLimit)return false
  const seen=new Set<string>()
  for(const m of marks){
    if(!m||!index(m.i)||!index(m.k)||!Number.isInteger(m.wear)||m.wear<0||m.wear>depleted)return false
    const id=m.i+','+m.k
    if(seen.has(id))return false
    seen.add(id)
    const r=m.rest
    if(r===undefined){
      if(m.wear===0||m.wear>=release)return false
    }else if(!r||![r.dx,r.y,r.dz].every(Number.isFinite)||Math.abs(r.y)>10000||Math.hypot(r.dx,r.dz)>16)return false
  }
  return true
}
export function validProspect(v:unknown):v is ProspectState{
  if(!v||typeof v!=='object')return false
  const s=v as ProspectState
  return Number.isSafeInteger(s.seed)&&(s.fractures===undefined||validFractures(s.fractures))&&
    (s.stones===undefined||validStones(s.stones))&&
    (s.specimens===undefined||validSpecimens(s.specimens))&&
    Array.isArray(s.ore)&&s.ore.length<=100000&&
    Array.isArray(s.trees)&&s.trees.length<=100000&&s.ore.every(m=>m&&index(m.i)&&index(m.k)&&
      Array.isArray(m.wear)&&m.wear.length<=16&&m.wear.every(w=>Number.isInteger(w)&&w>=0&&w<=32)&&
      (m.drops===undefined||validDrops(m.drops))&&
      flag(m.extra)&&flag(m.opened)&&flag(m.skip)&&(m.due===undefined||validTime(m.due))&&
      (m.retry===undefined||Number.isSafeInteger(m.retry)&&m.retry>=0))&&
    s.trees.every(t=>t&&typeof t.id==='string'&&t.id.length<80&&/^\d:-?\d+:-?\d+,-?\d+:forest:[0-3]$/.test(t.id)&&
      [t.x,t.y,t.z,t.angle].every(n=>Number.isFinite(n)&&Math.abs(n)<500000)&&
      flag(t.removed)&&Number.isInteger(t.wear)&&t.wear>=0&&t.wear<=32&&
      validTime(t.when)&&(t.cut===undefined||validTime(t.cut))&&
      (t.crushed===undefined||Number.isFinite(t.crushed)&&t.crushed>0&&t.crushed<=1&&
        t.cut===t.when&&!t.removed&&t.wear===0))&&
    new Set(s.trees.map(t=>t.id)).size===s.trees.length&&new Set(s.ore.map(m=>m.i+","+m.k)).size===s.ore.length
}
