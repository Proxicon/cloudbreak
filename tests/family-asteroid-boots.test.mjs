import test from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {distance,fields,newBelt,slot} from '../src/asteroids.js'
import {landingDeck} from '../src/orbital-flight.js'
import {rockContact,rockSweep} from '../src/asteroid-contact.js'
import {clearings,giantHeights,giantSupport} from '../src/giant-rock.js'
import {spawnRock} from '../src/space-mining.js'
import {bootStep} from '../src/asteroid-boots.js'

const centre={x:5100,y:30000,z:0}
const step=(s,from,to,drive={})=>bootStep(0,s,from,to,from.bootSurface,{jet:from.jet,...drive},.05)

test('a jet can reach every side of an irregular mesh without crossing the rock',()=>{
  const s=newBelt(),b=spawnRock(s,0,centre,'small')
  for(const axis of ['x','y','z'])for(const sign of [-1,1]){
    const from={...centre,[axis]:centre[axis]+34*sign,jet:true}
    const pilot=step(s,from,{...centre,[axis]:centre[axis]-34*sign})
    assert.equal(pilot.bootSurface.id,b.id)
    assert.ok(pilot.bootSurface[axis]*sign>.55)
    assert.ok(distance(rockContact(b,pilot),pilot)<.001)
    assert.ok(!pilot.jet)
    const released=step(s,pilot,pilot,{jet:true})
    assert.ok(released.jet&&!released.bootSurface)
    assert.ok(distance(released,pilot)>.75)
  }
})

test('tangent steps round the underside instead of reversing the W key at the pole',()=>{
  const s=newBelt(),b=spawnRock(s,0,centre,'small')
  let p=step(s,{...centre,y:centre.y+32,jet:true},centre)
  let below=false,around=false
  for(let i=0;i<640;i++){
    const q=step(s,p,p,{move:1})
    assert.equal(q.bootSurface?.id,b.id)
    assert.ok(distance(p,q)>.18&&distance(p,q)<.6)
    if(q.y<b.y-b.r*.6)below=true
    if(below&&q.y>b.y+b.r*.3)around=true
    p=q
  }
  assert.ok(below&&around)
})

test('jet enters the drilled opening and the boots stay on the tunnel floor, wall and ceiling',()=>{
  const s=newBelt(),b=spawnRock(s,0,centre,'small')
  const cuts=Array.from({length:8},(_,i)=>[0,0,i])
  s.sites[b.id]={cuts}
  const a={x:b.x+2,y:b.y+2,z:b.z+29,jet:true}
  const inside=step(s,a,{...a,z:b.z+8})
  assert.ok(inside.jet&&!inside.bootSurface)
  const roof=step(s,inside,{...inside,y:b.y+6})
  assert.ok(roof.bootSurface.y<-.99&&Math.abs(roof.y-b.y-4)<.001)
  const wall=step(s,inside,{...inside,x:b.x-2})
  assert.ok(wall.bootSurface.x>.99&&Math.abs(wall.x-b.x)<.001)
  let p=step(s,inside,{...inside,y:b.y-1})
  for(let i=0;i<12;i++)p=step(s,p,p,{move:1})
  assert.ok(p.bootSurface.y>.99&&Math.abs(p.y-b.y)<.001&&Math.abs(p.z-5)<.001)
  cuts.push([0,-1,1])
  const falling=step(s,p,p)
  assert.ok(!falling.bootSurface&&falling.vy<0)
  assert.equal(falling.y,p.y)
})

