import './fixture.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene,PerspectiveCamera,Vector3} from 'three'
const {groveAction,groveFrame,groveStep,harvestGrove,irrigation,tendBank,validGrove}=await import('../server/oasis-grove.mjs')
const {createGroveView,crownCondition}=await import('../src/oasis-grove-view.js')
const {treeModel}=await import('../src/tree-models.ts')
const {shapes}=await import('../src/forest.ts')
const {cellId}=await import('../src/cave-water.ts')
const {soilMap}=await import('../src/oasis-soil.js')
const {water:realWater}=await import('../server/oasis-water.mjs')
const {Game,firstWorld,cutterPose}=await import('../dist-server/index.mjs')
const {cutResource}=await import('../server/industry.mjs')

test('a wild stump gives exactly one species root and rejects a simultaneous old strike',()=>{
  const game=new Game(firstWorld()),w=game.world(0)
  const p=game.create('Forester','#aabbcc',0)
  game.connect(p.id)
  const active=game.active.get(p.id)
  active.held=false
  game.action(p.id,{op:'scanOre',planet:0,seq:1})
  const tree=game.frame(p.id).industry.guide.find(t=>t.item==='timber')
  Object.assign(p,{x:tree.x,y:tree.y,z:tree.z+4})
  const cut=(pitch,press)=>cutResource(game,w,p,cutterPose('Pilot',p,0,pitch),active,press,undefined,.1)
  const trunk=w.prospect.target(cutterPose('Pilot',p,0,0),0)
  for(let i=0;i<trunk.health;i++)assert.equal(cut(0,i),'cut')
  assert.ok(!p.roots?.[tree.size])
  game.s.tick=80
  assert.equal(cut(-.32,10),'cut')
  const stale=w.prospect.target(cutterPose('Pilot',p,0,-.32),4)
  assert.equal(stale.kind,'stump')
  assert.equal(cut(-.32,11),'cut')
  assert.equal(w.prospect.strike(stale,4),undefined)
  assert.deepEqual(p.roots,{[tree.size]:1})
  const copy=new Game(structuredClone(game.snapshot()))
  assert.equal(copy.s.players[p.id].roots[tree.size],1)
  assert.equal(copy.world(0).prospect.target(cutterPose('Pilot',p,0,-.32),4),undefined)
})

test('five lunar plantings share one 5 kL delivery through a restart on the built multiplayer server',()=>{
  let game=new Game(firstWorld()),w=game.world(7)
  const p=game.create('Planter','#aabbcc',1)
  game.connect(p.id)
  Object.assign(p,{planet:7,yaw:0,roots:{oak:5}})
  game.active.get(p.id).held=false
  assert.ok(w.dig(102,102,7,2.3))
  assert.equal(realWater.transfer(game,7,102,100,102,5000,'pipe'),5000)
  game.action(p.id,{op:'oasis',action:'start',planet:7,seq:1})
  for(const x of [96,99,102,105,108]){
    Object.assign(p,{x,z:109,y:w.terrain.height(x,109)})
    game.s.tick+=6
    assert.equal(game.frame(p.id).oasis.plantHere.irrigated,true)
    game.action(p.id,{op:'oasis',action:'plant',species:'oak',planet:7,yaw:0,seq:game.s.tick})
  }
  assert.deepEqual(p.roots,{})
  game.disconnect(p.id)
  // Advance the real local surface in 10 Hz substeps. Drive only this
  // planet's hydraulic and grove clocks to keep the hour-long test short.
  for(let i=1;i<=3600;i++){
    game.s.tick=(i+2)*20
    w.local.step(1,i,12)
    groveStep(game,realWater)
    if(i===1793){
      game=new Game(structuredClone(game.snapshot()))
      w=game.world(7)
      assert.ok(validGrove(w.p))
    }
  }
  const volume=()=>[...w.local.water.values()].reduce((s,c)=>s+c.h*16000,0)
  assert.ok(Math.abs(volume()-2500)<.01)
  assert.ok(w.p.grove.trees.every(t=>t.litres===500&&t.irrigated))
  assert.equal(game.s.players[p.id].oasisGoals[4],5)
  game.s.tick+=20;groveStep(game,realWater)
  assert.ok(Math.abs(volume()-2500)<.01)
  game.connect(p.id)
  assert.equal(game.frame(p.id).oasis.trees.length,5)
  const pilot=game.s.players[p.id],a=game.active.get(p.id)
  Object.assign(pilot,{x:102,z:110,y:w.terrain.height(102,106)})
  a.held=false
  const pose=cutterPose('Pilot',pilot,0,0)
  const target=w.prospect.target(pose,game.s.tick/20)
  assert.equal(target.id,w.p.grove.trees[2].id)
  for(let i=0;i<target.health;i++)assert.equal(cutResource(game,w,pilot,pose,a,i,undefined,.1),'cut')
  assert.ok(w.p.grove.trees[2].stump)
  assert.equal(w.p.grove.trees[2].litres,0)
  for(const n of [11,12])assert.equal(cutResource(game,w,pilot,cutterPose('Pilot',pilot,0,-.32),a,n,undefined,.1),'cut')
  assert.equal(w.p.grove.trees.length,4)
  assert.deepEqual(pilot.roots,{oak:1})
  assert.equal(game.s.players[p.id].oasisGoals[4],5)
})

