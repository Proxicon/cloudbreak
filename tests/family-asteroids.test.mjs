import test from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {fields,newBelt,asteroidHit,validBelt,nearby,lifetime,distance,children,findRock,splitSeconds} from '../src/asteroids.js'
import {spawnRock,Extractors,operator,fracture,deposits,pieces,recoverSites,scanFields,rarePosition} from '../src/space-mining.js'
import {hullBlocked} from '../src/orbital-flight.js'
import {planAsteroidLanding} from '../src/asteroid-landing.js'

const centre={x:5100,y:30000,z:0}
const v=(z,x=0)=>({x:centre.x+x,y:centre.y,z})
function setup(heavy=false,size='small'){
  const g=new Game(firstWorld()),p=g.create('Test','#aabb88',0)
  const b=spawnRock(g.s.asteroids,0,centre,size)
  const ship=g.s.fleet[p.id+'-Kestrel']
  Object.assign(ship,v(b.r+51),{air:true,yaw:0})
  if(heavy)ship.miner=true
  g.connect(p.id);Object.assign(p,v(ship.z));g.board(p,ship)
  let seq=0
  const act=(op,d={})=>g.action(p.id,{seq:++seq,seat:p.seat,epoch:ship.epoch,planet:0,op,yaw:0,pitch:0,...d})
  const feed=()=>act('input',{move:0,strafe:0,lift:0})
  act('resume');feed()
  const tick=n=>{for(let i=0;i<n;i++){if(i%3===0)feed();g.step()}}
  return {g,b,p,ship,act,tick}
}
test('the nearest contacts are separate clusters on every planet and agree with sweeps',()=>{
  for(let i=0;i<7;i++){
    const f=fields(i)
    assert.ok(f.length>=10)
    const contacts=scanFields(i,{x:f[0].x,y:23900,z:f[0].z})
    assert.equal(contacts[0].range,f[0].y-23900)
    for(const c of f){
      assert.ok(c.rocks.length>=27)
      assert.ok(c.y>=25000&&c.y<=40000)
      for(const q of f)if(c!==q)assert.ok(distance(c,q)>c.r+q.r)
      for(const item of ['ironOre','copperOre','titaniumOre'])assert.ok(c.rocks.some(r=>r.item===item))
      const a=c.rocks[1]
      assert.equal(asteroidHit(i,{...a,z:a.z+60},a).rock.id,a.id)
    }
  }
})
test('twin Kestrel impacts open one face, detached pieces and the vein share one budget',()=>{
  const {g,p,act,b,ship,tick}=setup()
  act('fire',{focus:75});tick(3)
  const state=g.s.asteroids,m=state.sites[b.id]
  assert.equal(m.hits,2)
  assert.equal(deposits(b,m,state.time).length,5)
  assert.throws(()=>act('orbitCut',{epoch:ship.epoch-1}),/Seat/)
  assert.throws(()=>act('orbitCut',{planet:1}),/controls/)
  assert.throws(()=>act('orbitCut',{yaw:NaN}),/controls/)
  act('orbitCut')
  assert.equal(g.frame(p.id).orbital.pulls.length,1)
  tick(10);act('orbitCut')
  assert.equal(g.frame(p.id).orbital.pulls.length,0)
  assert.equal(m.mask,0)
  tick(3);act('orbitCut');tick(70)
  const hold=g.frame(p.id).industry.hold
  assert.equal(hold.ironOre,4)
  assert.equal(p.stock.ironOre,undefined)
  const left=deposits(b,m,state.time).reduce((s,q)=>s+q.amount,0)
  assert.equal(left+hold.ironOre,10)
  const saved=structuredClone(g.snapshot())
  assert.ok(validBelt(saved.asteroids))
  const resume=new Game(saved)
  assert.equal(resume.s.industry.yard.holds[ship.id].ironOre,4)
  assert.equal(resume.s.asteroids.sites[b.id].mask,1)
  assert.equal(resume.extractors.locks.size,0)
})
test('ship beams can reach distant faces, never through another body or beyond the installed range',()=>{
  for(const miner of [false,true])for(const reach of [1,1.5]){
    const state=newBelt(),b=spawnRock(state,0,centre,'small')
    fracture(state,b,v(24),true,[])
    // Isolate the vein so a drifting fragment cannot intercept the ray.
    const m=state.sites[b.id]
    m.mask=30
    const user=z=>operator('A',0,{...v(24+z),y:centre.y-2.18},'ship',1,miner,{reach,speed:1},()=>false)
    const limit=(miner?300:200)*reach
    const actor=user(limit-1),cut=new Extractors()
    assert.equal(actor.range,limit)
    assert.equal(operator('A',0,v(0),undefined,0,false,{reach,speed:1},()=>false).range,24*reach)
    cut.toggle(state,user(limit+12),0,0)
    assert.equal(cut.locks.size,0)
    cut.cancel('A')
    cut.toggle(state,actor,0,0)
    assert.equal(cut.locks.get(b.id+':0')?.target.kind,'vein')
    cut.step(state,()=>user(limit+12),assert.fail,assert.fail)
    assert.equal(cut.locks.size,0)
    cut.cancel('A')
    spawnRock(state,0,v(120),'small')
    cut.toggle(state,actor,0,0,b.id+':0')
    assert.equal(cut.locks.size,0)
    assert.equal(m.mask,30)
  }
})
test('the server grants a Kestrel vein from 195 m and automatically pulls loose ore at 270 m for the miner',()=>{
  for(const miner of [false,true]){
    const {g,ship,b,act,tick,p}=setup(miner)
    const s=g.s.asteroids
    fracture(s,b,v(24),true,[])
    if(miner)fracture(s,b,v(24),true,[])
    Object.assign(ship,v(24+(miner?270:195)))
    tick(2)
    act('orbitCut');tick(2)
    assert.equal(g.frame(p.id).orbital.pulls.length,miner?4:1)
    tick(72)
    assert.equal(g.frame(p.id).industry.hold.ironOre,miner?10:4)
    assert.equal(p.stock.ironOre,undefined)
  }
})
test('one pilot reserves an ore piece, interruptions release it, failed grants keep it',()=>{
  const s=newBelt(),b=spawnRock(s,0,centre,'small')
  fracture(s,b,v(24),true,[])
  const actors=['A','B'].map(id=>operator(id,0,v(68),id+'hull',1,false,{reach:1,speed:1},()=>false))
  const cut=new Extractors()
  assert.equal(cut.toggle(s,actors[0],0,0),'Extracting')
  assert.match(cut.toggle(s,actors[1],0,0),/Another beam/)
  cut.step(s,()=>undefined,assert.fail,assert.fail)
  cut.toggle(s,actors[1],0,0)
  s.time=4
  let note
  cut.step(s,()=>actors[1],()=>false,(_,msg)=>note=msg)
  assert.match(note,/full/)
  assert.equal(s.sites[b.id].mask,0)
  cut.toggle(s,actors[0],0,0)
  cut.step(s,()=>({...actors[0],key:'changed-seat'}),assert.fail,assert.fail)
  assert.equal(cut.locks.size,0)
})
test('miner cannons shatter the shell and four beams automatically refill free slots',()=>{
  const {g,p,act,b,tick}=setup(true)
  act('fire',{focus:75});tick(4)
  assert.ok(g.s.asteroids.sites[b.id].until)
  act('orbitCut');tick(2)
  assert.equal(g.frame(p.id).orbital.pulls.length,4)
  tick(64)
  assert.equal(g.frame(p.id).industry.hold.ironOre,10)
  assert.equal(g.frame(p.id).orbital.auto,true)
  assert.equal(g.frame(p.id).orbital.pulls.length,0)
  act('hold')
  assert.equal(g.frame(p.id).orbital.auto,false)
})
test('rare timers survive a destroyed host, occupants block all unsafe replacement',()=>{
  const s=newBelt()
  for(const size of ['small','medium','giant']){
    const b=spawnRock(s,0,v(s.extra.length*400),size)
    const at={...b,z:b.z+b.r}
    for(let i=0;i<5&&!s.sites[b.id]?.face;i++)fracture(s,b,at,true,[])
    const m=s.sites[b.id],before=m.hits
    assert.match(fracture(s,b,at,true,[{...at,planet:0}]),/Pilot/)
    assert.equal(before,m.hits)
    if(size==='giant')m.rare=lifetime.rare
    for(let i=0;i<6&&!m.until;i++)fracture(s,b,at,true,[{...at,y:0}])
    assert.equal(m.until,lifetime[size])
    assert.ok(!nearby(0,b,1,s).includes(b))
  }
  const giant=s.extra[2]
  s.time=301;recoverSites(s,[{...giant,planet:0}])
  assert.equal(Object.keys(s.sites).length,3)
  recoverSites(s,[]);assert.equal(Object.keys(s.sites).length,2)
  s.time=601;recoverSites(s,[]);assert.equal(s.sites.test2,undefined)
  s.time=901;recoverSites(s,[]);assert.equal(s.sites.test3.rare,1200)
  assert.equal(deposits(giant,s.sites.test3,s.time).length,0)
  s.time=1201;recoverSites(s,[]);assert.equal(deposits(giant,s.sites.test3,s.time)[0].kind,'rare')
  const p=rarePosition(giant)
  const a=operator('walker',0,{...p,x:p.x+7,y:p.y-1.55},undefined,0,false,{reach:1,speed:1},()=>true)
  const extraction=new Extractors()
  assert.equal(extraction.toggle(s,a,Math.PI/2,0),'Extracting')
  s.time+=3
  let received=0
  extraction.step(s,()=>a,(a,p)=>{received+=p.amount;return a.hand},assert.fail)
  assert.equal(received,3)
  assert.equal(s.sites.test3.rare,s.time+1200)
})
test('old saves and an empty server use simulation time, not the sky clock',()=>{
  const old=firstWorld()
  delete old.asteroids
  const g=new Game(old),s=g.s.asteroids,b=spawnRock(s,0,centre,'small')
  fracture(s,b,v(24),true,[]);fracture(s,b,v(24),true,[])
  s.time=299.8
  g.s.planets[0].sky.paused=true
  for(let i=0;i<21;i++)g.step()
  assert.equal(s.sites[b.id],undefined)
  assert.ok(validBelt(s))
  assert.equal(validBelt({...s,sites:{'0.0.0':{mask:NaN}}}),false)
  assert.equal(validBelt({...s,extra:[{...b,item:'unlisted'}]}),false)
})
test('a partially harvested vein regrows when the pilot has left the site',()=>{
  const s=newBelt(),b=spawnRock(s,0,centre,'small')
  fracture(s,b,v(24),true,[])
  const pilot=operator('A',0,v(68),'ship',1,false,{reach:1,speed:1},()=>false)
  const cut=new Extractors()
  assert.equal(cut.toggle(s,pilot,0,0),'Extracting')
  s.time=4
  cut.step(s,()=>pilot,()=>true,assert.fail)
  assert.equal(s.sites[b.id].mask,1)
  s.time=306
  recoverSites(s,[{...pilot.origin,planet:0}])
  assert.equal(s.sites[b.id].mask,1)
  recoverSites(s,[])
  assert.equal(s.sites[b.id],undefined)
})

