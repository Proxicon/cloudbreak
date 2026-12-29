import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {manual,driving,braking,reversing,headlights,roofFlood} from '../src/road-signals.ts'

function fixture(){
  const g=new Game(firstWorld()),w=g.world(0)
  Object.assign(w.p.sky,{hour:12,paused:true})
  function join(name){
    const p=g.create(name,'#4179ab',0)
    g.connect(p.id)
    g.action(p.id,{op:'resume',seq:1})
    return p
  }
  const p=join('Driver')
  function act(op,data={},pilot=p){
    const v=g.s.fleet[pilot.seat]
    return g.action(pilot.id,{op,seq:g.active.get(pilot.id).seq+1,seat:pilot.seat,epoch:v?.epoch,planet:0,...data})
  }
  function enter(v,pilot=p){
    Object.assign(pilot,{x:v.x,z:v.z,y:v.y})
    g.board(pilot,v)
  }
  function input(move,brake=false,lift=0){
    act('input',{move,brake,lift,strafe:0,yaw:0})
    g.step()
  }
  const seen=(v,pilot=p)=>g.frame(pilot.id).fleet.find(o=>o.id===v.id)?.signals??0
  return {g,w,p,join,act,enter,input,seen}
}

test('a shared Kudu retains the driver choice through clock changes, never across seats or checkpoints',()=>{
  const {g,w,p,join,act,enter,input,seen}=fixture()
  Object.assign(p,{x:252,z:100,y:w.floor(252,100)})
  act('groundCall',{kind:'Kudu'})
  const until=g.s.groundCalls[p.id].until
  while(g.s.tick<until)g.step()
  const car=g.s.fleet[p.id+'-Kudu']
  enter(car)
  const rider=join('Rider')
  enter(car,rider)
  assert.equal(seen(car),driving)
  w.p.sky.hour=0
  assert.equal(seen(car),driving|headlights)
  assert.throws(()=>act('roadLights',{epoch:car.epoch-1}),/Seat/)
  assert.throws(()=>act('roadLights',{planet:1}),/ground vehicle/)
  assert.throws(()=>act('roadLights',{},rider),/ground vehicle/)
  const a=g.active.get(p.id)
  input(1)
  const steering=a.input
  act('roadLights')
  assert.equal(a.input,steering)
  assert.equal(seen(car,rider),driving|manual|headlights|roofFlood)
  act('roadLights')
  assert.equal(seen(car),driving|manual|headlights|roofFlood,'switch cooldown')
  g.step();g.step()
  act('roadLights')
  assert.equal(seen(car,rider),driving|manual)
  const spectator=join('Watcher')
  assert.equal(seen(car,spectator),driving|manual)
  for(let i=0;i<18;i++)input(1)
  assert.ok(car.road.speed>2)
  input(-1)
  assert.equal(seen(car,rider),driving|manual|braking)
  for(let i=0;i<45&&car.road.speed>-.2;i++)input(-1)
  assert.equal(seen(car),driving|manual|reversing)
  for(let i=0;i<25;i++)input(0,true)
  assert.equal(seen(car),driving|manual|braking)
  input(0)
  assert.equal(seen(car),driving|manual)
  w.p.sky.hour=12
  act('roadLights')
  assert.equal(seen(car),driving|manual|headlights)
  for(const hour of [0,12]){
    w.p.sky.hour=hour
    g.step()
    assert.equal(seen(car,rider),driving|manual|headlights)
  }
  act('roadLights')
  assert.equal(seen(car,spectator),driving|manual|headlights|roofFlood)
  assert.ok(!JSON.stringify(g.snapshot()).includes('"signals"'))
  g.disconnect(p.id)
  assert.equal(seen(car,rider),0)
  g.connect(p.id)
  assert.equal(seen(car,rider),driving)
  car.lock='loading'
  assert.equal(seen(car,rider),0)
  assert.throws(()=>act('roadLights'),/ground vehicle/)
})

test('fortress lighting follows the tracks, protects charge and cannot be enabled in flight or docked',()=>{
  const {g,p,act,seen}=fixture(),v=g.s.fleet.alpha
  Object.assign(p,{x:v.x,y:v.y+16,z:v.z})
  g.board(p,v)
  assert.equal(seen(v),driving)
  act('charge')
  const a=g.active.get(p.id),charge=a.charge
  assert.ok(charge)
  act('roadLights')
  assert.equal(a.charge,charge)
  assert.equal(seen(v),driving|manual|headlights)
  g.step();g.step()
  act('roadLights')
  assert.equal(seen(v),driving|manual|headlights|roofFlood)
  v.trackSpeed=6
  act('input',{move:-1,lift:0,strafe:0,yaw:0})
  assert.ok(seen(v)&braking)
  act('input',{move:0,lift:1,strafe:0,yaw:0})
  assert.equal(seen(v)&braking,0)
  for(const key of ['air','docked','task','lock','carrier']){
    v[key]=true
    assert.equal(seen(v),0)
    assert.throws(()=>act('roadLights'),/ground vehicle/)
    v[key]=false
  }
})

test('train follows the signed route and lit tunnel, including a driverless station stop',()=>{
  const {g,w,p,act,enter,input,seen}=fixture(),v=g.s.fleet.train,r=v.route
  enter(v)
  input(-1)
  assert.ok(seen(v)&reversing)
  input(0,false,1)
  assert.ok(seen(v)&braking)
  Object.assign(r,{x:-160,z:-620,dx:0,dz:1})
  input(0)
  assert.ok(seen(v)&headlights)
  act('roadLights')
  assert.ok(seen(v)&roofFlood)
  g.exit(p,v,true)
  assert.equal(seen(v),0)
  Object.assign(r,{x:-160,z:130,dx:0,dz:1,goal:[-160,148],calling:true})
  w.p.sky.hour=0
  g.step()
  assert.ok(seen(v)&headlights)
  for(let i=0;i<20&&r.calling;i++)g.step()
  assert.equal(seen(v),headlights|braking)
  for(let i=0;i<20;i++)g.step()
  assert.equal(seen(v),0)
})
