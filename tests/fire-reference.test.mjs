import {test} from 'node:test'
import assert from 'node:assert/strict'
import {heatGrid,spread,centre,pitch} from '../src/ground-fire.ts'

function near(x,y){
 assert(Math.abs(x-y)<1e-6,x+' differs from '+y)
}
for(const wind of [0,6])test('Blueprint Bin 3 × 1 contact case with wind '+wind,()=>{
 const g=heatGrid(3,1,1)
 g.fuel[2]=0;g.heat.set([1,0,.5])
 const stats=g.step(wind,0)
 near(g.heat[0],1)
 near(g.heat[1],wind?.03185:.0175)
 near(g.heat[2],.497506)
 near(stats.consumed,.0044567)
 near(g.fuel[0],.815543);near(g.char[0],.0044567);near(g.smoke[0],.0046796)
 near(g.char[1]+g.char[2],0)
 assert.equal(stats.burning,1);assert.equal(stats.active,2)
})

const origin={grass:.14,seed:458,windX:0,windZ:0,rain:0}
const flat=()=>0
test('age reconstruction is independent of camera cadence and limited to the ignition zone',()=>{
 const fast=spread(origin,flat),late=spread(origin,flat)
 for(let t=1;t<=240;t++)fast.advance(t/120)
 late.advance(84)
 for(const field of ['heat','char','smoke','fuel','moisture'])assert.deepEqual(fast.grid[field],late.grid[field])
 const radius=Math.max(...late.cells.filter(i=>late.grid.char[i]>.02).map(i=>pitch*Math.hypot(i%9-4,Math.floor(i/9)-4)))
 assert.ok(radius>1&&radius<=2)
})
test('a dry short lawn has the fastest front, bare ground has no spread',()=>{
 const [short,tall,bare]=[.15,1.8,0].map(grass=>{
  const p=spread({...origin,grass},flat)
  p.advance(.55)
  return p.grid.char.filter(q=>q>0).length
 })
 assert.ok(short>tall&&tall>bare)
 assert.equal(bare,1)
})
test('wet or cleared strips interrupt contact and embers never jump the gap',()=>{
 const p=spread({...origin,windX:6},x=>x===pitch?NaN:0)
 p.advance(.1);p.block(centre-1);p.advance(2)
 for(let i=0;i<81;i++)if(i%9>4||i===centre-1)assert.equal(p.grid.char[i],0)
})
test('fuel, moisture and smoke remain bounded in rain and advect along the wind',()=>{
 const g=heatGrid(3,1,1)
 g.smoke[1]=1;g.heat[0]=1
 g.step(6,0,1)
 assert.ok(g.smoke[2]>0&&g.moisture[1]>0)
 for(let i=0;i<400;i++)g.step(6,0,1)
 for(const field of [g.heat,g.char,g.fuel,g.moisture,g.smoke])assert.ok(field.every(v=>v>=0&&v<=1))
})
