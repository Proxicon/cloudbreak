import test from 'node:test'
import assert from 'node:assert/strict'
import {PlanetFluids} from '../src/planet-fluids.js'

test('submerged boundaries skip terrain reads and react to an edited sill on the next spread',()=>{
 let sill=3,reads=0
 const height=(x,z)=>{
  reads++
  return x===2&&z===2?-2:x===6&&z===2?sill:5
 }
 const shore=new PlanetFluids({height,raw:()=>5},2,61831)
 const c=shore.ensure(2,2)
 shore.connect()
 reads=0
 c.h=2.6
 shore.spread()
 assert.equal(reads,0)
 assert.equal(shore.water.size,1)
 c.h=3
 shore.spread()
 assert.equal(shore.water.size,1)
 sill=.6
 shore.spread()
 assert.equal(shore.water.size,2)
 assert.equal(shore.lookup(6,2).bed,sill)
})

test('deep shore faces keep both checkpoint directions on reconnect and at the poles',()=>{
 const terrain={height:()=>30,raw:()=>30}
 const create=()=>new PlanetFluids(terrain,6,64/Math.PI)
 const shore=create()
 for(const [x,z,dx,dz] of [[62,2,4,0],[2,2,0,4],[2,30,0,4],[2,-30,0,-4]]){
  shore.ensure(x,z).h=150
  shore.ensure(x+dx,z+dz)
 }
 shore.step(.1,.1,12)
 assert.equal(shore.edges.length,4)
 for(const {a,b,east,pole,speed} of shore.edges){
  assert.notEqual(speed,0)
  if(east)assert.deepEqual([a.e,b.west],[speed,speed])
  else if(!pole)assert.deepEqual([a.s,b.north],[speed,speed])
  else if(a.z>0)assert.deepEqual([a.s,b.s],[speed,-speed])
  else assert.deepEqual([b.north,a.north],[speed,-speed])
 }
 const copy=create()
 copy.restore(shore.save())
 assert.deepEqual(copy.save(),shore.save())
 for(const s of [shore,copy])s.step(.2,.3,12)
 assert.deepEqual(copy.save(),shore.save())
})

test('a spreading shore keeps interior faces and resamples moved walls, beds and open sea',()=>{
 let open=false,coast=-1
 const height=x=>x<0?coast:3
 function fixture(cached){
  const s=new PlanetFluids({height,raw:height},6,80000)
  for(let z=2;z<54;z+=4)for(let x=2;x<54;x+=4)s.ensure(x,z).h=x===26?2:.3
  s.wallKey=()=>open
  let calls=0
  s.wall=(a,b)=>{
   calls++
   return !open&&a.x===26&&b.x===30&&a.bed<=3
  }
  return {s,step(){
   if(!cached&&s.dirty)s.restore(s.save())
   calls=0
   s.step(.1,s.tick*.1,12)
   return calls
  }}
 }
 const a=fixture(true),b=fixture(false)
 function advance(change){
  for(const {s} of [a,b])change?.(s)
  const samples=a.step(),full=b.step()
  assert.deepEqual(a.s.save(),b.s.save())
  assert.equal(a.s.edges.length,b.s.edges.length)
  return {samples,full}
 }
 advance()
 coast=4
 const {samples,full}=advance(s=>s.ensure(54,2))
 assert.ok(samples<full/2)
 advance(s=>{s.lookup(26,22).bed=4;s.ensure(54,6)})
 open=true
 advance(s=>s.ensure(54,10))
 advance(s=>s.restore(s.save()))
})
