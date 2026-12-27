import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createFuelField,jetSupply} from '../vendor/fireyjs/combustion.js'
import {createFireVolume} from '../src/fire-volume.ts'

const root={x:3,y:4,z:5,width:1.2,height:1.4,gain:1,seed:17}
const wind={x:6,z:0}

test('FireyJS volume worked examples for fuel storage and the existing jet valve',()=>{
  // Independent encoding reference for a synthetic fuel mass and energy.
  // The pinned generator only exposes the final field.
  const mass=.6,energy=.42
  const rg=Uint8Array.of(Math.round(255*mass/(.681+.83*mass)),255*energy/(.024+mass))
  assert.deepEqual([...rg],[130,171])
  assert.equal(jetSupply('balloon',0),.086)
  assert.equal(jetSupply('balloon',1),1)
  const field=createFuelField({capacity:1,count:32})
  try{
    assert.equal(field.texture.format,T.RGFormat)
    assert.equal(field.texture.type,T.UnsignedByteType)
    const {width,height,depth,data}=field.texture.image
    assert.deepEqual([width,height,depth,data.length],[30,42,30,75600])
  }finally{field.dispose()}
})

test('one shared, seekable fuel field, no uploads while paused or hidden',()=>{
  const scene=new T.Scene()
  scene.userData.nativeOcean=true
  const volume=createFireVolume(scene)
  const batch=scene.userData.fireVolume,texture=batch.texture
  let disposed=0
  texture.addEventListener('dispose',()=>disposed++)
  try{
    const show=(time,ports=[root])=>volume.update(ports,time,wind,false,false)
    show(3)
    const first=texture.image.data.slice(),version=texture.version
    assert(first.some(Boolean))
    show(3,[root,{...root,seed:42}])
    assert.equal(texture.version,version)
    assert.equal(batch.count,2)
    show(5,[])
    assert.equal(batch.count,0)
    assert.equal(texture.version,version)
    show(7)
    assert.notDeepEqual(texture.image.data,first)
    show(3)
    assert.deepEqual(texture.image.data,first)
    show(3,Array(120).fill(root))
    assert.equal(batch.count,96)
    assert.equal(scene.children.length,0)
  }finally{volume.dispose()}
  assert.equal(disposed,1)
  assert.equal(scene.userData.fireVolume,undefined)
})

test('both Three paths keep a single depth-tested mesh and stable layers on sloping ground',()=>{
  for(const modern of [false,true]){
    const scene=new T.Scene(),volume=createFireVolume(scene,modern)
    const steep={...root,dx:5,dz:.35,seed:813}
    const draw=(ports,low=false)=>volume.update(ports,1,{x:11,z:0},low,false)
    try{
      draw([steep,root])
      const mesh=scene.children[0],g=mesh.geometry,a=g.attributes
      assert.equal(g.instanceCount,2)
      assert.equal(mesh.material.depthTest,true)
      assert.equal(mesh.material.depthWrite,false)
      const layer=a.fireShape.getZ(1)
      assert(layer>=0&&layer<3)
      const dx=a.fireSlope.getX(0),dz=a.fireSlope.getY(0)
      const x=a.fireGust.getX(0),z=a.fireGust.getY(0)
      assert(1-dx*x-dz*z>.12,'a strong uphill gust must leave the inverse defined')
      const full=g.drawRange.count
      draw([root],true)
      assert.equal(a.fireShape.getZ(0),layer)
      assert.equal(scene.children.length,1)
      assert.equal(g.drawRange.count,full/2)
      draw([{...root,gain:0}])
      assert.equal(mesh.visible,false)
    }finally{volume.dispose()}
    assert.equal(scene.children.length,0)
  }
})
