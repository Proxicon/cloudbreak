import {test} from 'node:test'
import assert from 'node:assert/strict'
import {growthProbe,pointAt,radiusAt} from '../tools/forest-growth.mjs'

const close=(value,expected,limit=1e-4)=>assert.ok(Math.abs(value-expected)<limit,`${value} vs ${expected}`)
const checkVector=(actual,expected)=>actual.toArray().forEach((x,i)=>close(x,expected[i]))

test('centred broadleaf fixture has the documented scaffolds, branches and 408 leaves',()=>{
  const {branches,leaves}=growthProbe()
  assert.equal(branches.length,1+2+4+24)
  assert.equal(leaves.length,408)
  const [trunk,scaffold,fork,shoot]=branches
  checkVector(pointAt(trunk,1),[0,9.7,0])
  checkVector(pointAt(scaffold,0),[0,4.57355,0])
  checkVector(pointAt(scaffold,.5),[.904906,5.502355,0])
  checkVector(pointAt(scaffold,1),[1.809811,6.49336,0])
  close(scaffold.radius,.113625)
  close(radiusAt(scaffold,.419),.072413)
  checkVector(pointAt(fork,1).sub(pointAt(fork,0)),[.375320,.792104,-.845443])
  close(fork.radius,.043405)
  checkVector(pointAt(shoot,1).sub(pointAt(shoot,0)),[.587055,.282098,.027612])
  close(shoot.radius,.006931)
  close(leaves[0].angle,3.14)
  close(leaves[0].at,.073088)
})

test('wood remains fixed when density changes, with children on the finished tapered centreline',()=>{
  for(const seed of [2913,5014,2203]){
    const model=growthProbe({seed})
    assert.deepEqual(growthProbe({seed}),model)
    const bare=growthProbe({seed,density:0}),dense=growthProbe({seed,density:2})
    assert.equal(bare.leaves.length,0)
    assert.ok(dense.leaves.length>model.leaves.length)
    assert.deepEqual(bare.branches,dense.branches)
    assert.deepEqual(model.branches,bare.branches)
    for(const limb of model.branches.slice(1)){
      const parent=model.branches[limb.parent]
      assert.deepEqual(limb.points[0],pointAt(parent,limb.at))
      if(limb.level>=2)assert.ok(limb.radius*1.28<=.9*radiusAt(parent,limb.at)+1e-9)
      close(radiusAt(limb,1),limb.radius*.027,1e-9)
    }
    for(const leaf of model.leaves)assert.deepEqual(leaf.origin,pointAt(model.branches[leaf.parent],leaf.at))
  }
})

test('leaves in a pair or whorl share a node, with a quarter turn to the next node',()=>{
  for(const group of [2,3]){
    const {leaves}=growthProbe({group})
    for(let i=1;i<group;i++){
      assert.deepEqual(leaves[i].origin,leaves[0].origin)
      close(leaves[i].angle-leaves[i-1].angle,2*Math.PI/group,1e-9)
    }
    close(leaves[group].angle-leaves[0].angle,Math.PI/2,1e-9)
    if(group===2){
      close(leaves[1].angle,6.281593)
      close(leaves[1].at,.098056)
    }
  }
})
