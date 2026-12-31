import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Basalt} from '../src/basalt.js'
import {magma} from '../src/magma.ts'
import {phaseView,snowTint} from '../src/phase-view.ts'
import {receiveNearby} from '../src/fluid-link.js'
import {column,weatherChart} from '../src/regions.js'
import {fronts,drift} from '../src/fronts.js'
import {climate} from '../src/climate.ts'
import {burner,backpack} from '../src/burner.ts'
import * as T from 'three'

test('Frostfall ignores flow-only updates when refreshing snow coverage',()=>{
  const state={id:2,revision:0,water:new Map(),lidsChanged:0}
  const sync=(pack,h=0)=>receiveNearby(state,{water:[[[2,2,1,h,pack,0,0,1,0,0]],[]],lava:[[],[]]})
  sync(.003)
  const revision=state.snowRevision
  sync(.003,1)
  assert.equal(state.snowRevision,revision)
  sync(0,1)
  assert.equal(state.snowRevision,revision+1)
  receiveNearby(state,{water:[[],[...state.water.keys()]],lava:[[],[]]})
  assert.equal(state.snowRevision,revision+2)
})

test('Frostfall coats the cap once per weather sample, skips steep ice and restores exposed colours',()=>{
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([0,2,0,0,1,0,0,-2,0],3))
  g.setAttribute('normal',new T.Float32BufferAttribute([0,1,0,1,0,0,0,-1,0],3))
  g.setAttribute('color',new T.Float32BufferAttribute([.5,.6,.7,.3,.4,.5,.1,.2,.3],3))
  const original=g.attributes.color.array.slice()
  let samples=0,depth=1
  const state={revision:0,cover(){samples++;return depth}}
  snowTint(g,state,6)
  const {color,snowDepth}=g.attributes
  assert.equal(samples,4)
  assert.equal(g.attributes.uv,undefined)
  assert.equal(snowDepth.getX(0),Math.fround(.86))
  assert.deepEqual(color.array.slice(3),original.slice(3))
  assert.ok(color.getX(0)>.5&&color.getZ(0)<.9)
  snowTint(g,state,11.5)
  assert.equal(samples,4)
  assert.equal(color.version,1)
  depth=.5
  state.revision++
  snowTint(g,state,11.5)
  assert.equal(snowDepth.getX(0),Math.fround(.43))
  depth=0
  snowTint(g,state,12)
  assert.deepEqual(color.array,original)
  assert.equal(samples,12)
  g.dispose()
})

test('Frostfall hides sea, lid and film tiles and keeps pools on separate ledges',()=>{
  const scene=new T.Scene(),water=new T.MeshStandardMaterial(),view=phaseView(scene,undefined,water)
  const cells=[{x:2,z:2,bed:-50,h:50.6,lid:false},{x:6,z:2,bed:2,h:.001,lid:true},{x:6,z:6,bed:1.4,h:.75,lid:true}]
  const lookup=(x,z)=>cells.find(c=>c.x===x&&c.z===z)
  const state={id:2,revision:0,water:cells,lookup,rock:{revision:0,stoneRevision:0,layers:[]}}
  const mesh=scene.getObjectByName('Runoff and trapped pools')
  try{
    cells.push({x:2,z:10,bed:12,h:.019,lid:false,foam:0})
    view.update(state,0,0,null)
    assert.equal(mesh.visible,false)
    cells.push({x:2,z:6,bed:5,h:.3,lid:false,foam:0})
    state.revision++
    view.update(state,0,0,null)
    assert.ok(mesh.visible)
    const {attributes:{position:p},drawRange}=mesh.geometry
    for(let i=0;i<drawRange.count;i++)assert.ok(Math.abs(p.getY(i)-5.303)<1e-5)
    assert.equal(cells[1].h,.001)
    assert.equal(cells[3].h,.019)
    cells[3].h=.02
    state.revision++
    view.update(state,0,0,null)
    const {attributes:{position:points},drawRange:range}=mesh.geometry
    const levels=new Set()
    for(let i=0;i<range.count;i++)levels.add(Math.round(points.getY(i)*1000))
    assert.deepEqual(levels,new Set([5303,12023]))
  }finally{view.dispose();water.dispose()}
})

