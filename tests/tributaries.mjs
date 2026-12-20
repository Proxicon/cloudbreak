// Run after fixture.mjs regenerates the local test modules.
import assert from 'node:assert/strict'
import {TerrainData,riverX,lakeWidth} from './qa-terrain-data.mjs'
import {springs,streamZ,mountainFlow,validStreams} from './qa-headwaters.mjs'
import {newSea,route} from './qa-tides.mjs'
const land=new TerrainData(2841,new Float32Array(289*265))
const bed=(x,z)=>land.height(x,z),bank=z=>riverX(z)+lakeWidth(z)
const streams=mountainFlow(bed,bank)
const dam=newSea().hydro
dam.stored=0
for(const s of springs)console.log('bed along reach',s.z,Array.from({length:11},(_,i)=>Math.round(bed(s.x-i*80,streamZ(s.x-i*80,s)))))
for(let i=0;i<10;i++){
 const t=performance.now()
 route(dam,40,streams.step)
 const state=streams.save(),stats=streams.stats()
 const volume=state.cells.reduce((a,b,i)=>i%2?a+b:a,0)
 console.log(dam.ticks,Math.round(performance.now()-t)+'ms',Math.round(dam.stored),stats.wet,stats.last.toFixed(4),stats.escaped.toFixed(2))
 assert(Math.abs(volume+state.delivered+state.escaped-state.supplied)<1e-6)
 assert(validStreams(state))
 if(i===5){
   const copy=mountainFlow(bed,bank,structuredClone(state))
   for(let k=0;k<10;k++)assert.equal(streams.step(),copy.step())
 }
}
assert(dam.stored>0)
const intact=streams.save()
const original=structuredClone(land.edits)
const cut=(sim,s)=>{
 const x=s.x-240,z=streamZ(x,s)
 land.deform(x,z,96,190);sim.edit(x,z,96)
}
for(const subset of [[0],[1],[2],[0,1,2]]){
 land.edits=structuredClone(original)
 const sim=mountainFlow(bed,bank,intact)
 subset.forEach(i=>cut(sim,springs[i]))
 const start=sim.stats().delivered
 for(let j=0;j<6;j++){
  route(dam,40,sim.step)
  console.log('diversion',subset,j,sim.stats().last)
 }
 assert(sim.stats().delivered>start)
 const save=sim.save(),copy=mountainFlow(bed,bank,save)
 for(let j=0;j<80;j++)assert.equal(copy.step(),sim.step())
 const flow=sim.stats().last
 if(subset.length===1)assert(flow>1.9&&flow<3.1)
 else{
  assert.equal(flow,0);const level=dam.stored=4e6;route(dam,10,sim.step);assert.equal(dam.stored,level)
  const s=springs[1],x=s.x-240,z=streamZ(x,s)
  const prior=land.edits
  land.edits=Object.fromEntries(Object.entries(prior).filter(([key])=>Math.abs(+key.split(',')[1]*128+64-z)>180))
  sim.edit(x,z,108)
  route(dam,350,sim.step)
  console.log('reconnected',sim.stats().last);assert(sim.stats().last>1&&sim.stats().last<1.6)
 }
}
