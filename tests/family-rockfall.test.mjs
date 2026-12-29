import assert from 'node:assert/strict'
import {test} from 'node:test'
import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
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
const {Prospect,validProspect}=await import('../src/prospect.ts')
const {cutterPose}=await import('../src/cutter.ts')
const {followHarvest,slabPosition,harvestTicks,miningTicks}=await import('../src/harvest.ts')
const {TerrainData}=await import('../src/terrain-data.ts')
const {homeElevations}=await import('../src/valley.ts')
const {lithicForms}=await import('../src/outcrop-data.js')
function fixture(d,env={}){
 return new Prospect({data:()=>d,solid:(x,y,z)=>y<=d.height(x,z),blocked:()=>false,opened:()=>false,cleared:()=>new Set(),...env})
}
function player(f){
 const c=Math.cos(f.yaw),s=Math.sin(f.yaw)
 const p={x:f.x+s*15,y:f.y,z:f.z+c*15}
 return (height)=>cutterPose('Pilot',p,f.yaw,Math.atan2(height-1.73,15))
}
const {rainfall,settle,routeGuard}=await import('../src/runoff.ts')
const {Game,firstWorld}=await import('../server/game.mjs')
const {cutResource}=await import('../server/industry.mjs')
const {soloIndustry}=await import('../src/solo-industry.ts')
const {createNavigation}=await import('../src/navigation.ts')
const {MAX_STACK}=await import('../src/industry.ts')
const {upgradeGround}=await import('../src/geology.js')
const home=()=>new TerrainData(2841,homeElevations(2841).heights)
const above=f=>cutterPose('Pilot',{x:f.x,y:f.y+6,z:f.z},0,-Math.PI/2)

function handCutter(){
  const g=new Game(firstWorld()),w=g.world(0),p=g.create('Cutter','#bb8855',0)
  g.connect(p.id)
  let seq=0
  const act=(op,data)=>g.action(p.id,{op,seq:++seq,seat:null,planet:0,...data})
  act('resume')
  const input=data=>act('input',{move:0,strafe:0,lift:0,yaw:1.9,pitch:0,cut:false,...data})
  const start=(hit,cutYaw,cutPitch)=>{
    input({cut:true,cutYaw,cutPitch,harvestOnly:true,lockHarvest:hit.id,lockKind:hit.kind})
    input() // release before the first tick and look away
  }
  const step=()=>{input();g.step();return g.cutters.find(c=>c.id===p.id)}
  return {g,w,p,input,start,step}
}

test('one click stays on a trunk through mouse-up and rotation, never its stump',()=>{
  const {g,w,p,start,step}=handCutter()
  const tree=w.prospect.guide({x:0,y:0,z:0},0).find(t=>t.item==='timber')
  Object.assign(p,{x:tree.x,y:tree.y,z:tree.z+4})
  const hit=w.prospect.target(cutterPose('Pilot',p,0,0),0)
  assert.equal(hit.kind,'tree')
  start(hit,0,0)
  for(let i=0;i<hit.health*harvestTicks;i++){
    const beam=step()
    assert.equal(beam?.harvest?.id,hit.id,'beam dropped at tick '+i)
    assert.equal(beam.harvest.finished,i>=(hit.health-1)*harvestTicks)
  }
  for(let i=0;i<48;i++)assert.equal(step(),undefined)
  assert.deepEqual(p.stock,{timber:hit.amount})
  assert.ok(!w.p.prospect.trees.find(t=>t.id===hit.id).removed)
  assert.equal(w.cells.size,0)
  assert.equal(g.active.get(p.id).lockInput,undefined)
})