function fixture(){
  const p={id:'pilot',planet:7,x:2,y:1,z:5,yaw:0,roots:{oak:24,jacaranda:3},packL:250}
  const w={p:{id:7,buildings:[]},terrain:{height:(x,z)=>x===2&&z===-2?0:1,protected:()=>false},
    local:{rock:{floor:()=>-Infinity}},opened:()=>false,ice:()=>-Infinity,
    solid:(x,y,z)=>y<=w.terrain.height(x,z),prospect:{setGrove(){},roadTrees:()=>[],roadStumps:()=>[]}}
  const events=[],a={held:false,input:{yaw:0},pitch:-.52}
  const g={world:()=>w,land:new Map([[7,w]]),s:{tick:0,nextId:1,players:{pilot:p},fleet:{}},
    industryEvents:[],active:new Map([[p.id,a]]),oasisCredit:(id,key,n)=>events.push([id,key,n]),
    oasisMature:id=>events.push([id,'mature',1]),oasisCrew:()=> 'crew',
    oasisOnline:()=>['crew','pilot'].some(id=>g.active.has(id))}
  const water={litres:0,level:(g,id,x,z)=>x===2&&z===-2&&water.litres>0?.5:-Infinity,
    transfer(g,id,x,y,z,amount,kind){
      assert.equal(kind,'irrigate');assert.equal(id,7)
      assert.ok(Number.isInteger(amount)&&amount<0)
      const actual=Math.min(-amount,water.litres)
      water.litres-=actual
      return -actual
    }}
  function plant(x=2,z=2,species='oak'){
    p.x=x;p.z=z+3;g.s.tick+=6
    groveAction(g,p,{action:'plant',planet:7,yaw:0,species},water)
    return w.p.grove.trees.at(-1)
  }
  function spray(){
    p.x=2;p.z=5
    while(p.packL>0){
      g.s.tick+=4
      groveAction(g,p,{action:'spray',planet:7,yaw:0,pitch:-Math.atan(1.73/3)},water)
    }
  }
  function step(n){
    g.s.tick-=g.s.tick%20
    for(let i=0;i<n;i++){g.s.tick+=20;groveStep(g,water)}
  }
  return {p,w,g,a,events,water,step,spray,plant}
}

test('a breach hides cultivated trunks and stumps from bumpers and cutters until repaired',()=>{
  const w=new Game(firstWorld()).world(7)
  const x=102,z=106,y=w.terrain.height(x,z)
  const site={...fixture().plant(),x,y,z,litres:500}
  w.prospect.setGrove([site])
  const cell=[Math.floor(x/4),Math.floor((y-.001)/4),Math.floor(z/4)]
  const key=cellId(...cell)
  assert.ok(!w.cells.has(key))
  for(const stump of [false,true]){
    Object.assign(site,{stump,litres:stump?0:500})
    const pose=cutterPose('Pilot',{x,y,z:z+4},0,stump?-.32:0)
    const road=()=>w.prospect[stump?'roadStumps':'roadTrees'](x,z,1,0).some(q=>q.tree.key===site.id)
    const aim=()=>w.prospect.target(pose,0)
    assert.ok(road())
    const before=aim()
    assert.equal(before.id,site.id)
    w.cells.set(key,[...cell,-10000])
    assert.ok(!road())
    assert.notEqual(aim()?.id,site.id)
    assert.equal(w.prospect.strike(before,0),undefined)
    w.cells.delete(key)
    assert.ok(road())
    assert.equal(aim()?.id,site.id)
    assert.equal(site.wear,0)
  }
})

