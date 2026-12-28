import * as T from 'three'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {wingSparks} from '../src/wing-sparks.ts'

test('wing sparks leave the contact plane, honour flash reduction and expire in a bounded pool',()=>{
  const scene=new T.Scene(),audio=[]
  const sparks=wingSparks(scene,{warm(){},play(...event){audio.push(event)}})
  const mesh=scene.getObjectByName('Kestrel wing contact')
  const hit={x:2144,y:-193,z:1053,nx:-1,ny:0,nz:0}
  sparks.hit(hit,true,false)
  sparks.step(.02,false)
  assert.equal(mesh.count,9)
  assert.deepEqual(audio[0],['wingbump','vehicles',.8,1,undefined,105])
  const matrix=new T.Matrix4()
  for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix)
    assert.ok(matrix.elements.every(Number.isFinite))
    assert.ok(matrix.elements[12]<hit.x,'outward ejection')
  }
  for(let n=0;n<10;n++)sparks.hit(hit,false,false)
  sparks.step(.02,false)
  assert.equal(mesh.count,36)
  assert.equal(audio.at(-1)[4],hit,'remote playback at the contact')
  sparks.step(.5,false)
  assert.equal(mesh.visible,false)
  sparks.hit(hit,true,true)
  sparks.step(.02,true)
  assert.equal(audio.length,12,'flash reduction keeps the contact cue')
  assert.equal(mesh.count,0)
  sparks.hit(hit,true,false)
  sparks.step(.02,false)
  sparks.clear()
  sparks.step(.02,false)
  assert.equal(mesh.visible,false)
  assert.equal(sparks.stats.active,0)
})
