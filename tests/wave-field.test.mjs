import test from 'node:test'
import assert from 'node:assert/strict'
import {bakeField,temporal,oceanField} from '../src/tide-field.js'
import {Swash,swash,limiter} from '../src/swash.js'
import {createOceanSpectrum} from '../vendor/wateryjs/src/offshore/spectrum.js'
const close=(v,w,tolerance=1e-8)=>assert.ok(Math.abs(v-w)<tolerance,v+' expected '+w)
test('travelling mode, packed slopes, height and light, signed wrap and interpolation',()=>{
 const field=bakeField(8,8,4,4,[[1,0,.1,0,1]])
 assert.deepEqual([...field.packed(1,700).slice(0,12)],[152,128,128,52,145,128,177,52,128,128,198,52])
 close(field.table[0],.1);close(field.table[66],.1)
 close(temporal(100,128,180,0)-128,3)
 close(field.height(-6,0,-3),field.height(2,0,1))
 assert.throws(()=>bakeField(7,8,4,4,[]))
 assert.throws(()=>bakeField(8,8,4,4,[[1,0,NaN,0,1]]))
})
test('mixed signs agree with a direct sum and the sea is continuous at the seam',()=>{
 const modes=[[1,-2,.12,.04,1],[-3,1,.04,-.09,-2]]
 const {table}=bakeField(8,8,9,3,modes)
 for(let k=0;k<table.length;k++)close(table[k],modes.reduce((s,[x,z,r,i,c])=>{
  const a=2*Math.PI*((x*(k%8)+z*(k>>3&7))/8-c*Math.floor(k/64)/9)
  return s+r*Math.cos(a)-i*Math.sin(a)
 },0),1e-6)
 const spectrum=createOceanSpectrum({n:32})
 const sea=oceanField(spectrum)
 const fallback=oceanField(spectrum,()=>{throw new RangeError('Allocation failed')})
 close(fallback.height(4,-9,0),fallback.height(4,-9,32))
 assert.ok(bakeField(8,8,4,4,[]).table.every(n=>n===0))
 close(sea.height(-44,-80,.05),sea.height(220,184,32.05))
 assert.ok(Math.abs(sea.height(0,0,0))>.001)
})
test('two-cell swash, foam transport and donor limit',()=>{
 const cells=[{h:.1,bed:0,foam:1},{h:.08,bed:0,foam:0}]
 const edge={a:cells[0],b:cells[1],speed:0,east:true}
 swash(cells,[edge],1/120,.07)
 close(edge.speed,.0233568,1e-7)
 close(edge.a.h,.099721943);close(edge.b.h,.080278057)
 close(edge.a.foam,.995340,2e-6);close(edge.b.foam,.002777,2e-6)
 close(limiter(.001,.02,1/120,.07),.42)
 for(let t=0;t<1200;t++)swash(cells,[edge],1/120,.07)
 close(edge.a.h+edge.b.h,.18,1e-11)
})

test('batched substeps preserve exact transport, boundary budget and polar signs after resizing',()=>{
 const solver=new Swash()
 for(const n of [2,20,7]){
  const cells=Array.from({length:n},(_,i)=>({h:5+i%3,bed:i%2,foam:i*.03,wet:0,sea:i===0}))
  const edges=cells.slice(1).map((b,i)=>({a:cells[i],b,east:i%3===0,pole:i%3===2,speed:.2}))
  const bulk=structuredClone({cells,edges})
  const blocked=(a,b)=>a.index===4||b.index===7
  const budget={input:0,output:0},expected={...budget}
  solver.step(bulk.cells,bulk.edges,.02,4,.92,blocked,5,budget)
  for(let i=0;i<5;i++)solver.step(cells,edges,.02,4,.92,blocked,1,expected)
  assert.deepEqual(bulk,{cells,edges})
  assert.deepEqual(budget,expected)
  assert(budget.input+budget.output>0)
  if(n>5)assert.equal(edges[4].speed,0)
 }
})
