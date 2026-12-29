import {registerHooks} from 'node:module'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Group,Vector3} from 'three'

registerHooks({
  resolve(s,ctx,next){
    if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
    return next(s,ctx)
  }
})
const {starship}=await import('../src/starship.ts')
const {fitMiner,mounts}=await import('../src/miner-model.js')

test('the miner replaces the Kestrel shell and keeps its ramp and flight frame',()=>{
  const {hull,lift,ramp,legs}=starship(new Group())
  const shell=hull.getObjectByName('Kestrel • flight surfaces')
  fitMiner(hull,false,0)
  assert.equal(shell.visible,true)
  fitMiner(hull,true,0)
  const rack=hull.getObjectByName('Miner • twin ore gondolas')
  const door=hull.getObjectByName('Miner • ribbed door')
  assert.equal(shell.visible,false)
  assert.equal(door.parent,ramp)
  assert.equal(rack.parent,hull)
  assert.ok(legs.every(leg=>leg.parent===hull))
  rack.updateWorldMatrix(true,false)
  const size=new Box3().setFromObject(rack,true)
  assert.ok(size.min.y>0&&size.max.y<=9&&size.max.x<16&&size.min.z> -17)
  ramp.rotation.x=.135
  door.updateWorldMatrix(true,false)
  assert.ok(new Box3().setFromObject(door,true).max.y<1)
  ramp.rotation.x=-Math.PI/2
  door.updateWorldMatrix(true,false)
  assert.ok(new Box3().setFromObject(door,true).min.z>5)
  lift.rotation.set(.28,1,-.39)
  const lamps=hull.getObjectByName('Miner • running lights')
  lamps.updateWorldMatrix(true,false)
  const lamp=lamps.geometry.attributes.position
  for(const point of mounts){
    const origin=hull.localToWorld(new Vector3(...point))
    const pos=new Vector3()
    let distance=Infinity
    for(let i=0;i<lamp.count;i++)distance=Math.min(distance,
      pos.fromBufferAttribute(lamp,i).applyMatrix4(lamps.matrixWorld).distanceTo(origin))
    assert.ok(distance<.65)
  }
  fitMiner(hull,false,0)
  assert.ok(shell.visible&&!rack.visible&&!door.visible)
  fitMiner(hull,true,0)
  assert.equal(hull.getObjectByName('Miner • twin ore gondolas'),rack)
})

test('miners share the castings but choose their detail independently without reverting to wings',()=>{
  const family=new Group(),peer=new Group()
  fitMiner(family,true,24)
  fitMiner(peer,true,850)
  const trim=family.getObjectByName('Miner • vents and optics')
  const fine=family.getObjectByName('Miner • clips and seals')
  const body=peer.getObjectByName('Miner • pressure hull')
  assert.equal(family.getObjectByName(body.name).geometry,body.geometry)
  assert.ok(body.visible&&!peer.getObjectByName(trim.name).visible)
  assert.ok(trim.visible&&fine.visible)
  fitMiner(family,true,120)
  assert.ok(trim.visible&&!fine.visible)
  fitMiner(family,true,103)
  assert.ok(!fine.visible)
  fitMiner(family,true,90)
  assert.ok(fine.visible)
  fitMiner(family,true,370)
  assert.ok(!trim.visible)
  fitMiner(family,true,310)
  assert.ok(!trim.visible)
  fitMiner(family,true,275)
  assert.ok(trim.visible)
  family.traverse(node=>{
    if(!node.isMesh)return
    const {color,normal,position}=node.geometry.attributes
    assert.equal(position.count,color.count)
    assert.equal(position.count,normal.count)
    const n=new Vector3()
    for(let i=0;i<normal.count;i++){
      assert.ok(Math.abs(n.fromBufferAttribute(normal,i).lengthSq()-1)<.001,node.name)
    }
  })
})
