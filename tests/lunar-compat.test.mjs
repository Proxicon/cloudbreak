import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {warmCompatFlight} from '../src/lunar-compat.ts'

test('compatibility precompile uses both flight light sets without changing the live scene',async()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera()
  const ship=new T.Group(),home=new T.Group(),sun=new T.DirectionalLight(),lamp=new T.PointLight()
  const carrier=new T.Group()
  carrier.name='Meridian • orbital carrier'
  home.add(lamp)
  home.visible=false
  scene.add(ship,home,sun,carrier)
  const mesh=surface=>{
    const material=new T.MeshStandardMaterial({vertexColors:true})
    material.userData.surface=surface
    return new T.Mesh(new T.BoxGeometry(),material)
  }
  const hull=mesh(0),ridge=mesh(25),terrain=mesh(1),carrierHull=mesh(99)
  ship.add(hull)
  carrier.add(carrierHull)
  scene.add(ridge,terrain)
  const inputs=scene.children.slice(),passes=[]
  const renderer={
    async compileAsync(samples,eye,target){
      assert.equal(eye,camera)
      assert(samples.visible)
      for(const sample of samples.children){
        assert(sample.visible&&!sample.frustumCulled)
        assert(!sample.isLight)
      }
      passes.push({target,materials:samples.children.map(m=>m.material)})
      const rocks=samples.getObjectByName('Mineral ridge')
      assert.equal(rocks.instanceMatrix.count,10)
      assert(rocks.receiveShadow&&rocks.instanceColor)
      assert(rocks.geometry.hasAttribute('color')&&!rocks.geometry.hasAttribute('uv'))
      assert(samples.children.some(m=>m.material===terrain.material&&m.receiveShadow))
    }
  }
  await warmCompatFlight(renderer,scene,camera,ship,[home])
  assert.equal(passes.length,2)
  const [moon,earth]=passes
  assert.notEqual(moon.target,earth.target)
  assert.deepEqual(moon.target.children,[sun])
  assert.deepEqual(earth.target.children,[lamp,sun])
  assert(moon.materials.includes(hull.material)&&!moon.materials.includes(carrierHull.material))
  assert(earth.materials.includes(carrierHull.material))
  assert.deepEqual(scene.children,inputs)
  assert.equal(lamp.parent,home)
  assert.equal(sun.parent,scene)
  assert.equal(home.visible,false)
  assert.equal(hull.parent,ship)
})