test('the molten sheet stays complete across re-sampling and releases on travel',()=>{
  const scene=new T.Scene(),view=magma(scene)
  const layer=scene.getObjectByName('Inferno • magma channels')
  const land={seed:-84477234,raw:(x,z)=>Math.hypot(x,z)<80?2:40,vertex:(x,z)=>Math.hypot(x,z)<20?2:40}
  const advance=n=>view.step(land,()=>undefined,0,0,n,.016,{layers:[]})
  try{
    for(let i=0;i<500&&!layer.visible;i++)advance(0)
    assert(layer.visible)
    const g=layer.geometry,vertices=g.drawRange.count
    assert(vertices>0&&vertices===g.userData.liveVertices)
    const data=g.attributes.position.array.slice(0,3*vertices)
    const version=g.attributes.position.version
    for(let i=0;i<500&&g.attributes.position.version===version;i++){
      advance(1)
      assert(layer.visible&&layer.geometry===g)
      assert.equal(g.drawRange.count,vertices)
    }
    assert(g.attributes.position.version>version)
    assert.deepEqual(g.attributes.position.array.slice(0,3*vertices),data)
    view.reset()
    assert(!layer.visible)
  }finally{view.dispose()}
  assert.equal(scene.children.length,0)
})

test('molten UVs advect downstream between packets and stop on pause without shifting rock',()=>{
  const scene=new T.Scene(),view=phaseView(scene),rock=new Basalt({raw:()=>35,height:()=>35})
  const layer=rock.add(2,2,4,Infinity,false,1,.1,.95)
  const state={revision:0,water:new Map(),rock}
  layer.u=1
  const tick=dt=>view.update(state,2,2,null,dt)
  try{
    tick(0)
    const mesh=scene.getObjectByName('Molten channels'),stone=scene.getObjectByName('Cooled basalt')
    assert(mesh.visible&&stone.visible)
    const uv=mesh.geometry.attributes.uv,first=uv.getX(0),revision=stone.geometry.attributes.position.version
    tick(.016)
    const next=uv.getX(0)
    assert(next<first)
    tick(0)
    assert.equal(uv.getX(0),next)
    layer.u=0
    tick(.12)
    assert.notEqual(uv.getX(0),next)
    assert.equal(stone.geometry.attributes.position.version,revision)
  }finally{view.dispose()}
  assert.equal(scene.children.length,0)
})

test('molten corners stay continuous across repeats, a late wet neighbour and a reconstructed layer',()=>{
  const scene=new T.Scene(),view=phaseView(scene),rock=new Basalt({raw:()=>36,height:()=>36})
  const a=rock.add(2,2,2,8,false,1),b=rock.add(6,2,2.1,8,false,0),c=rock.add(2,2,10,16,false,1)
  const state={revision:0,water:new Map(),rock}
  a.u=-3;b.u=-2;b.v=.125;b.heat=.78;c.u=2
  const tick=dt=>view.update(state,2,2,null,dt)
  const mesh=scene.getObjectByName('Molten channels')
  function corner(upper){
    const {position:p,uv,color}=mesh.geometry.attributes
    const values=[],tints=new Set()
    for(let i=0;i<mesh.geometry.drawRange.count;i++){
      const y=p.getY(i)
      if(p.getX(i)===4&&p.getZ(i)===4&&(y>9)===upper){
        values.push([uv.getX(i)-(4+y*.33)/23,uv.getY(i)-(4+y*.78)/23])
        tints.add(color.getY(i))
      }
    }
    assert.equal(tints.size,1)
    assert.equal(values.length,upper?2:4)
    for(const value of values)for(let k=0;k<2;k++){
      const d=value[k]-values[0][k]
      assert(Math.abs(d-Math.round(d))<.00001,'corner phase mismatch')
    }
    return values[0]
  }
  try{
    for(let i=0;i<150;i++)tick(.05)
    b.depth=1;rock.revision++
    tick(.05)
    const lower=corner(false),upper=corner(true)
    assert(Math.abs(lower[0]-upper[0])>.1)
    for(let i=0;i<450;i++){tick(.05);corner(false)}
    const before=corner(false)
    rock.restore(rock.rows())
    tick(0)
    assert.deepEqual(corner(false),before)
    for(const s of rock.layers)s.depth=0
    rock.revision++;tick(.05)
    assert.equal(mesh.visible,false)
  }finally{view.dispose()}
})

