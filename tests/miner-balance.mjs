// Material budget only. This counts pieces in the seeded fields. A pilot
// still has to locate them, aim, fly between them and get back to Meridian.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {distance,fields,newBelt} from '../src/asteroids.js'
import {deposits,fracture,scanFields} from '../src/space-mining.js'
import {addStock} from '../src/industry.ts'
import {minerCost,deliver,funded} from '../src/shipyard.ts'

const worlds=['Home','Ember','Frostfall','Lumina','Inferno','Verdara','Ocean World']
const ore=Object.keys(minerCost).map(k=>k+'Ore')
const blanks=()=>Object.fromEntries(ore.map(k=>[k,0]))
const quota=Object.fromEntries(ore.map(k=>[k,minerCost[k.slice(0,-3)]*2]))
function inventory(planet){
  const belt=newBelt()
  return new Map(fields(planet).map(f=>{
    const rocks=[]
    for(const b of f.rocks){
      if(b.size==='giant'||!ore.includes(b.item))continue
      // Expose the face using only ordinary Kestrel fire. Avoid counting
      // the same seam twice as both a vein and a drifting piece.
      let shots=0
      const impact={x:b.x,y:b.y,z:b.z+b.r*.86}
      while(!belt.sites[b.id]?.face&&shots++<8)fracture(belt,b,impact,false,[])
      assert.ok(belt.sites[b.id]?.face)
      const pieces=deposits(b,belt.sites[b.id],belt.time)
      const seam=pieces.find(v=>v.kind==='vein')
      assert.equal(seam?.item,b.item)
      const fragments=pieces.filter(v=>v.kind==='fragment').map(v=>v.amount).sort((a,b)=>b-a)
      assert.equal(fragments.length,4)
      rocks.push({id:b.id,item:b.item,shots,vein:seam.amount,fragments,range:distance(f,b)})
    }
    return [f.id,rocks.sort((a,b)=>a.range-b.range)]
  }))
}
// Each ship has a separate hold. Two odd pieces on different ships cannot
// be credited as one ingot. Predict the result with actual delivery code.
function budget(planet,first,stock,pilots,missed){
  const ships=Array.from({length:pilots},()=>({hold:{},rocks:[]}))
  const available=blanks(),gathered=blanks(),visited=new Map()
  let count=0,shots=0
  for(const f of scanFields(planet,first)){
    for(const b of stock.get(f.id)){
      const k=b.item
      if(ships.reduce((n,s)=>n+2*Math.floor((s.hold[k]??0)/2),0)>=quota[k])continue
      const vessel=ships[count%pilots]
      const gross=b.vein+b.fragments.reduce((a,n)=>a+n,0)
      // Lose the largest fragment, then additionally the smallest.
      const kept=gross-(missed?b.fragments[0]:0)-(missed===2?b.fragments.at(-1):0)
      available[k]+=gross;gathered[k]+=kept
      assert.ok(addStock(vessel.hold,k,kept))
      vessel.rocks.push(b.id)
      visited.set(f.id,(visited.get(f.id)??0)+1)
      shots+=b.shots
      count++
    }
    if(ore.every(k=>ships.reduce((n,s)=>n+2*Math.floor((s.hold[k]??0)/2),0)>=quota[k]))break
  }
  const paid={},raw=ships.map(v=>({...v.hold}))
  const returns=ships.map(v=>deliver(paid,{},v.hold))
  assert.ok(funded(paid),'Missing ore in '+first.id)
  assert.deepEqual(paid,minerCost)
  assert.ok(returns.every(n=>n>0))
  assert.equal(ships.reduce((n,s)=>n+deliver(paid,{},s.hold),0),0)
  for(const k of ore)assert.equal(gathered[k]-ships.reduce((n,s)=>n+(s.hold[k]??0),0),quota[k])
  for(const [id,n] of visited)assert.ok(n<fields(planet).find(v=>v.id===id).rocks.length,'Required full clear')
  if(planet===0||missed===0)assert.equal(visited.size,1,'One cluster should suffice at '+first.id)
  assert.ok(visited.size<=2,'Third field required at '+first.id)
  assert.ok(count<=19,'Excessive rock count at '+first.id)
  assert.equal(new Set(ships.flatMap(s=>s.rocks)).size,count)
  return {start:first.id,pilots,missed,rocks:count,shots,fields:Object.fromEntries(visited),available,gathered,
    ratio:ore.map(k=>gathered[k]/quota[k]),returns,raw,ships}
}
for(const [planet,name] of worlds.entries())test(name+' · every starting cluster can fund a miner from ordinary rocks',()=>{
  const list=fields(planet),stock=inventory(planet),runs=[]
  for(const pilots of [1,2])for(const missed of [0,1,2]){
    const cases=list.map(f=>budget(planet,f,stock,pilots,missed))
    runs.push(...cases)
    const counts=cases.map(v=>v.rocks),first=cases[0]
    console.log(name,pilots+'P',missed+' of 4 fragments missed per rock',Math.min(...counts)+'–'+Math.max(...counts)+' rocks',
      cases.filter(v=>Object.keys(v.fields).length===1).length+'/'+cases.length+' in one field',
      'starter field',first.rocks+' rocks',ore.map(k=>first.gathered[k]+'/'+quota[k]).join(' '),
      'ingots delivered per return',first.returns.join('+'))
  }
  if(process.env.WWQA){
    mkdirSync(process.env.WWQA,{recursive:true})
    writeFileSync(join(process.env.WWQA,'funding-'+planet+'.json'),JSON.stringify({name,ore,quota,runs},null,2))
  }
})
