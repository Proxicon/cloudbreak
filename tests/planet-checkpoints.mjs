// Disposable solo checkpoint, alternating between a frozen and a hot world.
import {q} from './fixture.mjs'
import assert from 'node:assert/strict'

q.reset(2841)
const t=q.trip
t.board()
t.travel(2)
const snow=q.fluids().ensure(2,2)
snow.pack=.01
q.fluids().precipitation=.16
q.fluids().thaw(snow,.005)
t.travel(4)
q.fluids().rock.add(2,2,4,12,false,.8,1,.59)
q.fluids().rock.injected=1.8*16
const save=structuredClone(q.snapshot())
assert.equal(save.version,8)
assert.equal(q.checkpointIssue(save),'')
const broken=structuredClone(save)
broken.expedition.sea.worlds[2].ground.fluids.water[0][3]=Infinity
assert.ok(q.checkpointIssue(broken))
const overlap=structuredClone(save)
overlap.expedition.visit.fluids.lava.push([2,2,8,12,0,0,0,0])
assert.ok(q.checkpointIssue(overlap))
q.restore(save)
assert.equal(q.fluids().rock.layers[0].heat,.59)
assert.ok(q.fluids().rock.solid(2,4.3,2))
t.travel(2)
const cell=q.fluids().lookup(2,2)
assert.equal(cell.pack,.005)
q.fluids().thaw(cell,.005)
assert.equal(cell.h*16000,160)
t.travel(4)
assert.ok(q.fluids().rock.mine(2,4,2,1))
q.restore(structuredClone(q.snapshot()))
assert.equal(q.fluids().rock.layers[0].rock,0)
assert.equal(q.fluids().rock.mined,16)
assert.equal(q.checkpointIssue(q.snapshot()),'')
console.log('Active and away fluid records survived travel, thaw, excavation and two restores')

// Ocean World's arrival shelf is high, level and completely landlocked.
t.travel(6)
q.jumpTo(6,30,42)
q.damage(6,42,19,24)
assert.ok(q.bedAt(6,42)<0)
assert.ok(q.tideWater(6,42)<q.bedAt(6,42))
q.ocean.render(.05,true,true,true)
let surface
q.scene.traverse(o=>{
 if(o.userData.sea&&o.visible&&o.geometry.attributes.position.count>40000)surface=o.geometry
})
assert.ok(surface)
const p=surface.attributes.position,indices=surface.index.array
// harbour.seaGrid stages at least 128 samples per draw, then switches
// positions, seabed and mask together. A single frame can still show the
// initial unit plane. Wait for this camera's grid without advancing time.
const centre=(p.count-1)/2
for(let n=0;n<Math.ceil(p.count/128)&&(p.getX(centre)!==6||p.getZ(centre)!==42);n++){
 q.ocean.render(0,true,true,true)
}
assert.equal(p.getX(centre),6)
assert.equal(p.getZ(centre),42)
assert.equal(surface.attributes.seabed.getX(centre),Math.fround(q.bedAt(6,42)))
let dry=0,wet=0
for(let i=0;i<indices.length;i+=3){
 const a=indices[i],b=indices[i+1],c=indices[i+2]
 const x=(p.getX(a)+p.getX(b)+p.getX(c))/3,z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3
 if(Math.hypot(x-6,z-42)<10){
  assert.equal(a,b)
  assert.equal(a,c)
  dry++
 }else if(a!==b)wet++
}
assert.ok(dry>4&&wet>100)
console.log('The ocean mesh leaves the entire dry centre open',dry,wet)

// The same columns can fill and drain without changing the number of
// tracked cells. A partially filled pit keeps its measured waterline.
const fluids=q.fluids(),empty=fluids.save(),filled=structuredClone(empty)
const volume=filled.water.find(row=>row[0]===6&&row[1]===42)
assert.ok(volume[2]<-4)
function centreFaces(){
 let count=0
 for(let i=0;i<indices.length;i+=3){
  const a=indices[i],b=indices[i+1],c=indices[i+2]
  if(a!==b&&(a===centre||b===centre||c===centre))count++
 }
 return count
}
assert.equal(centreFaces(),0)
for(const level of [-4,.6]){
 volume[3]=level-volume[2]
 fluids.restore(filled)
 q.ocean.render(0,true,true,true)
 assert.equal(centreFaces(),6)
 assert.ok(Math.abs(p.getY(centre)-level)<1e-5)
 assert.equal(fluids.lookup(6,42).h,volume[3])
}
fluids.restore(empty)
q.ocean.render(0,true,true,true)
assert.equal(centreFaces(),0)
console.log('A tracked sea column follows the finite waterline and uncovers the floor on drainage')
