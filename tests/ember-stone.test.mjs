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
const {stone,lunarCover}=await import('../src/field-tile.ts')
const {profiles,createDrive,stepDrives}=await import('../src/driving.ts')
const dry=()=>-10000,intact=()=>false
test('a lunar deck covers scatter and cutter hits until dismantled, without consuming stone',()=>{
  const scene=new T.Scene(),data=new TerrainData(-7707,new Float32Array())
  const cleared=new Set(),parts=[],cover=lunarCover(()=>parts)
  const field=livingField(scene,dry,intact,false,undefined,undefined,cover)
  const rise=wheelRocks(()=>data,()=>cleared,dry,intact,()=>undefined,()=>0,undefined,undefined,cover)
  // The 44 m deck and eye used by the family outpost browser journey.
  const pad={k:14,x:90,z:48,y:64.5,hp:100,lunar:true},eye=new T.Vector3(90,65.7,74)
  const draw=()=>field.draw(data,cleared,eye,.02,{x:0,z:0,gust:0},false,false,[])
  function roots(){
    draw()
    const deck=[],edge=[]
    for(const mesh of scene.children){
      const a=mesh.instanceMatrix.array
      for(let i=0;i<mesh.count;i++){
        const [x,y,z]=a.slice(i*16+12,i*16+15)
        const d=Math.max(Math.abs(x-pad.x),Math.abs(z-pad.z))
        if(d<22+Math.SQRT2*a[i*16+5])deck.push({x,y,z,name:mesh.name})
        else if(d<30)edge.push({x,y,z,name:mesh.name})
      }
    }
    return {deck,edge}
  }
  for(let i=0;i<10;i++)draw()
  const before=roots()
  assert.ok(before.deck.length>30&&before.edge.length>0)
  const target=p=>rise.target(p.x,72,p.z,0,-1,0,16)?.id
  const rock=before.deck.find(p=>target(p))
  const id=target(rock)
  assert.match(id,/^f:/)
  parts.push(pad)
  assert.deepEqual(roots(),{deck:[],edge:before.edge})
  assert.equal(target(rock),undefined)
  pad.hp=0
  assert.deepEqual(roots(),before)
  parts[0]={...pad,hp:100,y:44} // An underground deck leaves the surface alone.
  assert.deepEqual(roots(),before)
  parts[0]={...pad,hp:100}
  assert.deepEqual(roots().deck,[])
  parts.pop()
  assert.deepEqual(roots(),before)
  assert.equal(target(rock),id)
  assert.equal(cleared.size,0)
  field.dispose()
})

test('tyre support matches full-size field instances on all seven planets',()=>{
  let data
  const cleared=new Set(),rise=wheelRocks(()=>data,()=>cleared,dry,intact,()=>undefined,()=>0)
  const scene=new T.Scene(),field=livingField(scene,dry,intact)
  const eye=new T.Vector3(561,0,-194),matrix=new T.Matrix4()
  let large=0,tall=0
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
        // Small scatter keeps its soft shoulder centred on the rock.
        // On a large stone, test the actual peak instead of the empty
        // corner of its enclosing box. Higher spires stop the hull.
        const p=box.getCenter(new T.Vector3()),root=new T.Vector3().setFromMatrixPosition(matrix)
        p.y=box.max.y
        const bed=data.height(root.x,root.z),radius=profiles.Kudu.radius
        const height=root.y+matrix.elements[5]*box.max.y-bed
        if(height>radius){
          if(height>2.5*radius){
            assert.ok(rise.blocked(root.x,bed,root.z,0,profiles.Kudu))
            tall++
            continue
          }
          const attr=mesh.geometry.getAttribute('position')
          for(let j=0;j<attr.count;j++)if(attr.getY(j)===box.max.y){p.fromBufferAttribute(attr,j);break}
          large++
        }
        p.applyMatrix4(matrix)
        const floor=data.height(p.x,p.z),top=p.y-floor
        if(top<.1)continue
        const support=rise(p.x,p.z,floor,radius)
        assert.ok(support>=top-.001,
          'planet '+id+' '+mesh.name+' at '+p.x+','+p.z+' supported '+support+' of '+top)
        count++
      }
    }
    assert.ok(count>5,'planet '+id+' should include several stones')
  }
  assert.ok(large>0&&tall>0)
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

const {homeStones}=await import('../src/stone-sites.ts')
const {islandGroves}=await import('../src/coast.ts')

function peak(geometry,transform){
  const attr=geometry.getAttribute('position'),point=new T.Vector3(),highest=new T.Vector3(0,-Infinity,0)
  for(let i=0;i<attr.count;i++){
    point.fromBufferAttribute(attr,i).applyMatrix4(transform)
    if(point.y>highest.y)highest.copy(point)
  }
  return highest
}

