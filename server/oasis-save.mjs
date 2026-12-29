import {specimens} from '../src/test-sites.js'
import {validTankers} from './tanker-save.mjs'
import {validGrove} from './grove-save.mjs'

const count=(n,limit=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=limit
const check=ok=>{if(!ok)throw Error('Invalid First Oasis checkpoint')}
export function oasisSchema(s){
  let used=!!s.tankers?.length
  check(validTankers(s))
  for(const p of Object.values(s.players)){
    if(p.roots!==undefined){
      check(p.roots&&typeof p.roots==='object'&&!Array.isArray(p.roots))
      for(const [species,n] of Object.entries(p.roots))check(specimens.tree.includes(species)&&count(n))
      used=true
    }
    if(p.packL!==undefined)check(count(p.packL,250))
    if(p.oasisGoals!==undefined){
      check(Array.isArray(p.oasisGoals)&&p.oasisGoals.length===5&&p.oasisGoals.every((n,i)=>count(n,[5,5000,1,5,5][i])))
      used=true
    }
    if(p.oasisLeader!==undefined)check(typeof p.oasisLeader==='string'&&!!s.players[p.oasisLeader]?.oasisGoals)
    if(p.oasisPin!=null)check(count(p.oasisPin,4))
    if(p.packL||p.oasisLeader)used=true
  }
  for(const v of Object.values(s.fleet))if(v.waterL){
    check(v.kind==='Kestrel'&&count(v.waterL,v.miner?15000:5000))
    used=true
  }
  for(const p of Object.values(s.planets)){
    if(p.grove!==undefined){check(validGrove(p));used=true}
    if(p.poolRev!==undefined){check(count(p.poolRev));used=true}
    if(p.caveEpoch!==undefined)check(count(p.caveEpoch))
    if(p.fillHistory!==undefined){
      check(Array.isArray(p.fillHistory)&&p.fillHistory.every(c=>Array.isArray(c)&&c.length===4&&c.every(Number.isFinite)))
      used=true
    }
  }
  return used?8:1
}
