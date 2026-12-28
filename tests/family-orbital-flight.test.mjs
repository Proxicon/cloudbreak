import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {asteroidFloor,asteroidRoof,fields,slot} from '../src/asteroids.js'
import {clearance,hullBlocked,landingDeck,transit,walkerBlocked} from '../src/orbital-flight.js'

const field=fields(0)[0],giant=field.rocks[0],top=giant.y+giant.r*slot.top
function crew(x,y,z){
  const g=new Game(firstWorld()),p=g.create('Pilot','#55aadd',0),r=g.create('Guest','#ffddaa',1)
  const ship=g.s.fleet[p.id+'-Kestrel']
  Object.assign(ship,{x,y,z,air:true,yaw:0})
  for(const rider of [p,r]){
    g.connect(rider.id)
    Object.assign(rider,{x,y,z})
    g.board(rider,ship)
  }
  let seq=0
  const action=(op,input={})=>g.action(p.id,{seq:++seq,op,seat:p.seat,epoch:g.s.fleet[p.seat]?.epoch,...input})
  const fly=(input={})=>{
    action('input',{pitch:0,yaw:0,strafe:0,move:0,lift:0,...input})
    g.s.tick++
    g.motion(p.seat?null:p,p.seat?ship:null,g.active.get(p.id))
  }
  action('resume')
  return {g,p,r,ship,action,fly}
}

test('unscanned approach, grazing turn, overhead field and overlapping braking zones',()=>{
  for(let planet=0;planet<7;planet++){
    for(const f of fields(planet)){
      const above={...f,y:f.y+f.r}
      assert.equal(transit(planet,above,.05,390,-1,1,18000,true,false).speed,105)
      assert.equal(transit(planet,{...f,x:f.x+f.r+299},.05,390,0,1,18000,true,false).amount,0)
    }
  }
  const pair=[field,{...field,x:field.x+field.r*2+450}]
  for(let dx=0;dx<=450;dx+=5){
    assert.ok(clearance({...field,x:field.x+field.r+dx},pair)<=225)
  }
  const p={...field,x:field.x+field.r+2}
  let amount=0,last=105
  for(let i=0;i<340;i++){
    const next=transit(0,p,.05,390,0,amount,18000,true,false)
    assert.ok(next.speed>=last&&next.speed<=2150)
    p.x+=next.speed*.05;last=next.speed;amount=next.amount
    if(last===2150)break
  }
  assert.equal(last,2150)
  assert.equal(transit(0,p,.05,390,0,0,18000,true,false).amount,.05*.4)
})

test('a wing sweep catches a small rock and a map seam never sweeps through the planet',()=>{
  const b=field.rocks[1]
  const a={x:b.x+b.r+15,y:b.y-4,z:b.z-53}
  assert.ok(hullBlocked(0,a,{...a,z:b.z+54},0,0))
  assert.ok(!hullBlocked(0,{...a,x:-166495},{...a,x:166499},0,0))
})

test('loaded cruise reaches 40 km, stops at ceiling and reloads with passenger and cargo',()=>{
  const {g,p,r,ship,action,fly}=crew(-6000,21600,4000)
  action('flight')
  for(let i=0;i<360&&ship.y<40000;i++)fly({pitch:1.5,boost:true})
  assert.ok(ship.y>=40000&&ship.orbit>.99)
  const before=ship.z
  fly({boost:true})
  assert.ok(Math.abs(before-ship.z-107.5)<.1)
  assert.equal(r.y,ship.y)
  const restored=new Game(structuredClone(g.snapshot()))
  for(const rider of [p,r]){
    const q=restored.connect(rider.id)
    assert.equal(q.seat,ship.id)
    assert.equal(q.y,ship.y)
  }
  for(const kind of ['ATV','Sol','Bubble','Anchor']){
    const v=restored.s.fleet[p.id+'-'+kind]
    assert.equal(v.carrier,ship.id)
    assert.equal(v.y,ship.y)
  }
  for(let i=0;i<100;i++)fly({pitch:1.5,boost:true})
  assert.equal(ship.y,45000)
})

test('cross an orbital pole once, then continue through delayed steering and a save',()=>{
  const {g,p,ship,action,fly}=crew(46,35000,-83249)
  ship.velocity=390
  action('flight')
  fly({boost:true,pole:false})
  assert.equal(ship.pole,true)
  const crossing=ship.z
  fly({boost:true,pole:false})
  assert.ok(ship.z>crossing)
  fly({boost:true,pole:true,yaw:Math.PI})
  const after=new Game(structuredClone(g.snapshot()))
  assert.equal(after.connect(p.id).yaw,Math.PI)
  assert.equal(after.s.fleet[ship.id].pole,true)
})

test('land on a shelf, enter the aperture, reconnect inside and climb back out',()=>{
  const {g,p,ship,action,fly}=crew(giant.x,top+90,giant.z)
  const x=k=>giant.x+giant.r*k
  assert.equal(landingDeck(0,{...ship,x:x(.46)}),-Infinity)
  action('land')
  for(let i=0;i<100&&ship.task;i++)g.step()
  assert.equal(ship.task,undefined)
  assert.equal(ship.air,false)
  assert.equal(ship.y,top)
  action('exit')
  assert.ok(Math.abs(p.y-top)<1)
  // Walk into the crack at its upper end, then turn back underneath the roof.
  Object.assign(p,{x:x(.695),z:giant.z,y:top})
  const walk=dir=>fly({move:1,yaw:-dir*Math.PI/2,boost:true})
  for(let i=0;i<400&&p.x>x(.15);i++)walk(-1)
  assert.ok(p.x<=x(.15))
  const bed=giant.y+giant.r*slot.bed
  assert.equal(p.y,bed)
  assert.equal(asteroidFloor(0,p.x,p.y,p.z),bed)
  assert.equal(asteroidRoof(0,p.x,p.y+1,p.z),giant.y+giant.r*slot.roof)
  assert.ok(walkerBlocked(0,p.x,giant.y+giant.r*slot.roof-1,p.z,.4,1.75))
  g.disconnect(p.id)
  const restored=new Game(structuredClone(g.snapshot()))
  assert.equal(restored.connect(p.id).y,bed)
  g.connect(p.id)
  action('resume')
  for(let i=0;i<400&&p.x<x(.685);i++)walk(1)
  assert.equal(p.y,top)
  Object.assign(p,{x:x(-1.04),z:giant.z,y:top})
  for(let i=0;i<16;i++)fly()
  assert.ok(p.y<top-2)
  action('jet')
  for(let i=0;i<15;i++)fly({lift:1})
  assert.ok(p.jet&&p.y>top)
  Object.assign(p,{x:ship.x,z:ship.z+12,y:ship.y})
  g.board(p,ship)
  for(let i=0;i<50;i++)fly({lift:1})
  assert.ok(ship.air&&ship.y>top+5)
  // A direct descent would intersect our own landing shelf. Save on
  // both sides of the rift into the reserved Meridian approach lane.
  action('dock')
  assert.ok(ship.task.jump)
  const restoredFlight=new Game(structuredClone(g.snapshot()))
  for(let i=0;i<18;i++)restoredFlight.step()
  const docked=new Game(structuredClone(restoredFlight.snapshot()))
  for(let i=0;i<100;i++)docked.step()
  assert.equal(docked.s.fleet[ship.id].docked,'meridian')
  assert.equal(docked.s.players[p.id].y,docked.s.fleet.meridian.y+20)
})
