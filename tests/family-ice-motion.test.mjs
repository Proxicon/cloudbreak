import './fixture.mjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as T from 'three'
const {TerrainData}=await import('../src/terrain-data.ts')
const {advanceIce,fracture,freshIce,icePack,iceTop}=await import('../src/pack.ts')
const {surfaceMotion}=await import('../src/surface-motion.ts')

test('drifting brash crosses bins and keeps the first contact in save order',()=>{
  const data=new TerrainData(-40005532,new Float32Array()),ice=freshIce()
  for(let i=0;i<164;i++)fracture(ice,(i%13)*96-640,Math.floor(i/13)*96-640,28)
  assert.equal(ice.floes.length,656)
  for(const dt of [0,.2,.5,2,50]){
    advanceIce(ice,dt)
    for(const f of ice.floes){
      const x=f[0]+f[2]*.95,z=f[1]
      const first=ice.floes.find(([a,b,r])=>(a-x)**2+(b-z)**2<r*r)
      assert.equal(iceTop(data,ice,x,z),.6+.8+.14*Math.sin(first[3]*2))
    }
  }
})

test('one batch of server fractures matches a fresh shelf without resampling the bed',()=>{
  const scene=new T.Scene(),data=new TerrainData(-40005532,new Float32Array()),events=[]
  const pack=icePack(scene,()=>data,(...args)=>events.push(args))
  const lid=scene.getObjectByName('Fractured glacial shelf')
  pack.stream(888,1014)
  assert(pack.top(888,1014)>4)
  const state=freshIce()
  for(let i=0;i<5;i++)fracture(state,888+28*i,1014,41)
  const vertex=data.vertex.bind(data)
  let samples=0
  data.vertex=(...args)=>{samples++;return vertex(...args)}
  pack.sync(state)
  assert(samples<1000,'only sample local calving contacts')
  assert.equal(events.length,5)
  assert.equal(pack.shelf(888,1014),-Infinity)
  const geometry=lid.children.map(m=>m.geometry)
  pack.sync(state)
  assert.equal(events.length,5)
  assert(lid.children.every((m,i)=>m.geometry===geometry[i]))
  pack.restore(state);pack.stream(888,1014)
  lid.children.forEach((m,i)=>{
    assert.deepEqual(m.geometry.attributes.position.array,geometry[i].attributes.position.array)
    assert.deepEqual(m.geometry.index.array,geometry[i].index.array)
  })
  pack.dispose()
})

test('the main ripple advances every frame, survives brash and stops at intact ice',()=>{
  const scene=new T.Scene(),power=5,speed=3+2.7*power
  const motion=surfaceMotion(scene,()=>2,()=>-5,()=>.6,()=>[],()=>Infinity,
    undefined,(x,z)=>x>10?2:-Infinity)
  motion.hit(0,.6,0,power)
  for(let i=0;i<32;i++)motion.hit(100+i,.6,0,.4)
  const [rings]=scene.children
  let previous=0
  for(let i=1;i<=60;i++){
    const t=i/60,r=speed*t
    motion.tick(1/60,t)
    assert(rings.visible)
    assert.equal(rings.geometry.userData.liveVertices,rings.geometry.drawRange.count/3)
    assert(Math.abs(motion.waveAt(-r,0)-.28*power*Math.exp(-t*.71))<1e-10)
    if(r>10)assert.equal(motion.waveAt(r,0),0)
    const {position,color,foamFade}=rings.geometry.attributes
    const n=rings.geometry.drawRange.count/3-480 // leading edge facing -X on first impact
    const radius=-position.getX(n)
    assert(radius>previous)
    assert(foamFade.getX(n)>0)
    assert.equal(foamFade.getX(n),color.getW(n))
    previous=radius
  }
  motion.tick(8,9)
  assert.equal(motion.waveAt(-speed,0),0)
  assert(!rings.visible)
  assert.equal(rings.geometry.userData.liveVertices,0)
  motion.hit(0,.6,0,power)
  motion.tick(1/60,9+1/60)
  assert.equal(rings.geometry.userData.liveVertices,640)
  motion.dispose()
})
