import './fixture.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {canonical} from '../src/globe.ts'
import {radii} from '../src/planet-scale.js'
import {chartPoint,floodAtlas,weatherField,weatherRows} from '../src/orbital-fields.js'
import {surfaceCell} from '../src/orbital-surface.js'
import {planetFronts,fronts} from '../src/fronts.js'
import {stormCover} from '../src/storm-structure.js'
import {column,climates} from '../src/regions.js'

test('geographic rays recover the same landmark after wrapping a pole or longitude',()=>{
  for(const r of radii)for(const lon of [-4.1,-3.14,-1.4,0,2.7,3.16])for(const lat of [-2.1,-1.57,-.6,.2,1.52,1.6]){
    const x=Math.sin(lon)*Math.cos(lat),y=Math.cos(lon)*Math.cos(lat),z=Math.sin(lat)
    const at=chartPoint(x,y,z,r),p=canonical(lon*r,lat*r,r)
    assert.ok(Math.abs(at[0]-p.x)<1e-7&&Math.abs(at[1]-p.z)<1e-7)
  }
})

test('the same noncircular front grows and sheds lobes relative to its moving centre',()=>{
  const sample=t=>fronts(2841,radii[0],660,-780,t,1,true).near.find(c=>c.key==='2841/0/0/0')
  const a=sample(150),b=sample(209)
  assert.equal(a.key,b.key)
  assert.notEqual(a.x,b.x)
  const ring=c=>Array.from({length:64},(_,i)=>stormCover(c.shape,Math.cos(i*Math.PI/32)*.88,Math.sin(i*Math.PI/32)*.88))
  const before=ring(a),after=ring(b)
  assert.ok(Math.max(...before)-Math.min(...before)>.4)
  assert.ok(after.some((v,i)=>Math.abs(v-before[i])>.2))
  assert.deepEqual(after,ring(sample(209)))
  assert.ok(stormCover(a.shape,0,0)>.9)
  assert.equal(stormCover(a.shape,3,0),0)
})

test('orbital forecast agrees with local coverage and tower footprints at the same texel centres',()=>{
  const radius=radii[0],seed=2841,time=150,width=768,step=2*Math.PI*radius/width
  const local=fronts(seed,radius,0,0,time,1,true)
  const air={...local,seed,radius,layout:climates[0],time,heating:0,x:45,z:-73,planet:0,dawn:0}
  const storms=planetFronts(seed,radius,time),field=weatherField(air,width,storms)
  const fallback=weatherRows(air,192)
  let slices=0,stepResult
  do{stepResult=fallback.next();slices++}while(!stepResult.done)
  assert.ok(slices>96)
  assert.deepEqual(stepResult.value,weatherField(air,192,storms))
  let cores=0
  for(let i=-9;i<=9;i++)for(let j=-9;j<=9;j++){
    const at=column(air,(j+.5)*step,(i+.5)*step)
    const index=4*((width/4+i)*width+width/2+j)
    const channels=[at.cover,at.form,at.storm]
    if(at.storm>.3)cores++
    for(let k=0;k<3;k++)assert.ok(Math.abs(field.data[index+k]/255-channels[k])<.004)
  }
  assert.ok(cores>4)
})

test('flood atlas preserves negative coordinates, adjoining banks and explicit drainage',()=>{
  const {rebuild,data,size}=floodAtlas(),water=new Map()
  function put(x,z,level,coverage){water.set(surfaceCell(x,z),{x,z,level,coverage})}
  put(-16,16,34.5,1);put(16,16,34.5,.5);put(16,-16,-60,0)
  assert.equal(rebuild(water),290)
  function sample(x,z,offset=0){
    const id=(Math.floor(z/1024)+256)*512+Math.floor(x/1024)+256
    const a=data[id*4]-1,b=data[id*4+1]
    if(a<0)return null
    const i=(Math.floor(x/32)&31)+1+offset,j=(Math.floor(z/32)&31)+1
    const n=4*((256+b*34+j)*size+a*34+i)
    return [data[n],data[n+1],(256*data[n+2]+data[n+3])/16-1024]
  }
  assert.deepEqual(sample(-16,16),[255,255,34.5])
  assert.deepEqual(sample(-16,16,1),sample(16,16))
  assert.deepEqual(sample(16,-16),[0,255,-60])
  water.clear();assert.equal(rebuild(water),256)
  assert.equal(sample(16,16),null)
})

test('a static flood over the page limit follows a pilot into a previously omitted region',()=>{
  const atlas=floodAtlas(),water=new Map()
  for(let z=0;z<26;z++)for(let x=0;x<26;x++){
    const a=x*1024+16,b=z*1024+16
    water.set(surfaceCell(a,b),{x:a,z:b,level:3,coverage:1})
  }
  const last=4*(281*512+281)
  atlas.rebuild(water,0,0)
  assert.equal(atlas.data[last],0)
  assert(!atlas.refocus(10,12))
  assert(atlas.refocus(25600,25600))
  atlas.rebuild(water,25600,25600)
  assert(atlas.data[last]>0)
  assert(!atlas.refocus(25600,25600))
})
