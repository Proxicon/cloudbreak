import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {steerGallery,wingContact} from '../src/wing-clearance.ts'

function scene(caves=[],frost=false){
  const state=firstWorld()
  state.planets[0].caves=caves
  if(frost)state.planets[2]={...structuredClone(state.planets[0]),id:2,seed:-40005532,hydro:undefined}
  const game=new Game(state),land=game.world(0)
  const pilot=game.create('Pilot','#6699ae',0)
  game.connect(pilot.id)
  const ship=state.fleet[pilot.id+'-Kestrel']
  const act=(op,args={})=>game.action(pilot.id,{op,seq:game.active.get(pilot.id).seq+1,
    seat:pilot.seat,epoch:state.fleet[pilot.seat]?.epoch,...args})
  return {game,land,pilot,ship,act}
}

function gallery(){
  const cells=[]
  for(let i=264;i<=286;i++)for(let k=78;k<=96;k++)for(let j=-55;j< -41;j++)
    cells.push([i,j,k,-10000])
  return cells
}

test('jetpack flight, personal fire and vehicle ordnance preserve the ceiling',()=>{
  const {game:g,pilot:p,land:w,act}=scene(gallery())
  Object.assign(p,{x:1102,z:354,y:-204,yaw:0})
  act('jet');act('resume')
  act('input',{move:1,lift:0,strafe:0,yaw:0,pitch:0})
  for(let i=0;i<5;i++)g.step()
  assert.equal(p.z,349)
  const initial=w.cells.size
  act('fire',{yaw:0,pitch:0})
  for(let i=0;i<8;i++)g.step()
  const small=w.cells.size-initial
  assert(small>0&&small<60)
  assert(!w.solid(1102,-202,310))
  let last=0
  for(const [source,power] of [['Nova',9],['Anchor',12],['Bubble',18],['ATV',18],['Kestrel',43],['Sol',46],['Rail',95],['Alpha',145]]){
    const x=1102+power*20+(source==='ATV'?100:0),y=-200,z=330
    const n=w.cells.size
    // Start the round inside the last cell of an excavated passage.
    const i=Math.floor(x/4),k=Math.floor(z/4)
    w.append([[i,y/4,k,-10000]])
    const origin={x,y,z,planet:0}
    g.s.bombs.push({...origin,id:g.s.nextId++,origin,source,power,arc:source==='Nova',
      mode:'plasma',pitch:0,yaw:0,velocity:200,remaining:150})
    g.step()
    assert(!w.solid(x,y,z-6)&&w.solid(x,y+44,z))
    const size=w.cells.size-n
    assert(size>small&&size>=last,source+' size '+size)
    last=size
  }
  assert.equal(w.p.changes.length,0)
})

test('land, dismount, reboard and take off in a sealed gallery without passing its roof',()=>{
  const {game:g,pilot:p,land:w,ship:v,act}=scene(gallery())
  Object.assign(v,{x:1102,y:-196,z:350,yaw:0,air:true})
  Object.assign(p,{x:v.x,y:v.y,z:v.z})
  act('board',{target:v.id})
  act('land')
  for(let i=0;i<50;i++)g.step()
  assert.equal(v.y,-220);assert.equal(v.air,false)
  act('exit')
  for(let i=0;i<5;i++)g.step()
  assert(!p.seat&&!w.solid(p.x,p.y+1,p.z)&&p.y< -210)
  act('board',{target:v.id});act('resume')
  for(let i=0;i<82;i++){
    act('input',{lift:1,move:0,strafe:0,yaw:0,pitch:0})
    g.step()
  }
  assert(v.air&&v.y> -194&&v.y+8< -164)
  act('drop')
  for(let i=0;i<35;i++)g.step()
  assert(!w.solid(v.x,-224,v.z)&&w.solid(v.x,-158,v.z))
  assert.equal(w.p.changes.length,0)
})

test('a stranded wing can lift straight out but cannot fly through a wall',()=>{
  const {game:g,pilot:p,ship:v,act}=scene(gallery().filter(([x,y])=>x>=273||y>=-51))
  Object.assign(v,{x:1102,y:-220,z:350,yaw:0,air:false})
  Object.assign(p,{x:v.x,y:v.y,z:v.z})
  act('board',{target:v.id});act('resume')
  for(let i=0;i<62;i++){
    act('input',{lift:1,move:0,strafe:0,yaw:0,pitch:0})
    g.step()
  }
  assert(v.air&&v.y> -204)
  for(let i=0;i<9;i++){
    act('input',{move:1,lift:0,strafe:0,yaw:0,pitch:0,boost:true})
    g.step()
  }
  assert(v.z>=321&&v.z<350)
})

