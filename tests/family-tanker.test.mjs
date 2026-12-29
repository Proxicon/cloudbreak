import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {validTankers} from '../server/tanker-save.mjs'
import {drawTap,recallWater,fleetFrame,fleetStep} from '../server/oasis-fleet.mjs'
import {relative} from '../server/fleet-pose.mjs'
import {tankAft,lipOffset,tapOffset} from '../src/oasis-hardware.js'
import {BELT,MOON,lunarAim} from '../src/lunar.js'

function send(g,p,op,data={}){
  return g.action(p.id,{seq:g.active.get(p.id).seq+1,op,planet:p.planet,
    seat:p.seat,epoch:g.s.fleet[p.seat]?.epoch,...data})
}
const action=(g,p,action,data={})=>send(g,p,'oasis',{action,...data})
function step(g,p,v,n){
  for(let i=0;i<n;i++){
    if(i%3===0)send(g,p,'input',{move:0,strafe:0,lift:0,yaw:v.yaw,pitch:0})
    g.step()
  }
}
function crew(g,name,miner=false){
  const p=g.create(name,'#3087aa',0)
  const starter=g.s.fleet[p.id+'-Kestrel']
  const v=miner?{...starter,id:p.id+'-Miner-1',serial:1,miner:true}:starter
  g.s.fleet[v.id]=v
  g.connect(p.id)
  send(g,p,'resume')
  return {p,v}
}
function board(g,p,v){
  Object.assign(p,relative(v,0,0,12))
  g.board(p,v)
  g.carry(v)
}
function yard(miner=false){
  const g=new Game(firstWorld()),{p,v}=crew(g,'Pilot',miner),ark=g.s.fleet.meridian
  Object.assign(v,relative(ark,0,20,174),{docked:ark.id,dockPilot:p.id})
  board(g,p,v)
  const order={rev:g.s.industry.rev,cmd:'water-order'}
  assert.throws(()=>action(g,p,'buildTanker',order),/ingots/)
  Object.assign(p.stock,{iron:10,copper:6,titanium:2})
  action(g,p,'buildTanker',order)
  action(g,p,'buildTanker',order)
  assert.equal(g.s.tankers.length,1)
  assert.deepEqual(p.stock,{})
  const rack=g.frame(p.id).oasis.tankers[0]
  send(g,p,'dock')
  step(g,p,v,100)
  assert.equal(g.frame(p.id).oasis.hitch.ready,false)
  assert.throws(()=>action(g,p,'hitch',{target:rack.id}),/Strafe/)
  assert.equal(p.seat,v.id)
  Object.assign(v,relative(rack,0,0,-tankAft))
  g.carry(v)
  assert.equal(g.frame(p.id).oasis.hitch.ready,true)
  action(g,p,'hitch',{target:rack.id})
  return {g,p,v,t:g.s.tankers[0]}
}
function hover(g,v){
  Object.assign(v,{x:2,y:25,z:5000,yaw:0,air:true})
  g.carry(v)
}
function pump(g,p,mode){action(g,p,'pump',{mode})}
const total=w=>Math.round([...w.local.water.values()].reduce((n,c)=>n+c.h*16000,0))

for(const miner of [false,true])test((miner?'Miner':'Kestrel')+' hitches one tanker and delivers a counted load across worlds',()=>{
  const {g,p,v,t}=yard(miner),litres=miner?15000:5000
  hover(g,v)
  action(g,p,'start')
  const {p:rider}=crew(g,'Rider')
  board(g,rider,v)
  assert.throws(()=>action(g,rider,'pipe',{open:true}),/Pilot/)
  action(g,p,'pipe',{open:true})
  pump(g,p,'fill')
  step(g,p,v,500)
  assert.ok(t.waterL>30000&&t.waterL<50000)
  assert.equal(v.waterL??0,0)
  step(g,p,v,400)
  assert.equal(t.waterL,50000)
  assert.equal(v.waterL,litres)
  assert.equal(v.pipe.mode,'')
  assert.throws(()=>send(g,p,'roll',{direction:1}),/retracting/)
  step(g,p,v,12)
  assert.equal(v.pipe,undefined)
  v.y=1800;g.carry(v)
  send(g,p,'warp',{planet:1})
  assert.equal(rider.planet,1)
  const w=g.world(1)
  Object.assign(v,{x:2,z:9.25,y:w.floor(2,2)+28,yaw:0})
  g.carry(v)
  action(g,p,'pipe',{open:true})
  pump(g,p,'pour')
  step(g,p,v,240)
  assert.equal(v.waterL,0)
  assert.equal(t.waterL,50000)
  assert.match(v.pipe.hint,/again/)
  assert.equal(total(w),litres)
  assert.equal(g.frame(p.id).oasis.activity.counts[2],1)
  pump(g,p,'stop')
  pump(g,p,'pour')
  step(g,p,v,690)
  assert.equal(t.waterL,0)
  assert.equal(total(w),litres+50000)
  const saved=new Game(structuredClone(g.snapshot()))
  assert.equal(total(saved.world(1)),litres+50000)
  assert.equal(saved.s.tankers[0].ship,v.id)
  assert.equal(saved.s.fleet[v.id].pipe,undefined)
})

