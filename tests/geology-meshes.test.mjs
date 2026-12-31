import {strict as assert} from 'node:assert'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {registerHooks,stripTypeScriptTypes} from 'node:module'
import * as T from 'three'
import {rockMesh,weatheredRock} from '../src/rock-mesh.ts'
import {lithicForms} from '../src/outcrop-data.js'
import {outcropArt} from '../src/outcrop-art.js'
import {rockDetails} from '../src/rock-details.js'
import {rockProfiles} from '../src/rock-profiles.js'

function inspect(name,encoded){
  const g=rockMesh(encoded),{position,color,normal}=g.attributes
  assert.ok(position.count>2&&position.count<65536,name)
  assert.equal(color.count,position.count)
  assert.equal(normal.count,position.count)
  for(const {array} of [position,color,normal])assert.ok(array.every(Number.isFinite),name)
  assert.ok(color.array.every(v=>v>=0&&v<=1)&&color.array.some(v=>v>0),name)
  assert.equal(g.index.count%3,0)
  assert.ok(g.index.array.every(i=>i<position.count),name)
  g.computeBoundingBox()
  return g
}

test('all solid forms retain a common summit and buried roots across three detail levels',()=>{
  assert.equal(lithicForms.length,19)
  assert.equal(outcropArt.length,lithicForms.length)
  assert.equal(new Set(lithicForms.map(f=>f.name)).size,lithicForms.length)
  for(const [i,{name,feet,boxes}] of lithicForms.entries()){
    assert.equal(feet.length,4)
    assert.ok(boxes.length&&boxes.every(b=>b.length===6&&b.every(Number.isFinite)&&b.slice(3).every(x=>x>0)))
    const peak=Math.max(...boxes.map(b=>b[1]+b[4]))
    let previous=0
    assert.equal(outcropArt[i].length,3)
    for(const encoded of outcropArt[i]){
      const g=inspect(name,encoded),{max,min}=g.boundingBox
      assert.ok(Math.abs(max.y-peak)<.1,name)
      assert.ok(min.y<=(name==='boulder'?-.16:-.65),name)
      assert.ok(g.index.count>previous,name)
      previous=g.index.count
      g.dispose()
    }
  }
})

test('the three arch openings have clear centres, a solid roof and two supports per pier',()=>{
  for(const name of ['gate','bridge','seaArch']){
    const {feet,boxes}=lithicForms.find(f=>f.name===name)
    assert.equal(boxes.length,16)
    for(const sign of [-1,1])assert.equal(feet.filter(([x])=>sign*x>2).length,2)
    const span=boxes.filter(([x,,,dx])=>Math.abs(x)<=dx+.5)
    assert.ok(span.length>0&&span.every(b=>b[1]-b[4]>2.4),name)
    for(const [u,v] of feet){
      assert.ok(boxes.some(([x,y,z,dx,dy,dz])=>
        Math.abs(u-x)<dx&&Math.abs(v-z)<dz&&y-dy<=-.65),name)
    }
  }
})

test('cliff and loose stone keep the footprints used by the contact solvers',()=>{
  for(const [group,count,bottom,top] of [[rockDetails.crags,11,-.42,1],[rockDetails.clasts,9,-.825,.825]]){
    assert.equal(Object.keys(group).length,count)
    for(const [name,data] of Object.entries(group)){
      const g=inspect(name,data),{min,max}=g.boundingBox
      assert.ok(min.x===-1&&min.z===-1&&max.x===1&&max.z===1,name)
      assert.ok(Math.abs(min.y-bottom)<.001&&Math.abs(max.y-top)<.001,name)
      g.dispose()
    }
  }
})

test('tool scoring colours the real geometry without moving its shell',()=>{
  const encoded=outcropArt[lithicForms.findIndex(f=>f.name==='boulder')][2]
  const g=rockMesh(encoded),chipped=weatheredRock(encoded,.67)
  assert.deepEqual(g.attributes.position.array,chipped.attributes.position.array)
  assert.deepEqual(g.index.array,chipped.index.array)
  assert.notDeepEqual(g.attributes.color.array,chipped.attributes.color.array)
  g.dispose();chipped.dispose()
})

test('all seven cliffLine and gorge surveys have three independent normalised bands',()=>{
  assert.deepEqual(Object.keys(rockProfiles),['loess','chalk','sandstone','slate','saxony','alpine','slot'])
  for(const {toe,mid,crest} of Object.values(rockProfiles)){
    for(const band of [toe,mid,crest]){
      assert.equal(band.length,64)
      assert.equal(Math.max(...band.map(Math.abs)),1)
      assert.ok(Math.abs(band.reduce((a,b)=>a+b,0))<.005)
    }
    assert.notDeepEqual(toe,mid)
    assert.notDeepEqual(mid,crest)
  }
})

test('shared view reuses batches, follows landing state, and releases meshes',async()=>{
  const hooks=registerHooks({
    resolve(s,ctx,next){
      if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
      return next(s,ctx)
    },
    load(url,ctx,next){
      if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
      return next(url,ctx)
    }
  })
  const {prospectView}=await import('../src/prospect-view.ts')
  hooks.deregister()
  const scene=new T.Scene(),eye=new T.Vector3(10,16,15)
  const site={id:'0,0',x:10,y:14,z:5,scale:1,yaw:.5,item:'stone',form:0,wear:0}
  let queries=0
  const prospect={worldSeed:2841,revision:0,deposits:()=>[],formations(){queries++;return [{...site}]}}
  const view=prospectView(scene,prospect)
  const update=(low=false)=>{view.begin(eye,low);view.end();return scene.children.filter(o=>o.visible)}
  const [standing]=update()
  assert.equal(update()[0],standing)
  assert.equal(queries,1)
  assert.ok(standing.castShadow)
  assert.equal(update(true)[0].castShadow,false)
  Object.assign(site,{fallen:true,form:lithicForms.findIndex(f=>f.name==='boulder'),wear:.43})
  scene.userData.activeSlides=new Set(['100,50'])
  prospect.revision++
  assert.equal(update().length,0)
  scene.userData.activeSlides.clear()
  const [settled]=update()
  assert.match(settled.name,/rock boulder/)
  assert.equal(settled.count,1)
  assert.deepEqual(Array.from(settled.instanceMatrix.array.slice(12,15)),[10,14,5])
  view.dispose()
  assert.equal(scene.children.length,0)
})

test('runoff across an uneven bank fits the live vertex and draw buffers',async()=>{
  const {phaseView}=await import('../src/phase-view.ts')
  const scene=new T.Scene(),view=phaseView(scene)
  const water=new Map()
  for(let i=0;i<10;i++)for(let j=0;j<10;j++){
    const x=i*4,z=j*4
    water.set(x+','+z,{x,z,h:.2,bed:(i+j)%2,foam:0})
  }
  const state={revision:1,water,lookup:(x,z)=>water.get(x+','+z),rock:{revision:0,stoneRevision:0,layers:[]}}
  view.update(state,0,0,null)
  const g=scene.getObjectByName('Runoff and trapped pools').geometry
  assert.ok(g.userData.liveVertices>water.size*12)
  assert.equal(g.drawRange.count,g.userData.liveVertices)
  for(const a of Object.values(g.attributes))assert.ok(g.drawRange.count<=a.count)
  view.dispose()
})
