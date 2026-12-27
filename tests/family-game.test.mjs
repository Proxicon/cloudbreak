import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {store,pinHash,token,check} from '../server/storage.mjs'
function setup(n=3,atDeck=false){
  const game=new Game(firstWorld()),pilots=[]
  for(let i=0;i<n;i++){
    const p=game.create('Player '+i,'#73dacf',i%2)
    game.connect(p.id);pilots.push(p)
  }
  const ship=game.s.fleet[pilots[0].id+'-Kestrel']
  // Ordinary boarding is local. Stage crew at the loading ramp except
  // when a test exercises actual Home spawn and the walk to a pad.
  if(!atDeck)for(const p of pilots)Object.assign(p,{x:ship.x,z:ship.z+12,y:ship.y})
  let seq=0
  const act=(p,op,more={})=>game.action(p.id,{seq:++seq,seat:p.seat,epoch:game.s.fleet[p.seat]?.epoch,op,...more})
  function step(n){for(let i=0;i<n;i++)game.step()}
  return {game,pilots,ship,step,act}
}

test('suit and exhaust are independent, replicated and saved per pilot',()=>{
  const {game,act,ship,pilots:[p,observer]}=setup(2)
  const tint=()=>game.frame(observer.id).fleet.find(v=>v.id===ship.id).accent
  act(p,'appearance',{color:'#ffcc00',flame:'auto'})
  assert.equal(tint(),'sodium')
  act(p,'appearance',{color:'#ffcc00',flame:'gas'})
  const seen=game.frame(observer.id).pilots.find(q=>q.id===p.id)
  assert.equal(seen.color,'#ffcc00')
  assert.equal(seen.flame,'gas')
  assert.equal(tint(),'gas')
  assert.equal(observer.color,'#73dacf')
  assert.throws(()=>act(p,'appearance',{color:'#112233',flame:'constructor'}),/engine colour/)
  assert.throws(()=>act(p,'appearance',{color:'blue',flame:'gas'}),/suit colour/)
  const loaded=new Game(structuredClone(game.snapshot()))
  assert.equal(loaded.s.players[p.id].flame,'gas')
  assert.equal(loaded.s.players[p.id].color,'#ffcc00')
})