test('stepping into a shaft wall as the floor is drilled drops the pilot onto the next cut',()=>{
  const g=new Game(firstWorld()),p=g.create('Driller','#88aacc',0),guest=g.create('Observer','#dd8833',1)
  const b=fields(0)[0].rocks[0],s=g.s.asteroids
  g.connect(p.id);g.connect(guest.id)
  // Place the pilot 5 cm inside the shaft edge. One normal step would
  // put both feet inside the adjacent unexcavated column.
  Object.assign(p,{x:b.x-54,y:b.y+b.r*slot.top,z:b.z+.05})
  let seq=0
  const act=(op,data)=>g.action(p.id,{op,seq:++seq,seat:null,planet:0,...data})
  const hold=move=>act('input',{move,strafe:0,lift:0,yaw:0,pitch:-Math.PI/2})
  act('resume')
  for(let depth=1;depth<=6;depth++){
    hold(0)
    act('orbitCut',{yaw:0,pitch:-Math.PI/2})
    let stepped=false
    for(let i=0;i<34;i++){
      const step=depth>=4&&!stepped&&s.sites[b.id]?.cuts?.length===depth
      hold(step?1:0)
      stepped||=step
      g.step()
      assert.ok(p.z>=b.z,'crossed the solid shaft wall')
      assert.ok(p.y>=b.y+4*(22-depth)-.001,'fell through the uncut floor')
    }
    const cuts=s.sites[b.id].cuts
    assert.equal(cuts.length,depth)
    assert.equal(stepped,depth>=4)
    assert.equal(p.bootSurface?.id,b.id)
    assert.ok(Math.abs(p.y-b.y-4*cuts.at(-1)[1])<.001)
    const remote=g.frame(guest.id).pilots.find(q=>q.id===p.id)
    assert.deepEqual(remote.bootSurface,p.bootSurface)
  }
  const restored=new Game(structuredClone(g.snapshot())),miner=restored.connect(p.id)
  restored.step()
  assert.equal(miner.bootSurface?.id,b.id)
  assert.ok(distance(miner,p)<.001)
})

test('giant silhouettes have relief on both sides and every landing clearing supports the wings',()=>{
  const profiles=new Set()
  for(let seed=0;seed<4;seed++){
    const b={...fields(0)[0].rocks[0],seed},upper=[],lower=[]
    for(let i=0;i<64;i++){
      const angle=(i+.5)*Math.PI/32,u=.62*Math.cos(angle),v=.62*Math.sin(angle)
      const [lo,hi]=giantHeights(b,u,v)
      assert.ok(hi>lo)
      upper.push(hi)
      lower.push(lo)
      // Outside the cave, flight height queries and the foot-contact
      // mesh must agree from either direction, including steep ridges.
      if(i%4!==1)continue
      const p={x:b.x+b.r*u,z:b.z+b.r*v,y:b.y}
      for(const [side,height] of [[1,hi],[-1,lo]]){
        const hit=rockSweep(b,{...p,y:b.y+side*b.r*1.4},p)
        assert.ok(hit&&hit.normal.y*side>0)
        assert.ok(Math.abs(hit.y-(b.y+height*b.r))<.001)
      }
    }
    for(const profile of [upper,lower])assert.ok(Math.max(...profile)-Math.min(...profile)>.08)
    assert.ok(upper.filter(h=>h===slot.top).length<upper.length/2)
    profiles.add(upper.join(','))
    for(const [x,z] of clearings)assert.ok(giantSupport(b,x,z,22/b.r))
  }
  assert.equal(profiles.size,4)
})

test('steep giant ridges catch a descending pilot on the outward face across all planets',()=>{
  const state=newBelt()
  for(let planet=0;planet<7;planet++){
    const b=fields(planet)[0].rocks[0]
    for(const [u,v] of [[-.3,-.33],[.64,-.34]]){
      const y=b.y+b.r*giantHeights(b,u,v)[1]
      const from={x:b.x+b.r*u,y:y+5,z:b.z+b.r*v},to={...from,y:y-2}
      const hit=rockSweep(b,from,to,state)
      assert.ok(hit.normal.y>0&&Math.abs(hit.y-y)<.001)
      const p=bootStep(planet,state,from,to,undefined,{jet:true,lift:-1},.05)
      assert.equal(p.bootSurface?.id,b.id)
      assert.ok(distance(hit,p)<.001&&distance(hit.normal,p.bootSurface)<.001)
      assert.equal(landingDeck(planet,{...from,y:b.y+b.r},state),-Infinity)
    }
  }
})