test('hovering Kestrel slides, reverses and reports one harmless scrape per contact',()=>{
  const {game:g,pilot:p,ship:v,land:w,act}=scene(gallery())
  const observer=g.create('Observer','#cc5588',1)
  g.connect(observer.id)
  Object.assign(v,{x:1129.99,y:-200,z:354,yaw:0,air:true})
  Object.assign(p,{x:v.x,y:v.y,z:v.z})
  act('board',{target:v.id});act('resume')
  const step=(strafe,move=0,yaw=0)=>{
    act('input',{move,lift:0,strafe,yaw,pitch:0})
    g.step()
  }
  const bumps=()=>g.frame(observer.id).events.filter(e=>e.type==='wingBump')
  const start=w.cells.size,damage=v.damage
  for(let i=0;i<9;i++)step(1,1)
  assert.equal(bumps().length,1)
  const [hit]=bumps()
  assert.equal(hit.ship,v.id)
  assert.ok(hit.nx<-.9&&hit.x>=1148&&hit.x<1148.3)
  assert.ok(v.z<350&&v.x<1130,'reject only lateral thrust')
  assert.equal(v.side,0)
  assert.equal(v.bank,0)
  assert.equal(v.damage,damage)
  assert.equal(start,w.cells.size)
  assert.equal(g.s.bombs.length,0)
  const x=v.x
  step(-1)
  assert.ok(v.x<x,'reverse on the first step')
  // Restore a legacy pose with an outboard tip already inside rock.
  Object.assign(v,{x:1131,side:0,velocity:0})
  for(let i=0;i<7;i++)step(-1)
  assert.ok(v.x<1130)
  assert.ok(!wingContact(w.solid.bind(w),v,v))
})

test('a failed pivot leaves a way out and the swept tips cannot jump a thin pillar',()=>{
  const from={x:0,y:0,z:0,yaw:0},to={...from,yaw:Math.PI/2}
  const pillar=(x,y,z)=>x>=11&&x<=15&&z<=-11&&z>=-15
  assert.ok(!wingContact(pillar,from,from)&&!wingContact(pillar,to,to))
  assert.ok(wingContact(pillar,from,to))
  const slide=steerGallery(pillar,from,{...to,z:1})
  assert.deepEqual(slide.pose,{...from,z:1})
  assert.ok(wingContact((x,y,z)=>x>=23&&x<=27,from,{...from,x:55}))
  const stuck={...from,x:1}
  const wall=x=>x>=18
  assert.equal(steerGallery(wall,stuck,{...stuck,x:.8}),undefined)
  assert.deepEqual(steerGallery(wall,stuck,{...stuck,x:1.2}).pose,stuck)
})

test('boosted and rotating wing effects originate on the contacted face',()=>{
  const from={x:0,y:0,z:0,yaw:0}
  const wall=wingContact(x=>x>=18.02,from,{...from,x:94})
  assert.ok(wall.nx<-.99&&wall.x>=18.02&&wall.x<18.045)
  const roof=wingContact((x,y)=>y>=8.45,from,{...from,y:25})
  assert.ok(roof.ny<-.99&&roof.y>=8.45&&roof.y<8.475)
  const pillar=(x,y,z)=>x>=11&&x<=15&&z<=-11&&z>=-15
  const hit=wingContact(pillar,from,{...from,yaw:Math.PI/2})
  assert.ok(pillar(hit.x,hit.y,hit.z))
  assert.ok(!pillar(hit.x+.04*hit.nx,hit.y,hit.z+.04*hit.nz))
})

test('severed rock falls for both pilots, anchored rock stays, collapse persists once',()=>{
  const rows=gallery().filter(([x,y,z])=>!(x===275&&z===84&&y>=-50&&y<=-42))
  const {game:g,land:w,pilot:p}=scene(rows)
  const q=g.create('Observer','#cc5588',1)
  g.connect(q.id)
  assert(w.solid(1102,-195,338))
  w.drill({x:1102,y:-169,z:338,power:4,pitch:0,yaw:0})
  g.step()
  assert(!w.solid(1102,-195,338))
  const event=g.frame(p.id).events.find(e=>e.type==='collapse')
  assert(event.blocks.some(f=>f.y>f.bottom))
  assert.deepEqual(g.frame(q.id).events.find(e=>e.type==='collapse'),event)
  const restored=new Game(structuredClone(g.snapshot()))
  assert.equal(restored.world(0).cells.size,w.cells.size)
  assert(!restored.world(0).solid(1102,-195,338))
  assert.equal(restored.events.length,0)
})

test('Frostfall impact retains the ice material after the shelf opens for both pilots',()=>{
  const {game:g,pilot:p,ship:v}=scene([],true)
  const q=g.create('Observer','#cc5588',1)
  g.connect(q.id)
  const start={planet:2,x:888,y:67,z:1100,yaw:0}
  Object.assign(v,start,{air:true})
  Object.assign(p,start)
  Object.assign(q,start,{x:938})
  g.board(p,v)
  g.fire(p,v,{yaw:0,pitch:-.34})
  for(let i=0;i<8;i++)g.step()
  const hit=g.frame(p.id).events.find(e=>e.ice)
  assert(hit)
  assert.deepEqual(g.frame(q.id).events.find(e=>e.ice),hit)
  const frost=g.world(2),ice=frost.p.ice
  assert(ice.cuts.length>0)
  assert(ice.floes.length>0)
  assert.equal(g.frame(p.id).events.filter(e=>e.ice).length,2)
  assert.equal(frost.p.changes.length,0,'both plasma bolts spent their energy on the shelf')
  assert.equal(frost.local.water.size,0,'no accidental seabed crater beneath the ripple')
  const restored=new Game(structuredClone(g.snapshot()))
  assert.deepEqual(restored.world(2).p.ice.cuts,ice.cuts)
})
