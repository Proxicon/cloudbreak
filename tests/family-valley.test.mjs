import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'

function scenario(){
  const state=firstWorld()
  for(const id of [1,2])state.planets[id]={...structuredClone(state.planets[0]),seed:-40005530-id,id,hydro:undefined}
  const g=new Game(state)
  const p=g.create('Scout','#7799bb',0),b=g.create('Rider','#bb7799',1)
  for(const player of [p,b])g.connect(player.id)
  const ship=g.s.fleet[p.id+'-Kestrel']
  let seq=0
  const act=(op,args={},who=p)=>g.action(who.id,{seq:++seq,op,seat:who.seat,epoch:g.s.fleet[who.seat]?.epoch,...args})
  const step=n=>{while(n--)g.step()}
  const move=(lift,forward=0,n=1)=>{
    act('resume')
    for(let i=0;i<n;i++){
      if(i%4===0)act('input',{lift,move:forward,strafe:0,yaw:0,pitch:0})
      step(1)
    }
    act('hold')
  }
  const board=(o=ship,who=p)=>{
    Object.assign(who,{planet:o.planet,x:o.x,y:o.y,z:o.z+4})
    act('board',{target:o.id},who)
  }
  return {g,p,b,ship,act,move,step,board}
}

test('two ship muzzles contact the sea separately and each pilot sees both splashes',()=>{
  const {g,ship,p,b,act,board,step}=scenario()
  Object.assign(ship,{x:0,y:46,z:5200,air:true})
  board();board(ship,b)
  act('fire',{pitch:-.5,yaw:0})
  const [a,c]=g.s.bombs
  assert.equal(c.x-a.x,30.12)
  assert.equal(a.family,'wingorb')
  assert.throws(()=>act('fire',{},b),/Driver only/)
  step(4)
  for(const q of [p,b])assert.equal(g.frame(q.id).events.filter(e=>e.type==='steam'&&e.family==='wingorb').length,2)
  step(17)
  Object.assign(ship,{x:1040,y:260,z:180,air:true});g.carry(ship)
  act('fire',{pitch:-1.32,yaw:0});step(10)
  assert.equal(g.events.filter(e=>e.type==='impact').length,2)
  assert.equal(g.s.planets[0].changes.length,1)
})
test('different weapon families, staggered flame and cannon charge use authoritative clocks',()=>{
  const {g,act,board,step,p}=scenario()
  const {nova,anchor,alpha}=g.s.fleet
  board(nova)
  for(const [tool,count] of [2,1,6].entries()){
    act('tool',{tool});act('fire',{pitch:.7})
    assert.equal(g.s.bombs.length,count)
    assert.equal(g.s.bombs[0].family,'titanorb')
    if(tool===2)assert.equal(g.frame(p.id).bombs.length,1)
    g.s.bombs=[];step(19)
  }
  act('exit');board(anchor)
  act('fire');assert.equal(g.s.bombs[0].family,'anchororb')
  assert.equal(g.s.bombs[0].z,anchor.z-7.54)
  g.s.bombs=[];step(15)
  act('exit')
  Object.assign(p,{x:alpha.x+26,y:alpha.y+26,z:alpha.z-8})
  act('board',{target:'alpha'});act('charge');step(40);act('fire',{pitch:.15})
  assert.equal(g.s.bombs[0].family,'fortorb')
  assert.equal(g.s.bombs[0].size,3.5)
  act('exit');step(23)
  assert.equal(p.y,alpha.y+26)
})
test('Meridian ramp supports feet and a real drive-out ATV through crew warp, return and reload',()=>{
  const {g,act,ship,p,b,board,step,move}=scenario()
  const quad=g.s.fleet[p.id+'-ATV'],ark=g.s.fleet.meridian
  board();ship.y=1750;act('dock');step(185);act('exit')
  assert.equal(ship.docked,ark.id)
  assert.equal(g.frame(p.id).shuttle,true)
  move(0,1,22)
  assert.ok(p.y>ship.y+.2)
  assert.ok(g.frame(p.id).quad)
  act('unloadATV')
  assert.equal(p.seat,quad.id)
  assert.equal(quad.carrier,null)
  // The quad is facing out. Drive forward until the rear axle is clear.
  move(0,1,31)
  assert.ok(quad.z>ship.z+10)
  assert.ok(Math.abs(quad.y-(ark.y+20))<.15)
  Object.assign(b,{x:ark.x,y:ark.y+20,z:ark.z+213})
  act('board',{target:ark.id},b);act('warp',{planet:3},b)
  assert.equal(p.planet,3)
  assert.equal(quad.planet,3)
  act('rampLoad')
  assert.equal(quad.carrier,ship.id)
  assert.equal(p.seat,ship.id)
  act('exit');act('shuttle',{index:3});step(10)
  assert.ok(p.transit)
  assert.throws(()=>act('board',{target:ark.id}),/pod/)
  const again=new Game(structuredClone(g.snapshot()))
  const q=again.connect(p.id)
  for(let i=0;i<180;i++)again.step()
  assert.ok(!q.transit)
  assert.equal(q.x,ark.x+116);assert.equal(q.z,ark.z+241)
  assert.equal(q.y,ark.y+20)
})
test('dam controls stay local, lock carries both boat passengers, submarine lights persist',()=>{
  const {g,act,p,b,board,step}=scenario(),{anchor}=g.s.fleet
  assert.equal(g.frame(p.id).dam,undefined)
  assert.throws(()=>act('gate'),/closer/)
  Object.assign(anchor,{x:625,z:-2112,y:24})
  board(anchor);board(anchor,b)
  act('gate');act('pump');act('lockPass');step(550)
  assert.ok(!anchor.inLock)
  assert.equal(p.z,b.z)
  assert.ok(anchor.z> -2048)
  act('exit')
  const sub=g.s.fleet[p.id+'-Bubble']
  Object.assign(sub,{carrier:null,x:220,y:-32,z:5100})
  board(sub);act('lights');act('scan',{species:2})
  const copy=new Game(structuredClone(g.snapshot()))
  assert.deepEqual(copy.s.players[p.id].journal,[2])
  assert.equal(copy.s.fleet[sub.id].lamps,false)
})
test('module slots, repairs, shared doors and owner-only removal and undo',()=>{
  const {g,p,b,act:send}=scenario()
  let counter=0
  const act=(op,data={},who=p)=>send(op,{planet:0,cmd:'construct-'+counter++,rev:g.frame(who.id).industry.rev,...data},who)
  g.world(0).terrain.height=()=>24
  Object.assign(p,{x:243,y:24,z:0,stock:{stone:2,iron:1}});Object.assign(b,{x:249,y:24,z:1})
  const part={x:252,y:24,z:0,k:4,r:1}
  act('placeModule',part)
  const list=g.s.planets[0].modules
  assert.throws(()=>act('useModule',{},b),/locked/)
  act('shareBase',{base:list[0].base,shared:false,build:true})
  act('useModule',{},b)
  assert.equal(list[0].open,true)
  assert.throws(()=>act('removeModule',part,b),/your own/)
  assert.throws(()=>act('undoModule',{},b),/your own/)
  assert.throws(()=>act('placeModule',{...part,x:1800}),/nearby/)
  act('undoModule')
  assert.equal(list.length,0)
})
test('deep lateral salvos tunnel beneath a retained roof and a full ship fits through after reload',()=>{
  const {g,p,ship,act,step,move,board}=scenario(),w=g.world(0)
  w.dig(1100,350,145,340)
  Object.assign(ship,{x:1100,y:-130,z:350,air:true})
  board()
  const before=w.terrain.height(1100,212)
  for(let i=0;i<4;i++){
    act('fire',{pitch:0,yaw:0})
    step(17)
  }
  assert.ok(w.cells.size>1000)
  assert.equal(w.p.changes.length,1)
  assert.equal(w.terrain.height(1100,212),before)
  move(0,1,54)
  assert.ok(ship.z<246,'Ship stopped at '+ship.z)
  assert.ok(ship.y< -100)
  const copy=new Game(structuredClone(g.snapshot()))
  const q=copy.connect(p.id),land=copy.world(0)
  assert.ok(!land.solid(q.x,q.y+3,q.z))
  assert.ok(land.solid(q.x,q.y+48,q.z))
})


