import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {Scene,Vector3} from 'three'

registerHooks({
  resolve(s,ctx,next){
    return next(s==='./helios'&&ctx.parentURL?.endsWith('/floodlight.ts')?'./helios.ts':s,ctx)
  }
})
const {createFloodlights}=await import('../src/floodlight.ts')
const lamp=(x=0)=>({planet:0,x,y:-50,z:10,nx:0,ny:-1,nz:0})
const eye=new Vector3(0,-120,10)

test('gallery optics project along the mounting normal from the three lenses',()=>{
  for(const native of [true,false]){
    const scene=new Scene(),update=createFloodlights(scene,native)
    const before=scene.children.length
    const lamps=[lamp(),{...lamp(18),nx:-1,ny:0}]
    update(lamps,eye)
    assert.equal(scene.children.length,before,'mounting cannot change the Three shader key')
    const data=scene.userData.floodlights
    assert.ok(Math.abs(data[1]+50.6)<.001)
    assert.deepEqual([...data.slice(3,7)],[180,0,-1,0])
    assert.ok(Math.abs(data[8]-17.4)<.001)
    assert.deepEqual([...data.slice(12,15)],[-1,0,0])
    assert.ok(data.slice(16).every(x=>x===0))
    const lights=scene.children.filter(o=>o.isLight)
    if(native)assert.equal(lights.length,0)
    else{
      assert.equal(lights.filter(x=>x.intensity>0).length,2)
      assert.equal(lights[0].decay,0)
      assert.ok(lights[0].target.position.y<lights[0].position.y)
      assert.ok(lights[1].target.position.x<lights[1].position.x)
      assert.ok(lights[0].angle>Math.PI/3)
    }
    const count=scene.children.length
    update([],eye)
    assert.ok(lights.every(x=>!x.intensity))
    assert.ok(data.every(x=>!x))
    update(lamps,eye)
    update(lamps,new Vector3(0,1500,0))
    assert.equal(scene.children.length,count)
    assert.ok(lights.every(x=>!x.intensity))
    assert.ok(data.every(x=>!x))
  }
})

test('full yards have bounded projections, nearest first and no transient light eviction',()=>{
  const lamps=Array.from({length:256},(_,i)=>lamp(2*i)).reverse()
  for(const native of [true,false]){
    const scene=new Scene(),update=createFloodlights(scene,native)
    const frame=scene.userData.floodlights
    update([lamps.at(-1)],eye)
    const spot=scene.children.find(o=>o.isSpotLight),single=spot?.intensity
    update(lamps,eye)
    assert.equal(frame.length,96)
    assert.equal(frame[0],0)
    assert.equal(frame[8],2)
    assert.equal(frame.filter((n,i)=>i%8===3&&n>0).length,native?12:5)
    if(spot)assert.ok(spot.intensity<single*.3)
    update(lamps,new Vector3(510,-110,10))
    assert.equal(frame[0],510)
    assert.ok(scene.children.every(o=>!o.isPointLight))
  }
})
