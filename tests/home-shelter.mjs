// Run after pnpm run build. The normal CPU fixture generates ignored QA modules.
// No browser, development resource grants, imports or live pilot data. World
// positions stand in for travel. Report travel separately from command time.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {harvestTicks,pulseSeconds} from '../src/harvest.ts'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Vector3} from 'three'
import {sealRooms} from '../src/modules.ts'

const centre={x:-54,z:-57}
const sites=[
  {item:'timber',x:-384.171665,z:280.978258,pitch:.016928,count:3},
  {item:'ironOre',x:-38,z:-96,pitch:-.238743,count:4},
  {item:'stone',x:29.217587,z:-83.93944,pitch:-.07326,count:4}
]
const bay=(k,material,x=-60,r=0,width=1)=>({k,x,y:0,z:-60,material,r,width})
const floor=bay(0,'stone',-60,0,2),table=bay(11,'timber')
const room=[
  bay(1,'timber',-60,0,2),bay(1,'iron',-60,1),
  bay(1,'stone',-60,2),bay(1,'timber',-48,2),
  bay(4,'timber',-48,3),bay(2,'timber',-60,0,2),
  bay(3,'iron'),bay(12,'timber',-48)
]
const finalStock={timber:9,ironOre:3,stone:1}
function sealed(parts){
  assert.equal(parts.length,13)
  const dry=new Set()
  sealRooms(parts,dry)
  assert.deepEqual(dry,new Set(['-60,0,-60','-48,0,-60']))
  assert.equal(parts.filter(p=>p.k===1&&p.material==='iron').length,1)
  assert.ok(parts.every(p=>p.hp>0))
  for(const kind of [3,4,11,12])assert.ok(parts.some(p=>p.k===kind))
}
function itinerary(start,speed){
  let last=start,distance=0
  return {
    stop(p){
      distance+=Math.hypot(p.x-last.x,p.z-last.z)
      last={x:p.x,z:p.z}
    },
    report(mode,scriptStart,simulation){
      console.log(mode,JSON.stringify({
        totalRouteMetres:Math.round(distance),flatWalkMetresPerSecond:speed,
        flatWalkEstimateSeconds:Math.round(distance/speed),simulatedActionSeconds:+simulation.toFixed(2),
        scriptWallSeconds:+((performance.now()-scriptStart)/1000).toFixed(2),
        note:'Fixture positioning. Direct walking estimate excludes slopes, boarding and player decisions.'
      }))
    }}
}

