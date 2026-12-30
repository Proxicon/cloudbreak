import './fixture.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {panel,batch,range,attachDetails,details,Ti} from '../src/forge.ts'

test('reused panels keep their original shape when parked vehicle assemblies are baked',()=>{
  const first=new T.Group(),second=new T.Group()
  const a=panel(first,Ti,4,3,2,2,1,.6)
  const b=panel(second,Ti,0,0,0,2,1,.6)
  assert.equal(a.geometry,b.geometry)
  const positions=b.geometry.getAttribute('position').array.slice()
  const reference=new T.BufferGeometry().copy(b.geometry).translate(4,3,2)
  batch(first)
  assert.deepEqual(first.children[0].geometry.getAttribute('position').array,reference.getAttribute('position').array)
  assert.deepEqual(b.geometry.getAttribute('position').array,positions)
  assert.notEqual(panel(second,Ti,0,0,0,2,1,.6,.04).geometry,b.geometry)
})

test('hidden parking assemblies skip range queries and recover detail when shown again',()=>{
  const scene=new T.Scene(),root=new T.Group(),assembly=new T.Group(),detail=new T.Group()
  scene.add(root);root.add(assembly);assembly.add(detail)
  range(detail,60);attachDetails(scene)
  const camera=new T.PerspectiveCamera(56,1,.1,40000)
  camera.position.z=1000;details(scene,camera,0)
  assert.equal(detail.visible,false)
  root.visible=false;camera.position.z=5
  details(scene,camera,0)
  assert.equal(detail.visible,false)
  root.visible=true;details(scene,camera,0)
  assert.equal(detail.visible,true)
})
