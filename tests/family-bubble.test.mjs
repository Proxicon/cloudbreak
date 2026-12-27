import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld,cutterPose,waterJobs} from '../dist-server/index.mjs'
import {network,trappedAir} from '../src/cave-water.ts'
import {store} from '../server/storage.mjs'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

// A previously dug, flooded shaft off the Home coast. The shaft turns
// under the seabed at -24 m. The last section has only a 4 m throat.
function dive(dry=false){
  const state=firstWorld(),g=new Game(state),w=g.world(0)
  const p=g.create('Diver','#45789a',0),v=state.fleet[p.id+'-Bubble']
  g.connect(p.id)
  const cells=[]
  for(let k=978;k<=1005;k++)for(let i=k<987?275:272;i<=(k<987?275:278);i++)
    for(let j=-13;j<(k>=997?0:-6);j++)
      cells.push([i,j,k,dry&&k<997?-10000:.6])
  w.append(cells)
  // Fixed head isolates motion from filling time in a newly constructed fixture.
  w.cavesStep=()=>{}
  Object.assign(v,{x:1102,y:-4,z:3999,yaw:0,carrier:null})
  Object.assign(p,{x:v.x,y:v.y,z:v.z})
  const act=(op,args={})=>g.action(p.id,{op,seq:g.active.get(p.id).seq+1,seat:p.seat,epoch:state.fleet[p.seat]?.epoch,...args})
  act('board',{target:v.id});act('resume')
  const steer=(move,lift,n,boost=false)=>{
    for(let i=0;i<n;i++){
      const prev=v.y
      act('input',{lift,move,strafe:0,yaw:0,pitch:-.1,boost})
      g.step()
      assert.ok(Math.abs(v.y-prev)<1.1,'Bubble jumped from '+prev+' to '+v.y)
      assert.equal(v.y,p.y)
    }
  }
  return {g,p,v,w,steer,act}
}

test('Bubble dives through the original floor, turns under the rock and resurfaces only in the shaft',()=>{
  const {v,w,steer,act,g,p}=dive()
  steer(0,-1,51)
  assert.ok(v.y< -36 && v.y>w.passage(v.x,v.y,v.z).bottom)
  const depth=v.y
  steer(1,0,54)
  assert.ok(v.z<3970)
  assert.equal(v.y,depth)
  assert.equal(w.passage(v.x,v.y,v.z).top,-24)
  g.disconnect(p.id);g.connect(p.id);act('resume')
  assert.equal(v.driver,p.id)
  assert.equal(p.y,depth)
  steer(0,1,32)
  assert.ok(v.y<=-26&&v.y> -27)
  steer(0,-1,50)
  assert.ok(v.y>=-49.64&&v.y< -49)
  steer(0,1,20)
  steer(1,0,25,true)
  assert.ok(v.z>3953&&v.z<3957,'pods stop at the narrow throat')
  act('exit')
  assert.ok(p.swim&&p.y< -30)
  act('board',{target:v.id});act('resume')
  steer(-1,0,68)
  assert.ok(v.z>3996)
  steer(0,1,70)
  assert.ok(v.y>-1&&g.frame(p.id).pilots.some(o=>o.id===p.id))
})
test('solid and dry cells stop the bow without lifting the pilot',()=>{
  const {v,steer}=dive(true)
  steer(0,-1,50)
  const depth=v.y
  steer(1,0,32,true)
  assert.ok(v.z>=3995 && v.z<3997)
  assert.equal(v.y,depth)
})

