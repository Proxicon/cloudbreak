import {test} from 'node:test'
import assert from 'node:assert/strict'
import {openings,linkLava,advanceLava} from '../src/magma.ts'
import {fronts,drift} from '../src/fronts.js'
import {climate} from '../src/climate.ts'
import {burner,backpack} from '../src/burner.ts'
import * as T from 'three'

test('Inferno reservoirs spill through a submerged passage without flooding the rock above',()=>{
  const vent=openings(0,0,5,5)
  const passage=openings(4,0,38,38,new Set([-1,0,1]))
  const next=openings(8,0,34,34,new Set([0,1,2,3,4,5,6,7,8]))
  const isolated=openings(12,0,30,30,new Set([-4,-3,-2]))
  const all=[...vent,...passage,...next,...isolated]
  const perched=openings(0,0,9,9)
  linkLava(perched,passage)
  assert.equal(perched[0].links.length,0,'a high sill must block the vent')
  linkLava(vent,passage);linkLava(passage,next);linkLava(next,isolated)
  assert.equal(passage[0].roof,8)
  assert.equal(advanceLava(all,.1).length,1)
  assert.equal(next[0].head,0)
  for(let i=0;i<80;i++)advanceLava(all,.1)
  assert.equal(next[0].head,16)
  assert.equal(isolated[0].head,-16)
  assert.equal(advanceLava(all,.1).length,0)
})

test('planet climates respond to wind and keep distinct cloud cover',()=>{
  const model=climate(new T.Scene())
  const dry={...model(-101,1,12,.1,1)}
  const snow={...model(-102,2,12,.1,1)}
  assert(snow.cover>dry.cover+.6)
  const still={...model(-102,2,12,.4,0)}
  assert.equal(snow.x,still.x)
  assert.notEqual(model(-102,2,12,.4,1).x,still.x)
})

test('both pilot lights point down and throttle up while rear engines point aft',()=>{
  const root=new T.Group(),fire=backpack(root)
  fire(.1,0,false,true,'sodium')
  assert.equal(root.children.length,2)
  const [a,b]=root.children
  const tip=o=>o.localToWorld(new T.Vector3(0,1,0))
  const idle=tip(a)
  assert(idle.y<0&&idle.y>-.2)
  assert(tip(b).y<0&&tip(b).y>-.2)
  fire(1,.3,true,true,'sodium')
  assert(tip(a).y< -1)
  assert(tip(b).y< -1)
  burner(root,0,0,0,true)('afterburner',1,1,6,'gas')
  assert(tip(root.children[2]).z>5)
})

test('the same front is present across cameras, climates and a wrapped longitude',()=>{
  const radius=333000/(2*Math.PI)
  const sample=(x,t)=>fronts(2841,radius,x,-780,t)
  const storm=sample(660,150)
  assert.equal(storm.rain,1)
  assert.equal(sample(660,0).rain,0)
  assert.equal(sample(660,390).rain,0)
  assert.equal(sample(4460,150).rain,0)
  assert.equal(sample(660,180).near[0].key,storm.near[0].key)
  assert.notEqual(sample(660,180).near[0].x,storm.near[0].x)
  for(const x of [-166500,-2100,660,166499]){
    const a=sample(x,150),b=sample(x+333000,150)
    assert.ok(Math.abs(a.rain-b.rain)<1e-8)
    assert.equal(a.near[0]?.key,b.near[0]?.key)
  }
  const model=climate(new T.Scene()),other=climate(new T.Scene())
  model(2841,0,11,.1,1,0,660,-780,radius)
  const a=model(2841,0,12,.1,1,150,660,-780,radius,false,150)
  const b=other(2841,0,17.9,0,1,150,660,-780,radius,false,150)
  for(const key of ['near','x','z','rain','wetness','flow'])assert.deepEqual(a[key],b[key])
  assert.ok(model(2841,0,12,.1,1,10.3,660,-780,radius,false).flash>0)
  assert.equal(model(2841,0,12,.1,1,10.3,660,-780,radius,true).flash,0)
  for(const id of [1,2,3,4,5,6]){
    const samples=Array.from({length:145},(_,i)=>fronts(-2000-id,radius,0,0,i*5))
    const expected=id===2?'snow':id===1||id===4?'dust':'rain'
    assert.ok(samples.some(s=>s[expected]>.01))
    for(const k of ['snow','dust','rain'])if(k!==expected)assert.ok(samples.every(s=>!s[k]))
  }
})

test('wind has gentle lateral authority in flight and none during touchdown or orbit',()=>{
 const at=(above,y,wind=1)=>drift(2841,333000/(2*Math.PI),660,-780,150,wind,above,y)
 for(const v of [at(5,40),at(900,910),at(50,85,0)])assert.deepEqual(v,{x:0,z:0})
 const {x,z}=at(50,85)
 assert.ok(Math.hypot(x,z)>.1&&Math.hypot(x,z)<2)
})
