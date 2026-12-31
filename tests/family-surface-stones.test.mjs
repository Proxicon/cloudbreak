import assert from 'node:assert/strict'
import {test} from 'node:test'
import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import * as T from 'three'
registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL?.endsWith('.ts')&&specifier.startsWith('.')&&!/\.[jt]s$/.test(specifier))specifier+='.ts'
    return next(specifier,context)
  },
  load(url,context,next){
    if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
    return next(url,context)
  }
})
const {Game,firstWorld}=await import('../server/game.mjs')
const {actionSave,cursors,recoverActions}=await import('../server/action-save.mjs')
const {cutterPose}=await import('../src/cutter.ts')
const {harvestTicks}=await import('../src/harvest.ts')
const {wheelRocks}=await import('../src/wheel-rocks.ts')
const {Prospect,validProspect}=await import('../src/prospect.ts')
const {livingField}=await import('../src/field.ts')
const {islandGroves}=await import('../src/coast.ts')
const {frontier}=await import('../src/frontier.ts')
const {drawChunkStones}=await import('../src/stone-draw.ts')

// Unmodified Home grassland roots, selected from ordinary standing height.
const pebble={id:'f:55,68:9',x:445.144848,z:547.956439,pitch:-.292433,max:2,amount:1}
const boulder={id:'h:6,3:7',x:868.800464,z:452.821648,pitch:-.147217,max:6,amount:8}
const pose=(d,{x,z,pitch})=>cutterPose('Pilot',{x,z,y:d.height(x,z)},0,pitch)
function solo(w){
  const d=w.terrain,data=()=>d,cleared=()=>w.cleared,water=(x,z)=>w.water(x,z)
  const prospect=new Prospect({data,cleared,solid:(x,y,z)=>y<=d.height(x,z),blocked:()=>false,opened:w.opened})
  const rise=wheelRocks(data,cleared,water,w.opened,()=>undefined,()=>0,prospect.stoneGone)
  prospect.bindStones(rise)
  return {prospect,rise,water}
}
test('the live grass pebble uses the drawn triangles and leaves its neighbour in the same clearing',()=>{
  const w=new Game(firstWorld()).world(0),d=w.terrain,scene=new T.Scene()
  const {prospect:q,water}=solo(w),field=livingField(scene,water,w.opened,false,undefined,q.stoneGone)
  const p=pose(d,pebble),eye=new T.Vector3(p.x,p.y+p.eye,p.z)
  const draw=()=>field.draw(d,w.cleared,eye,.016,{x:0,z:0,gust:0},true,true,[])
  const ray=new T.Raycaster(eye,new T.Vector3(p.dx*p.flat,p.dy,p.dz*p.flat))
  const hit=q.target(p),stale=q.target(p)
  assert.equal(hit.id,pebble.id)
  assert.equal(hit.rock,'pebble')
  draw()
  const mesh=scene.getObjectByName('Habitat · trovant')
  assert.ok(ray.intersectObject(mesh)[0].point.distanceTo(hit)<.001)
  const count=z=>{
    let n=0
    for(let i=0;i<mesh.count;i++)if(Math.abs(mesh.instanceMatrix.array[i*16+14]-z)<.01)n++
    return n
  }
  assert.equal(count(hit.shape.z),1)
  const neighbour=546.869261
  assert.equal(count(neighbour),1)
  assert.equal(q.strike(hit,0).amount,0)
  assert.equal(q.strike(stale,0),undefined)
  const saved=JSON.parse(JSON.stringify(q.save()))
  assert.ok(validProspect(saved))
  assert.ok(!validProspect({...saved,stones:[...saved.stones,...saved.stones]}))
  assert.ok(!validProspect({...saved,stones:[['f:55,68:64',1]]}))
  q.restore(saved)
  const last=q.target(p)
  assert.equal(last.health,1)
  assert.equal(q.strike(last,.4).amount,1)
  draw()
  assert.equal(count(hit.shape.z),0)
  assert.equal(count(neighbour),1)
  assert.equal(w.cleared.size,0)
  const loaded=solo(w).prospect
  loaded.restore(q.save())
  assert.notEqual(loaded.target(p)?.id,hit.id)
  field.dispose()
})

