import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,MeshStandardMaterial,Scene} from 'three'
import './fixture.mjs'
const {waterSurface}=await import('../src/water-surface.ts')
const {cell}=await import('../src/flow.ts')
const {WaterHeight}=await import('../src/water-motion.ts')

test('a waterline can reverse before arrival and settles even after a long interruption',()=>{
  const y=new WaterHeight(2)
  y.set(6,0)
  const half=y.advance(.08)
  assert.ok(half>2&&half<6)
  y.set(1,.08)
  assert.equal(y.advance(.08),half)
  const down=y.advance(.14)
  assert.ok(down>1&&down<half)
  y.set(1,.15)
  assert.equal(y.advance(.5),1)
  assert.equal(y.moving,false)
  y.set(3,86400)
  assert.equal(y.advance(86400.4),3)
})

test('distant millimetre changes settle on receipt without keeping four GPU grids active',()=>{
  const scene=new Scene(),group=new Group(),material=new MeshStandardMaterial()
  scene.userData.riverCompute=true
  scene.add(group)
  const s=waterSurface(group,material),k=cell(256,0)
  s.init({vertex:()=>0},true)
  function sample(depth,t){
    s.receive([k,depth])
    s.draw(0,0,t)
    assert.equal(s.level(k),depth)
  }
  sample(1,1)
  sample(1.008,1.1)
  assert.equal(s.surfaceHeight(k),1.008)
  assert.equal(group.children.length,4)
  const stamps=()=>group.children.map(m=>m.geometry.attributes.position.version)
  const idle=stamps()
  s.draw(0,0,1.12)
  assert.deepEqual(stamps(),idle)
  sample(1.6,1.14)
  const rise=s.surfaceHeight(k)
  assert.ok(rise>1.008&&rise<1.6)
  s.draw(0,0,1.16)
  assert.ok(s.surfaceHeight(k)>rise)
  assert.ok(stamps().every((v,i)=>v===idle[i]+2))
  s.dispose()
  material.dispose()
})

for(const compute of [true,false])test('four river patches move together while pressure stays current, compute '+compute,()=>{
  const scene=new Scene(),group=new Group(),material=new MeshStandardMaterial()
  scene.userData.riverCompute=compute
  scene.add(group)
  const s=waterSurface(group,material),k=cell(0,0)
  let floor=0
  const land={vertex:(x,z)=>x||z?0:floor}
  function display(){
    const h=[]
    for(const {geometry:g} of group.children){
      const p=g.attributes.position
      for(let i=0;i<g.userData.liveVertices;i++){
        if(p.getX(i)||p.getZ(i))continue
        h.push(p.getY(i))
        if(g.userData.riverGrid)assert.equal(p.getY(i),g.userData.riverGrid[i])
      }
    }
    assert.equal(h.length,4)
    assert.ok(h.every(y=>y===h[0]),'gap at patch corner')
    assert.equal(h[0],Math.fround(s.surfaceHeight(k)))
    return h[0]
  }
  s.init(land,true)
  s.receive([k,1,k+1,1])
  s.draw(0,0,1)
  assert.equal(display(),1)
  s.receive([k,1.6])
  assert.equal(s.level(k),1.6,'physics may never use the delayed sample')
  let last=1
  for(let i=1;i<=6;i++){
    if(i===3)s.receive([k+1,1.25])
    s.draw(0,0,1+i/60)
    const h=display()
    assert.ok(h>last&&h<1.6)
    last=h
  }
  // Refine the shared plunge and update its half-flight samples in place.
  s.receive([k,12])
  s.draw(0,0,1.16)
  const crest=display()
  assert.ok(crest>last&&crest<12)
  const patch=group.children.find(m=>m.geometry.userData.liveVertices>6)
  assert.ok(patch)
  const g=patch.geometry,vertices=g.attributes.position
  const before=vertices.array.slice()
  s.draw(0,0,1.19)
  assert.ok(display()>crest)
  assert.ok(before.some((v,i)=>i%3===1&&vertices.getX((i-1)/3)%4&&vertices.array[i]!==v))
  s.draw(0,0,2)
  assert.equal(display(),12)
  floor=-9
  s.edit(0,0,1)
  s.receive([k,1])
  s.draw(0,0,2.02)
  assert.equal(display(),-8,'new beds do not inherit a hanging sheet')
  s.receive([k,0,k+1,0])
  s.draw(0,0,2.04)
  assert.equal(display(),-1000)
  for(const {geometry} of group.children)assert.equal(geometry.drawRange.count,0)
  s.init(land,true)
  s.receive([k,4])
  s.draw(0,0,2.1)
  assert.equal(display(),-5,'reconnect starts with the actual checkpoint')
  s.dispose()
  material.dispose()
})
