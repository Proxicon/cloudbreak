// Run on its own using the normal disposable CPU fixture.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {q} from './fixture.mjs'

test('fine placement between two Home trees survives a checkpoint and does not move structural snaps',()=>{
  const {industry,habitat}=q
  industry.restore({stock:{timber:6,stone:4},stores:{},time:0})
  const x=-1319.8,z=351.3
  const trees=()=>industry.roadTrees(x,z,4).map(t=>t.tree.key).sort()
  const before=trees()
  assert.equal(before.length,2)
  q.jumpTo(x-.05,q.sample(x,z+3),z+3)
  const p=q.navigation.player,dir=new Vector3(0,-Math.sqrt(15)/4,-.25)
  habitat.configure(11,'timber')
  const update=()=>habitat.update(p,dir,q.caves.floor)
  update()
  habitat.begin()
  habitat.drag(4,0)
  const prompt=update()
  const selected=habitat.selection()
  assert.equal(selected.x,x)
  assert.equal(selected.z,z)
  assert.match(prompt,/5 cm/)
  let note=''
  habitat.place(p,s=>{note=s})
  assert.match(note,/Workbench/)
  assert.equal(industry.nearby(0).label,'Use workbench')
  const snapshot=structuredClone(q.snapshot())
  assert.equal(q.checkpointIssue(snapshot),'')
  const bad=structuredClone(snapshot)
  bad.world.modules[0].x+=.001
  assert.ok(q.checkpointIssue(bad))
  q.restore(snapshot)
  assert.equal(habitat.save()[0].x,x)
  assert.deepEqual(trees(),before)
  assert.equal(industry.nearby(0).label,'Use workbench')
  habitat.configure(4,'stone')
  update()
  assert.equal(habitat.target.x,Math.round(x/12)*12)
  assert.equal(habitat.target.z,Math.round(z/12)*12)
  assert.ok(Number.isInteger(habitat.target.y))
})