function shatter(s,b){
  const face={x:b.x,y:b.y,z:b.z+b.r}
  for(let i=0;i<6&&!s.sites[b.id]?.until;i++)fracture(s,b,face,true,[])
  assert.ok(s.sites[b.id].until)
}

test('giant debris moves with its vein, remains solid, and regenerates as one safe shelf',()=>{
  const s=newBelt(),root=fields(0)[0].rocks[0]
  shatter(s,root)
  const initial=children(root,s)
  assert.equal(initial.length,5)
  assert.ok(initial.every(b=>b.size==='medium'&&b.r>55&&b.progress===0))
  assert.equal(s.sites[root.id].split,0)
  const first=initial[0],face={x:first.x,y:first.y,z:first.z+first.r}
  fracture(s,first,face,true,[])
  fracture(s,first,face,true,[])
  const site=s.sites[first.id]
  s.time=splitSeconds/2
  const middle=findRock(0,first.id,s)
  assert.equal(middle.progress,.5)
  assert.deepEqual(deposits(middle,site,s.time)[0].z,middle.z+middle.r)
  const loaded=JSON.parse(JSON.stringify(s))
  assert.ok(validBelt(loaded))
  assert.deepEqual(children(root,loaded),children(root,s))
  s.time=splitSeconds
  const grown=findRock(0,first.id,s)
  assert.ok(distance(first,middle)>10&&distance(middle,grown)>10)
  assert.equal(grown.progress,1)
  const edge={...grown,y:grown.y+grown.r+30}
  assert.equal(asteroidHit(0,edge,grown,0,s)?.rock.id,grown.id)
  assert.ok(hullBlocked(0,edge,grown,0,0,s))
  assert.ok(planAsteroidLanding(0,root,s).reason)
  shatter(s,grown)
  s.time+=splitSeconds
  const small=children(grown,s)
  assert.equal(small.length,4)
  assert.ok(small.every(b=>b.size==='small'))
  shatter(s,small[0])
  assert.ok(validBelt(s))
  s.time=lifetime.giant+1
  recoverSites(s,[small[1]])
  assert.ok(s.sites[small[0].id])
  recoverSites(s,[])
  assert.deepEqual(s.sites,{})
  assert.equal(findRock(0,grown.id,s),undefined)
  assert.equal(nearby(0,root,1,s)[0].id,root.id)
  assert.equal(planAsteroidLanding(0,{...root,y:root.y+400},s).id,root.id)
})