// An offshore mouth charges the horizontal tunnel. The last 12 m of
// overburden at the inland end takes two actual upward cutter passes.
const x=10002,z=3762
function inlet(){
  const state=firstWorld(),rows=state.planets[0].caves=[]
  for(let i=2499;i<=2501;i++)for(let k=937;k<=960;k++)for(let j=-6;j<-2;j++)rows.push([i,j,k,.6])
  return state
}
test('Bubble surfaces in trapped air, exits dry, then vents the shaft and retrieves through it',()=>{
  let g=new Game(inlet()),p=g.create('Diver','#88aacc',0),w=g.world(0)
  g.connect(p.id)
  const bubble=p.id+'-Bubble',ship=p.id+'-Kestrel'
  const act=(op,data={})=>g.action(p.id,{op,seat:p.seat,epoch:g.s.fleet[p.seat]?.epoch,
    seq:g.active.get(p.id).seq+1,...data})
  function swim(n,lift=0,cut=false){
    for(let i=0;i<n;i++){
      act('input',{pitch:1.5,move:0,strafe:0,lift,yaw:0,cut})
      g.step()
    }
  }
  Object.assign(g.s.fleet[bubble],{x,z,y:-12,yaw:0,carrier:null})
  Object.assign(g.s.fleet[ship],{x:x+25,z,y:23,yaw:0})
  Object.assign(p,{x,z,y:-12})
  act('board',{target:bubble});act('resume')
  swim(1,0,true)
  assert.ok(g.cutters[0].contact)
  swim(80,1)
  assert.equal(p.y,-8)
  assert.equal(w.passage(x,-10,z).water,-8)
  assert.equal(w.passage(x,-3,z).water,-10000)
  assert.ok(w.passage(x,-12,z+24).water>-12)
  assert.throws(()=>act('retrieve'),/overhang/)
  act('exit')
  swim(10)
  assert.ok(!p.swim&&Math.abs(p.x-x)>=6&&Math.abs(p.y+8)<.02)
  const dir=mkdtempSync(join(tmpdir(),'bubble-air-'))
  try{
    const db=store(dir,{admin:'unused',world:g.snapshot()})
    try{g=new Game(db.read())}finally{db.close()}
  }finally{rmSync(dir,{recursive:true,force:true})}
  p=g.connect(p.id);w=g.world(0)
  act('resume')
  swim(80)
  assert.ok(!p.swim&&Math.abs(p.y+8)<.02)
  assert.equal(w.passage(x,-10,z).water,-8)
  act('board',{target:bubble});act('resume')
  swim(1,0,true)
  assert.equal(w.passage(x,-10,z).top,Infinity)
  swim(240,1)
  assert.ok(Math.abs(p.y-.6)<.1)
  assert.ok(w.floor(x,z)>p.y+2,'undisturbed height still above the new opening')
  act('retrieve')
  assert.ok(g.s.fleet[ship].task.to.y>w.floor(x,z))
  for(let i=0;i<140;i++)g.step()
  assert.equal(p.seat,ship)
  assert.equal(g.s.fleet[bubble].carrier,ship)
})

test('a jetpack pilot can call a nearby Kestrel onto the water in a newly opened pit',()=>{
  for(const height of [2.6,55]){
    const g=new Game(firstWorld()),w=g.world(0),p=g.create('Pilot','#88aacc',0)
    const ship=g.s.fleet[p.id+'-Kestrel'],bubble=g.s.fleet[p.id+'-Bubble']
    const z=3658,rows=[]
    for(let a=-10;a<=10;a++)for(let b=-10;b<=10;b++){
      if(a*a+b*b>100)continue
      for(let j=-4;j*4<w.terrain.height(x+4*a,z+4*b);j++)
        rows.push([2500+a,j,Math.floor(z/4)+b,j<=0?.6:-10000])
    }
    g.connect(p.id)
    w.append(rows)
    Object.assign(bubble,{x,z,y:.6,yaw:0,carrier:null})
    Object.assign(ship,{x:x+7,z,y:8.6,yaw:0,air:true})
    Object.assign(p,{x,z,y:height,yaw:0,jet:true})
    g.action(p.id,{op:'resume',seq:1,seat:null})
    g.action(p.id,{op:'recall',seq:2,seat:null})
    const pad=ship.task.to
    assert.ok(w.passage(pad.x,pad.y,pad.z)?.top===Infinity)
    assert.ok(Math.hypot(pad.x-x,pad.z-z)<25)
    assert.equal(pad.y,.6)
    for(let i=0;i<150;i++)g.step()
    assert.ok(ship.recalled&&!ship.task&&ship.afloat&&Math.abs(ship.y-.6)<.01)
    assert.ok(!bubble.carrier&&!p.seat&&p.jet)
  }
})

test('pressure workers retain new air while edits queue and refill only after the opening',async t=>{
  const a=new Game(inlet()).world(0),b=new Game(inlet()).world(0)
  b.solver=waterJobs(b,3,false)
  t.after(()=>b.solver.close())
  for(let i=0;i<116;i++){
    for(const w of [a,b]){
      if(i===4||i===28)assert.equal(w.excavate(cutterPose('Bubble',{x,y:i===4?-12:-8,z},0,1.5)),'cut')
      w.step();w.cavesStep()
    }
    if(i%8===7||i===115){
      await b.solver.idle()
      assert.deepEqual(b.p.caves,a.p.caves)
      if(i<28)assert.equal(b.passage(x,-10,z).water,-8)
    }
  }
  assert.ok(Math.abs(b.passage(x,-10,z).water-.6)<.1)
})

test('a blast door seals the only side vent and a higher blind pocket stays dry when it opens',()=>{
  const rows=[[0,-3,0,.6],[1,-3,0,.6],[2,-3,0,.6],[2,-2,0,trappedAir],
    [2,-1,0,trappedAir],[3,-2,0,trappedAir]]
  for(let j=-2;j<=1;j++)rows.push([4,j,0,-10000])
  const door={k:4,r:3,x:6,y:-8,z:2,hp:100,open:false}
  function run(){
    const g=network(rows,{height:x=>x===2?-8:8},[door])
    for(let i=0;i<160;i++)g.tick(()=>.6,(x,z,q)=>q)
  }
  run()
  assert.equal(rows[3][3],trappedAir)
  door.open=true
  run()
  assert.ok(rows[3][3]>=-4)
  assert.equal(rows[4][3],trappedAir)
})
