import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {garageKinds} from '../src/garage.ts'

const step=(g,n)=>{for(let i=0;i<n;i++)g.step()}
function plain(g){
  const w=g.world(0)
  w.floor=w.terrain.height=()=>10
  w.water=w.ice=()=>-10000
  return w
}
function act(g,p,op,extra={}){
  g.action(p.id,{seq:g.active.get(p.id).seq+1,seat:p.seat,planet:p.planet,epoch:g.s.fleet[p.seat]?.epoch,op,...extra})
}
function crew(){
  const g=new Game(firstWorld()),w=plain(g)
  const p=g.create('Pilot','#112233',0),guest=g.create('Crew','#224466',1)
  g.connect(p.id);g.connect(guest.id)
  const ship=g.s.fleet[p.id+'-Kestrel']
  Object.assign(ship,{x:252,y:10,z:100,yaw:0})
  Object.assign(p,{x:257,y:10,z:100})
  act(g,p,'board',{target:ship.id})
  ship.y=38;ship.air=true;g.carry(ship)
  return {g,w,p,guest,ship}
}

test('all three personal bays coexist with a full heavy hold and ATV, with one body and locker per model',()=>{
  const {g,p,ship}=crew()
  Object.assign(g.s.fleet.nova,{x:ship.x,y:10,z:ship.z})
  act(g,p,'load',{target:'nova'})
  step(g,68)
  assert.equal(g.s.fleet.nova.carrier,ship.id)
  Object.assign(g.s.fleet.anchor,{x:ship.x+20,y:10,z:ship.z})
  assert.throws(()=>act(g,p,'load',{target:'anchor'}),/free bay/)
  assert.equal(g.s.fleet.anchor.carrier,null)
  for(const {kind,target} of g.frame(p.id).garage){
    assert.equal(target,p.id+'-'+kind)
    act(g,p,'deploy',{target})
    const car=g.s.fleet[target]
    assert.equal(car.lock,ship.id)
    assert.equal(car.carrier,ship.id)
    step(g,68)
    assert.ok(car.road?.grounded)
    assert.equal(car.carrier,null)
    assert.ok(g.frame(p.id).pickups.includes(target))
    assert.throws(()=>act(g,p,'deploy',{target}),/empty/)
    g.s.industry.stores['vehicle-'+target]={shared:false,stock:{vehicleScanner:1,iron:42}}
    act(g,p,'load',{target})
    step(g,68)
    assert.equal(car.carrier,ship.id)
    assert.equal(car.road,undefined)
    assert.equal(g.s.fleet[target],car)
  }
  const next=new Game(structuredClone(g.snapshot())),pilot=next.connect(p.id)
  assert.ok(next.frame(p.id).garage.every(o=>o.status==='Aboard'))
  next.s.fleet[ship.id].y=1600
  act(next,pilot,'warp',{planet:2})
  const aboard=Object.values(next.s.fleet).filter(v=>v.carrier===ship.id)
  assert.deepEqual(aboard.map(v=>v.kind).sort(),['ATV','Anchor','Bubble','Sol','Nova',...garageKinds].sort())
  assert.equal(next.s.fleet.nova.owner,null)
  assert.ok(aboard.every(v=>v.planet===2))
  for(const kind of garageKinds)assert.deepEqual(next.s.industry.stores['vehicle-'+p.id+'-'+kind].stock,{vehicleScanner:1,iron:42})
})

test('personal transfers recheck landing space, pickup and reservations before changing seats',()=>{
  const {g,w,p,ship,guest}=crew(),target=p.id+'-Springbok'
  const stranger=guest.id+'-Springbok'
  assert.throws(()=>act(g,p,'deploy',{target:stranger}),/unavailable/)
  ship.y=260
  assert.throws(()=>act(g,p,'deploy',{target}),/lower/)
  assert.equal(g.s.fleet[target],undefined)
  ship.y=38
  act(g,p,'deploy',{target,enter:true})
  const car=g.s.fleet[target]
  step(g,50)
  w.floor=()=>0
  step(g,18)
  assert.equal(p.seat,ship.id)
  assert.equal(car.carrier,ship.id)
  plain(g)
  act(g,p,'deploy',{target,enter:true})
  step(g,68)
  assert.equal(p.seat,target)
  assert.equal(p.chair,0)
  Object.assign(guest,{x:car.x+2,y:car.y,z:car.z})
  act(g,guest,'board',{target})
  g.disconnect(guest.id)
  assert.throws(()=>act(g,p,'retrieve'),/riders/)
  g.connect(guest.id)
  act(g,guest,'exit')
  act(g,p,'retrieve')
  for(let i=0;i<42;i++){
    g.step()
    assert.ok(ship.y<=38.01,'an overhead Kestrel stays near the pickup')
  }
  act(g,p,'cancel')
  assert.equal(p.seat,target)
  assert.equal(car.lock,undefined)
  act(g,p,'retrieve')
  const state=structuredClone(g.snapshot())
  state.fleet[target].lock=guest.id+'-Kestrel'
  assert.throws(()=>new Game(state),/ground fleet/)
  const next=new Game(structuredClone(g.snapshot()))
  plain(next)
  const pilot=next.connect(p.id)
  step(next,200)
  assert.equal(pilot.seat,ship.id)
  assert.equal(pilot.chair,undefined)
  assert.equal(next.s.fleet[target].carrier,ship.id)
  const restored=new Game(structuredClone(next.snapshot()))
  assert.equal(restored.connect(p.id).seat,ship.id)
})