test('all descendants share one bounded payout and old shattered saves stay spent',()=>{
  const s=newBelt(),root=spawnRock(s,0,centre,'giant')
  shatter(s,root)
  const legacy=structuredClone(s)
  delete legacy.sites[root.id].split
  assert.ok(validBelt(legacy))
  assert.equal(nearby(0,root,300,legacy).length,0)
  assert.equal(pieces(0,root,300,legacy).length,5)
  s.sites[root.id].mask=1 // this vein has already paid
  s.time=3
  const medium=children(root,s)
  for(const b of medium)shatter(s,b)
  s.time=6
  for(const b of medium)for(const c of children(b,s))shatter(s,c)
  s.time=10
  assert.ok(validBelt(s))
  const loose=pieces(0,root,300,s)
  assert.equal(new Set(loose.map(p=>p.id)).size,loose.length)
  assert.equal(loose.reduce((sum,p)=>sum+p.amount,0),6+30)
  s.time=700
  recoverSites(s,[])
  assert.equal(nearby(0,root,300,s).length,0)
  assert.equal(pieces(0,root,300,s).length,loose.length)
  const orphan=structuredClone(s)
  delete orphan.sites[root.id]
  assert.equal(validBelt(orphan),false)
  s.sites[root.id].split=s.time+1
  assert.equal(validBelt(s),false)
})