test('a Kestrel can reach a distant face with its own upgrades and loses the lock at a seat change',()=>{
  const g=new Game(firstWorld()),w=g.world(0),p=g.create('Sampler','#72e3cc',0)
  g.connect(p.id)
  const v=g.s.fleet[p.id+'-Kestrel'],x=-38,z=-102
  Object.assign(p,{x:v.x,y:v.y,z:v.z})
  g.board(p,v)
  Object.assign(v,{x,y:w.floor(x,z)+200,z,vy:0,air:true,yaw:0})
  g.carry(v)
  const pose=cutterPose('Kestrel',v,0,-Math.PI/2)
  assert.equal(w.prospect.target(pose,0),undefined)
  pose.reach*=1.5
  const hit=w.prospect.target(pose,0)
  assert.equal(hit.item,'ironOre')
  let seq=0
  const act=(op,data)=>g.action(p.id,{op,seq:++seq,seat:v.id,epoch:v.epoch,planet:0,...data})
  const send=data=>act('input',{move:0,strafe:0,lift:0,yaw:0,pitch:0,cut:false,...data})
  const start=()=>send({cut:true,cutYaw:0,cutPitch:-Math.PI/2,harvestOnly:true,lockHarvest:hit.id,lockKind:hit.kind})
  function step(){send();g.step();return g.cutters.find(c=>c.id===v.id)}
  p.handGear={range:true,speed:true}
  act('resume')
  start()
  assert.equal(step()?.harvest,undefined,'the handheld upgrade cannot extend ship range')
  for(let n=0;n<harvestTicks;n++)step()
  v.gear={range:true,speed:true}
  start()
  assert.equal(step().harvest.id,hit.id)
  v.epoch++
  for(let n=0;n<harvestTicks;n++)assert.equal(step(),undefined)
  assert.deepEqual(p.stock,{})
  start()
  const interval=miningTicks(1.5)
  for(let n=0;n<=(hit.health-2)*interval;n++){
    const beam=step()
    assert.equal(beam.harvest.id,hit.id)
    assert.equal(beam.harvest.interval,interval/20)
  }
  assert.deepEqual(p.stock,{ironOre:hit.amount})
  assert.equal(w.cells.size,0)
})

test('one click on ore handles cancellation and range loss, but outlives the movement lease',()=>{
  const {g,w,p,start,input,step}=handCutter(),x=-38,z=-102
  const place=()=>Object.assign(p,{x,y:w.floor(x,z)+3,z,vy:0})
  place()
  const target=()=>w.prospect.target(cutterPose('Pilot',p,0,-Math.PI/2),g.s.tick/20)
  const hit=target()
  assert.equal(hit.item,'ironOre')
  start(hit,0,-Math.PI/2);input({cancelHarvest:true})
  assert.equal(step(),undefined)
  assert.equal(target().health,hit.health)
  start(hit,0,-Math.PI/2)
  assert.equal(step().harvest.id,hit.id)
  p.x+=100
  assert.equal(step(),undefined)
  place()
  for(let i=0;i<harvestTicks;i++)assert.equal(step(),undefined)
  assert.equal(target().health,hit.health-1)
  start(hit,0,-Math.PI/2);step()
  for(let i=0;i<10;i++){
    g.step()
    assert.equal(g.cutters[0]?.harvest?.id,hit.id)
  }
  assert.equal(step().harvest.id,hit.id)
  assert.equal(target().health,hit.health-3)
  input({cancelHarvest:true})
  assert.equal(step(),undefined)
  for(let i=0;i<harvestTicks;i++)assert.equal(step(),undefined)
  p.handGear={speed:true}
  start(hit,0,-Math.PI/2)
  assert.equal(step().harvest.interval,miningTicks(1.5)/20)
  for(let i=0;i<20;i++)step()
  assert.deepEqual(p.stock,{ironOre:hit.amount})
  assert.equal(w.cells.size,0)
})

test('family beam follows the same falling formation to impact, with no interim or duplicate finish',()=>{
  const {g,w,p,start,step}=handCutter(),q=w.prospect
  const f=q.formations(-554,486,0)[0],pitch=Math.atan2(f.height*.82-1.73,15)
  const pose=player(f)(f.height*.82)
  Object.assign(p,{x:pose.x,y:pose.y,z:pose.z})
  const hit=q.target(pose,0)
  assert.equal(hit.rock,'formation')
  start(hit,f.yaw,pitch)
  let slide,first,landed
  const receipts=new Set()
  for(let i=0;i<250&&!p.stock.stone;i++){
    const beam=step(),h=beam?.harvest
    assert.equal(h?.id,hit.id,'beam dropped on tick '+i+' '+beam?.blocked)
    for(const e of g.frame(p.id).industry.events)if(e.finished)receipts.add(e.id)
    if(h.slide){
      slide=h.slide
      first??=slabPosition(slide,g.s.tick/20)
      assert.equal(h.finished,false)
      assert.equal(q.save().fractures[0].wear,4)
      assert.equal(receipts.size,0)
    }else if(slide&&!landed){
      assert.ok(g.s.tick/20>=slide.start+slide.duration)
      landed=slabPosition(slide,g.s.tick/20)
      assert.equal(h.rock,'slab')
    }
  }
  assert.ok(first&&landed&&first.y>landed.y)
  assert.equal(receipts.size,1)
  assert.deepEqual(p.stock,{stone:12})
  assert.equal(w.cells.size,0)
})

