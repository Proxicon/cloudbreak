import './fixture.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {moonLab} from './aegis-fixture.mjs'
const {Game,firstWorld}=await import('../server/game.mjs')
const {repel,fields,checkReactors,survey,aegisSchema}=await import('../server/aegis.mjs')
const {network}=await import('../src/cave-water.ts')
const {floodRooms}=await import('../src/modules.ts')
const {sector,geo,ray,crossing}=await import('../src/aegis.js')

test('receipted construction uses the beacon, respects access and resumes a powered installation',()=>{
  const g=new Game(firstWorld()),{p,w,build,q,act}=moonLab(g)
  assert.deepEqual(p.stock,{iron:142,copper:120,titanium:106})
  const before=structuredClone(p.stock)
  assert.throws(()=>build('tower',q.id),/unpaired/)
  assert.deepEqual(p.stock,before)
  const v=g.s.fleet[p.id+'-Kestrel']
  Object.assign(v,{planet:7,x:80,z:48,y:2200,driver:p.id})
  const to={...v,y:200}
  assert.equal(repel(g,v,to),false)
  const guest=g.create('Visitor','#123456',0)
  guest.seat=v.id
  assert.equal(repel(g,v,to),true)
  assert.equal(guest.seat,v.id)
  guest.seat=null;v.driver=null
  const site=g.s.industry.outposts.sites[0]
  site.access='invited';site.grants[guest.id]=['visit']
  v.driver=guest.id
  assert.equal(repel(g,v,to),false)
  site.access='private'
  assert.equal(repel(g,v,to),true)
  assert.equal(repel(g,to,v),false)
  v.driver=null
  act('appearance',{color:'#ff1100',flame:'auto'})
  assert.equal(fields(g.s,w.p)[0].color,'#ff1100')
  assert.equal(aegisSchema(g.s),10)
  const after=new Game(structuredClone(g.snapshot()))
  assert.equal(fields(after.s,after.world(7).p).length,1)
  const cell=w.p.caves.find(([x,y,z])=>x===20&&y===5&&z===12)
  cell[3]=24;checkReactors(g,w)
  assert.deepEqual(fields(g.s,w.p),[])
  cell[3]=-10000;checkReactors(g,w)
  assert.equal(fields(g.s,w.p).length,1)
})
test('surveys, edges and contiguous coverage agree on every globe including polar sectors',()=>{
  const g=new Game(firstWorld())
  for(let id=0;id<8;id++){
    const w=g.world(id)
    for(let i=0;i<6;i++){
      const a=survey(w,i)
      assert.equal(sector(a,id),i)
      const b=geo(ray(i,.8,-.8),id)
      assert.ok(crossing({...b,y:12000},{...b,y:500},id,{mask:1<<i}))
      assert.equal(crossing({...b,y:12000},{...b,y:500},id,{mask:63^(1<<i)}),null)
    }
  }
  const a={...geo(ray(0,0,.995),7),y:350},b={...geo(ray(4,.995,0),7),y:350}
  assert.ok(crossing(a,b,7,{mask:16}))
  assert.equal(crossing(a,b,7,{mask:17}),null)
  assert.ok(crossing({x:-2500,y:120,z:0},{x:2500,y:120,z:0},7,{x:0,y:0,z:0}))
})
test('a sealed rock cavity discharges exactly its water, then detects a new roof breach',()=>{
  const lid={x:0,y:0,z:0,r:0,hp:100,k:6,pump:true}
  const cells=[]
  for(let x=-1;x<=1;x++)for(let z=-1;z<=2;z++)cells.push([x,0,z,4])
  const graph=network(cells,{height:()=>12},[lid])
  let volume=0
  const exchange=(x,z,q)=>{volume-=q;return q}
  for(let i=0;i<8;i++)graph.tick(()=>18,exchange)
  assert.equal(lid.pressure,'Pressurised')
  assert.ok(Math.abs(volume-12*64)<1e-6)
  graph.append([0,1,0,-10000]);graph.append([0,2,0,-10000])
  graph.tick(()=>18,exchange)
  assert.match(lid.pressure,/Leak at/)
})
test('a cycling retrofit exhausts to the wet side and keeps the floor dry',()=>{
  const m={k:6,x:0,y:0,z:0,r:0,hp:100,pump:true,pressure:'Pressurised',cycle:-6,fill:6}
  const floor={...m,k:0,fill:0,pump:false,cycle:0}
  let volume=0
  for(let i=0;i<6;i++)floodRooms([floor,m],()=>18,undefined,(x,y,z,q)=>{volume-=q;return q})
  assert.equal(m.leaf,-1);assert.equal(m.fill,0)
  assert.equal(floor.fill,0);assert.equal(volume,216)
})

