import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {rockfall} from '../src/rockfall.js'

const block={x:10,z:20,y:9.905,bottom:5,height:1.82,dx:2,dz:-3}
function fixture(planet=0,level=-Infinity,blocks=[block]){
  const scene=new Scene(),heard=[],ripples=[]
  const capture=(key,bus,gain,rate,{x,y,z})=>{
    assert.equal(bus,'environment')
    assert(gain>0&&gain<=1&&rate>0)
    heard.push({key,x,y,z})
  }
  const world={water:()=>level,caves:{level:()=>level},motion:{hit:(...a)=>ripples.push(a)}}
  const animation=rockfall(scene,world,{play:capture,bed:capture,warm(){}})
  animation.add({planet,tick:40,blocks})
  return {...animation,scene,heard,ripples,slides:scene.userData.activeSlides,keys:()=>heard.map(e=>e.key)}
}

test('The falling slab and sound travel together until the persistent rock appears',()=>{
  const {draw,slides,heard,keys,scene}=fixture()
  assert(slides.has('120,170'))
  draw(1.99)
  assert.deepEqual(keys(),[])
  draw(2)
  draw(2.5)
  assert.deepEqual(keys(),['slabcrack','slabslide','slabslide'])
  const {x,y,z}=heard.at(-1)
  assert.equal(x,11)
  assert.equal(z,18.5)
  assert(Math.abs(y-(block.y-4.905*.25))<1e-6)
  const matrix=scene.children.find(m=>m.count).instanceMatrix.array
  assert(Math.hypot(x-matrix[12],y-matrix[13],z-matrix[14])<1e-5)
  draw(3.01)
  assert.equal(slides.size,0)
  assert.deepEqual(heard.at(-1),{key:'slabland',x:12,y:5,z:17})
  draw(3.29)
  draw(3.41)
  draw(4)
  assert.deepEqual(keys().slice(3),['slabland','slabsettle'])
  assert(scene.children.every(m=>!m.count))
})

test('Contact distinguishes Frostfall, a water crossing and the older roof fragments',()=>{
  const ice=fixture(2)
  ice.draw(3.05)
  assert.deepEqual(ice.keys(),['slabice'])
  const wet=fixture(0,6)
  wet.draw(2.95)
  wet.draw(3.28)
  assert.deepEqual(wet.keys(),['slabwater'])
  assert.deepEqual(wet.ripples,[[12,6,17,2.8]])
  const roof=fixture(0,-Infinity,[{x:0,z:0,y:9.905,bottom:5,height:2}])
  roof.draw(2)
  roof.draw(3.05)
  assert.deepEqual(roof.keys(),['debris'])
  assert.equal(roof.slides.size,0)
})

test('Old events, travel and overflow never leave hidden blocks or replay impact cues',()=>{
  const old=fixture()
  old.draw(8)
  assert.equal(old.slides.size,0)
  assert.deepEqual(old.keys(),[])
  const batch=fixture(0,-Infinity,Array.from({length:155},(_,x)=>({...block,x})))
  assert.equal(batch.slides.size,144)
  batch.clear()
  batch.draw(2.1)
  assert.deepEqual(batch.keys(),[])
  assert.equal(batch.slides.size,0)
})