test('A linked full tanker stays with the pilot through the lunar crossing and approach',()=>{
  const {g,p,v,t}=yard()
  t.waterL=50000
  Object.assign(v,{x:0,z:0,y:BELT,air:true,yaw:0,waterL:5000})
  g.carry(v)
  const aim=lunarAim(v.planet,v,0,0,v.lunar,MOON)
  send(g,p,'flight',{yaw:aim.yaw,pitch:aim.pitch})
  assert.equal(v.lunar.leg,'cross')
  let approached=false
  for(let i=0;i<1800&&v.lunar;i++){
    approached||=v.lunar.leg==='approach'
    const {yaw,pitch}=lunarAim(v.planet,v,0,0,v.lunar,v.planet===MOON?undefined:MOON)??v
    send(g,p,'input',{yaw,pitch,move:0,strafe:0,lift:0})
    g.step()
  }
  assert.ok(approached)
  assert.equal(v.lunar,undefined)
  assert.equal(v.planet,MOON)
  assert.equal(p.planet,MOON)
  const {ship,tankers}=g.frame(p.id).oasis
  assert.equal(ship.waterL,5000)
  assert.equal(ship.tankerL,50000)
  assert.equal(tankers.find(q=>q.id===t.id)?.planet,MOON)
})

test('A dry or distant tip never takes water. A stalled input lease or missing driver stops transfer.',()=>{
  const g=new Game(firstWorld()),{p,v}=crew(g,'Pilot')
  hover(g,v)
  v.y=122
  board(g,p,v)
  action(g,p,'pipe',{open:true})
  pump(g,p,'fill')
  step(g,p,v,70)
  assert.equal(v.pipe.length,100)
  assert.equal(v.waterL??0,0)
  v.y=25;g.carry(v)
  step(g,p,v,3)
  pump(g,p,'fill')
  step(g,p,v,5)
  assert.ok(v.waterL>0)
  for(let i=0;i<10;i++)g.step()
  const held=v.waterL
  assert.equal(v.pipe.mode,'')
  step(g,p,v,10)
  assert.equal(v.waterL,held)
  pump(g,p,'fill')
  g.disconnect(p.id)
  for(let i=0;i<40;i++)g.step()
  assert.equal(v.waterL,held)
  assert.equal(v.pipe,undefined)
})

test('Pouring back into an ocean cannot complete the pond objective',()=>{
  const g=new Game(firstWorld()),{p,v}=crew(g,'Mariner')
  hover(g,v)
  board(g,p,v)
  action(g,p,'start')
  action(g,p,'pipe',{open:true})
  pump(g,p,'fill')
  step(g,p,v,45)
  pump(g,p,'stop')
  assert.ok(v.waterL>125)
  pump(g,p,'pour')
  step(g,p,v,75)
  assert.equal(v.waterL,0)
  assert.equal(g.frame(p.id).oasis.activity.counts[2],0)
})

function park(){
  const {g,p,v,t}=yard()
  t.waterL=12000
  const w=g.world(7)
  Object.assign(v,{planet:7,x:0,z:0,y:w.floor(0,0),yaw:0,air:false})
  g.carry(v)
  const {p:other,v:next}=crew(g,'Gardener',true)
  Object.assign(other,relative(v,0,0,tankAft))
  assert.throws(()=>action(g,p,'detach'),/supports/)
  Object.assign(other,relative(v,0,0,tankAft+8))
  action(g,p,'detach')
  assert.equal(t.ship,undefined)
  assert.equal(t.planet,7)
  assert.equal(t.feet.length,4)
  g.disconnect(p.id)
  return {g,p:other,v:next,t}
}
test('An unattended outlet transfers real litres into the dry lunar surface',()=>{
  const {g,p,t}=park(),w=g.world(MOON)
  const litres=t.waterL,initial=total(w)
  Object.assign(p,relative(t,0,0,2))
  action(g,p,'valve',{target:t.id,open:true})
  g.disconnect(p.id)
  for(let i=0;i<30;i++)g.step()
  const delivered=litres-t.waterL
  assert.ok(delivered>0&&delivered<=300)
  assert.equal(total(w)-initial,delivered)
})

