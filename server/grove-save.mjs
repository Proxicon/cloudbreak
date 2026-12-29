import {specimens} from '../src/test-sites.js'

const check=(ok,message)=>{if(!ok)throw Error(message)}
export const hour=3600, grace=46*hour, death=48*hour
export const need=500, maxTrees=2048, maxSoil=4096
const bounded=(n,max)=>Number.isFinite(n)&&n>=0&&n<=max
const name=v=>typeof v==='string'&&v.length>0&&v.length<=128
export const validPoint=q=>q&&Math.abs(q.x)<=320000&&Math.abs(q.z)<=320000&&Number.isFinite(q.x)&&Number.isFinite(q.z)
export function validGrove(planet){
  const g=planet.grove
  if(g===undefined)return true
  const ids=new Set()
  check(g?.version===1&&(g.paidFraction===undefined||bounded(g.paidFraction,1))&&Array.isArray(g.trees)&&g.trees.length<=maxTrees&&
    Array.isArray(g.soil)&&g.soil.length<=maxSoil,'Invalid grove')
  for(const t of g.trees){
    check(validPoint(t)&&Number.isFinite(t.y)&&Math.abs(t.y)<=10000&&Number.isFinite(t.yaw)&&
      name(t.id)&&!ids.has(t.id)&&/^grove-\d+$/.test(t.id)&&Number.isSafeInteger(t.seed)&&t.seed>=0&&
      typeof t.species==='string'&&specimens.tree.includes(t.species)&&name(t.planterId)&&name(t.activityId)&&
      bounded(t.age,1e12)&&bounded(t.dry,death)&&bounded(t.litres,need)&&bounded(t.owed,need)&&
      bounded(t.stress,1)&&Number.isInteger(t.wear)&&bounded(t.wear,6)&&
      [t.irrigated,t.dead,t.stump,t.credited].every(b=>typeof b==='boolean'),'Invalid planted tree')
    ids.add(t.id)
  }
  for(const q of g.soil)check(validPoint(q)&&bounded(q.wet,1)&&bounded(q.wear,1)&&
    typeof q.bank==='boolean','Invalid tended soil')
  return true
}
