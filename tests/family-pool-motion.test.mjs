import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import './fixture.mjs'
const {caverns}=await import('../src/caverns.ts')
const {poolSurface}=await import('../src/pool-surface.ts')
const {cellId}=await import('../src/cave-water.ts')

function flight(t,rows){
  const scene=new Scene(),land={height:()=>20,seed:1}
  const caves=caverns(scene,()=>land,()=>-10000,()=>[],true)
  caves.restore(rows)
  let clock=1000
  t.mock.method(performance,'now',()=>clock)
  const frame=(ms,x=0)=>{clock+=ms;caves.stream(x,0)}
  frame(0)
  const pools=()=>scene.children.filter(o=>o.visible&&o.name==='Flooded passages').map(o=>o.geometry)
  return {caves,frame,pools}
}

test('both sides of a cave seam rise between packets while pressure and far pools update immediately',t=>{
  const rows=[[-1,0,1,1],[0,0,1,2],[48,0,1,3]]
  const {caves,frame,pools}=flight(t,rows)
  const [left,right,far]=pools()
  const height=g=>g.attributes.position.getY(g.index.getX(0))
  const seam=()=>{
    const h=height(right)
    assert.equal(left.attributes.position.getY(left.index.getX(2)),h)
    return h
  }
  caves.levels(rows,[0,2,2,1]);frame(0)
  assert.equal(caves.level(-2,0,6),2)
  assert.equal(height(far),1)
  assert.equal(seam(),1.5)
  const distant=far.attributes.position.version
  frame(60)
  const midway=seam()
  assert.ok(midway>1.5&&midway<2)
  caves.levels(rows,[0,3]);frame(0)
  assert.equal(seam(),midway,'a new target starts at the displayed height')
  frame(60)
  assert.ok(seam()>midway&&seam()<2.5)
  frame(500)
  assert.equal(seam(),2.5)
  assert.equal(far.attributes.position.version,distant)
  const settled=left.attributes.position.version
  frame(100)
  assert.equal(left.attributes.position.version,settled)
  caves.levels(rows,[0,1]);frame(0);frame(20,900)
  assert.equal(seam(),1.5,'flying away ends the transition')
})

test('pool history survives a reordering and buffer growth but never crosses a drain, ceiling or inlet',()=>{
  const scene=new Scene(),pool=poolSurface(scene)
  const upper=[0,0,0,1],lower=[0,-2,0,-7],fresh=[3,0,0,1]
  const cells=new Map([upper,lower,fresh].map(c=>[cellId(...c),c]))
  const draw=(rows,now,inlets)=>pool.draw(rows,cells,inlets,{now,x:0,z:0})
  const height=i=>scene.children[0].geometry.attributes.position.getY(i)
  draw([upper,lower],0)
  upper[3]=2;lower[3]=-5
  draw([lower,fresh,upper,[5,0,0,2]],1)
  pool.advance(1.07,0,0)
  assert.ok(height(0)>-7&&height(0)<-5)
  assert.equal(height(4),1)
  assert.ok(height(8)>1&&height(8)<2)
  draw([lower],1.08)
  assert.equal(scene.children[0].geometry.drawRange.count,6)
  upper[3]=3
  draw([upper,lower],1.09)
  assert.equal(height(0),3)
  draw([upper,lower],1.1,{start(){},finish(){},join:(x,z,h)=>h>0,edge:()=>1.75})
  assert.equal(height(0),1.75)
  assert.equal(upper[3],3)
  assert.equal(lower[3],-5)
  draw([],1.11)
  assert.equal(pool.advance(1.12,0,0),false)
  assert.equal(scene.children[0].visible,false)
  pool.dispose()
})

test('a falling sheet follows both moving pressure levels across a tile edge',t=>{
  const rows=[[15,0,0,2.5],[16,0,0,-10000],[16,-1,0,-10000],[16,-2,0,-6]]
  const {caves,frame,pools}=flight(t,rows)
  const [upper,lower]=pools()
  const p=upper.attributes.position,q=lower.attributes.position
  const count=upper.drawRange.count
  assert.ok(count>6)
  caves.levels(rows,[0,3.5,3,-5]);frame(0,64)
  for(const ms of [25,30,40,300]){
    frame(ms,64)
    assert.equal(upper.drawRange.count,count)
    assert.equal(p.getY(upper.index.getX(6)),p.getY(upper.index.getX(2)))
    const toe=p.getY(upper.index.getX(count-1)),bottom=q.getY(lower.index.getX(0))
    assert.ok(Math.abs(toe-bottom+.13)<.001)
    assert.ok(Number.isFinite(upper.attributes.normal.getY(upper.index.getX(6))))
    if(ms<300)assert.ok(bottom>-6&&bottom< -5)
  }
  assert.equal(p.getY(upper.index.getX(6)),3.5)
  caves.levels(rows,[3,-10000]);frame(0,64)
  assert.equal(upper.drawRange.count,6,'a drained shaft immediately loses its sheet')
})