if(!process.argv.includes('--solo'))test('real shaft, protected ore, excavated underground room, breach, paid repairs and reload',async()=>{
  const {Game,firstWorld,cutterPose}=await import('../dist-server/index.mjs')
  const g=new Game(firstWorld()),w=g.world(0),x=-34,z=202
  const actor=g.create('Prospector','#aa6611',0)
  g.connect(actor.id)
  let seq=0
  const act=(op,data={})=>g.action(actor.id,{op,seq:++seq,cmd:'cavern-'+seq,planet:0,rev:g.s.industry.rev,...data})
  const advance=(ticks=3)=>{for(let i=0;i<ticks;i++)g.step()}
  const stage=(x,y,z)=>Object.assign(actor,{x,y,z,vy:0,yaw:0,jet:false})
  function cut(yaw,pitch,count){
    const aim={move:0,strafe:0,lift:0,yaw,pitch:0,cutYaw:yaw,cutPitch:pitch}
    for(let i=0;i<count;i++){
      act('input',{...aim,cut:true})
      advance(1)
      if(i<count-1)advance(g.cutters[0]?.harvest?harvestTicks-1:2)
    }
    act('input',{...aim,cut:false});advance()
  }
  act('resume')
  assert.deepEqual(actor.stock,{})
  stage(-38,w.floor(-38,-96),-96)
  cut(0,-.238743,4)
  Object.assign(actor,g.home(actor))
  for(let i=0;i<2;i++){act('craft',{recipe:'iron',stationId:g.frame(actor.id).industry.stationId});advance()}
  assert.equal(actor.stock.iron,2)
  const giant=w.prospect.deposits(x,z,0)[0]
  assert.equal(giant.size,'giant')
  let y=w.floor(x,z),coveredInReach=0
  for(let i=0;i<10;i++){
    const pose=cutterPose('Pilot',{x,y,z},0,-Math.PI/2)
    // On the final few strokes the visible face would be in range if it
    // were not behind the intervening bed. It must take no hidden damage.
    if(y+pose.eye-(giant.y+9)<=pose.reach)coveredInReach++
    assert.equal(w.prospect.target(pose,i),undefined)
    stage(x,y,z)
    cut(0,-Math.PI/2,1)
    assert.equal(w.prospect.wear(giant,0),0)
    const previous=y
    y=w.passage(x,y,z).bottom
    assert.ok(y<previous)
  }
  assert.ok(coveredInReach>=3)
  const p=cutterPose('Pilot',{x,y,z},0,-Math.PI/2),hit=w.prospect.target(p,11)
  assert.equal(hit.kind,'ore')
  assert.ok(Math.abs(hit.y-giant.y-9)<.01)
  const before=w.cells.size
  stage(x,y,z)
  cut(0,-Math.PI/2,1)
  assert.equal(actor.stock.granite,undefined)
  assert.ok(w.cells.size>before+200)
  assert.equal(w.p.caves.length,w.cells.size)
  // The geode removed the last support under the central shard. The
  // walkable surface must follow it down and stop on the new floor.
  const released=w.passage(x,y,z).bottom
  assert.ok(released<y&&released>giant.y)
  advance(30)
  assert.ok(Math.abs(w.passage(x,y,z).bottom-giant.y-9)<.001)
  assert.equal(giant.y-9,Math.floor((hit.y-18)/4)*4)
  assert.ok(w.prospect.solid(x,giant.y,z))
  cut(0,-Math.PI/2,hit.max-1)
  assert.equal(actor.stock.granite,24)
  assert.equal(w.prospect.wear(giant,0),hit.max)
  assert.ok(w.prospect.obstructs(-36,-76,204,5,6))

  const site={x:-60,y:-76,z:204}
  const place=(k,r,material='granite')=>{act('placeModule',{...site,k,r,material});advance(6)}
  stage(-46,-76,206)
  assert.throws(()=>place(0,0),/supported floor|Excavate/)
  assert.throws(()=>act('placeModule',{...site,x:-36,k:2,r:0,material:'granite'}),/Excavate|deposit/)
  assert.equal(actor.stock.granite,24)

  // Two sets of westward cuts, standing and hovering. Verify the actual
  // floor and roof in each 4 m column spanning the future workshop.
  for(const row of [198,202,206,210]){
    stage(-46,-76,row)
    cut(Math.PI/2,0,4)
    stage(-46,-72.45,row)
    act('jet')
    cut(Math.PI/2,0,4)
  }
  for(let u=-66;u<=-54;u+=4)for(let v=198;v<=210;v+=4){
    const room=w.passage(u,-75,v)
    assert.equal(room.bottom,-76)
    assert.ok(room.top>=-70&&room.top<w.terrain.height(u,v))
  }
  stage(-60,-76,204)
  place(0,0)
  for(let r=0;r<3;r++)place(1,r)
  place(4,3);place(2,0);place(3,0,'iron')
  const parts=w.p.modules,dry=new Set(),wall=parts.find(m=>m.k===1&&m.r===0)
  const closed=(list=parts)=>{sealRooms(list,dry);return dry.has('-60,-76,204')}
  assert.equal(parts.length,7)
  assert.ok(closed())
  stage(-56,-76,204)
  act('useModule');assert.ok(!closed())
  assert.throws(()=>act('useModule'),/cycling/)
  advance()
  act('useModule');assert.ok(closed())
  stage(-60,-76,204)
  const shoot=()=>{act('fire',{yaw:0,pitch:0});advance(8)}
  for(const [material,max,loss] of [['granite',215,31],['stone',170,36]]){
    if(wall.material!==material)place(1,0,material)
    assert.equal(wall.hp,max)
    shoot()
    assert.equal(wall.hp,max-loss)
    const balance=actor.stock[material]
    place(1,0,material)
    assert.equal(wall.hp,max)
    assert.equal(actor.stock[material],balance-1)
    assert.throws(()=>place(1,0,material),/full/)
    assert.equal(actor.stock[material],balance-1)
  }
  for(let i=0;i<5;i++)shoot()
  assert.equal(wall.hp,0);assert.ok(!closed())
  const balance=actor.stock.granite
  place(1,0,'granite')
  assert.equal(actor.stock.granite,balance-2)
  assert.equal(wall.hp,215);assert.ok(closed())
  const next=new Game(structuredClone(g.snapshot()))
  next.connect(actor.id)
  const resumed=next.world(0)
  assert.ok(closed(resumed.p.modules))
  assert.equal(resumed.passage(-60,-75,204).bottom,-76)
  assert.equal(resumed.prospect.wear(giant,0),hit.max)
  assert.deepEqual(next.s.players[actor.id].stock,actor.stock)
})

