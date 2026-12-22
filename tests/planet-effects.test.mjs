import {test} from 'node:test'
import assert from 'node:assert/strict'
import {openings,linkLava,advanceLava} from '../src/magma.ts'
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