test('one permanent world, explicit creation, fail closed, profile and recovery',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'cloudbreak-save-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  assert.throws(()=>store(dir),/Missing/)
  const {game,pilots,ship,act,step}=setup(1),[a]=pilots
  const admin=await pinHash(token()),pin=await pinHash('0035')
  const db=store(dir,{admin,world:game.snapshot()})
  assert.throws(()=>store(dir,{admin,world:firstWorld()}),/exists/)
  act(a,'board',{target:ship.id});step(40);game.disconnect(a.id)
  db.save(game.snapshot(),{id:a.id,pin})
  db.checkpoint();db.close()
  const next=store(dir),g=new Game(next.read())
  assert.equal(g.s.tick,40);assert.equal(g.s.id,game.s.id)
  assert.equal(g.s.planets[0].seed,2841)
  assert.equal(g.s.players[a.id].seat,ship.id)
  assert.equal(Object.keys(g.s.fleet).length,Object.keys(game.s.fleet).length)
  assert.ok(await check('0035',next.pin(a.id)))
  assert.equal(JSON.stringify(g.frame(g.connect(a.id).id)).includes(pin),false)
  next.close()
})
test('wheel holds only its driver, bounded input expires, stale packets rejected',()=>{
  const {pilots:[a,b],game,step,act,ship}=setup()
  act(a,'board',{target:ship.id});act(b,'board',{target:ship.id})
  act(a,'resume');act(a,'input',{move:99,strafe:0,lift:0,yaw:0})
  act(b,'hold');step(1)
  assert.equal(ship.z,77)
  assert.ok(ship.spool>0)
  for(let i=0;i<7;i++){act(a,'input',{move:99,strafe:0,lift:0,yaw:0});step(4)}
  assert.ok(ship.z<77&&ship.velocity>0&&ship.velocity<=64)
  assert.throws(()=>act(b,'fire'),/Driver/)
  assert.throws(()=>game.action(a.id,{seq:1,op:'exit'}),/Old/)
  act(a,'hold');const z=ship.z;step(55);assert.equal(ship.z,z)
  act(a,'resume');step(5);assert.equal(ship.z,z)
  act(a,'input',{move:1,strafe:0,lift:0,yaw:0})
  step(14);const after=ship.z;step(20);assert.equal(ship.z,after)
})
test('fresh pilots can walk up the stairs, cross the bridge and take the rear ramp',()=>{
  const {game,pilots,act,step}=setup(3,true)
  const [p]=pilots
  const walk=(move,strafe,n)=>{
    for(let i=0;i<n;i++){
      if(i%4===0)act(p,'input',{move,strafe,lift:0,yaw:0})
      step(1)
    }
  }
  for(const q of pilots)assert.deepEqual(game.frame(q.id).boardable,['alpha'])
  act(p,'resume')
  walk(1,0,168)
  assert.equal(p.y,23.5)
  walk(0,1,85)
  assert.equal(p.y,26)
  walk(0,-1,85);walk(-1,0,168);step(6)
  assert.equal(p.y,16)
  p.x=144;p.z=29
  walk(-1,0,224)
  assert.ok(p.z>=84&&p.y<2)
  walk(1,0,224)
  assert.equal(p.y,16)
})
test('Kestrel helm controls, no passenger override, roll clearance and safe hover',()=>{
  const {game,pilots:[a,b],ship,act,step}=setup(2)
  for(const p of [a,b])act(p,'board',{target:ship.id})
  act(a,'resume')
  assert.throws(()=>act(b,'flight'),/Driver/)
  assert.throws(()=>act(a,'roll',{direction:-1}),/Climb/)
  const input={move:0,strafe:0,lift:1,yaw:0,pitch:.4}
  act(a,'shield');assert.equal(ship.shield,true)
  assert.throws(()=>act(b,'shield'),/Driver/)
  assert.throws(()=>act(a,'shield'),/cycling/)
  for(let i=0;i<16;i++){act(a,'input',input);step(4)}
  assert.ok(!ship.shield&&ship.air)
  assert.throws(()=>act(a,'shield'),/Land/)
  act(a,'flight');act(a,'input',{...input,lift:0,yaw:.5});step(1)
  assert.ok(ship.bank>0&&ship.pitch===.4&&ship.velocity>0)
  const {x,y,z}=ship
  act(b,'hold');step(4)
  assert.ok(ship.x<x&&ship.z<z&&ship.y>y)
  act(a,'roll',{direction:1})
  assert.throws(()=>act(a,'roll',{direction:-1}),/Already/)
  act(a,'hold');step(5)
  assert.equal(ship.cruise,false);assert.equal(ship.rollStart,null)
  act(a,'resume');act(a,'flight');act(a,'input',input);step(15)
  assert.ok(ship.cruise&&ship.velocity>0)
  assert.equal(ship.pitch,0)
  const level=ship.y
  step(5);assert.equal(ship.y,level)
  step(20)
  const parked=ship.z
  step(4);assert.equal(ship.z,parked)
  assert.throws(()=>act(a,'input',{...input,pitch:Infinity}),/Invalid/)
  act(a,'input',input);step(1)
  assert.ok(ship.cruise&&ship.z<parked)
  game.disconnect(a.id);step(10)
  assert.equal(ship.cruise,false)
})
test('14-second reconnect, 15-second takeover, later reconnect cannot seize helm',()=>{
  const {pilots,game,ship,act,step}=setup(),[a,b,c]=pilots
  for(const p of pilots)act(p,'board',{target:ship.id})
  game.disconnect(a.id);step(280);assert.throws(()=>act(b,'take'))
  game.connect(a.id);assert.equal(ship.driver,a.id)
  game.disconnect(a.id);step(299);assert.throws(()=>act(b,'take'))
  step(1);act(b,'take');assert.throws(()=>act(c,'take'))
  game.connect(a.id);assert.equal(ship.driver,b.id)
  const {x,z}=ship
  for(const p of pilots)game.disconnect(p.id)
  step(600);assert.deepEqual([ship.x,ship.z,ship.driver],[x,z,null])
})
test('recall from the fortress, safe direct boarding, cargo, landing and pickup survive reload',t=>{
  const {game,pilots:[a,b],ship,act,step}=setup(2,true)
  const dir=mkdtempSync(join(tmpdir(),'cloudbreak-relic-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  act(a,'recall');act(b,'recall');step(35)
  assert.ok(ship.task&&ship.y>16&&!game.inReach(a,ship))
  step(180)
  assert.equal(ship.y,16)
  for(const p of [a,b]){
    const k=game.s.fleet[p.id+'-Kestrel']
    assert.ok(game.frame(p.id).boardable.includes(k.id))
    assert.equal(game.frame(p.id).fleet.filter(v=>v.carrier===k.id&&v.x===k.x).length,4)
  }
  act(a,'board',{target:ship.id})
  act(b,'board',{target:ship.id})
  act(a,'exit')
  assert.throws(()=>act(a,'recall'),/occupied/)
  act(b,'exit')
  const item=game.items(0)[0]
  for(const p of [a,b]){
    Object.assign(p,{x:item.x,z:item.z+3,y:item.y-1})
    act(p,'resume')
  }
  step(4)
  assert.deepEqual(a.discoveries,[item.id])
  assert.deepEqual(b.discoveries,[])
  assert(!game.frame(b.id).items.some(t=>t.id===item.id))
  act(a,'recall');step(220)
  assert.equal(game.frame(a.id).boardable[0],ship.id)
  act(a,'board',{target:ship.id})
  Object.assign(ship,{x:40,z:100,y:55})
  act(a,'land');step(180)
  assert.deepEqual(game.s.gallery,[item.id])
  assert.deepEqual(ship.items,[])
  const db=store(dir,{admin:'test',world:game.snapshot()})
  db.close()
  const saved=store(dir)
  const reloaded=new Game(saved.read())
  saved.close()
  assert.deepEqual(reloaded.s.gallery,[item.id])
  assert.deepEqual(reloaded.connect(a.id).discoveries,[item.id])
  assert.equal(reloaded.items(0).length,2)
})
test('aimed plasma on foot and in flight uses the server surface and validates inputs',()=>{
  const {game,pilots:[p],ship,act,step}=setup(1)
  const w=game.world(0)
  Object.assign(p,{x:60,z:140,y:w.floor(60,140)})
  assert.throws(()=>act(p,'fire',{pitch:Infinity}),/aim/)
  act(p,'fire',{yaw:-Math.PI/2,pitch:-.25})
  assert.throws(()=>act(p,'fire'),/cooling/)
  step(10)
  assert.equal(w.p.changes.length,1)
  assert.ok(w.p.changes[0].x>60)
  act(p,'recall');step(220);act(p,'board',{target:ship.id})
  ship.y=65
  act(p,'fire',{yaw:Math.PI,pitch:-.6})
  step(15)
  assert.equal(w.p.changes.length,2)
  assert.ok(w.p.changes[1].z>ship.z+40)
})
test('planet transfers preserve cargo, independent edits, identities and seeds',()=>{
  const {pilots:[a,b,c],game,ship,act}=setup()
  act(a,'board',{target:ship.id});act(b,'board',{target:ship.id})
  assert.throws(()=>act(a,'warp',{planet:2}),/1,500/)
  ship.y=1600;act(a,'warp',{planet:2})
  Object.assign(c,{x:360,z:0,y:game.world(0).floor(360,0),stock:{stone:1}})
  act(c,'build',{cmd:'place-slab',planet:c.planet,rev:game.frame(c.id).industry.rev})
  assert.equal(game.s.planets[0].buildings.length,1)
  assert.equal(game.frame(a.id).pilots.length,2)
  const other=game.s.fleet[c.id+'-Kestrel']
  Object.assign(c,{x:other.x,z:other.z+11,y:other.y})
  act(c,'board',{target:other.id});other.y=1900;act(c,'warp',{planet:2})
  assert.notEqual(other.x,ship.x)
  const seed=game.s.planets[2].seed
  for(const id of [1,3,4,5,6,0,2]){
    ship.y=1700;act(a,'warp',{planet:id})
    assert.equal(b.planet,id);assert.equal(c.planet,2)
    assert.equal(Object.values(game.s.fleet).filter(v=>v.carrier===ship.id&&v.planet===id).length,4)
  }
  const next=new Game(structuredClone(game.snapshot()))
  assert.equal(next.s.planets[2].seed,seed);assert.equal(next.s.planets[0].buildings.length,1)
  assert.equal(next.s.players[b.id].planet,2)
})
test('seabed penetrates ice, calving and flood simulation continue with no clients',()=>{
  const {game,pilots:[a],step}=setup(1)
  game.s.planets[2]={...structuredClone(game.s.planets[0]),id:2,seed:-40005532,hydro:undefined,prospect:{seed:-40005532,ore:[],trees:[]}}
  const g=new Game(structuredClone(game.snapshot())),w=g.world(2),z=650
  let x=10
  while(x<8000&&(w.floor(x,z)<1||w.terrain.height(x,z)>-60))x+=5
  assert.ok(x<8000)
  const bed=w.terrain.height(x,z)
  const bomb={x,z,planet:2,y:w.floor(x,z)+1,velocity:28,power:70,mode:'seabed',id:1}
  g.s.bombs.push(bomb);g.step()
  assert.equal(bomb.sub,true);assert.equal(w.terrain.height(x,z),bed)
  for(let i=0;i<600;i++)g.step()
  assert.equal(g.s.bombs.length,0)
  assert.ok(w.terrain.height(x,z)<bed)
  const home=g.world(0)
  home.dig(0,3760,50,12)
  const copy=new Game(structuredClone(g.snapshot()))
  g.connect(a.id)
  for(let i=0;i<240;i++){g.step();copy.step()}
  assert.deepEqual(copy.snapshot().planets[0].flood,g.snapshot().planets[0].flood)
  assert.deepEqual(copy.snapshot().planets[2].ice,g.snapshot().planets[2].ice)
  assert.ok(home.p.flood.ticks>0)
})
