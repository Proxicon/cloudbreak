import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {arrivalAltitude,descentHeight,descentDuration} from '../src/orbit-approach.ts'
import {fields,slot} from '../src/asteroids.js'

function crew(all=false){
  const state=firstWorld()
  if(all)for(let id=1;id<=6;id++)
    state.planets[id]={...structuredClone(state.planets[0]),id,seed:-40005530-id,hydro:undefined}
  const g=new Game(state)
  const p=g.create('Pilot','#6599aa',0),r=g.create('Observer','#aa9955',1)
  const ship=state.fleet[p.id+'-Kestrel']
  Object.assign(ship,{x:1080,z:1090,y:13500,air:true,yaw:0})
  for(const q of [p,r]){
    g.connect(q.id)
    Object.assign(q,{x:ship.x,y:ship.y,z:ship.z})
    g.board(q,ship)
  }
  g.carry(ship)
  let seq=0
  const act=(op,args={},who=p)=>g.action(who.id,{op,seq:++seq,seat:who.seat,epoch:ship.epoch,...args})
  act('resume')
  return {g,p,r,ship,act}
}

test('every free Kestrel transfer reaches the same orbit with crew, cargo and no residual flight input',()=>{
  const {g,p,r,ship,act}=crew(true)
  const cargo=Object.values(g.s.fleet).filter(v=>v.carrier===ship.id)
  assert.equal(cargo.length,4)
  for(const planet of [1,2,3,4,5,6,0]){
    const old=ship.epoch
    Object.assign(ship,{velocity:220,vertical:-75,cruise:true,orbit:1,pole:true,afloat:true,shield:true})
    act('warp',{planet})
    assert.equal(ship.epoch,old+1)
    assert.equal(ship.task,undefined)
    assert.equal(ship.velocity,0)
    assert.equal(ship.vertical,0)
    assert.ok(ship.air&&!ship.pole&&!ship.cruise&&!ship.orbit&&!ship.afloat&&!ship.shield)
    assert.equal(act('input',{epoch:old,move:1,lift:-1,strafe:0,yaw:0}),false)
    g.step()
    for(const q of [ship,p,r,...cargo]){
      assert.equal(q.planet,planet)
      assert.equal(q.y,arrivalAltitude)
      assert.equal(q.x,ship.x)
      assert.equal(q.z,ship.z)
    }
    assert.throws(()=>act('land',{},r),/Driver only/)
    act('land',{y:99999,duration:1})
    assert.equal(ship.task.duration,Math.ceil(20*descentDuration(ship.y-ship.task.to.y)))
    assert.equal(ship.task.soft,true)
    assert.ok(ship.task.to.y<1500)
    g.step()
    const height=ship.y
    assert.ok(height<arrivalAltitude)
    assert.throws(()=>act('cancel',{},r),/Manoeuvre in progress/)
    act('cancel')
    g.step()
    assert.ok(!ship.task&&ship.air)
    assert.equal(ship.y,height)
  }
})

test('open orbit permits descent through the belt, with unbroken braking across a saved approach',()=>{
  const {g,p,r,ship,act}=crew()
  Object.assign(ship,{x:-6000,z:4000,y:37125})
  g.carry(ship)
  act('land')
  const {start,from,to,duration}=ship.task
  const initial=from.y-to.y
  let game=g,v=ship,previous=from.y,rate=Infinity,resumed=false
  for(let tick=1;tick<=duration;tick++){
    game.step()
    const speed=(previous-v.y)*20
    assert.ok(speed>=0&&speed<=rate+1e-6)
    rate=speed
    previous=v.y
    assert.equal(game.s.tick,start+tick)
    assert.ok(Math.abs(v.y-to.y-descentHeight(initial,tick/20))<1e-7)
    assert.equal(game.s.players[r.id].y,v.y)
    assert.equal(game.s.fleet[p.id+'-ATV'].y,v.y)
    if(!resumed&&v.y-to.y<1000){
      game=new Game(structuredClone(game.snapshot()))
      v=game.s.fleet[ship.id]
      for(const q of [p,r])assert.equal(game.connect(q.id).seat,v.id)
      resumed=true
    }
  }
  assert.ok(resumed&&rate<=1.4&&!v.air&&!v.task)
  assert.equal(v.y,to.y)
})

test('a rock blocks planetary descent from above the shelf capture range',()=>{
  const {g,ship,act}=crew(),giant=fields(0)[0].rocks[0]
  Object.assign(ship,{x:giant.x,z:giant.z,y:giant.y+giant.r*slot.top+1100})
  g.carry(ship)
  assert.throws(()=>act('land'),/Clear the approach/)
  assert.equal(ship.task,undefined)
})

test('late traffic aborts a soft landing without moving the other ship or its cargo',()=>{
  const {g,r,ship,act}=crew()
  Object.assign(ship,{x:40,z:100,y:90})
  g.carry(ship)
  act('land')
  const {to,duration}=ship.task
  const other=g.s.fleet[r.id+'-Kestrel']
  Object.assign(other,to)
  g.carry(other)
  for(let i=0;i<duration&&ship.task;i++)g.step()
  assert.ok(!ship.task&&ship.air&&ship.y>to.y+24)
  assert.equal(other.y,to.y)
  assert.equal(g.s.fleet[r.id+'-ATV'].carrier,other.id)
  assert.throws(()=>act('land'),/occupied/)
})

test('an older saved landing stays on its original clock and curve',()=>{
  const {g,ship}=crew()
  const from={x:40,z:100,y:90,yaw:0,planet:0}
  const to={...from,y:g.ground(from)}
  Object.assign(ship,from,{task:{kind:'land',from,to,duration:48,start:g.s.tick}})
  g.carry(ship)
  const restored=new Game(structuredClone(g.snapshot())),v=restored.s.fleet[ship.id]
  for(let i=0;i<24;i++)restored.step()
  assert.equal(v.y,to.y+(from.y-to.y)*.25)
  for(let i=0;i<24;i++)restored.step()
  assert.ok(!v.task&&!v.air)
  assert.equal(v.y,to.y)
})

test('a straight orbital approach into an open excavation checks columns independently of altitude',()=>{
  const {g,ship,act}=crew(),w=g.world(0),rows=[]
  Object.assign(ship,{x:2102,z:1054,y:arrivalAltitude})
  g.carry(ship)
  for(let x=519;x<=531;x++)for(let z=257;z<=269;z++){
    const end=Math.floor(w.terrain.height(x*4+2,z*4+2)/4)+2
    for(let y=-12;y<=end;y++)rows.push([x,y,z,-10000])
  }
  w.append(rows)
  let probes=0
  for(const name of ['solid','passage']){
    const read=w[name].bind(w)
    w[name]=(...args)=>{
      assert.ok(++probes<350,'unbounded descent sweep')
      return read(...args)
    }
  }
  act('land')
  assert.equal(ship.task.to.y,-48)
})