test('Kestrel delivery reserves the ship, supports cancellation and skips the fetch for a loaded bay',()=>{
  const {g,p,ship}=crew(),kind='Pangolin',target=p.id+'-'+kind
  const walk=()=>{act(g,p,'exit');Object.assign(p,{x:380,y:10,z:100,vy:0,jet:false,swim:false})}
  const board=()=>{Object.assign(p,{x:ship.x,y:ship.y,z:ship.z});act(g,p,'board',{target:ship.id})}
  walk()
  act(g,p,'groundCall',{kind})
  assert.equal(ship.task.stage,'fetch')
  assert.throws(()=>board(),/closer/)
  act(g,p,'groundCancel')
  assert.equal(g.s.fleet[target],undefined)
  board()
  act(g,p,'deploy',{target})
  step(g,20)
  act(g,p,'cancel')
  const car=g.s.fleet[target]
  assert.equal(car.carrier,ship.id)
  walk()
  act(g,p,'groundCall',{kind})
  assert.equal(ship.task.stage,'approach')
  assert.equal(ship.task.duration,60)
  step(g,60)
  assert.equal(ship.task.kind,'deploy')
  assert.equal(ship.task.cargo,target)
  assert.ok(ship.task.delivery)
  assert.equal(car.lock,ship.id)
  step(g,68)
  assert.equal(g.s.fleet[target],car)
  assert.equal(car.carrier,null)
  board()
  assert.ok(g.frame(p.id).pickups.includes(target))
})

test('an empty Kestrel fetches exactly one remote car, survives restarts and can cancel under the beam',()=>{
  const {g,p,guest,ship}=crew(),kind='Kudu',target=p.id+'-'+kind
  Object.assign(guest,{x:ship.x,y:ship.y,z:ship.z})
  act(g,guest,'board',{target:ship.id})
  act(g,p,'exit')
  Object.assign(p,{x:330,y:10,z:120,vy:0,jet:false,swim:false})
  assert.throws(()=>act(g,p,'groundCall',{kind}),/Kestrel/)
  g.disconnect(guest.id)
  assert.throws(()=>act(g,p,'groundCall',{kind}),/Kestrel/)
  g.connect(guest.id)
  act(g,guest,'exit')
  const car=g.s.fleet[target]={...g.s.fleet[p.id+'-ATV'],kind,id:target,carrier:null,x:790,y:10,z:110}
  const locker='vehicle-'+target
  g.s.industry.stores[locker]={shared:false,stock:{iron:11}}
  act(g,p,'groundCall',{kind})
  assert.throws(()=>act(g,p,'recall'),/occupied/)
  step(g,99)
  assert.equal(car.x,790)
  assert.ok(ship.y>100&&Math.hypot(ship.x-p.x,ship.z-p.z)>130)
  step(g,1)
  assert.equal(car.carrier,ship.id)
  assert.equal(car.x,ship.x)
  assert.equal(car.road,undefined)
  const restart=game=>{
    const next=new Game(structuredClone(game.snapshot()))
    plain(next)
    return next
  }
  const next=restart(g)
  step(next,84)
  const corrupt=structuredClone(next.snapshot())
  corrupt.groundCalls[p.id].until++
  assert.throws(()=>new Game(corrupt),/ground fleet/)
  const again=restart(next),pilot=again.connect(p.id)
  const kestrel=again.s.fleet[ship.id],cargo=again.s.fleet[target]
  assert.equal(kestrel.task.stage,'deploy')
  act(again,pilot,'groundCancel')
  assert.equal(cargo.lock,undefined)
  assert.equal(cargo.carrier,ship.id)
  assert.equal(kestrel.task,undefined)
  act(again,pilot,'groundCall',{kind})
  assert.equal(kestrel.task.stage,'approach')
  again.disconnect(pilot.id)
  step(again,128)
  assert.equal(again.s.fleet[target],cargo)
  assert.equal(cargo.carrier,null)
  assert.equal(cargo.epoch,car.epoch+1)
  assert.ok(cargo.road?.grounded)
  assert.deepEqual(again.s.industry.stores[locker].stock,{iron:11})
  assert.ok(Math.abs(kestrel.y-cargo.y-23)<.001)
  assert.ok(again.connect(pilot.id).groundNotice.message.includes('ready'))
})

test('recall stops over the pad for eight ticks before vertical touchdown, including after a restore',()=>{
  const {g,p,ship}=crew()
  act(g,p,'exit')
  Object.assign(p,{x:400,y:10,z:100,vy:0})
  act(g,p,'recall')
  const {duration,to}=ship.task,hover=Math.round(duration*.65)
  step(g,hover)
  const next=new Game(structuredClone(g.snapshot())),v=next.s.fleet[ship.id]
  plain(next)
  for(let i=0;i<8;i++){
    next.step()
    assert.deepEqual([v.x,v.y,v.z,v.yaw],[to.x,to.y+15,to.z,to.yaw])
  }
  step(next,duration-hover-8)
  assert.equal(v.y,to.y)
  assert.ok(!v.task&&!v.air&&v.recalled)
})