if(!process.argv.includes('--solo'))test('all scanner upgrades, hardened steel and star alloy from cutter yields alone',async()=>{
  const {Game,firstWorld}=await import('../dist-server/index.mjs')
  const state=firstWorld()
  // Pin the usual random destination seeds so the picked drill sites remain
  // reproducible. Each planet starts unedited. Stage only the pilot's pose.
  for(let id=1;id<=6;id++)state.planets[id]={id,seed:-100-id,changes:[],buildings:[],
    ice:structuredClone(state.planets[0].ice),revision:0}
  const g=new Game(state),p=g.create('Geologist','#aa6611',0)
  g.connect(p.id)
  let sequence=0
  const act=(op,data={})=>g.action(p.id,{op,seq:++sequence,cmd:'geology-'+sequence,planet:p.planet,
    seat:p.seat,epoch:g.s.fleet[p.seat]?.epoch,rev:g.s.industry.rev,...data})
  const read=()=>g.frame(p.id).industry
  const advance=(n=3)=>{for(let i=0;i<n;i++)g.step()}
  const go=pos=>Object.assign(p,pos,{vy:0,swim:false,jet:false})
  const home=()=>go(g.home(p))
  const scan=()=>{act('scanOre');return read().scan}
  function make(...recipes){
    for(const recipe of recipes){
      const count=p.stock[recipe]??0
      act('craft',{stationId:read().stationId,recipe})
      assert.ok(p.stock[recipe]>count,recipe)
      advance(4)
    }
  }
  function mine(planet,x,z,item){
    const w=g.world(planet),y=w.terrain.height(x,z)
    go({planet,x,y:y+3,z,yaw:0})
    const signals=scan(),reading=signals.find(v=>v.x===x&&v.z===z)
    assert.ok(reading,'missing '+item+' at '+x+','+z)
    assert.equal(reading.item,p.stock.deepScanner?item:undefined)
    const aim={move:0,strafe:0,lift:0,yaw:0,pitch:0,cutYaw:0,cutPitch:-Math.PI/2}
    for(let i=0;i<12&&!p.stock[item];i++){
      act('input',{...aim,cut:true})
      advance(1)
      advance(g.cutters[0]?.harvest?harvestTicks-1:2)
    }
    act('input',{...aim,cut:false})
    assert.ok(p.stock[item]>0,'no cutter reward for '+item)
    advance(20)
  }
  act('resume')
  assert.deepEqual(p.stock,{})
  mine(0,-38,-102,'ironOre')
  mine(0,610,-310,'copperOre')
  home()
  assert.equal(read().stationId,'vehicle-alpha')
  make('iron','copper','vehicleScanner')
  act('board',{target:'alpha'})
  assert.ok(scan().some(r=>r.distance>240&&r.distance<=820))
  act('exit');advance(20)
  mine(1,166,22,'titaniumOre')
  home();make('titanium','copper','copper','orbitalScanner')
  const carrier=g.s.fleet.meridian
  go({x:carrier.x,y:carrier.y+20,z:carrier.z+200,planet:0})
  assert.equal(read().stationId,'vehicle-meridian')
  act('board',{target:'meridian'})
  assert.ok(scan().some(r=>r.distance>820&&r.distance<=5200))
  act('exit');advance(20)
  mine(2,-338,-198,'nickelOre')
  mine(3,18,-86,'crystal')
  home();make('nickel','copper','deepScanner')
  mine(4,-442,-98,'tungstenOre')
  mine(5,42,-46,'manganeseOre')
  mine(6,466,-246,'cobaltOre')
  home();make('nickel','iron','iron','manganese','steel','titanium','tungsten','cobalt','alloy')
  assert.equal(p.stock.alloy,2);assert.equal(p.stock.steel,3)
  assert.equal(p.stock.deepScanner,1)
})

