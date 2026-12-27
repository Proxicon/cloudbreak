import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {rockDetails} from '../src/rock-details.js'
import {rockMesh} from '../src/rock-mesh.ts'
import {specimens} from '../src/specimens.js'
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
const {TerrainData,hash,habitatAt,key}=await import('../src/terrain-data.ts')
const {fieldRockY,livingField}=await import('../src/field.ts')
const {frontier}=await import('../src/frontier.ts')
const {rockLift}=await import('../src/rock-contact.ts')
const seed=-2841011

function sample(seed,low,cleared=new Set()){
  const data=new TerrainData(seed,new Float32Array()),scene=new T.Scene()
  const field=livingField(scene,()=>-10000,()=>false)
  const eye=new T.Vector3(2458,data.height(2458,-326)+1.5,-326)
  for(let i=0;i<18;i++)field.draw(data,cleared,eye,.02,{x:0,z:0,gust:0},low,low,[])
  const rows=[]
  for(const mesh of scene.children){
    const name=mesh.name.slice('Habitat · '.length)
    if(!/^(stone|hoodoo)(:|$)/.test(name))continue
    const a=mesh.instanceMatrix.array
    for(let i=0;i<mesh.count;i++){
      const [x,y,z]=a.slice(i*16+12,i*16+15),d=Math.hypot(x-eye.x,z-eye.z)
      if(d>54)continue
      const size=a[16*i+5],yaw=Math.atan2(a[16*i+8],a[16*i])
      rows.push({name,x,y,z,size,yaw,color:Array.from(mesh.instanceColor.array.slice(i*3,i*3+3)),triangles:mesh.geometry.index.count/3})
    }
  }
  field.dispose()
  assert.equal(scene.children.length,0)
  return rows.sort((a,b)=>a.x-b.x||a.z-b.z)
}

test('Ember uses varied remnants with the original roots, yaw, scale and clearing cells',()=>{
  const rows=sample(seed,false),data=new TerrainData(seed,new Float32Array())
  assert.ok(rows.length>100)
  assert.deepEqual(rows,sample(seed,true))
  assert.deepEqual(rows,sample(seed,false))
  assert.notDeepEqual(rows,sample(-15391,false))
  const cells=new Set()
  for(const {name,x,z,size,yaw} of rows){
    const i=Math.floor(x/2),j=Math.floor(z/2),rand=k=>hash(i,j,seed+k)
    const oldSize=.18+1.54*rand(7)**3
    assert.ok(rand(8)<.088)
    assert.equal(x,Math.fround(2*i+.59+.82*rand(40)))
    assert.equal(z,Math.fround(2*j+.59+.82*rand(91)))
    assert.equal(size,Math.fround(oldSize))
    assert.ok(Math.abs(Math.sin(yaw-rand(4)*6.283))<1e-6&&Math.cos(yaw-rand(4)*6.283)>0)
    const patch=habitatAt(x,z,seed,data.height(x,z)).patch
    assert.equal(name.startsWith('hoodoo'),oldSize>.69&&patch>.39)
    assert.ok(!cells.has(key(i,j)))
    cells.add(key(i,j))
  }
  const selected=rows[6],cell=p=>key(Math.floor(p.x/4),Math.floor(p.z/4))
  assert.deepEqual(sample(seed,false,new Set([cell(selected)])),rows.filter(p=>cell(p)!==cell(selected)))
  const towers=rows.filter(r=>r.name.startsWith('hoodoo'))
  const apron=towers.filter(r=>Math.hypot(r.x-2458,r.z+326)<19)
  assert.ok(apron.length>5)
  assert.ok(apron.every(r=>/^hoodoo:(fin|base|cap|rib)$/.test(r.name)))
  assert.ok(new Set(apron.map(r=>r.name)).size>=3)
  assert.ok(new Set(towers.map(r=>r.name)).size>=7)
  assert.equal(new Set(rows.filter(r=>r.name.startsWith('stone')).map(r=>r.name)).size,4)
  const old=rockMesh(specimens.hoodoo)
  assert.ok(towers.reduce((n,r)=>n+r.triangles,0)<towers.length*old.index.count/12)
  old.dispose()
})

test('all new Ember silhouettes maintain contact through the fade, including a clipped lip',()=>{
  assert.equal(Object.keys(rockDetails.ember).length,11)
  assert.equal(new Set(Object.values(rockDetails.ember)).size,11)
  for(const [kind,encoded] of Object.entries(rockDetails.ember)){
    const g=rockMesh(encoded),p=g.attributes.position
    for(let i=0;i<p.count;i++)assert.ok(Math.hypot(p.getX(i),p.getZ(i))<=Math.SQRT2)
    for(const grade of [-.34,0,.45]){
      const data=new TerrainData(seed,new Float32Array())
      data.vertex=(i,j)=>22+grade*(4*i+4*j-4)
      const point=(i,j)=>new T.Vector3(4*i,data.vertex(i,j),4*j)
      const faces=[[point(0,0),point(0,1),point(1,0)],[point(1,0),point(0,1),point(1,1)]]
      const root={x:2,z:2,y:22,size:1.71,yaw:.92,kind,dx:grade,dz:grade}
      for(const cut of [false,true]){
        const terrain=cut?[faces[0]]:faces
        const stone={...root},saved=new Map()
        for(const s of [1.71,.75,.25,.03,.25,.75,1.71]){
          const actual=fieldRockY(stone,g,s,data,cut?()=>terrain:undefined)
          const expected=rockLift(g,2,2,.92,s,terrain,.28*s)
          assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<1e-8,kind)
          if(saved.has(s))assert.equal(saved.get(s),actual)
          saved.set(s,actual)
        }
      }
      assert.ok(Number.isNaN(fieldRockY({...root},g,1,data,()=>[])))
    }
    g.dispose()
  }
})

