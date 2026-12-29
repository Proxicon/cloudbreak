import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene,DoubleSide,ShaderLib} from 'three'
import './fixture.mjs'
import {radii} from '../src/planet-scale.js'
const {poolSurface}=await import('../src/pool-surface.ts')
const {cellId}=await import('../src/cave-water.ts')
const {phaseView}=await import('../src/phase-view.ts')
const {riverSkin}=await import('../src/river-skin.ts')

const spill=v=>Math.abs(v+8191.5)<=.5

test('a sheet carries flight time on all three vertices of each triangle, even as the pool rises',()=>{
  const scene=new Scene(),pool=poolSurface(scene)
  const high=[0,0,0,2],low=[1,-2,0,-7]
  const cells=new Map([high,low,[1,0,0,-10000],[1,-1,0,-10000]].map(row=>[cellId(...row),row]))
  const draw=now=>pool.draw([high,low],cells,undefined,{now,x:0,z:0})
  draw(0)
  low[3]=-5
  draw(1)
  for(const now of [1,1.06,1.5]){
    pool.advance(now,0,0)
    const {index,attributes:{position,uv},drawRange}=scene.children[0].geometry
    const sheet=new Set(),surface=new Set()
    for(let i=0;i<drawRange.count;i+=3){
      const face=[index.getX(i),index.getX(i+1),index.getX(i+2)]
      const marked=spill(uv.getY(face[0])),vertices=marked?sheet:surface
      for(const j of face){
        assert.equal(spill(uv.getY(j)),marked,'mixed UVs would interpolate through unrelated texture coordinates')
        vertices.add(j)
      }
    }
    assert.ok(sheet.size&&surface.size)
    const y=i=>position.getY(i),lip=Math.max(...[...surface].map(y)),toe=Math.min(...[...surface].map(y))-.13
    const times=new Set(),first=Math.min(...sheet)
    for(const i of sheet){
      const t=uv.getY(i)+8192
      times.add(t)
      assert.ok(Math.abs(y(i)-(lip+(toe-lip)*t*t))<.006,'streaks accelerate along the fall')
      const origin=first+(i-first)%3
      assert.ok(Math.abs(uv.getX(i)-(position.getX(origin)+.81*position.getZ(origin))/11)<1e-6)
    }
    assert.ok(times.has(0)&&times.has(1)&&times.size>2)
  }
  pool.dispose()
})

test('two-sided river materials leave southern runoff outside the flight band',()=>{
  const scene=new Scene()
  for(const modern of [false,true]){
    const {waterMat,waterNormal,clock}=riverSkin(modern)
    assert.equal(waterMat.side,DoubleSide)
    assert.ok(waterMat.transparent&&waterMat.forceSinglePass)
    if(!modern){
      const shader={...ShaderLib.standard,uniforms:{}}
      waterMat.onBeforeCompile(shader)
      assert.equal(shader.uniforms.riverTime,clock)
    }
    const view=phaseView(scene,undefined,waterMat)
    // The former candidate band at -4096 overlaps real runoff on Ocean World.
    for(const z of [-4096*23,-Math.PI*Math.max(...radii)/2-3600]){
      const cell={x:0,z,bed:1,h:.5,foam:0}
      view.update({id:6,water:new Map([[0,cell]]),lookup:()=>cell,revision:1,
        rock:{revision:1,stoneRevision:1,layers:[]}},0,z,null)
      const {attributes:{uv},drawRange}=scene.getObjectByName('Runoff and trapped pools').geometry
      assert.ok(drawRange.count)
      for(let j=0;j<drawRange.count;j++)assert.ok(uv.getY(j)>-8191)
    }
    view.dispose()
    waterMat.dispose()
    waterNormal.dispose()
  }
})
