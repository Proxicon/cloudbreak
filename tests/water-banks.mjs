import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
registerHooks({
  resolve(s,ctx,next){
    if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
    return next(s,ctx)
  },
  load(url,ctx,next){
    if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
    return next(url,ctx)
  }
})
const {waterSurface}=await import('../src/water-surface.ts')
const {cell}=await import('../src/flow.ts')
const {smooth}=await import('../src/terrain-data.ts')
const group=new T.Group(),skin=new T.MeshStandardMaterial()
const surface=waterSurface(group,skin)
const changed=[]
surface.inlets.surfaceChanged=(x,z)=>changed.push([x,z])

// Each river patch owns its own copy of a corner. One dirty notification
// for the corner must still refresh all four copies on either side of 0.
for(const [x,z] of [[0,0],[-128,-256],[128,256],[-9088,-8320],[9088,3200]]){
  const k=cell(x,z),other=k+1
  let bed=0
  surface.init({vertex:(i,j)=>i*4===x&&j*4===z?bed:0},true)
  assert.equal(surface.hasCell(k),false)
  changed.length=0
  const receive=values=>{surface.receive(Float64Array.from(values));surface.draw(x,z)}
  function copies(){
    const found=[]
    for(const {geometry:g} of group.children){
      const p=g.attributes.position
      for(let i=0;i<g.userData.liveVertices;i++)
        if(p.getX(i)===x&&p.getZ(i)===z)found.push(p.getY(i))
    }
    return found
  }
  receive([k,1])
  assert.deepEqual(copies(),Array(4).fill(1))
  assert.equal(surface.hasCell(k+2**32),false,'a distant query must not wrap to this cell')
  receive([k,1.001])
  assert.deepEqual(copies(),Array(4).fill(1))
  assert.equal(surface.level(k),1.001)
  receive([other,1.5,k,1.003])
  assert.deepEqual(copies(),Array(4).fill(Math.fround(1.003)))
  assert.deepEqual(changed,[[x/4,z/4],[x/4+1,z/4],[x/4,z/4]])
  bed=-1
  surface.edit(x,z,4)
  receive([k,.75])
  assert.equal(surface.hasCell(other),false)
  assert.equal(surface.level(other),1.5,'a partial patch retains earlier water levels')
  assert.deepEqual(copies(),Array(4).fill(-.25))
  receive([k,0])
  assert.equal(surface.hasCell(k),true)
  assert.equal(surface.surfaceHeight(k),-1.21,'dry bank beside the previous wet row')
  receive([other,0])
  assert.equal(surface.surfaceHeight(k),-1000,'last adjacent row dried')
}

// A thin film depends on the other rows in the same channel. A point
// sampled before the first packet must see new neighbours and pool edges.
surface.init({vertex:()=>0},true)
const river=cell(660,0)
assert.equal(surface.surfaceHeight(river),.6)
surface.receive([river,.08])
const fade=1-smooth(.003,.16,.08)
assert.equal(surface.surfaceHeight(river),.08-.06*fade)
surface.receive([river-1,1.1])
assert.equal(surface.surfaceHeight(river),.08+T.MathUtils.lerp(-.06,.14,1)*fade)
surface.inlets.start(1)
surface.inlets.edge(660,0,-10,-15,true)
surface.inlets.finish()
assert.equal(surface.surfaceHeight(river),-10)
assert.equal(surface.level(river),.08)
surface.inlets.start(1)
surface.inlets.finish()
assert.equal(surface.surfaceHeight(river),.08+T.MathUtils.lerp(-.06,.14,1)*fade)
// Only an open shaft relinquishes the inside square and retains a high
// outer bank. A neighbouring pressure edge by itself still welds normally.
surface.inlets.openHead=()=>-10
surface.inlets.start(1)
assert.ok(surface.inlets.join(660,0,-10,true))
assert.equal(surface.inlets.edge(660,0,-10,-15,true),-10)
surface.inlets.finish()
assert.equal(surface.surfaceHeight(river),.08+T.MathUtils.lerp(-.06,.14,1)*fade)
surface.dispose()
assert.equal(group.children.length,0)
skin.dispose()
console.log('Water bank corners, partial packets, cuts, film and inlet refresh passed')