test('Inferno reservoirs spill through a submerged passage without flooding the rock above',()=>{
  const rock=new Basalt({raw:()=>38,height:()=>38})
  rock.add(2,2,5,Infinity,true)
  const passage=rock.add(6,2,-4,8)
  const next=rock.add(10,2,0,Infinity)
  const isolated=rock.add(14,2,-16,-4)
  const perched=rock.add(6,6,9,Infinity,true)
  assert.equal(perched.links.length,0,'a high sill must block the vent')
  rock.step(.1)
  assert.ok(passage.depth>0)
  assert.equal(next.depth,0)
  for(let i=0;i<600;i++)rock.step(.1)
  assert.ok(next.rock+next.depth>0,'the first chamber spilled into its neighbour')
  assert.ok(passage.low+passage.depth+passage.rock<=8.00001)
  assert.equal(isolated.depth+isolated.rock,0)
  assert.ok(Math.abs(rock.injected-16*(next.rock+next.depth+passage.depth+passage.rock))<1e-7)
})

test('planet climates respond to wind and keep distinct cloud cover',()=>{
  const model=climate(new T.Scene())
  const dry={...model(-101,1,12,.1,1)}
  const snow={...model(-102,2,12,.1,1)}
  // An individual pass over Ember can now be cloudier than a clear patch
  // on Frostfall. Compare their prevailing weather along the same route.
  const mean=id=>Array.from({length:100},(_,i)=>
    model(-100-id,id,12,0,1,i*31,i*367,i*121,53000,false,i*31).cover
  ).reduce((a,b)=>a+b)/100
  assert(mean(2)>mean(1)+.13)
  assert(dry.base>snow.base+180)
  const moving={...model(-102,2,12,.1,1)}
  const still={...model(-102,2,12,.4,0)}
  assert.equal(moving.x,still.x)
  assert.notEqual(model(-102,2,12,.4,1).x,still.x)
})

test('five minutes of level Home cruise crosses open, layered and storm regions below the deck',()=>{
  const model=climate(new T.Scene()),radius=333000/(2*Math.PI)
  const skies=new Set(),strikes=new Set()
  for(let i=0;i<=300;i++){
    const t=1500+i,x=660,z=-780-i*185
    const a=model(2841,0,12,.05,1,t,x,z,radius,false,t)
    skies.add(a.name)
    assert(a.base>=465&&a.base<600&&a.top>a.base)
    assert(Math.abs(a.precip-a.rain)<1e-6)
    if(a.strike)strikes.add(a.strike.id)
  }
  for(const s of ['clear','fair','cloudy','rain','drizzle','storm'])assert.ok(skies.has(s),s)
  assert.ok(strikes.size>0)
})

test('the distant shower, rain at the pilot, and late join share the same map',()=>{
  const radius=333000/(2*Math.PI)
  const get=x=>climate(new T.Scene())(2841,0,12,0,1,150,x,-780,radius,false,150)
  const a=get(4460),b=get(660),core=column(a,660,-780)
  assert.equal(a.rain,0)
  assert.equal(core.precip,b.rain)
  assert.equal(core.base,b.base)
  const render=weatherChart(),chart=render(a,4460,-780)
  assert.ok(chart.data.some((v,i)=>i%4===3&&v>235))
  assert.equal(chart.data.length,16384)
  const live=get(166499),wrapped=get(-166501)
  for(const k of ['base','depth','cover','form','precip'])assert.ok(Math.abs(live[k]-wrapped[k])<1e-7,k)
})

