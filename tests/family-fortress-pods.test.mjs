import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld,cutterPose} from '../dist-server/index.mjs'
import {stations,stationEye,nextStation,gallery} from '../src/bore-stations.js'
import {localDrive} from '../src/crew-drive.js'

function chamber(){
  const game=new Game(firstWorld()),land=game.world(0)
  const pilot=game.create('Survey','#6699ae',0)
  const fort=game.s.fleet.alpha
  game.connect(pilot.id)
  Object.assign(fort,{x:2102,z:1054,y:-200,yaw:0,air:true,aim:.4,elevation:.08,ramp:false})
  Object.assign(pilot,{x:fort.x,z:fort.z+33,y:fort.y+16})
  game.board(pilot,fort)
  let seq=0
  const act=(op,data)=>game.action(pilot.id,{seat:fort.id,epoch:fort.epoch,planet:0,seq:++seq,op,...data})
  act('resume')
  const fire=(station,props)=>act('input',{station,yaw:0,pitch:0,move:0,strafe:0,lift:0,cut:true,...props})
  const rows=[]
  // Leave 10–30 m between the pods and the four walls.
  for(let x=507;x<=543;x++)for(let z=245;z<=281;z++)
    for(let y=-51;y<=-38;y++)rows.push([x,y,z,-10000])
  land.append(rows)
  return {game,land,pilot,fort,fire}
}

test('all four excavator seats follow a turning hull and stay outside the coaming',()=>{
  let i=-1
  for(const [kind,heading] of [['Alpha',0],['Bravo',1.4],['Delta',-2.3]]){
    for(let j=0;j<4;j++){
      i=nextStation(i)
      const v={x:110,y:-321,z:215},p=cutterPose(kind,v,.02,-.02,i,heading)
      const x=(p.x-v.x)*Math.cos(heading)-(p.z-v.z)*Math.sin(heading)
      const z=(p.z-v.z)*Math.cos(heading)+(p.x-v.x)*Math.sin(heading)
      assert.ok(Math.abs(x-stations[j].x)<1e-8&&Math.abs(z-stations[j].z)<1e-8)
      assert.equal(p.eye,stationEye)
      assert.ok(Math.abs(p.dx+Math.sin(heading-j*Math.PI/2))<1e-8)
      assert.ok(Math.abs(p.dz+Math.cos(heading-j*Math.PI/2))<1e-8)
      assert.equal(p.dy,0)
      assert.ok(Math.max(Math.abs(x+3.36),Math.abs(z-10))>=50)
    }
  }
})

test('server traces a side cut, checks its entire footprint and keeps the gun independent',()=>{
  const {game,land,fort,fire}=chamber()
  const initial=land.cells.size
  for(const i of [-1,4,1.5,'2'])assert.throws(()=>fire(i),/Invalid excavator station/)
  fire(1,{epoch:fort.epoch+1})
  fire(1,{planet:1})
  game.step()
  assert.equal(land.cells.size,initial)
  fire(1,{x:123,y:90,z:130,reach:900,dx:-1})
  game.step()
  const beam=game.cutters[0]
  assert.equal(beam.blocked,undefined)
  assert.equal(beam.station,1)
  assert.equal(beam.x,fort.x+stations[1].x)
  assert.equal(beam.z,fort.z+stations[1].z)
  assert.equal(beam.reach,80)
  assert.equal(fort.aim,.4)
  assert.equal(fort.elevation,.08)
  const [x,y,z]=beam.strike
  assert.ok(x>fort.x+70&&Math.abs(y-fort.y-stationEye)<.001)
  for(const h of [fort.y+.1,fort.y+49])for(const side of [-60,60])
    assert.equal(land.solid(x+135,h,z+side),false)
  assert.ok(land.solid(x+145,y,z)&&land.solid(x+44,y,z+70))
  assert.ok(land.solid(fort.x-110,y,fort.z))
  const size=land.cells.size
  fire(3);game.step()
  assert.equal(land.cells.size,size,'changing station cannot bypass the cooldown')
  game.step();game.step()
  assert.ok(!land.solid(fort.x-110,y,fort.z))
  const recovered=new Game(structuredClone(game.s)).world(0)
  assert.equal(recovered.cells.size,land.cells.size)
  assert.ok(!recovered.solid(x+135,fort.y+48,z-59))
})

test('bow advances into a full clearance gallery before the next face enters range',()=>{
  const {game,land,fort,fire}=chamber()
  const z=fort.z
  fire(0,{pitch:-.025})
  game.step()
  assert.equal(game.cutters[0].blocked,undefined)
  const first=game.cutters[0].strike[2],count=land.cells.size
  fire(0);game.step();game.step();game.step()
  assert.equal(land.cells.size,count)
  assert.equal(game.cutters[0].contact,false)
  for(let i=0;i<360&&land.cells.size===count;i++){
    fire(0,{move:1,pitch:.025})
    game.step()
  }
  assert.ok(fort.z<z-45&&fort.z<first+5,'hull advanced to the mouth')
  assert.ok(land.cells.size>count)
  assert.ok(!land.solid(fort.x-54,fort.y+15,first-2*gallery.depth+3))
  assert.ok(!land.solid(fort.x+48,fort.y+15,first-2*gallery.depth+3))
})

test('a protected column at the far corner rejects the whole cut',()=>{
  const {game,land,fort,fire}=chamber()
  const initial=land.cells.size
  land.terrain.protected=(x,z)=>x>fort.x+186&&z>fort.z+60
  fire(1);game.step()
  assert.equal(game.cutters[0].blocked,'Protected terrain')
  assert.equal(land.cells.size,initial)
})

test('held pod preview bridges delayed terrain without inventing contact or surviving release and expiry',()=>{
  const pilot={id:1,seat:2},v={kind:'Bravo',id:2,epoch:3,driver:1,yaw:0,x:2,y:3,z:4}
  const driver=localDrive(),frame={tick:3,planet:0,cutters:[]}
  const input={station:2,cut:true,yaw:0,pitch:0}
  const draw=t=>driver.draw(t,.016,frame,pilot,v,new Map(),()=>false,cutterPose)
  driver.observe(frame,pilot,v)
  driver.input(1,input,100)
  frame.applied={seq:1,tick:3}
  driver.observe(frame,pilot,v)
  driver.input(2,input,350)
  assert.equal(draw(601)[0].station,2)
  assert.equal(draw(602)[0].contact,false)
  frame.cutters=[{id:2,epoch:3,station:2,press:2,blocked:'Protected terrain'}]
  assert.equal(draw(603)[0].blocked,'Protected terrain')
  frame.cutters=[]
  driver.input(3,{...input,cut:false},610)
  assert.deepEqual(draw(611),[])
  driver.input(4,input,700)
  assert.equal(draw(705)[0].preview,true)
  assert.deepEqual(draw(1051),[])
  driver.input(5,input,1060)
  v.epoch++
  driver.observe(frame,pilot,v)
  assert.deepEqual(draw(1070),[])
})