test('family underside grip, heading and on-foot support survive a held lift, observer and reconnect',()=>{
  const g=new Game(firstWorld()),p=g.create('Pilot','#88aacc',0),guest=g.create('Guest','#dd8833',1)
  const b=fields(0)[0].rocks[0]
  g.connect(p.id);g.connect(guest.id)
  const below={x:b.x+12,y:b.y-b.r*1.2,z:b.z-4}
  const surface=rockSweep(b,below,{...below,y:b.y})
  Object.assign(p,{x:below.x,y:surface.y-12,z:below.z,jet:true})
  let seq=0
  const act=(op,data={})=>g.action(p.id,{seq:++seq,op,planet:0,seat:null,...data})
  const advance=(n,data)=>{for(let i=0;i<n;i++){
    act('input',{move:0,strafe:0,lift:0,yaw:0,pitch:0,...data})
    g.step()
  }}
  act('resume')
  advance(18,{lift:1})
  assert.equal(p.bootSurface?.id,b.id)
  assert.ok(!p.jet&&p.bootSurface.y<0)
  assert.ok(distance(p,surface)<.001&&distance(p.bootSurface,surface.normal)<.001)
  const initial={...p}
  advance(12,{strafe:1})
  assert.ok(distance(p,initial)>2.5)
  assert.deepEqual(g.frame(guest.id).pilots.find(o=>o.id===p.id).bootSurface,p.bootSurface)
  const after=new Game(structuredClone(g.snapshot()))
  const recovered=after.connect(p.id)
  assert.equal(distance(recovered,p),0)
  after.step()
  assert.equal(recovered.bootSurface.id,b.id)
  advance(1,{lift:1})
  assert.ok(p.jet&&!p.bootSurface)
  advance(10,{lift:1})
  assert.equal(p.bootSurface.id,b.id)
  act('jet')
  assert.ok(p.jet&&!p.bootSurface)
  assert.ok(distance(rockContact(b,p),p)>2)
})

test('an orbital hail reaches a boardable hover in free flight and below a small rock, or lands on the giant cap',()=>{
  const b=fields(0)[0].rocks[0]
  for(const where of ['jet','underside','shelf']){
    let g=new Game(firstWorld()),p=g.create('Caller','#88aadd',0)
    let ship=g.s.fleet[p.id+'-Kestrel']
    const id=ship.id,pilot=p.id
    g.connect(pilot)
    let seq=0
    const act=(op,data)=>g.action(pilot,{op,planet:0,seat:null,seq:++seq,...data})
    act('resume')
    if(where==='shelf')Object.assign(p,{x:b.x,y:b.y+b.r*.45,z:b.z,jet:false})
    else if(where==='underside'){
      const s=g.s.asteroids
      spawnRock(s,0,centre,'small')
      Object.assign(p,step(s,{...centre,y:centre.y-36,jet:true},centre))
      assert.ok(p.bootSurface.y<-.75)
    }else Object.assign(p,{x:-10000,y:28800,z:1600,jet:true})
    act('recall',{to:centre})
    const {duration,route}=ship.task
    assert.equal(route.hover,where!=='shelf')
    assert.ok(distance(p,route.to)<27)
    for(let i=1;i<=duration+3;i++){
      g.step()
      if(i===20){
        g=new Game(structuredClone(g.snapshot()))
        p=g.connect(pilot)
        ship=g.s.fleet[id]
        act('resume')
      }
    }
    assert.ok(!ship.task&&ship.recalled)
    assert.equal(ship.air,where!=='shelf')
    assert.ok(distance(ship,route.to)<.01)
    assert.equal(distance(g.s.fleet[pilot+'-ATV'],ship),0)
    assert.ok(g.boarding(p).includes(ship.id))
    act('board',{target:ship.id})
    assert.equal(p.seat,ship.id)
    assert.ok(!p.bootSurface&&!p.jet)
  }
})

test('drilling protects parked skids, and a hole between support probes invalidates a new pad',()=>{
  const g=new Game(firstWorld()),p=g.create('Borer','#ffaa22',0),b=fields(0)[0].rocks[0]
  const y=b.y+b.r*slot.top,ship=g.s.fleet[p.id+'-Kestrel'],s=g.s.asteroids
  g.connect(p.id)
  Object.assign(p,{x:b.x-2,y,z:b.z+2})
  Object.assign(ship,{x:b.x-12,y,z:p.z,air:false})
  let seq=0
  const act=(op,data)=>g.action(p.id,{op,seq:++seq,seat:null,planet:0,...data})
  act('resume')
  function drill(){
    const hold=()=>act('input',{move:0,strafe:0,lift:0,yaw:0,pitch:-1.5})
    hold()
    act('orbitCut',{yaw:0,pitch:-Math.PI/2})
    for(let i=0;i<18;i++){hold();g.step()}
  }
  drill()
  assert.equal(s.sites[b.id]?.cuts,undefined)
  assert.equal(p.stock[b.item],undefined)
  assert.match(g.frame(p.id).orbital.note.message,/landing area/)
  p.x=b.x-54
  const pad={...p,x:p.x-10}
  assert.equal(landingDeck(0,pad,s),y)
  drill()
  assert.equal(p.stock[b.item],1)
  assert.equal(s.sites[b.id].cuts.length,1)
  assert.equal(landingDeck(0,pad,s),-Infinity)
  assert.equal(landingDeck(0,ship,s),y)
})