function soloBag(q){
  const world={prospect:q,strikeResource:(hit,time)=>q.strike(hit,time),
    helios:{arm(on){assert.equal(on,false)},sync(lights){assert.deepEqual(lights,[])}},
    excavate:()=>assert.fail('should not cut through a rock'),baseworks:{charge(){}},industryTime(){}}
  return soloIndustry(world,{}, {planet:()=>0,notice:()=>{}})
}

test('one solo lock follows visible granite faces only, or a single tree without its stump',()=>{
  const d=home(),q=fixture(d),bag=soloBag(q)
  let now=0
  for(const [x,z,pitch,item,expected] of [
    [-1454,-114,-.15,'granite',[17,14,14,14,14,14]],
    [-384.171665,279.978258,-.082973,'timber',[null]]
  ]){
    const pos={x,z,y:d.height(x,z)}
    const first=q.target(cutterPose('Pilot',pos,0,pitch),now)
    assert.equal(first.item,item)
    const credits=new Map()
    let last
    for(let i=0;i<60&&!last?.finished;i++){
      // Only the initial trigger faces the target. Follow-up strokes come
      // from the previous confirmed contact even when the view turns away.
      const pose=cutterPose('Pilot',pos,i?2:0,i?.35:pitch)
      if(last)assert.equal(followHarvest(pose,last,now),'ready')
      const lock=last?.next??last??first
      assert.equal(bag.cut(pose,!i,true,lock),'cut')
      const hit=pose.harvest
      assert.equal(hit.id,lock.id)
      assert.equal(hit.id.split('#')[0],first.id.split('#')[0])
      if(hit.health===1){
        assert.ok(!credits.has(hit.id))
        credits.set(hit.id,hit.amount)
        assert.equal(hit.finished,!hit.next)
      }else assert.ok(!hit.finished&&!hit.next)
      assert.equal(bag.stock[item]??0,[...credits.values()].reduce((a,b)=>a+b,0))
      last=hit
      now+=harvestTicks/20
      bag.step(harvestTicks/20)
    }
    assert.ok(last.finished&&!last.next)
    assert.deepEqual([...credits.values()],expected.map(n=>n??first.amount))
    if(item==='timber')assert.ok(!q.save().trees.find(t=>t.id===first.id).removed)
  }
})

test('solo beam keeps its target during the slide and resumes on the landed slab',()=>{
  const d=home(),q=fixture(d),f=q.formations(-554,486,0)[0],aim=player(f)
  const bag=soloBag(q)
  let now=0,last,falls=0
  for(let i=0;i<8;i++){
    const pose=aim(i?-15:f.height*.82)
    if(last){
      if(followHarvest(pose,last,now)==='falling'){
        const remain=last.slide.start+last.slide.duration-now
        bag.step(remain);now+=remain;falls++
      }
      assert.equal(followHarvest(pose,last,now),'ready')
    }
    assert.equal(bag.cut(pose,i===0,true,last),'cut')
    if(last)assert.equal(pose.harvest.id,last.id)
    last=pose.harvest
    assert.equal(last.finished,i===7)
    assert.equal(last.progress,(i+1)/8)
    bag.step(.4);now+=.4
  }
  assert.equal(falls,1)
  assert.deepEqual(bag.snapshot().stock,{stone:12})
})

test('every planet has supported, walkable landmarks away from protected sites',()=>{
  const seen=new Set()
  for(let id=0;id<=6;id++){
    const d=id?new TerrainData(-100-id,new Float32Array()):home(),q=fixture(d)
    const sites=q.formations(0,0,2500)
    if(id===0)sites.push(...q.formations(0,3600,450))
    assert.ok(sites.length>10)
    for(const f of sites){
      seen.add(lithicForms[f.form].name)
      assert.equal(routeGuard(d,f.x,f.z,0),false)
      assert.equal(q.feet(f.x,f.z,0).length,f.feet.length)
    }
    const arch=sites.find(f=>f.form<3&&q.roof(f.x,f.y,f.z)>f.y+3)
    assert.ok(arch)
    const {x,y,z}=arch
    assert.ok(Number.isFinite(q.roof(x,y,z)))
    assert.equal(q.obstructs(x,y,z,.4,1.7),false)
    assert.ok(q.floor(x,z,y+15)>y+3)
    assert.ok(arch.feet.some(v=>q.obstructs(v.x,v.y,v.z,.4,1.7)))
  }
  assert.deepEqual(seen,new Set(lithicForms.filter(f=>f.name!=='boulder').map(f=>f.name)))
})