test('rear ramp, moving fortress, occupied Nova and a walker share the same deck',()=>{
  const {g,p,b,act,board,step,move}=scenario(),{alpha,nova}=g.s.fleet
  Object.assign(p,{x:alpha.x-21,z:alpha.z+76,y:alpha.y})
  assert.equal(g.frame(p.id).ramp,alpha.id)
  act('ramp');step(18)
  assert.ok(alpha.ramp)
  move(0,1,230)
  assert.equal(p.y,alpha.y+16)
  act('board',{target:alpha.id})
  Object.assign(nova,{x:alpha.x+22,z:alpha.z+34,y:alpha.y+47,air:true})
  board(nova,b);act('land',{},b);step(70)
  assert.equal(nova.y,alpha.y+16)
  const old=alpha.z
  move(1,1,45)
  assert.ok(alpha.z<old-6)
  assert.equal(nova.y,alpha.y+16)
  assert.equal(b.y,nova.y)
  assert.ok(Math.abs(nova.z-alpha.z-34)<.001)
  act('exit')
  step(15)
  assert.equal(p.y,alpha.y+16)
  assert.equal(g.frame(b.id).pilots.find(q=>q.id===p.id).y,p.y)
})
test('train auto route, brake, horn and fixed battery are distinct from legacy Rail',()=>{
  const {g,p,act,step,board}=scenario(),{train,base}=g.s.fleet
  board(train);act('resume')
  act('station',{index:5});step(45)
  assert.ok(train.x> -108)
  act('horn');act('brake')
  assert.equal(train.route.speed,0)
  act('tool',{tool:1});act('fire')
  assert.equal(g.s.bombs[0].family,'railorb')
  act('exit');step(18)
  Object.assign(p,{x:26.4,y:10,z:-6.15})
  act('board',{target:base.id});act('tool',{tool:2});act('fire')
  assert.equal(g.s.bombs.filter(q=>q.family==='fortorb').length,2)
  act('exit');assert.equal(p.y,10)
  const saved=structuredClone(g.snapshot())
  saved.fleet.rail={...saved.fleet.alpha,id:'rail',kind:'Rail'}
  const copy=new Game(saved)
  assert.equal(copy.s.fleet.rail.kind,'Delta')
  assert.equal(copy.s.fleet.train.kind,'Rail')
})