test('each planet has its own layer and scale, with airspace for low flight',()=>{
  const model=climate(new T.Scene()),profiles=new Set()
  for(let id=0;id<7;id++){
    for(const t of [0,150,3200,196000]){
      const a=model(id?-7000-id:2841,id,8,.05,1,t,105,503,53000,false,t)
      profiles.add(a.layout.slice(0,4).join('/'))
      assert(a.base>425&&a.top>=a.base+70)
    }
  }
  assert.equal(profiles.size,7)
})

test('both pilot lights point down and throttle up while rear engines point aft',()=>{
  const root=new T.Group(),fire=backpack(root)
  fire(.1,0,false,true,'sodium')
  assert.equal(root.children.length,2)
  const [a,b]=root.children
  const tip=o=>o.localToWorld(new T.Vector3(0,1,0))
  const idle=tip(a)
  assert(idle.y<0&&idle.y>-.2)
  assert(tip(b).y<0&&tip(b).y>-.2)
  fire(1,.3,true,true,'sodium')
  assert(tip(a).y< -1)
  assert(tip(b).y< -1)
  burner(root,0,0,0,true)('afterburner',1,1,6,'gas')
  assert(tip(root.children[2]).z>5)
})

test('the same front is present across cameras, climates and a wrapped longitude',()=>{
  const radius=333000/(2*Math.PI)
  const sample=(x,t)=>fronts(2841,radius,x,-780,t)
  const storm=sample(660,150)
  assert.equal(storm.rain,1)
  assert.equal(sample(660,0).rain,0)
  assert.equal(sample(660,390).rain,0)
  assert.equal(sample(4460,150).rain,0)
  assert.equal(sample(660,180).near[0].key,storm.near[0].key)
  assert.notEqual(sample(660,180).near[0].x,storm.near[0].x)
  for(const x of [-166500,-2100,660,166499]){
    const a=sample(x,150),b=sample(x+333000,150)
    assert.ok(Math.abs(a.rain-b.rain)<1e-8)
    assert.equal(a.near[0]?.key,b.near[0]?.key)
  }
  const model=climate(new T.Scene()),other=climate(new T.Scene())
  model(2841,0,11,.1,1,0,660,-780,radius)
  const a=model(2841,0,12,.1,1,150,660,-780,radius,false,150)
  const b=other(2841,0,17.9,0,1,150,660,-780,radius,false,150)
  for(const key of ['near','x','z','rain','wetness','flow'])assert.deepEqual(a[key],b[key])
  assert.ok(model(2841,0,12,.1,1,10.3,660,-780,radius,false).flash>0)
  assert.equal(model(2841,0,12,.1,1,10.3,660,-780,radius,true).flash,0)
  for(const id of [1,2,3,4,5,6]){
    const samples=Array.from({length:145},(_,i)=>fronts(-2000-id,radius,0,0,i*5))
    const expected=id===2?'snow':id===1||id===4?'dust':'rain'
    assert.ok(samples.some(s=>s[expected]>.01))
    for(const k of ['snow','dust','rain'])if(k!==expected)assert.ok(samples.every(s=>!s[k]))
  }
})

test('wind has gentle lateral authority in flight and none during touchdown or orbit',()=>{
 const at=(above,y,wind=1)=>drift(2841,333000/(2*Math.PI),660,-780,150,wind,above,y)
 for(const v of [at(5,40),at(900,910),at(50,85,0)])assert.deepEqual(v,{x:0,z:0})
 const {x,z}=at(50,85)
 assert.ok(Math.hypot(x,z)>.1&&Math.hypot(x,z)<2)
})