import {undersea} from './undersea-fixture.mjs'
test('Ocean World physical airlock drains into the sea, survives a saved cycle and admits a builder',()=>{
  const g=new Game(firstWorld())
  const {lock,p,w,start,x,y,z,at,act}=undersea(g)
  start()
  for(let i=0;i<630;i++)g.step()
  assert.equal(lock.pressure,'Pressurised')
  assert.equal(w.roomWater(x,y+1,z,1),-10000)
  assert.equal(w.passage(x,y+1,z+15).water,-10000)
  assert.equal(p.swim,false)
  at(0,-10,1)
  act('useModule',{target:lock.uid})
  for(let i=0;i<40;i++)g.step()
  assert.equal(lock.leaf,1)
  at(0,-6,1)
  act('useModule',{target:lock.uid})
  assert.equal(lock.leaf,0)
  const resumed=new Game(structuredClone(g.snapshot()))
  resumed.connect(p.id)
  const land=resumed.world(6),door=land.p.modules.find(m=>m.k===6)
  for(let i=0;i<50;i++)resumed.step()
  assert.equal(door.leaf,-1)
  assert.equal(door.fill,0)
  assert.equal(land.roomWater(x,y+1,z,1),-10000)
  const pilot=resumed.s.players[p.id]
  Object.assign(pilot,{x:x+4,y,z:z+18})
  resumed.action(p.id,{op:'resume',planet:6,seq:1,seat:null})
  resumed.action(p.id,{op:'placeModule',planet:6,seq:2,cmd:'dry-crate',seat:null,
    rev:resumed.s.industry.rev,k:12,x,y,z:z+18,r:0})
  assert.equal(land.p.modules.at(-1).k,12)
})
test('six surveyed sites accept excavated installations and merge, revoke and recover without spending twice',()=>{
  const g=new Game(firstWorld())
  const {w,p,at,build}=moonLab(g)
  build('start')
  const grid=w.p.aegis.grid
  p.stock={iron:300,copper:300,titanium:300}
  let mask=0
  for(const i of [0,4,1,2,3,5]){
    const site=grid.sites[i],x=Math.round(site.x/4)*4,z=Math.round(site.z/4)*4
    const rows=[],y=4*Math.floor((site.y-88)/4)
    for(let a=-8;a<8;a++)for(let b=-8;b<8;b++)for(let c=0;c<5;c++)rows.push([x/4+a,y/4+c,z/4+b,-10000])
    at(x,z+28,y)
    const before=structuredClone(p.stock)
    assert.throws(()=>build('core'),/excavated hall/)
    assert.deepEqual(p.stock,before)
    w.append(rows)
    w.recheck(x,z,90)
    build('core')
    const pair=w.p.aegis.pairs.at(-1)
    at(x,z+10)
    build('tower',pair.id)
    build('toggle',pair.id)
    mask|=1<<i
    assert.equal(fields(g.s,w.p)[0].mask,mask)
    g.s.tick+=30
  }
  const v={planet:7,kind:'Kestrel',x:p.x,z:p.z,y:4000,driver:g.create('Guest','#aa2288',1).id}
  assert.equal(repel(g,v,{...v,y:2800}),false)
  build('access')
  assert.equal(repel(g,v,{...v,y:2800}),true)
  const after=new Game(structuredClone(g.snapshot()))
  assert.equal(fields(after.s,after.world(7).p)[0].mask,63)
})