test('Home boulders use their actual tilted mesh, rounded approach, and exposed terrain only',()=>{
  const data=new TerrainData(2841,new Float32Array(289*265)),cleared=new Set()
  const root={x:854.29412457,z:486.32151043},r=profiles.Pangolin.radius
  let hole=false
  const opened=(x,z)=>hole&&Math.hypot(x-root.x,z-root.z)<.1
  const rise=wheelRocks(()=>data,()=>cleared,dry,opened,()=>undefined,()=>0)
  const geometry=rockMesh(specimens.stone),instances=[]
  homeStones(6,3,data,cleared,opened,(matrix,visible)=>{if(visible)instances.push(matrix.clone())})
  const target=instances.find(m=>Math.abs(m.elements[12]-root.x)<.001)
  assert.ok(target)
  const {x,y,z}=peak(geometry,target)
  const floor=data.height(x,z),contact={}
  assert.ok(y-floor>1.45&&z-root.z>1)
  const support=()=>rise(x,z,floor,r,contact)
  assert.ok(Math.abs(support()+floor-y)<1e-6)
  assert.ok(contact.large)
  assert.equal(rise.blocked(root.x,floor,root.z,0,profiles.Pangolin),false)
  assert.equal(rise.plate(root.x,root.z-2,r),-Infinity)
  const tangent=rise.plate(root.x,root.z-2,r,true)
  assert.ok(tangent>data.height(root.x,root.z-2)+.25)
  assert.equal(rise.plate(root.x,root.z-3,r,true),-Infinity)
  assert.equal(rise(x,z,floor-4,r,contact),0)
  assert.equal(contact.large,false)
  // Removing the root must also drop overhanging tread contacts.
  assert.ok(rise.plate(root.x,root.z+2,r,true)>-Infinity)
  cleared.add(key(Math.floor(root.x/4),Math.floor(root.z/4)))
  assert.equal(support(),0)
  assert.equal(rise.plate(root.x,root.z+2,r,true),-Infinity)
  cleared.clear()
  assert.ok(support()>1.45)
  hole=true
  rise.invalidate()
  assert.equal(support(),0)
  hole=false
  data.deform(root.x,root.z,12,10)
  rise.invalidate()
  assert.equal(rise(x,z,data.height(x,z),r),0)
  geometry.dispose()
})

test('a high face stops the bumper, permits withdrawal and disappears on clearing',()=>{
  const data=new TerrainData(2841,new Float32Array(289*265)),cleared=new Set()
  const rise=wheelRocks(()=>data,()=>cleared,dry,intact,()=>undefined,()=>0)
  const x=843.94753,z=297.81924,y=data.height(x,z),p=profiles.Pangolin
  assert.equal(rise(x,z,y,p.radius),0)
  assert.equal(rise(x,z,y,p.radius,{},y),0)
  assert.equal(rise.plate(x,z,p.radius,false,y+.65),-Infinity)
  // The same rock can catch a falling vehicle. Its tilted face slopes
  // away from the highest vertex. Test the local landing and settling.
  const contact={},lift=rise(x,z,y,p.radius,contact,y+4)
  assert.ok(lift>1.6&&lift<1.7&&contact.large)
  assert.equal(rise.plate(x,z,p.radius,true,y+lift),y+lift)
  const belly=rise.plate(x,z,p.radius,false,y+4)
  assert.ok(belly>y+1.5&&belly<y+lift)
  assert.equal(rise.plate(x,z,p.radius,false,belly),belly)
  assert.equal(rise.blocked(x,y,z-4.75,0,p),true)
  assert.equal(rise.blocked(x,y,z-4.75,Math.PI/2,p),false)
  assert.equal(rise.blocked(x,y+3,z,0,p),false)
  assert.equal(rise.blocked(x,y-4,z,0,p),false)
  const previous={x,y,z:z-4,yaw:0}
  assert.equal(rise.blocked(x,y,z-4.1,0,p,previous),false)
  assert.equal(rise.blocked(x,y,z-3.9,0,p,previous),true)
  cleared.add(key(Math.floor(x/4),Math.floor(z/4)))
  assert.equal(rise.blocked(x,y,z-4.75,0,p),false)
})

test('a Pangolin landing from above settles on a high rock and drives off',()=>{
  const data=new TerrainData(2841,new Float32Array(289*265)),cleared=new Set()
  const x=843.94753,z=297.81924,y=data.height(x,z)
  const rockRise=wheelRocks(()=>data,()=>cleared,dry,intact,()=>undefined,()=>0)
  for(const height of [5,50]){
    const body=createDrive('Pangolin',x,y+height,z,0)
    const driver={body,rockRise,throttle:0,brake:true,steer:0,clear:()=>true,
      sample:(x,_y,z)=>({floor:data.height(x,z)})}
    for(let i=0;i<300;i++){
      stepDrives([driver],0)
      assert.ok(body.y>y+.75,'chassis sank through the top')
    }
    assert.ok(body.grounded)
    assert.equal(body.land,1)
    driver.brake=false
    driver.throttle=-1
    for(let i=0;i<200&&body.z>z-6;i++)stepDrives([driver],0)
    assert.ok(body.z<=z-6)
  }
})

test('coastal basalt and frontier ridges keep one contact profile for headless and drawn terrain',()=>{
  const data=new TerrainData(2841,new Float32Array(289*265)),cleared=new Set()
  const bed=(x,z)=>data.height(x,z),p=profiles.Pangolin
  const rise=wheelRocks(()=>data,()=>cleared,dry,intact,()=>undefined,()=>0)
  const coast=new T.Group(),far=new T.Group(),wilds=frontier()
  islandGroves()(coast,9,29,true,bed,cleared)
  wilds.populate(far,75,2,true,data,cleared)
  for(const mesh of [coast.getObjectByName('Gorge basalt'),far.getObjectByName('Mineral ridge')]){
    const matrix=new T.Matrix4()
    mesh.getMatrixAt(0,matrix)
    const root=new T.Vector3().setFromMatrixPosition(matrix)
    assert.ok(rise.blocked(root.x,bed(root.x,root.z),root.z,0,p))
    mesh.getMatrixAt(1,matrix)
    const {x,y,z}=peak(mesh.geometry,matrix)
    assert.ok(y>bed(x,z)+p.radius)
    assert.ok(Math.abs(rise.plate(x,z,p.radius,true)-y)<.001)
  }
  wilds.dispose()
})