test('one root per successful planting and one maturity credit across harvest and regrowth',()=>{
  const {p,w,g,water,events,spray,plant,step}=fixture()
  const t=plant(2,2,'jacaranda')
  assert.equal(p.roots.jacaranda,2)
  assert.throws(()=>plant(2,2,'jacaranda'),/room/)
  assert.equal(p.roots.jacaranda,2)
  spray()
  assert.equal(t.litres,250)
  p.packL=250;spray()
  assert.equal(t.litres,500)
  harvestGrove(g,w,p,{id:t.id,kind:'tree'})
  assert.equal(t.litres,0);assert.equal(t.stump,true)
  water.litres=900
  step(3600)
  assert.equal(water.litres,400)
  assert.equal(t.stump,false);assert.equal(t.litres,500)
  assert.equal(events.filter(e=>e[1]==='mature').length,1)
  harvestGrove(g,w,p,{id:t.id,kind:'tree'})
  harvestGrove(g,w,p,{id:t.id,kind:'stump',shape:{species:t.species}})
  assert.equal(p.roots.jacaranda,3)
  assert.equal(w.p.grove.trees.length,0)
  assert.equal(validGrove(w.p),true)
})

test('spray shares one pack equally, reallocates a finishing share, wets ground and never revives dead wood',()=>{
  const {p,w,g,water,spray,plant}=fixture()
  const trees=[[2,2],[-1,2],[5,2],[2,-1],[2,5]].map(([x,z])=>plant(x,z))
  spray()
  assert.deepEqual(trees.map(t=>t.litres),[50,50,50,50,50])
  trees[0].litres=490;p.packL=250;spray()
  assert.deepEqual(trees.map(t=>t.litres),[500,110,110,110,110])
  trees[1].dead=true;p.packL=30;spray()
  assert.deepEqual(trees.map(t=>+t.litres.toFixed(8)),[500,110,120,120,120])
  assert.equal(water.litres,0)
  assert.ok(w.p.grove.soil.some(s=>s.wet===1))
  const f=groveFrame(g,p,water)
  assert.equal(f.sprays.length,1)
  assert.ok(!('planterId' in f.trees[0]))
  assert.equal(f.sprays[0].actor,p.id)
  assert.equal(p.packL,0)
})

test('one hour, five roots and a 50 kL pond preserve every litre across a save and an empty-server interval',()=>{
  const {w,g,water,plant,step,events}=fixture()
  water.litres=50000
  for(const x of [-4,-1,2,5,8])plant(x,2)
  g.active.clear()
  step(71)
  w.p=JSON.parse(JSON.stringify(w.p))
  assert.equal(validGrove(w.p),true)
  step(1729)
  assert.equal(water.litres,48750)
  assert.ok(w.p.grove.trees.every(t=>Math.abs(t.litres-250)<1e-6))
  step(1800)
  assert.equal(water.litres,47500)
  assert.equal(events.filter(e=>e[1]==='mature').length,5)
  step(30)
  assert.equal(water.litres,47500)
  const invalid=structuredClone(w.p)
  invalid.grove.trees[0].species='constructor'
  assert.throws(()=>validGrove(invalid))
  assert.ok(validGrove({id:2}))
})

test('a finite last litre reaches the same five neighbouring roots equally',()=>{
  const {w,water,plant,step}=fixture()
  water.litres=1
  for(const x of [-4,-1,2,5,8])plant(x,2)
  step(30)
  assert.equal(water.litres,0)
  for(const t of w.p.grove.trees)assert.ok(Math.abs(t.litres-.2)<1e-8)
})