test('pressure worker publishes pump state, empty rooms and renewed flooding with no pilot present',async t=>{
  const {waterJobs}=await import('../dist-server/index.mjs')
  const g=new Game(firstWorld()),{p,w,x,y,z,start,lock}=undersea(g)
  start();g.disconnect(p.id)
  const solver=w.solver=waterJobs(w,1,false)
  t.after(()=>solver.close())
  async function run(n){
    for(let j=0;j<n;j++){
      for(let i=0;i<6;i++){w.step();w.cavesStep()}
      await solver.idle()
    }
  }
  await run(64)
  assert.equal(lock.pressure,'Pressurised')
  assert.equal(w.passage(x,y+1,z+15).water,-10000)
  const rows=[]
  for(let j=y/4+4;j<=Math.ceil(w.terrain.height(x+2,z+14)/4);j++)rows.push([x/4,j,z/4+3,-10000])
  w.append(rows)
  await run(40)
  assert.match(lock.pressure,/Leak at/)
  assert.ok(w.passage(x,y+1,z+15).water>y)
})


test('an offline owner cannot trap a diver or grant a stranger entry',()=>{
  const g=new Game(firstWorld()),{w,lock,p,x,y,z,start}=undersea(g)
  start()
  for(let i=0;i<620;i++)g.step()
  const diver=g.create('Buddy','#11eecc',0)
  g.connect(diver.id)
  g.disconnect(p.id)
  Object.assign(diver,{planet:6,x,y:y+1,z:z-10,yaw:0})
  const act=op=>g.action(diver.id,{op,planet:6,seq:g.active.get(diver.id).seq+1,seat:null,target:lock.uid})
  act('resume')
  assert.throws(()=>act('useModule'),/locked/)
  for(let i=0;i<16;i++)g.step()
  diver.z=z-2
  act('useModule')
  assert.equal(lock.leaf,-1)
  for(let i=0;i<16;i++)g.step()
  diver.z=z-6
  act('useModule')
  for(let i=0;i<32;i++)g.step()
  assert.equal(lock.leaf,1)
  assert.equal(w.passage(x,y+1,z+15).water,-10000)
})

test('a submerged sector needs a connected dry hall before a seabed emitter can power up',()=>{
  const g=new Game(firstWorld()),{w,p,x,y,z,start,at,act}=undersea(g)
  const rows=[]
  for(let i=-8;i<8;i++)for(let k=6;k<22;k++)for(let j=0;j<5;j++){
    if(!w.p.caves.some(c=>c[0]===x/4+i&&c[1]===y/4+j&&c[2]===z/4+k))
      rows.push([x/4+i,y/4+j,z/4+k,0])
  }
  w.append(rows)
  w.recheck(x,z+56,96)
  const build=(action,target)=>act('aegis',{action,target})
  build('start')
  const site={x,y:w.terrain.height(x,z+56),z:z+56},region=sector(site,6)
  w.p.aegis.grid.sites[region]=site
  at(0,28);p.yaw=Math.PI
  assert.throws(()=>build('core'),/Seal an airlock/)
  at(0,10,1)
  start()
  for(let i=0;i<1400;i++)g.step()
  at(0,28);p.yaw=Math.PI
  p.stock={iron:50,copper:50,titanium:50}
  build('core')
  const pair=w.p.aegis.pairs[0]
  at(0,66,site.y-y)
  build('tower',pair.id)
  build('toggle',pair.id)
  assert.equal(fields(g.s,w.p)[0].mask,1<<region)
})