test('frontier sandstone shares near and far placement and keeps its clearance volume',()=>{
  const data=new TerrainData(seed,new Float32Array()),world=frontier()
  const variants=new Set()
  for(let a=18;a<42;a++){
    const take=near=>{
      const group=new T.Group()
      world.populate(group,a,-3,near,data,new Set())
      assert.equal(group.children.length,1)
      const mesh=group.children[0],points=mesh.userData.positions
      assert.equal(mesh.count,points.length)
      for(const p of points)assert.ok(world.obstructs(p.x,p.y,p.z,.1,.5))
      if(!near)variants.add(mesh.geometry)
      const matrices=Array.from(mesh.instanceMatrix.array.slice(0,16*mesh.count))
      mesh.dispose()
      world.unload(key(a,-3))
      return {points,matrices}
    }
    assert.deepEqual(take(true),take(false))
  }
  assert.equal(variants.size,rockDetails.badlands.length)
  world.dispose()
})

const {wheelRocks}=await import('../src/wheel-rocks.ts')
const {stone}=await import('../src/field-tile.ts')
const dry=()=>-10000,intact=()=>false
test('tyre support matches full-size field instances on all seven planets',()=>{
  let data
  const cleared=new Set(),rise=wheelRocks(()=>data,()=>cleared,dry,intact,()=>undefined,()=>0)
  const scene=new T.Scene(),field=livingField(scene,dry,intact)
  const eye=new T.Vector3(561,0,-194),matrix=new T.Matrix4()
  for(let id=0;id<7;id++){
    data=new TerrainData(id?-2000-id:2841,new Float32Array(289*265))
    eye.y=data.height(eye.x,eye.z)+2
    field.reset()
    for(let i=0;i<3;i++)field.draw(data,cleared,eye,.016,{x:0,z:0,gust:0},true,true,[])
    let count=0
    for(const mesh of scene.children){
      if(!mesh.count||!stone(mesh.name.slice('Habitat · '.length)))continue
      mesh.geometry.computeBoundingBox()
      const box=mesh.geometry.boundingBox
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix)
        const p=box.getCenter(new T.Vector3())
        p.y=box.max.y
        p.applyMatrix4(matrix)
        const floor=data.height(p.x,p.z),top=p.y-floor
        if(top<.1)continue
        const support=rise(p.x,p.z,floor,.73)
        assert.ok(support>=Math.min(.73,top)-.001&&support<=.73+1e-9,
          'planet '+id+' '+mesh.name+' at '+p.x+','+p.z+' supported '+support+' of '+top)
        count++
      }
    }
    assert.ok(count>5,'planet '+id+' should include several stones')
  }
  field.dispose()
})

test('rolling contact eases onto one Ember rock, clears after cuts, and never props up a tunnel',()=>{
  const x=163.07082513349596,z=379.0442529720627
  const data=new TerrainData(-2001,new Float32Array()),cleared=new Set()
  const rise=wheelRocks(()=>data,()=>cleared,dry,intact,()=>undefined,()=>0)
  const at=offset=>rise(x,z+offset,data.height(x,z+offset),.76)
  const top=at(0)
  assert.ok(Math.abs(top-.6328157763790294)<1e-6)
  assert.ok(at(.5)>at(.75)&&at(.75)>0&&at(.5)<top)
  assert.equal(at(1.4),0)
  assert.equal(rise(x,z,data.height(x,z)-4,.76),0)
  cleared.add('40,94')
  assert.equal(at(0),0)
  cleared.clear()
  assert.equal(at(0),top)
  data.deform(x,z,13,12)
  rise.invalidate()
  assert.equal(at(0),0)
})

test('a flooded field loses tyre support and regains it as water recedes without a terrain edit',()=>{
  const data=new TerrainData(2841,new Float32Array(289*265)),cleared=new Set()
  let water=-10000,seconds=0
  const rise=wheelRocks(()=>data,()=>cleared,()=>water,intact,()=>undefined,()=>seconds)
  const x=553,z=-195,floor=data.height(x,z)
  const at=()=>rise(x,z,floor,.76)
  const dryHeight=at()
  assert.ok(dryHeight>.05)
  water=floor+5
  seconds+=2
  assert.equal(at(),0)
  water=-10000
  seconds+=2
  assert.equal(at(),dryHeight)
})