test('an incoming Kestrel reserves its landing surface against a last shattering shot',()=>{
  const {g,ship,act}=setup(),s=g.s.asteroids,b=fields(0)[0].rocks[0]
  Object.assign(ship,{x:b.x,z:b.z,y:25852})
  g.carry(ship)
  const face={x:b.x,y:b.y,z:b.z+b.r}
  for(let i=0;i<4;i++)fracture(s,b,face,true,[])
  act('land',{asteroid:b.id})
  const shot=()=>g.impact({...face,z:face.z+16,planet:0,mode:'plasma',source:'Kestrel',
    velocity:930,yaw:0,pitch:0,remaining:40,heavy:true})
  assert.ok(shot())
  assert.equal(s.sites[b.id].hits,12)
  assert.equal(s.sites[b.id].until,0)
  act('cancel')
  assert.ok(shot())
  assert.ok(s.sites[b.id].until)
  assert.throws(()=>act('land'),/giant shelf/)
})

test('family pilots see the same shootable daughters and one saved extraction',()=>{
  const {g,p,ship,act,tick,b}=setup(false,'medium'),s=g.s.asteroids
  const guest=g.create('Observer','#ffaa55',1)
  g.connect(guest.id)
  Object.assign(guest,{x:ship.x,y:ship.y,z:ship.z})
  g.board(guest,ship)
  for(let i=0;i<2;i++)fracture(s,b,v(b.r),true,[])
  act('fire',{focus:ship.z})
  tick(60)
  const group=children(b,s)
  assert.equal(group.length,4)
  assert.deepEqual(children(b,g.frame(guest.id).asteroids),group)
  const child=group.sort((a,b)=>b.z-a.z)[0]
  Object.assign(ship,{x:child.x,y:child.y-2.18,z:child.z+child.r+75})
  g.carry(ship)
  act('fire',{focus:child.r+75})
  tick(5)
  assert.ok(s.sites[child.id]?.face)
  act('orbitCut',{prefer:child.id+':0'})
  tick(2)
  assert.equal(g.frame(guest.id).orbital.pulls[0]?.target.host,child.id)
  tick(70)
  assert.equal(g.frame(p.id).industry.hold.ironOre,1)
  const remote=g.frame(guest.id).asteroids
  assert.equal(remote.sites[child.id].mask,1)
  assert.ok(validBelt(remote))
  const resumed=new Game(structuredClone(g.snapshot()))
  resumed.connect(p.id)
  assert.equal(resumed.frame(p.id).industry.hold.ironOre,1)
  assert.ok(!pieces(0,child,200,resumed.s.asteroids).some(q=>q.host===child.id))
})
