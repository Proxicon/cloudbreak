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

test('no E shuttle, no altitude rescue, pack, A/B pair and reconnect stay local',()=>{
  const {g,p,act,move,step,ship,board}=scenario()
  assert.throws(()=>act('board',{target:ship.id}),/closer/)
  assert.throws(()=>act('board',{target:'meridian'}),/closer/)
  act('savePoint',{slot:0})
  const z=p.z
  move(0,-1,16)
  act('savePoint',{slot:1})
  act('portal');assert.equal(p.z,z)
  act('portal');assert.equal(p.z,z+4)
  act('jet');move(1,0,12);assert.ok(p.y>21)
  move(-1,0,14);assert.ok(p.flare)
  step(24);assert.equal(p.jet,false)
  board()
  ship.y=1800;act('warp',{planet:2});ship.y=600
  act('exit');assert.equal(p.planet,2);assert.ok(!p.jet&&p.y===600)
  g.disconnect(p.id);g.connect(p.id)
  assert.equal(p.planet,2);assert.equal(p.y,600)
  step(5);assert.ok(p.y<600&&p.vy<0)
})
test('fortress takes off, fires, carries a walker, descends and releases pilot on deck',()=>{
  const {g,p,b,act,move,step}=scenario(),v=g.s.fleet.alpha
  act('board',{target:v.id})
  move(1,0,20);assert.ok(v.y>36&&b.y===v.y+16)
  act('fire',{yaw:.4,pitch:-.25});assert.equal(g.s.bombs[0].power,36)
  act('land');step(100);assert.ok(v.y<2)
  act('exit');assert.equal(p.y,v.y+16)
  assert.equal(b.y,v.y+16)
})
test('dry excavations permit negative altitude without clipping the rim',()=>{
  const {g,p,ship,move,board}=scenario(),w=g.world(0)
  const x=1100,z=350
  w.dig(x,z,145,340)
  const floor=w.floor(x,z)
  assert.ok(floor< -200&&w.water(x,z)<floor)
  Object.assign(ship,{x,z,y:90});board();move(-1,0,450)
  assert.ok(p.y< -150&&p.y>=floor)
})
test('Frostfall beam reservation, deploy and enter, gait, flight, pickup, ATV',()=>{
  const {g,p,b,ship,act,move,step,board}=scenario()
  const w=g.world(2)
  let x=0
  while(x<8000&&!(w.floor(x,0)>1&&w.floor(x,0)<10&&w.terrain.height(x,0)<-5))x+=4
  assert.ok(x<8000)
  Object.assign(ship,{x,z:0,y:24,planet:2})
  board();board(ship,b)
  const sol=g.s.fleet[p.id+'-Sol']
  act('deploy',{target:sol.id,enter:true})
  assert.throws(()=>act('deploy',{target:sol.id}),/progress/)
  step(32);assert.equal(sol.carrier,ship.id)
  const reload=new Game(structuredClone(g.snapshot()))
  for(let i=0;i<50;i++)reload.step()
  assert.equal(reload.s.fleet[sol.id].carrier,null)
  step(45);assert.equal(p.seat,sol.id);assert.equal(b.seat,ship.id)
  const z=sol.z
  move(0,1,3);assert.ok(sol.z<z)
  move(1,0,12);assert.ok(sol.air)
  act('land');step(80)
  assert.equal(sol.y,w.floor(sol.x,sol.z))
  act('exit');act('take',{},b)
  assert.equal(g.frame(b.id).pickups.length,0)
  act('exit',{},b)
  move(1,0,34)
  board();assert.ok(g.frame(p.id).pickups.includes(sol.id))
  act('load',{target:sol.id});step(70);assert.equal(sol.carrier,ship.id)
  const quad=g.s.fleet[p.id+'-ATV']
  act('deploy',{target:quad.id});step(70)
  assert.equal(quad.carrier,null);assert.equal(p.seat,ship.id)
})
test('open-water Bubble transfer, dive, exit at depth, swim and surface, ship floats',()=>{
  const {g,p,ship,act,move,step,board}=scenario(),w=g.world(2)
  let x=0
  while(x<8000&&![0,-6,6].every(d=>w.floor(x,d)<-25))x+=8
  assert.ok(x<8000)
  Object.assign(ship,{planet:2,x,y:10,z:0});board()
  act('land');step(65);assert.ok(ship.afloat)
  const sub=g.s.fleet[p.id+'-Bubble']
  act('deploy',{target:sub.id,enter:true});step(75)
  assert.equal(p.seat,sub.id)
  move(-1,0,16);assert.ok(p.y< -4)
  act('exit');assert.equal(p.planet,2);assert.ok(p.swim)
  const depth=p.y
  move(-1,0,4);assert.ok(p.y<depth)
  move(1,0,60);assert.ok(p.y>0)
})
test('dock, walk in hangar and carry ship, crew and nested bay cargo through carrier travel',()=>{
  const {g,p,b,ship,act,step,board}=scenario()
  board();board(ship,b)
  assert.throws(()=>act('dock'),/1,500/)
  ship.y=1650;act('dock')
  step(185);assert.equal(ship.docked,'meridian')
  assert.equal(p.y,18000);act('exit')
  assert.ok(g.frame(p.id).boardable.includes('meridian'))
  act('board',{target:'meridian'})
  act('warp',{planet:3})
  assert.equal(b.planet,3);assert.equal(p.planet,3)
  assert.equal(g.s.fleet[p.id+'-ATV'].planet,3)
  act('exit');assert.equal(p.y,18000)
  act('board',{target:ship.id});act('dock');step(120)
  assert.ok(!ship.docked&&p.planet===3&&p.y>=18000)
})
test('relic patrols share health, defeat, persistent damage and pickup',()=>{
  const {g,p,act,step}=scenario(),item=g.items(1)[0]
  Object.assign(p,{x:item.x,y:item.y-1,z:item.z,planet:1})
  act('resume');step(2)
  assert.equal(g.frame(p.id).guards.length,3)
  assert.equal(p.discoveries.length,0)
  for(const q of [...g.guards]){
    for(let i=0;i<2;i++){
      const yaw=Math.atan2(p.x-q.x,p.z-q.z)
      const pitch=Math.atan2(q.y-p.y,Math.hypot(q.x-p.x,q.z-p.z))
      act('fire',{yaw,pitch});step(8)
      assert.equal(g.s.damage[q.id],i+1)
    }
  }
  assert.equal(g.frame(p.id).guards.length,0)
  const copy=new Game(structuredClone(g.snapshot()));copy.connect(p.id);copy.step()
  assert.equal(copy.frame(p.id).guards.length,0)
  const k=copy.s.fleet[p.id+'-Kestrel'];k.planet=1
  copy.action(p.id,{op:'collect',seq:1})
  assert.deepEqual(k.items,[item.id])
})
test('return beam restores helm with exactly one copy of the ATV, cancel keeps it deployed',()=>{
  const {g,p,ship,act,step,board}=scenario(),quad=g.s.fleet[p.id+'-ATV']
  Object.assign(ship,{x:0,y:22,z:130})
  board()
  act('deploy',{target:quad.id,enter:true});step(70)
  assert.equal(p.seat,quad.id)
  act('retrieve');step(44);act('cancel')
  assert.equal(p.seat,quad.id);assert.ok(!quad.carrier&&!quad.lock)
  act('retrieve');step(100)
  assert.equal(p.seat,ship.id);assert.equal(ship.driver,p.id);assert.equal(quad.carrier,ship.id)
  assert.equal(Object.values(g.s.fleet).filter(o=>o.carrier===ship.id).length,4)
})
test('upgrade adds one personal boat to old cargo and preserves terrain, relics, pilot and seat',()=>{
  const {g,p,ship,board}=scenario()
  board()
  ship.items.push('0-1')
  g.world(0).dig(220,170,30,12)
  delete g.s.fleet[p.id+'-Anchor']
  const previous=structuredClone(g.snapshot())
  const next=new Game(structuredClone(previous))
  const again=new Game(structuredClone(next.snapshot()))
  assert.equal(again.s.id,previous.id)
  assert.deepEqual(again.s.planets[0].changes,previous.planets[0].changes)
  assert.equal(again.connect(p.id).seat,ship.id)
  assert.deepEqual(again.s.fleet[ship.id].items,['0-1'])
  assert.equal(Object.values(again.s.fleet).filter(o=>o.carrier===ship.id&&o.kind==='Anchor').length,1)
})
test('Meridian lift cycles through three floors while the fortress is berthed',()=>{
  const {g,p,b,act,step}=scenario(),ark=g.s.fleet.meridian
  act('board',{target:'alpha'})
  g.s.fleet.alpha.y=1700
  act('dock');step(190)
  assert.equal(g.s.fleet.alpha.docked,ark.id)
  Object.assign(b,{x:g.s.fleet.alpha.x+47,y:ark.y+20,z:g.s.fleet.alpha.z})
  step(25)
  assert.equal(b.y,ark.y+20)
  Object.assign(b,{x:ark.x+116,y:ark.y+20,z:ark.z+233})
  for(const h of [88,116,20]){
    act('lift',{},b);step(10)
    assert.equal(b.y,ark.y+h)
  }
  act('warp',{planet:5});assert.equal(b.planet,5)
})