if(!process.argv.includes('--solo'))test('fresh family Home • empty pack to sealed two-bay workshop and SQLite restart',async t=>{
  const {Game,firstWorld}=await import('../dist-server/index.mjs')
  const {store}=await import('../server/storage.mjs')
  const dir=mkdtempSync(join(tmpdir(),'cloudbreak-shelter-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  let g=new Game(firstWorld()),p=g.create('Workshop','#2288bb',0),seq=0
  g.connect(p.id)
  const read=()=>g.frame(p.id).industry
  const command=(op,data={})=>g.action(p.id,{op,seq:++seq,cmd:'first-home-'+seq,planet:0,rev:read().rev,...data})
  const advance=(ticks=7)=>{for(let i=0;i<ticks;i++)g.step()}
  const start=performance.now(),first=g.s.tick,route=itinerary(p,5)
  const go=({x,z})=>{
    route.stop({x,z})
    Object.assign(p,{x,y:g.world(0).floor(x,z),z,yaw:0,vy:0})
  }
  assert.deepEqual(read().stock,{})
  command('resume')
  go({x:0,z:0})
  command('scanOre')
  const survey=read()
  assert.ok(survey.scan.length)
  assert.ok(survey.guide.some(v=>v.item==='timber'&&Math.abs(v.x-sites[0].x)<.01))
  for(const s of sites){
    go(s)
    const input={move:0,strafe:0,lift:0,yaw:0,pitch:s.pitch,cutYaw:0,cutPitch:s.pitch}
    for(let n=0;n<s.count;n++){
      command('input',{...input,cut:true})
      advance(harvestTicks)
      if(n<s.count-1)assert.equal(read().stock[s.item],undefined)
    }
    command('input',{...input,cut:false})
    advance()
    assert.ok(read().stock[s.item]>0,s.item)
  }
  assert.deepEqual(read().stock,{timber:28,ironOre:11,stone:11})
  go(centre)
  const place=m=>{command('placeModule',m);advance()}
  assert.equal(read().station,false)
  place(floor);place(table)
  assert.ok(read().station)
  for(let i=0;i<4;i++){command('craft',{recipe:'iron',stationId:read().stationId});advance()}
  assert.equal(read().stock.iron,4)
  for(const piece of room)place(piece)
  const parts=()=>g.world(0).p.modules
  sealed(parts())
  const crate=parts().find(m=>m.k===12).uid
  const transfer=(take,amount)=>{command('transferStock',{container:crate,item:'timber',amount,take});advance()}
  transfer(false,2);transfer(true,1)
  assert.deepEqual(read().stock,finalStock)
  assert.deepEqual(read().stores.find(s=>s.id===crate).stock,{timber:1})
  go({x:-45,z:-60});command('useModule');assert.ok(parts().find(m=>m.k===4).open)
  advance();command('useModule');sealed(parts());go(centre)
  const expected=structuredClone(g.world(0).prospect.save())
  const id=p.id,db=store(dir,{admin:'unused',world:g.snapshot()})
  db.close()
  const reopened=store(dir)
  try{g=new Game(reopened.read())}finally{reopened.close()}
  p=g.s.players[id]
  g.connect(id)
  assert.deepEqual(g.world(0).prospect.save(),expected)
  assert.deepEqual(read().stock,finalStock)
  assert.deepEqual(read().stores.find(s=>s.id===crate).stock,{timber:1})
  assert.ok(read().station)
  sealed(parts())
  route.report('family',start,(g.s.tick-first)/20)
})

if(!process.argv.includes('--family'))test('fresh solo Home • empty pack to sealed two-bay workshop and checkpoint reload',async()=>{
  const {q}=await import('./fixture.mjs')
  const {cutterPose}=await import('./qa-cutter.mjs')
  const {industry,habitat}=q,read=industry.read
  const start=performance.now(),route=itinerary(q.navigation.player,6.4)
  let simulation=0
  const advance=(dt=.35)=>{industry.step(dt);simulation+=dt}
  const go=({x,z})=>{
    route.stop({x,z});q.jumpTo(x,q.sample(x,z),z)
    return q.navigation.player
  }
  assert.deepEqual(read().stock,{})
  go({x:0,z:0})
  advance()
  industry.execute('scanOre')
  assert.ok(read().scan.length)
  assert.ok(read().guide.some(v=>v.item==='timber'&&Math.abs(v.x-sites[0].x)<.01))
  for(const s of sites){
    const p=go(s)
    for(let i=0;i<s.count;i++){
      const pose=cutterPose('Pilot',p,0,s.pitch)
      assert.equal(industry.cut(pose,i===0),'cut')
      advance(pulseSeconds)
      if(i<s.count-1)assert.equal(read().stock[s.item],undefined)
    }
    assert.ok(read().stock[s.item]>0,s.item)
  }
  assert.deepEqual(read().stock,{timber:28,ironOre:11,stone:11})
  const p=go(centre)
  function place(m){
    const dx=(m.x-p.x)/12,dz=(m.z-p.z)/12
    const dir=new Vector3(dx,-Math.sqrt(1-dx*dx-dz*dz),dz)
    habitat.configure(m.k,m.material)
    for(let turn=0;turn<4;turn++){
      habitat.update(p,dir,q.caves.floor)
      if(habitat.target.r===m.r)break
      habitat.key('KeyR')
    }
    habitat.begin()
    if(m.width>1)habitat.drag(58*(m.width-1),0)
    const selected=habitat.selection()
    for(const k of ['x','y','z','k','r','width'])assert.equal(selected[k],m[k],k+' of part '+m.k)
    const before=habitat.save().length
    let notice=''
    habitat.place(p,msg=>{notice=msg})
    assert.equal(habitat.save().length,before+m.width,'Part '+m.k+' '+notice)
    advance()
  }
  assert.equal(read().station,false)
  place(floor);place(table)
  assert.ok(read().station)
  for(let i=0;i<4;i++){
    assert.match(industry.execute('craft',{recipe:'iron'}),/^Made/)
    advance()
  }
  assert.equal(read().stock.iron,4)
  for(const piece of room)place(piece)
  sealed(habitat.save())
  const crate=read().stores.find(s=>s.name.startsWith('Crate ')).id
  function transfer(take,amount){
    assert.match(industry.execute('transferStock',{container:crate,item:'timber',amount,take}),/^(Stored|Took)/)
    advance()
  }
  transfer(false,2);transfer(true,1)
  assert.deepEqual(read().stock,finalStock)
  assert.deepEqual(read().stores.find(s=>s.id===crate).stock,{timber:1})
  go({x:-45,z:-60})
  assert.ok(habitat.use(p,()=>{}));assert.ok(habitat.save().find(m=>m.k===4).open)
  assert.ok(habitat.use(p,()=>{}));sealed(habitat.save())
  go(centre)
  const saved=structuredClone(q.snapshot())
  assert.equal(q.checkpointIssue(saved),'')
  assert.equal(saved.version,10)
  for(const corrupt of [
    s=>s.industry.stock.timber=-1,
    s=>s.industry.stores[crate].timber=1.1,
    s=>s.world.modules.push(s.world.modules.find(m=>m.k===12)),
    s=>s.world.modules=s.world.modules.filter(m=>m.k!==12),
    s=>s.world.prospect.seed++,
    s=>s.world.modules[0].hp=999999
  ]){
    const bad=structuredClone(saved)
    corrupt(bad)
    assert.ok(q.checkpointIssue(bad),'corrupt industry save should fail')
  }
  q.restore(saved)
  assert.deepEqual(q.snapshot().world.prospect,saved.world.prospect)
  assert.deepEqual(read().stock,finalStock)
  assert.deepEqual(read().stores.find(s=>s.id===crate).stock,{timber:1})
  assert.ok(read().station)
  sealed(habitat.save())
  route.report('solo',start,simulation)

  // The player earned three spare ore. Park one in the ship locker so
  // the workbench must consume the last two directly from the crate.
  transfer(true,1)
  q.fortress()
  const locker=read().stores.find(s=>s.id==='locker-Alpha').id
  const storeOre=(container,amount)=>assert.match(
    industry.execute('transferStock',{container,item:'ironOre',amount,take:false}),/^Stored/)
  storeOre(locker,1)
  go(centre)
  storeOre(crate,2)
  const full=structuredClone(q.snapshot())
  assert.equal(q.checkpointIssue(full),'')
  q.restore(full)
  assert.deepEqual(read().stores.find(s=>s.id===crate).stock,{ironOre:2})
  assert.equal(read().stock.ironOre,undefined)
  function dismantle(){
    habitat.configure(12,'timber')
    habitat.update(p,new Vector3(.5,-Math.sqrt(.6875),-.25),q.caves.floor)
    assert.equal(habitat.target.x,-48)
    assert.equal(habitat.target.z,-60)
    let message=''
    habitat.place(p,v=>{message=v},true)
    return message
  }
  assert.match(dismantle(),/Empty the crate/)
  assert.match(industry.execute('craft',{container:crate,recipe:'iron'}),/^Made/)
  assert.equal(read().stock.iron,1)
  assert.deepEqual(read().stores.find(s=>s.id===crate).stock,{})
  dismantle()
  const cleared=structuredClone(q.snapshot())
  assert.ok(!cleared.world.modules.some(m=>m.k===12))
  assert.ok(!Object.hasOwn(cleared.industry.stores,crate))
  assert.deepEqual(cleared.industry.stores[locker],{ironOre:1})
  assert.equal(q.checkpointIssue(cleared),'')
  const orphan=structuredClone(cleared)
  orphan.industry.stores[crate]={ironOre:1}
  assert.equal(q.checkpointIssue(orphan),'missing storage crate')
})