test('Ember slope holds on one pier, settles, falls a second time and pays only its remaining stone',()=>{
  const d=new TerrainData(-101,new Float32Array())
  let blocked=false
  const q=fixture(d,{hazard:()=>blocked})
  const f=q.formations(-174,350,0)[0]
  assert.equal(lithicForms[f.form].name,'bridge')
  assert.ok(Math.abs(f.feet[0].y-f.feet[2].y)>1)
  const [a,,b]=f.feet
  const roots=f.feet.map(p=>[Math.floor(p.x/4),Math.floor((f.y-.8)/4),Math.floor(p.z/4),-10000])
  blocked=true
  assert.equal(q.safeCut(roots),false)
  assert.equal(q.safeCut(roots.map(([i,j,k])=>[i,j-60,k,-10000])),true)
  blocked=false
  d.deform(a.x,a.z,9,4)
  assert.deepEqual(q.recheck(a.x,a.z,9),[])
  assert.equal(q.feet(f.x,f.z,0).length,2)
  blocked=true
  assert.equal(q.safeErosion(b.x,b.z,9,4),false)
  assert.equal(q.safeErosion(b.x+55,b.z+45,4),true)
  blocked=false
  const before=structuredClone(d.edits)
  assert.equal(q.safeErosion(b.x,b.z,9,4),true)
  assert.deepEqual(d.edits,before,'prospective cut has not written to real ground')
  d.deform(b.x,b.z,9,4)
  const [fall]=q.recheck(b.x,b.z,9)
  const [slab]=q.formations(f.x,f.z,12)
  assert.ok(slab.fallen)
  assert.equal(slab.x,fall.x+fall.dx)
  assert.equal(slab.z,fall.z+fall.dz)
  assert.equal(slab.y,fall.bottom)
  assert.equal(q.roof(f.x,f.y+12,f.z),Infinity)
  assert.ok(q.solid(slab.x,slab.y+.8,slab.z))
  assert.ok(q.obstructs(slab.x,slab.y,slab.z,.4,1.7))
  const top=q.floor(slab.x,slab.z,slab.y+6)
  assert.ok(top>slab.y+1&&!q.obstructs(slab.x,top,slab.z,.4,1.7))
  assert.ok(q.scan(slab,0,0).some(a=>a.size==='slab'))
  const hit=q.target(above(slab),1)
  assert.equal(hit.rock,'slab')
  assert.equal(q.strike(hit,1).amount,0)
  assert.equal(q.strike(hit,1),undefined)
  d.deform(slab.x,slab.z,18,3)
  const [again]=q.recheck(slab.x,slab.z,18)
  assert.ok(again.bottom<fall.bottom)
  assert.deepEqual(q.recheck(slab.x,slab.z,18),[])
  const saved=q.save(),r=fixture(d)
  r.restore(saved)
  const [settled]=r.formations(f.x,f.z,20)
  assert.equal(settled.y,again.bottom)
  assert.equal(settled.item,f.item)
  assert.equal(r.target(above(settled),2).health,hit.health-1)
  let paid=0
  for(let i=1;i<hit.health;i++){
    const strike=r.target(above(settled),i)
    const stale=r.target(above(settled),i)
    paid+=r.strike(strike,i).amount
    assert.equal(r.strike(stale,i),undefined)
  }
  assert.equal(paid,hit.amount)
  assert.deepEqual(r.formations(f.x,f.z,12),[])
  assert.ok(validProspect(r.save()))
  q.restore(r.save());q.step(100000)
  assert.deepEqual(q.formations(f.x,f.z,12),[])
  assert.equal(saved.fractures[0].wear,1,'snapshots remain immutable')
})