test('A shared tap and lip-limited valve spend one balance. A second pilot can hitch after restart.',()=>{
  const {g,p,v,t}=park()
  Object.assign(p,relative(t,0,0,2))
  action(g,p,'valve',{target:t.id,open:true})
  Object.assign(p,relative(t,tapOffset[0],0,tapOffset[2]))
  assert.equal(drawTap(g,p,t.id,250),250)
  let channel=0
  const water={
    level:()=>t.y+lipOffset[1]-(1750-channel)/16000,
    transfer(g,id,x,y,z,n,kind){
      assert.equal(kind,'valve')
      assert.equal(id,7)
      assert.equal(y,t.y+lipOffset[1])
      const amount=Math.min(1750-channel,n)
      channel+=amount
      return amount
    }
  }
  g.disconnect(p.id)
  for(let i=0;i<75;i++)fleetStep(g,water)
  assert.equal(t.waterL,11000)
  assert.ok(Math.abs(fleetFrame(g,p,water).tankers[0].drop-1000/16000)<.001)
  const reload=new Game(structuredClone(g.snapshot()))
  const tank=reload.s.tankers[0]
  assert.ok(tank.open)
  for(let i=0;i<150;i++)fleetStep(reload,water)
  assert.equal(tank.waterL,10000)
  assert.equal(tank.open,false)
  channel=0
  fleetStep(reload,water)
  assert.equal(channel,0)
  const pilot=reload.s.players[p.id],miner=reload.s.fleet[v.id]
  reload.connect(p.id)
  Object.assign(miner,relative(tank,0,0,-tankAft))
  board(reload,pilot,miner)
  action(reload,pilot,'hitch',{target:t.id})
  assert.equal(reload.s.tankers[0].ship,v.id)
  assert.equal(reload.s.tankers[0].waterL,10000)
  assert.throws(()=>action(reload,pilot,'hitch',{target:t.id}),/already linked/)
  assert.equal(pilot.seat,miner.id)
  assert.equal(drawTap(reload,pilot,t.id,250),0)
})

test('A loaded hull cannot follow a remote call or a summoned carrier. Local calls stay available.',()=>{
  const {g,p,v,t}=yard()
  t.waterL=50000
  v.waterL=5000
  assert.doesNotThrow(()=>recallWater(g,v,0))
  assert.throws(()=>recallWater(g,v,1),/55,000 L on Home/)
  const ark=g.s.fleet.meridian
  v.carrier=ark.id
  assert.throws(()=>recallWater(g,ark,6),/Pilot delivery/)
  t.waterL=v.waterL=0
  assert.doesNotThrow(()=>recallWater(g,ark,1))
  delete v.carrier
  hover(g,v)
  send(g,p,'rescue')
  const moon=g.world(7)
  Object.assign(v,{planet:7,x:0,z:0,y:moon.floor(0,0),air:false,waterL:1})
  assert.throws(()=>send(g,p,'recall'),/1 L on Moon/)
  assert.equal(g.frame(p.id).oasis.rescue.id,v.id)
  action(g,p,'waterRescue',{target:v.id})
  assert.equal(p.planet,7)
  assert.equal(p.seat,v.id)
  assert.equal(v.waterL,1)
})

test('A tanker checkpoint cannot duplicate a hitch or store negative or overflowing water',()=>{
  const {g,v,t}=yard()
  assert.ok(validTankers(g.s))
  t.waterL=-1
  assert.throws(()=>validTankers(g.s),/checkpoint/)
  t.waterL=50000
  v.waterL=5001
  assert.throws(()=>validTankers(g.s),/checkpoint/)
  v.waterL=0
  g.s.tankers.push({...t,id:'tanker-'+g.s.nextId++})
  assert.throws(()=>validTankers(g.s),/checkpoint/)
})
