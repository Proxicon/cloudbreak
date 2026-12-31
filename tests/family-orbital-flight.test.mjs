import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {asteroidFloor,asteroidRoof,distance,fields,slot} from '../src/asteroids.js'
import {asteroidApproach,planAsteroidLanding,sampleAsteroidLanding} from '../src/asteroid-landing.js'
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

test('V under the Home shelf rounds the rim, flares and resumes with crew and cargo',()=>{
  const start={x:550,z:-3450,y:25852,yaw:0}
  assert.equal(asteroidApproach(0,start).distance,153)
  const {g,p,r,ship,action}=crew(start.x,start.y,start.z)
  assert.throws(()=>action('land',{asteroid:field.rocks[1].id}),/shelf unavailable/)
  assert.throws(()=>action('land',{asteroid:giant.id,planet:1}),/shelf unavailable/)
  action('land',{asteroid:giant.id,planet:0,to:start,duration:1})
  const {duration,to,route}=ship.task
  assert.equal(route.id,giant.id)
  assert.deepEqual(to,route.to)
  assert.equal(to.y,top)
  assert.equal(landingDeck(0,to),top)
  assert.ok(duration>100&&duration<450)
  let game=g,v=ship,previous=start,rounded=false,speed=0
  for(let tick=1;tick<=duration;tick++){
    game.step()
    const expected=sampleAsteroidLanding(route,tick/20)
    for(const axis of ['x','y','z','yaw'])assert.equal(v[axis],expected[axis])
    assert.ok(!hullBlocked(0,previous,v,previous.yaw,v.yaw))
    const nextSpeed=distance(previous,v)*20
    assert.ok(nextSpeed<=105.01&&Math.abs(nextSpeed-speed)<6.1)
    speed=nextSpeed
    if(Math.abs(v.y-giant.y)<5)rounded=Math.hypot(v.x-giant.x,v.z-giant.z)>giant.r+22
    for(const o of [game.s.players[p.id],game.s.players[r.id],game.s.fleet[p.id+'-ATV']])
      assert.equal(distance(o,v),0)
    if(tick===Math.floor(duration/2)){
      game=new Game(structuredClone(game.snapshot()))
      v=game.s.fleet[ship.id]
      for(const rider of [p,r])assert.equal(game.connect(rider.id).seat,v.id)
    }
    previous={...expected}
  }
  assert.ok(rounded&&speed<1.4)
  assert.ok(!v.task&&!v.air)
  assert.equal(v.y,top)
})

test('side approaches and clear vertical descents reach a level cap on all planets',()=>{
  for(let planet=0;planet<7;planet++){
    const rock=fields(planet)[0].rocks[0],y=rock.y+rock.r*slot.top
    for(const from of [{x:rock.x+rock.r+60,z:rock.z,y:rock.y},{x:rock.x,z:rock.z,y:y+90}]){
      const route=planAsteroidLanding(planet,from)
      assert.equal(route.id,rock.id)
      assert.equal(landingDeck(planet,route.to),y)
      let prior=from
      for(const leg of route.legs){
        assert.ok(!hullBlocked(planet,prior,leg.to,0,0))
        if(from.y>y)assert.equal(Math.hypot(leg.to.x-from.x,leg.to.z-from.z),0)
        prior=leg.to
      }
    }
  }
})

test('shelf landing reserves other pilots’ berths, cancels on V and aborts for late traffic',()=>{
  const {g,p,r,ship,action}=crew(giant.x,giant.y-350,giant.z)
  const other=g.s.fleet[r.id+'-Kestrel']
  const preferred=planAsteroidLanding(0,ship).to
  // The other pilot is far from the shelf but already holds an approach.
  other.task={to:preferred}
  action('land')
  assert.equal(ship.task.route.id,giant.id)
  assert.ok(distance(preferred,ship.task.to)>=43)
  delete other.task
  for(let tick=0;tick<40;tick++)g.step()
  action('cancel')
  const stopped={...ship}
  g.step()
  assert.ok(!ship.task&&ship.air&&distance(ship,stopped)<.001)
  action('land')
  Object.assign(other,ship.task.to)
  const here={...ship}
  g.step()
  assert.ok(!ship.task&&ship.air&&distance(ship,here)<.001)
  assert.match(p.groundNotice.message,/occupied/)
})

test('no shelf or no clear berth never turns V into a planetary descent inside a field',()=>{
  const {g,ship,action}=crew(giant.x,25852,giant.z)
  const belt=g.s.asteroids
  assert.match(planAsteroidLanding(0,ship,belt,()=>true).reason,/occupied/)
  belt.sites[giant.id]={until:500}
  assert.throws(()=>action('land'),/giant shelf/)
  assert.throws(()=>action('land',{asteroid:giant.id}),/shelf unavailable/)
  assert.ok(!ship.task&&ship.air)
  assert.equal(ship.y,25852)
})