test('the last support stays intact above water, a tunnel mouth, construction or an occupied span',()=>{
  const d=home()
  for(const guard of [{wet:()=>45},{opened:()=>true},{blocked:()=>true},{hazard:()=>true}]){
    const q=fixture(d,guard),f=q.formations(-554,486,0)[0]
    const pose=player(f)(f.height*.82)
    for(let i=0;i<3;i++)assert.equal(q.strike(q.target(pose,i),i).amount,0)
    const before=q.save()
    assert.equal(q.safeErosion(f.x,f.z,12),false)
    assert.equal(q.strike(q.target(pose,4),4),undefined)
    assert.deepEqual(q.save(),before)
    assert.equal(q.target(pose,5).health,1)
    assert.equal(q.formations(f.x,f.z,0)[0].fallen,false)
  }
})

test('old foundations are reserved, legacy prospects still load and broken ledgers are rejected',()=>{
  const d=home(),old={seed:2841,trees:[],ore:[]}
  assert.ok(validProspect(old))
  const f=fixture(d).formations(-554,486,0)[0]
  d.restoreGeology(upgradeGround({modules:[{x:f.x,y:f.y,z:f.z}]}))
  const restored=fixture(d)
  restored.restore(old)
  assert.deepEqual(restored.formations(f.x,f.z,0),[])
  const m={i:f.i,k:f.k,wear:1}
  for(const fractures of [null,[m,m],[{...m,wear:8}],[{...m,wear:-1}],[{...m,i:.4}],
    [{...m,rest:{dx:0,y:Infinity,dz:0}}],[{...m,rest:{dx:17,y:0,dz:0}}]]){
    assert.equal(validProspect({...old,fractures}),false)
  }
})

test('solo cutter can detach, reload and mine a slab without fallback stone or overfilling the pack',()=>{
  const d=home(),q=fixture(d),f=q.formations(-554,486,0)[0],aim=player(f)
  const bag=soloBag(q)
  for(let i=0;i<4;i++)assert.equal(bag.cut(aim(f.height*.82)),'cut')
  const slab=q.formations(f.x,f.z,8)[0]
  assert.ok(slab.fallen)
  const pitch=slab.y+.95-f.y
  assert.equal(bag.cut(aim(pitch)),'Clear the fall zone')
  bag.step(10)
  for(let i=0;i<3;i++)assert.equal(bag.cut(aim(pitch)),'cut')
  const state=bag.snapshot()
  assert.deepEqual(state.stock,{})
  bag.restore({...state,stock:{stone:MAX_STACK}})
  assert.equal(bag.cut(aim(pitch)),'Pack full')
  q.restore(q.save())
  bag.restore(state)
  assert.equal(bag.cut(aim(pitch)),'cut')
  assert.deepEqual(bag.snapshot().stock,{stone:12})
})

test('family last strike is atomic across both pilots, reconnect and a late join',()=>{
  const g=new Game(firstWorld()),w=g.world(0),q=w.prospect
  const pilots=[g.create('One','#bbbbbb',0),g.create('Two','#88aa44',1)]
  const f=q.formations(-554,486,0)[0],aim=player(f),pose=aim(f.height*.82)
  for(const p of pilots){
    g.connect(p.id)
    Object.assign(p,{x:pose.x,y:pose.y,z:pose.z})
  }
  for(let i=0;i<4;i++)assert.equal(cutResource(g,w,pilots[i%2],pose,{}),'cut')
  assert.equal(w.falls.length,1)
  const slab=q.formations(f.x,f.z,0)[0]
  assert.ok(slab.fallen)
  assert.ok(g.ground({...slab,planet:0,y:slab.y+5})>slab.y+1.2)
  const pitch=slab.y+.95-f.y
  assert.equal(cutResource(g,w,pilots[0],aim(pitch),{}),'Clear the fall zone')
  g.s.tick+=Math.ceil(20*pose.harvest.slide.duration)
  for(let i=0;i<3;i++)assert.equal(cutResource(g,w,pilots[i%2],aim(pitch),{}),'cut')
  assert.deepEqual(pilots.map(p=>p.stock),[{},{}])
  assert.equal(g.frame(pilots[0].id).industry.prospect.fractures[0].wear,7)
  const resumed=new Game(structuredClone(g.snapshot()))
  const players=Object.values(resumed.s.players)
  for(const p of players){
    resumed.connect(p.id)
    resumed.action(p.id,{op:'resume',seq:1,seat:null,planet:0})
    resumed.action(p.id,{op:'input',seq:2,seat:null,planet:0,cut:true,
      move:0,strafe:0,lift:0,yaw:0,pitch:0,cutYaw:f.yaw-2*Math.PI,cutPitch:Math.atan2(pitch-1.73,15)})
  }
  resumed.step()
  assert.deepEqual(players.map(p=>p.stock),[{stone:12},{}])
  assert.equal(resumed.world(0).p.caves?.length??0,0)
  const frame=resumed.frame(players[1].id)
  assert.equal(frame.industry.events.filter(e=>e.action==='breakRock').length,1)
  assert.ok(!frame.events.some(e=>e.type==='collapse'))
  const client=fixture(home())
  client.sync(frame.industry.prospect)
  assert.deepEqual(client.formations(f.x,f.z,0),[])
  const restart=new Game(structuredClone(resumed.snapshot()))
  assert.deepEqual(restart.world(0).prospect.formations(f.x,f.z,0),[])
  assert.deepEqual(restart.s.players[players[0].id].stock,{stone:12})
})

