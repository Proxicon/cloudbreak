import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {distance,fields,newBelt,slot,validBelt} from '../src/asteroids.js'
import {rockSweep} from '../src/asteroid-contact.js'
import {planAsteroidLanding} from '../src/asteroid-landing.js'
import {hullBlocked,landingDeck} from '../src/orbital-flight.js'
import {recoverSoloAsteroids} from '../src/asteroid-recovery.js'

const b=fields(0)[0].rocks[0],top=b.y+b.r*slot.top
const xyz=({x,y,z})=>[x,y,z]
function oldBelt(){
  const state=newBelt()
  delete state.shape
  return state
}
function oldBerth(){
  // Every sample had room for both wingtips on the former flat cap,
  // outside the slot. Pick one which changed height on this seed.
  for(let i=0;i<13;i++){
    const a=Math.PI*(.5+i/12)
    const p={x:b.x+Math.cos(a)*b.r*.56,z:b.z+Math.sin(a)*b.r*.56,y:top,yaw:.37,planet:0}
    const hit=rockSweep(b,{...p,y:b.y+1.3*b.r},{...p,y:b.y})
    if(hit&&Math.abs(hit.y-top)>1&&landingDeck(0,p)!==top)return p
  }
  assert.fail('Expected the smooth outer apron to have changed')
}

test('legacy family cap migrates the parked ship with all seats, cargo and paid excavation cells',()=>{
  const g=new Game(firstWorld()),pilot=g.create('Pilot','#55aadd',0),guest=g.create('Guest','#dd9955',1)
  const p=oldBerth(),v=g.s.fleet[pilot.id+'-Kestrel']
  Object.assign(v,{items:['relic']})
  for(const passenger of [pilot,guest]){
    g.connect(passenger.id)
    Object.assign(passenger,{x:v.x,y:v.y,z:v.z})
    g.board(passenger,v)
  }
  Object.assign(v,p,{air:false})
  g.carry(v)
  const save=structuredClone(g.snapshot()),state=save.asteroids=oldBelt()
  state.time=200
  const face={x:p.x,y:p.y,z:p.z}
  const m=state.sites[b.id]={face,hits:8,mask:11,open:51,until:0,rare:912,cuts:[[0,0,0],[0,1,0]]}
  const original=structuredClone(m)
  assert.equal(validBelt(state),true)
  const loaded=new Game(save),ship=loaded.s.fleet[v.id]
  assert.equal(state.shape,1)
  assert.equal(validBelt(state),true)
  assert.equal(ship.air,false)
  assert.equal(landingDeck(0,ship,state),ship.y)
  assert.ok(!hullBlocked(0,ship,ship,ship.yaw,ship.yaw,state))
  assert.deepEqual(ship.items,v.items)
  for(const rider of [pilot,guest]){
    const q=loaded.connect(rider.id)
    assert.equal(q.seat,v.id)
    assert.deepEqual(xyz(q),xyz(ship))
  }
  for(const kind of ['ATV','Bubble','Anchor','Sol']){
    const cargo=loaded.s.fleet[pilot.id+'-'+kind]
    assert.equal(cargo.carrier,v.id)
    assert.deepEqual(xyz(cargo),xyz(ship))
  }
  const hit=rockSweep(b,{...p,y:b.y+1.3*b.r},{...p,y:b.y},state)
  assert.ok(distance(hit,m.face)<1e-5)
  assert.deepEqual({...m,face:original.face},original)
  const again=new Game(structuredClone(loaded.snapshot()))
  assert.deepEqual(again.s.asteroids,state)
  assert.deepEqual(xyz(again.s.fleet[v.id]),xyz(ship))
})

test('legacy approach stops before an obsolete landing while an unaffected saved route resumes',()=>{
  const g=new Game(firstWorld()),p=g.create('Pilot','#55aadd',0),v=g.s.fleet[p.id+'-Kestrel']
  const to=oldBerth(),from={...to,y:b.y+b.r*1.23}
  const route=planAsteroidLanding(0,from,g.s.asteroids)
  assert.ok(route?.to,route?.reason)
  Object.assign(v,from,{air:true,task:{kind:'land',to:route.to,from,start:g.s.tick,route,soft:true,duration:Math.ceil(route.seconds*20)}})
  g.s.asteroids=oldBelt()
  const save=structuredClone(g.snapshot())
  const resumed=new Game(structuredClone(save))
  assert.deepEqual(resumed.s.fleet[v.id].task,v.task)
  save.fleet[v.id].task.to=to
  const interrupted=new Game(save).s.fleet[v.id]
  assert.equal(interrupted.task,undefined)
  assert.equal(interrupted.air,true)
  assert.deepEqual(xyz(interrupted),xyz(from))
})