test('coastal basalt and frontier ridges use stable draw slots through a cancelled pull and removal',()=>{
  const w=new Game(firstWorld()).world(0),d=w.terrain,bed=(x,z)=>d.height(x,z)
  const {prospect:q}=solo(w),coast=new T.Group(),far=new T.Group(),wilds=frontier(q.stoneGone)
  islandGroves()(coast,9,29,true,bed,w.cleared)
  wilds.populate(far,75,2,true,d,w.cleared)
  for(const [group,name,item] of [[coast,'Gorge basalt','basalt'],[far,'Mineral ridge','stone']]){
    const mesh=group.getObjectByName(name),roots=mesh.userData.positions
    const {x,z,stoneId}=roots[1],p=cutterPose('Pilot',{x,z,y:bed(x,z)+10},0,-Math.PI/2)
    const hit=q.target(p),m=new T.Matrix4(),original=new T.Matrix4()
    assert.equal(hit.id,stoneId)
    assert.equal(hit.item,item)
    mesh.getMatrixAt(1,original)
    const pull={hit,x:hit.x,y:hit.y,z:hit.z,scale:.5}
    drawChunkStones(group,q.stoneGone,new Map([[stoneId,pull]]))
    mesh.getMatrixAt(1,m)
    assert.ok(Math.abs(m.elements[5]-original.elements[5]*.5)<1e-6)
    drawChunkStones(group,q.stoneGone)
    mesh.getMatrixAt(1,m)
    assert.deepEqual(m,original)
    for(let i=0;i<hit.max;i++)q.strike(q.target(p),i*.4)
    drawChunkStones(group,q.stoneGone)
    assert.equal(roots[1].visible,false)
    assert.equal(roots[0].visible,true)
    assert.notEqual(q.target(p)?.id,stoneId)
  }
  wilds.dispose()
})

for(const site of [pebble,boulder])test('family single click and recovery pay once for '+site.id,()=>{
  const g=new Game(firstWorld()),w=g.world(0),d=w.terrain,p=g.create('Miner','#78cfb7',0),peer=g.create('Scout','#b587af',1)
  for(const pilot of [p,peer])g.connect(pilot.id)
  let seq=0
  const send=(op,data)=>g.action(p.id,{op,seq:++seq,seat:null,planet:0,...data})
  send('resume')
  const ray=pose(d,site),{x,y,z}=ray
  Object.assign(p,{x,y,z,yaw:0,vy:0})
  Object.assign(peer,{x:x+5,y,z})
  const hit=w.prospect.target(ray),mirror=solo(w).prospect
  const support=()=>w.rockRise(hit.shape.x,hit.shape.z,d.height(hit.shape.x,hit.shape.z),.76)
  const base=structuredClone(g.s),offsets=cursors(base)
  assert.equal(hit.id,site.id)
  assert.equal(hit.max,site.max)
  assert.equal(mirror.target(ray).id,hit.id)
  if(site===boulder)assert.ok(support()>1)
  const input=extra=>send('input',{move:0,strafe:0,lift:0,yaw:0,pitch:site.pitch,cut:false,...extra})
  input({cut:true,cutYaw:0,cutPitch:site.pitch,harvestOnly:true,lockHarvest:hit.id,lockKind:hit.kind})
  input()
  for(let i=0;i<site.max*harvestTicks;i++){
    input();g.step()
    const pulse=g.frame(p.id).cutters.find(c=>c.id===p.id)?.harvest
    assert.equal(pulse?.id,hit.id,'beam lost at tick '+i)
    assert.equal(p.stock.stone??0,i<(site.max-1)*harvestTicks?0:site.amount)
  }
  mirror.sync(g.frame(peer.id).industry.prospect)
  assert.notEqual(mirror.target(ray)?.id,hit.id)
  assert.equal(w.prospect.strike(hit,4),undefined)
  assert.equal(support(),0)
  assert.equal(w.cells.size,0)
  const restored=new Game(recoverActions(base,structuredClone(actionSave(g,offsets))))
  assert.equal(restored.s.players[p.id].stock.stone,site.amount)
  assert.notEqual(restored.world(0).prospect.target(ray)?.id,hit.id)
})