test('legacy Rail can drive, lift and carry the gunner safely on Delta',()=>{
  const {g,p}=scenario()
  const saved=structuredClone(g.snapshot())
  saved.fleet.rail={...saved.fleet.alpha,id:'rail',kind:'Rail',x:1010,y:135,air:true}
  const copy=new Game(saved),q=copy.connect(p.id),f=copy.s.fleet.rail
  Object.assign(q,{x:f.x+26,y:f.y+26,z:f.z-8})
  copy.action(q.id,{seq:1,op:'board',target:'rail'})
  copy.action(q.id,{seq:2,op:'resume',seat:f.id,epoch:f.epoch})
  copy.action(q.id,{seq:3,op:'input',seat:f.id,epoch:f.epoch,move:1,strafe:0,lift:1,yaw:0,pitch:0})
  const z=f.z
  copy.step()
  assert.ok(f.z<z&&Number.isFinite(f.x)&&q.y>135)
})
test('manual berth with a passenger and a single accessible fortress return slot',()=>{
  const {g,p,b,act,ship,step,board}=scenario()
  const {meridian:a,alpha,bravo}=g.s.fleet
  Object.assign(ship,{air:true,x:a.x+300,y:a.y+51,z:a.z+216})
  board();board(ship,b)
  act('berth');step(37)
  assert.equal(ship.docked,a.id)
  assert.equal(b.y,a.y+20)
  act('exit');act('board',{target:a.id})
  Object.assign(alpha,{x:2200,y:30,z:3000})
  Object.assign(bravo,{x:-2200,y:30,z:3000})
  act('returnFort',{target:'alpha'})
  assert.throws(()=>act('returnFort',{target:'bravo'}),/occupied/)
  step(370)
  assert.equal(alpha.docked,a.id)
  assert.throws(()=>act('returnFort',{target:'bravo'}),/full|occupied|clear/i)
  act('warp',{planet:2})
  assert.equal(b.planet,2)
  assert.equal(alpha.planet,2)
})
test('Ford Run route and personal best survive a restart',()=>{
  const {g,p,act,step,board}=scenario(),quad=g.s.fleet[p.id+'-ATV']
  Object.assign(quad,{carrier:null,x:245,y:g.world(0).floor(245,69),z:69,yaw:-Math.PI/2})
  board(quad);act('resume')
  // Hold W and tap A/D toward a point 22 m along the route. Keep the
  // camera bearing constant to catch a regression to mouse steering.
  const gates=[[253,69],[335,42],[421,83],[514,54],[615,81],[705,65],[789,43],[883,84]]
  for(let i=0;i<1200&&!p.time;i++){
    const x=quad.x+22,j=gates.findIndex(([gx])=>gx>=x)
    const [a,b]=gates[j-1]??[245,69],[c,d]=gates[j]??gates.at(-1)
    const z=j<0?d:b+(d-b)*(x-a)/(c-a)
    const error=Math.atan2(quad.x-x,quad.z-z)-quad.yaw
    act('input',{move:1,strafe:Math.abs(error)>.1?-Math.sign(error):0,lift:0,yaw:0,pitch:0})
    step(1)
  }
  assert.ok(quad.x>=883,'stopped at '+quad.x+' '+quad.z)
  assert.equal(p.gate,0)
  assert.ok(p.time>25&&p.time<55)
  const saved=new Game(structuredClone(g.snapshot()))
  assert.equal(saved.s.players[p.id].best,p.time)
})
test('Ocean find and journal survive reconnect for both crew',()=>{
  const {g,p,b,ship,act,board}=scenario(),sub=g.s.fleet[p.id+'-Bubble']
  const item=g.items(6)[1]
  ship.planet=6
  Object.assign(sub,{carrier:null,x:item.x,y:item.y,z:item.z,planet:6})
  board(sub);board(sub,b)
  act('scan',{species:2});act('salvage')
  assert.equal(ship.items[0],item.id)
  assert.equal(g.frame(b.id).items.length,2)
  const saved=new Game(structuredClone(g.snapshot()))
  saved.connect(p.id);saved.connect(b.id)
  assert.equal(saved.frame(b.id).items.length,2)
  assert.deepEqual(saved.s.players[p.id].journal,[2])
})