test('solo and family pilots can jump onto a settled slab and stand on its actual crown',()=>{
  const g=new Game(firstWorld()),w=g.world(0),q=w.prospect
  const p=g.create('Climb','#aaccee',0)
  g.connect(p.id)
  const f=q.formations(-554,486,0)[0],aim=player(f)
  for(let i=0;i<4;i++)q.strike(q.target(aim(f.height*.82),i),i)
  w.saveProspect()
  const [slab]=q.formations(f.x,f.z,0)
  const {x,z}=slab,top=slab.y+slab.height
  Object.assign(p,{x,z:z-3.5,y:w.floor(x,z-3.5)})
  g.action(p.id,{op:'resume',seq:1,seat:null,planet:0})
  for(let i=0;i<20;i++){
    g.action(p.id,{op:'input',seq:2+i,seat:null,planet:0,move:i<14?1:0,
      strafe:0,lift:i<6?1:0,yaw:Math.PI,pitch:0})
    g.step()
  }
  assert.ok(Math.hypot(p.x-x,p.y-top,p.z-z)<.01)

  const d=home(),solo=fixture(d)
  solo.restore(w.p.prospect)
  const nav=createNavigation((u,v,y)=>Math.max(d.height(u,v),solo.floor(u,v,y)),()=>-Infinity,[],[])
  nav.setModular(solo.obstructs.bind(solo))
  nav.setCeiling(solo.roof.bind(solo))
  nav.moveTo(nav.player.set(x+3.5,d.height(x+3.5,z),z))
  nav.jump()
  for(let i=0;i<66;i++)nav.walk(1/60,Math.PI/2,i<33?1:0,0,false)
  assert.ok(nav.grounded&&Math.hypot(nav.player.x-x,nav.player.y-top,nav.player.z-z)<.04)
})

test('real unattended storm detaches a dry slab, never through a parked vehicle, with no replay on join',()=>{
  // Actual fronts, no forced rain. Use the same remembered Home bank
  // on both clocks. The empty-world allowance runs out at pulse 304.
  const x=-938,z=1090
  for(const parked of [false,true]){
    const g=new Game(firstWorld()),w=g.world(0),d=home()
    if(parked)Object.assign(g.s.fleet.nova,{x,y:d.height(x,z),z})
    const hazard=(u,v,r)=>routeGuard(d,u,v,r)||parked&&Math.hypot(u-x,v-z)<r+14
    const solo=fixture(d,{blocked:(u,y,v,r)=>hazard(u,v,r)})
    w.terrain.geology.sites=[[-936,1092]]
    d.geology.sites=[[-936,1092]]
    for(let t=0;t<=3100;t+=10){
      w.erode(t)
      const e=rainfall(d,t,[],solo,hazard)
      if(e){
        d.deform(e.x,e.z,e.radius,e.depth,e.drift)
        settle(d,e)
        solo.recheck(e.x,e.z,e.radius)
      }
    }
    const [after]=solo.formations(x,z,8)
    assert.equal(after.fallen,!parked)
    assert.deepEqual(solo.save().fractures,w.p.prospect.fractures)
    assert.equal(d.height(x,z),w.terrain.height(x,z))
    assert.deepEqual(w.falls,[])
    assert.deepEqual(g.events,[])
    assert.ok(d.geology.spent<=2048)
    if(parked)assert.equal(d.height(x,z),home().height(x,z))
    const restart=new Game(structuredClone(g.snapshot()))
    assert.deepEqual(restart.world(0).prospect.formations(x,z,8),[after])
    assert.deepEqual(restart.world(0).falls,[])
  }
})