test('an obsolete berth falls back to a clear hover when the other clearings are occupied',()=>{
  const g=new Game(firstWorld()),p=g.create('Pilot','#55aadd',0),v=g.s.fleet[p.id+'-Kestrel']
  const old=oldBerth(),above={...old,y:top+120},taken=[]
  Object.assign(v,old,{air:false})
  const busy=q=>taken.some(t=>Math.abs(t.y-q.y)<12&&Math.hypot(t.x-q.x,t.z-q.z)<43)
  for(let i=0;i<15;i++){
    const route=planAsteroidLanding(0,above,g.s.asteroids,busy,b.id)
    if(!route?.to)break
    const other=g.create('Guest'+i,'#dd9955',1)
    Object.assign(g.s.fleet[other.id+'-Kestrel'],route.to,{air:false})
    taken.push(route.to)
  }
  assert.ok(taken.length)
  g.s.asteroids=oldBelt()
  const ship=new Game(structuredClone(g.snapshot())).s.fleet[v.id]
  assert.ok(ship.y>top&&ship.air)
  assert.ok(!busy(ship))
  assert.ok(!hullBlocked(0,ship,ship,ship.yaw,ship.yaw))
})

test('solo preserves a drilled interior wall, moves the old ship and leaves a migrated belt untouched',()=>{
  const p=new Vector3(b.x+4,b.y+2,b.z+2),ship=new Vector3().copy(oldBerth()),state=oldBelt()
  const n={id:b.id,x:-1,y:0,z:0,spin:1.1}
  const s={sky:{shipPlace:0,asteroids:state},sea:{pilot:-1,bootSurface:n},flight:'park',ride:'',yaw:.1}
  const before=p.clone()
  state.sites[b.id]={hits:0,mask:0,open:0,until:0,rare:0,cuts:[[0,0,0],[0,1,0]]}
  recoverSoloAsteroids(s,0,p,ship)
  assert.equal(state.shape,1)
  assert.ok(p.distanceTo(before)<.01)
  assert.equal(s.sea.bootSurface.id,b.id)
  assert.equal(s.sea.bootSurface.spin,n.spin)
  assert.ok(s.sea.bootSurface.x<-.999)
  assert.equal(s.flight,'park')
  assert.deepEqual(s.ship,ship.toArray())
  assert.equal(landingDeck(0,ship,state),ship.y)
  ship.copy(oldBerth())
  recoverSoloAsteroids(s,0,p,ship)
  assert.deepEqual(ship.toArray(),xyz(oldBerth()))
})

test('current saves recover embedded suits without moving valid tunnel walkers or restoring mined cells',()=>{
  const g=new Game(firstWorld()),state=g.s.asteroids
  const cuts=Array.from({length:6},(_,i)=>[-21,21-i,0])
  state.sites[b.id]={hits:0,mask:0,open:0,until:0,rare:0,cuts}
  const fallen={x:b.x-79.9,y:b.y+63.6,z:b.z+2},floor={x:b.x-82,y:b.y+64,z:b.z+2}
  const bad=g.create('Falling','#55aadd',0),safe=g.create('Grounded','#dd9955',1)
  Object.assign(bad,fallen,{vy:-5,stock:{ironOre:6}})
  Object.assign(safe,floor,{bootSurface:{id:b.id,x:0,y:1,z:0}})
  const copy=new Game(structuredClone(g.snapshot()))
  const pilot=copy.connect(bad.id),walker=copy.connect(safe.id)
  assert.equal(pilot.jet,true)
  assert.equal(pilot.vy,0)
  assert.ok(distance(pilot,floor)<2&&pilot.y>=floor.y)
  assert.deepEqual(pilot.stock,bad.stock)
  assert.deepEqual(xyz(walker),xyz(safe))
  assert.deepEqual(walker.bootSurface,safe.bootSurface)
  assert.deepEqual(copy.s.asteroids,state)

  const s={sky:{asteroids:state},sea:{pilot:-1},ride:''}
  const p=new Vector3().copy(fallen)
  recoverSoloAsteroids(s,0,p,new Vector3())
  assert.deepEqual(p.toArray(),xyz(pilot))
  assert.equal(s.sea.pilot,4)
  p.copy(floor)
  Object.assign(s.sea,{pilot:-1,bootSurface:safe.bootSurface})
  recoverSoloAsteroids(s,0,p,new Vector3())
  assert.deepEqual(p.toArray(),xyz(floor))
  assert.equal(s.sea.pilot,-1)
})

test('legacy walkers reattach to the changed outer face and seated pilots follow their relocated ship',()=>{
  const pose=oldBerth(),p=new Vector3().copy(pose),ship=new Vector3(0,100,0)
  const s={sky:{shipPlace:0,asteroids:oldBelt()},sea:{pilot:-1},flight:'park',ride:'',yaw:0}
  recoverSoloAsteroids(s,0,p,ship)
  const hit=rockSweep(b,{...pose,y:b.y+1.3*b.r},{...pose,y:b.y})
  assert.ok(distance(hit,p)<1e-5)
  assert.equal(s.sea.bootSurface.id,b.id)
  assert.ok(distance(hit.normal,s.sea.bootSurface)<1e-5)
  assert.deepEqual(ship.toArray(),[0,100,0])
  s.sky.asteroids=oldBelt()
  s.ride='ship'
  s.sea.bootSurface=undefined
  ship.copy(pose)
  recoverSoloAsteroids(s,0,p,ship)
  assert.equal(landingDeck(0,ship,s.sky.asteroids),ship.y)
  assert.deepEqual(p.toArray(),ship.toArray())
})
