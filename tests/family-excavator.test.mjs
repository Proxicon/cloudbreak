import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {store} from '../server/storage.mjs'
import {volley} from '../server/weapons.mjs'

function simulation(){
  const game=new Game(firstWorld()),land=game.world(0)
  const pilot=game.create('Survey','#6699ae',0)
  game.connect(pilot.id)
  const act=(op,data={})=>game.action(pilot.id,{op,seat:pilot.seat,
    seq:game.active.get(pilot.id).seq+1,epoch:game.s.fleet[pilot.seat]?.epoch,...data})
  act('resume')
  Object.assign(pilot,{x:1102,z:354,y:-204,yaw:0})
  const input=(pitch,move=1,cut=true)=>act('input',{pitch,move,yaw:0,strafe:0,lift:0,cut})
  return {game,land,pilot,act,input}
}

test('held cutter walks a level tunnel, a descent and a climb through a real save',()=>{
  const {game,land,pilot,input}=simulation()
  const samples=[]
  for(let i=0;i<280;i++){
    input(i<70?-.24:i<160?-.7:i<230?.72:0)
    const z=pilot.z
    game.step()
    if(i<2)assert.equal(land.cells.size,0)
    if(i>3)assert.ok(z-pilot.z>.24,'stopped at step '+i)
    if(i>6)samples.push([pilot.x,pilot.y,pilot.z,land.passage(pilot.x,pilot.y,pilot.z)?.bottom])
  }
  assert.equal(samples[50][1],-204)
  assert.ok(samples[189][1]< -209)
  assert.ok(pilot.y>samples[189][1]+3)
  assert.equal(game.s.bombs.length,0)
  const folder=mkdtempSync(join(tmpdir(),'ford-grade-'))
  try{
    const db=store(folder,{admin:'unused',world:game.s})
    const copy=db.read()
    db.close()
    const restored=new Game(copy).world(0)
    assert.deepEqual(restored.p.ramps,JSON.parse(JSON.stringify(land.p.ramps)))
    for(const [x,y,z,floor] of samples){
      assert.equal(restored.passage(x,y,z)?.bottom,floor)
      assert.equal(restored.solid(x,y+1.6,z),false)
    }
  }finally{rmSync(folder,{recursive:true,force:true})}
})

test('released, expired and held inputs stop the cutter and preserve protected ground',()=>{
  const {game,land,pilot,input,act}=simulation()
  input(0,0)
  for(let i=0;i<8;i++)game.step()
  assert.equal(game.cutters.length,0)
  input(0,0)
  game.step()
  assert.equal(game.cutters[0].ready,false)
  input(0,0,false)
  game.step()
  assert.equal(game.cutters.length,0)
  input(0);act('hold');game.step()
  assert.equal(game.cutters.length,0)
  const before=land.cells.size
  land.terrain.protected=()=>true
  act('resume')
  Object.assign(pilot,{x:1202,z:400})
  for(let i=0;i<6;i++){input(0);game.step()}
  assert.equal(land.cells.size,before)
  assert.equal(game.cutters[0].blocked,'Protected terrain')
})

test('Kestrel pilot hits a ridge 2 km away even after turning away',()=>{
  const {game,land,pilot}=simulation()
  const ship=game.s.fleet[pilot.id+'-Kestrel']
  Object.assign(ship,{x:1102,y:280,z:354,yaw:0,bank:0,pitch:0})
  const ridge=ship.z-2004
  land.terrain.height=(_,z)=>z<=ridge?300:1
  volley(game.s,pilot,ship,0,0,0,2000)
  ship.yaw=Math.PI
  game.contacts=[]
  const pair=game.s.bombs.slice()
  assert.equal(pair.length,2)
  for(const b of pair){
    let hit=false
    for(let step=0;step<55&&!hit;step++)hit=game.impact(b)
    assert.ok(hit)
    assert.ok(Math.abs(b.z-ridge)<2)
    assert.ok(Math.abs(b.x-ship.x)<.2)
    assert.ok(game.events.some(e=>e.id===b.id&&e.type==='impact'))
  }
  assert.equal(game.contacts.length,2)
})

test('a suit can enlarge a walking tunnel without lowering its floor',()=>{
  const {game,land,pilot,input}=simulation()
  for(let i=0;i<5;i++){input(0,0);game.step()}
  const {x,y,z}=pilot
  assert.equal(land.solid(x,y+8,z-4),true)
  const floor=land.passage(x,y,z-4).bottom
  assert.equal(land.excavate({kind:'Sol',x,y,z,dx:0,dz:-1,width:5,below:0,above:11,reach:12,slope:0}),'cut')
  assert.equal(land.solid(x,y+8,z-4),false)
  assert.equal(land.passage(x,y,z-4).bottom,floor)
})

test('the ATV drives under a five metre ceiling without sinking through the floor',()=>{
  const {game,land,pilot,input}=simulation()
  const atv=game.s.fleet[pilot.id+'-ATV']
  Object.assign(atv,{x:1102,z:1154,y:95,yaw:0,carrier:null})
  Object.assign(pilot,{x:atv.x,z:atv.z,y:atv.y})
  land.terrain.height=(_,z)=>z>1144?95:153
  land.water=()=>-10000
  game.board(pilot,atv)
  for(let i=0;i<90;i++){
    input(0)
    game.step()
    assert.equal(atv.y,95)
  }
  assert.ok(atv.z<1120)
  const passage=land.passage(atv.x,atv.y,atv.z)
  assert.equal(passage.top-passage.bottom,5)
})

test('Anchor waits for its open cut to flood and follows the actual waterline',()=>{
  const {game,land,pilot,input}=simulation()
  const boat=Object.values(game.s.fleet).find(v=>v.kind==='Anchor'&&!v.owner)
  Object.assign(boat,{x:1102,z:1154,y:.6,yaw:0})
  Object.assign(pilot,{x:boat.x,z:boat.z,y:boat.y})
  land.terrain.height=()=>11
  game.board(pilot,boat)
  const pose={kind:'Anchor',x:boat.x,y:boat.y,z:boat.z,dx:0,dz:-1,width:21,below:5,above:21,reach:28,slope:0}
  assert.equal(land.excavate(pose),'cut')
  input(0,1,false)
  game.motion(null,boat,game.active.get(pilot.id))
  assert.equal(boat.z,1154)
  for(const cell of land.cells.values())if(cell[1]<0)cell[3]=-1
  game.motion(null,boat,game.active.get(pilot.id))
  assert.ok(boat.z<1154)
  assert.equal(boat.y,-1)
  const floor=land.passage(boat.x,boat.y,boat.z).bottom
  land.excavate({...pose,y:-3.1,z:boat.z})
  assert.equal(land.passage(boat.x,boat.y,boat.z).bottom,floor)
  assert.ok(land.p.ramps.every(g=>g[3]>=floor))
})