test('a high bank, a ridge, ice and a sealed tunnel cannot supply irrigation',()=>{
  const {g,w,water}=fixture(),t={x:2,z:6,y:2.5}
  water.litres=10
  assert.ok(irrigation(g,w,t,water))
  assert.equal(irrigation(g,w,{...t,y:2.51},water),undefined)
  assert.equal(irrigation(g,w,{...t,z:6.01},water),undefined)
  w.terrain.height=(x,z)=>z===3?3:0
  assert.equal(irrigation(g,w,t,water),undefined)
  w.terrain.height=()=>0;w.ice=()=>2
  assert.equal(irrigation(g,w,t,water),undefined)
  w.ice=()=>-Infinity;w.terrain.height=()=>1
  assert.equal(irrigation(g,w,t,water),undefined)
})

test('a dry weekend stops at 46 h, overlapping crew time counts once, water rescues a living veteran only',()=>{
  const {p,a,g,w,water,step,plant}=fixture()
  const t=plant()
  t.age=1e6;t.litres=500;t.credited=true;t.dry=46*3600-1
  g.active.clear();g.active.set('other',{})
  step(100)
  assert.equal(t.dry,46*3600);assert.equal(t.dead,false)
  g.active.set(p.id,a);g.active.set('crew',{})
  step(1800)
  assert.equal(groveFrame(g,p,water).risk.remaining,5400)
  w.p.grove=structuredClone(w.p.grove)
  const saved=w.p.grove.trees[0]
  g.active.clear();step(120);assert.equal(saved.dry,t.dry)
  water.litres=1;step(301)
  assert.equal(saved.dead,false);assert.equal(saved.dry,0);assert.equal(saved.stress,0)
  assert.ok(saved.age>1e6);assert.equal(water.litres,1)
  saved.dry=48*3600-1;g.active.set('crew',{});water.litres=0
  step(1);assert.equal(saved.dead,true)
  water.litres=500;step(30)
  assert.equal(saved.dead,true);assert.equal(water.litres,500)
})

test('all planted species preserve woody silhouettes at all distances after death',()=>{
  for(const species of Object.keys(shapes))for(const level of [0,1,2]){
    const shape=treeModel(species,0,level)
    const {uv}=shape.attributes
    const old=shape.index.count
    crownCondition({litres:500,age:100000,stress:1,dead:true}).prepare(shape)
    assert.ok(shape.index.count>0&&shape.index.count<old,species+' level '+level)
    assert.ok(shape.index.array.every(i=>uv.getX(i)===0),species)
    shape.dispose()
  }
})

test('tended soil, a planted crown, hose and preview render from the same multiplayer frame and release on travel',()=>{
  const {g,w,p,water,plant,spray}=fixture()
  plant();spray()
  for(let i=0;i<100;i++)tendBank(g,7,2,-2)
  assert.equal(w.p.grove.soil.filter(s=>s.bank).length,1)
  const scene=new Scene(),camera=new PerspectiveCamera()
  camera.position.set(2,2,6)
  const world={bedAt:w.terrain.height,water:()=>-Infinity,ice:{top:w.ice},caves:{opened:()=>false},
    terrainVersion:()=>0,prospect:w.prospect}
  const mask=soilMap()
  assert.ok(mask.data.some((v,i)=>i%4===2&&v>0))
  const view=createGroveView(scene,world)
  scene.userData.oasisMode='plant'
  const frame={planet:7,pilots:[p],oasis:groveFrame(g,p,water)}
  view.sync(frame)
  view.draw(camera,2,false,new Map([[p.id,{pos:new Vector3(p.x,p.y,p.z),yaw:0}]]))
  assert.ok(scene.children.some(m=>m.name.startsWith('Forest / oak')&&m.count>0))
  assert.ok(scene.children.some(m=>m.name==='Oasis · spray and refill'&&m.count>0))
  assert.ok(scene.children.some(m=>m.name==='Oasis · new grass'&&m.count>0))
  assert.ok(scene.children.some(m=>m.name==='Oasis · planting and spray area'&&m.visible))
  view.sync({planet:1,oasis:{trees:[],soil:[]}})
  view.draw(camera,3,true,new Map())
  assert.ok(!scene.children.some(m=>m.visible))
  view.dispose()
  assert.equal(scene.children.length,0)
})
