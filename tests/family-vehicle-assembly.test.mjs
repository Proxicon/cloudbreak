import './fixture.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'

const {vehicleAssembly,completeAssembly}=await import('../src/vehicle-assembly.ts')
const {createFortress,fortressAssembly}=await import('../src/fortress.ts')
const {models,trainModel}=await import('../src/models.ts')
const {createImpostors}=await import('../src/impostors.ts')
const {treeTexture,treeTextureTiles}=await import('../src/tree-models.ts')

test('landing resumes the same partly decoded tree texture with direct entry pixels',()=>{
 const pending=treeTextureTiles()
 for(let i=0;i<3;i++)assert.equal(pending.next().done,false)
 const resumed=treeTexture(pending),direct=treeTexture()
 assert.equal(resumed.channel,1)
 assert.deepEqual(resumed.image,direct.image)
 resumed.dispose()
 direct.dispose()
})

test('parked assemblies advance one part at a time, can be cancelled and finish immediately on request',()=>{
 const events=[]
 const assemble=vehicleAssembly(function* ({id}){
  events.push('start '+id)
  yield
  events.push('mid '+id)
  yield
  events.push('complete '+id)
  return {id}
 })
 const alpha={id:'alpha'},base={id:'base'}
 assert.equal(assemble.advance(alpha,-1),undefined)
 assert.deepEqual(events,['start alpha'])
 assert.deepEqual(assemble.request(base),base)
 assert.deepEqual(assemble.request(alpha),alpha)
 assert.deepEqual(events,['start alpha','start base','mid base','complete base','mid alpha','complete alpha'])
 events.length=0
 assemble.advance(base,-1)
 assemble.cancel()
 assert.deepEqual(assemble.advance(alpha,Infinity),alpha)
 assert.deepEqual(events,['start base','start alpha','mid alpha','complete alpha'])
})

function visibleGeometry(root){
 const rows=[]
 root.updateMatrixWorld(true)
 root.traverseVisible(o=>{
  if(o.isMesh)rows.push([o.geometry.attributes.position.count,o.geometry.index?.count,
   o.count,o.castShadow,o.receiveShadow,o.material.type,o.material.color?.getHex(),o.matrixWorld.toArray()])
 })
 return rows
}

test('the replicated fortress preserves visible geometry and controls without decorative garage vehicles',t=>{
 const previous=globalThis.document
 t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document})
 const ctx=new Proxy({},{get:(o,k)=>o[k]??(()=>ctx)})
 globalThis.document={createElement:()=>({getContext:()=>ctx})}
 const world={water:()=>-1000,heightAt:()=>0,caves:{floor:()=>0,level:()=>-1000},ready:()=>true}
 const reference=createFortress(new T.Scene(),world)
 assert.equal(reference.complex.vehicles.length,3)
 for(const v of reference.complex.vehicles)v.root.visible=false
 const staged=completeAssembly(fortressAssembly(new T.Scene(),world,false))
 assert.equal(staged.complex.vehicles.length,0)
 const pose={position:[165,2,10],yaw:.21,ramp:true}
 for(const rig of [reference,staged])rig.restore(pose)
 assert.deepEqual(visibleGeometry(staged.root),visibleGeometry(reference.root))
 assert.deepEqual(staged.complex.solids,reference.complex.solids)
 assert.deepEqual(staged.pad(1),reference.pad(1))
})

test('building only the train keeps its axles, turret and visible coach geometry',()=>{
 const reference=models(new T.Group())
 const parts=trainModel()
 assert.deepEqual(visibleGeometry(parts.train),visibleGeometry(reference.train))
 assert.equal(parts.axles.length,reference.axles.length)
 assert(parts.turret.parent===parts.train)
})

test('the landing atlas is requested once and a reset cancels the pending load',t=>{
 const previous=globalThis.location
 globalThis.location={href:'https://local.invalid/'}
 t.after(()=>{if(previous)globalThis.location=previous;else delete globalThis.location})
 const requests=[]
 t.mock.method(globalThis,'fetch',(url,{signal})=>{
  requests.push({url,signal})
  return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)))
 })
 const cards=createImpostors(new T.Scene(),false)
 cards.prepare({species:'oak'})
 cards.prepare({species:'oak'})
 assert.equal(requests.length,1)
 assert(!requests[0].signal.aborted)
 cards.reset()
 assert(requests[0].signal.aborted)
})
