import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {flare} from '../server/flight.mjs'
import {Vector3} from 'three'
import {localDrive} from '../src/crew-drive.js'
import {spawnRock} from '../src/space-mining.js'

test('freefall and powered drops brake, hover and settle once over dry ground and water',()=>{
  for(const wet of [false,true])for(const jet of [false,true]){
    const floor=wet?-47:15,water=wet?0:-1000,surface=Math.max(floor,water)
    const drive={boost:true,lift:jet?-1:0}
    const p={jet,vy:jet?0:-68,y:surface+(jet?13:30)}
    let hover=0
    for(let step=0;step<60;step++){
      const q={y:p.y}
      assert.ok(flare(p,q,drive,floor,water))
      assert.ok(q.y<=p.y)
      if(!p.flare){
        assert.equal(q.y,wet?-.85:surface)
        assert.equal(p.swim,wet)
        assert.equal(p.jet,false)
        break
      }
      assert.ok(p.jet)
      if(q.y===p.y&&q.y>surface+.7&&q.y<surface+1)hover++
      p.y=q.y
    }
    assert.equal(hover,7)
    assert.equal(p.flare,0)
    assert.equal(p.vy,0)
  }
})

test('ordinary jumps stay unpowered and pressing lift can abort the landing',()=>{
  const p={jet:false,vy:-6,y:.9}
  assert.equal(flare(p,{}, {lift:0},0,-1000),false)
  p.vy=-20
  assert.ok(flare(p,{}, {lift:0},0,-1000))
  assert.equal(flare(p,{}, {lift:1},0,-1000),false)
  assert.equal(p.flare,0)
  assert.ok(p.jet&&p.vy===0)
})

test('old automatic shields clear once and intentional parked shields survive recovery',()=>{
  const g=new Game(firstWorld()),p=g.create('Pilot','#daa337',0)
  const id=p.id+'-Kestrel',v=g.s.fleet[id]
  v.shield=true
  const saved=structuredClone(g.snapshot())
  assert.equal(new Game(saved).s.fleet[id].shield,false)
  g.connect(p.id)
  Object.assign(p,{x:v.x,y:v.y,z:v.z})
  g.board(p,v)
  v.shield=false
  g.action(p.id,{seq:1,op:'shield',seat:id,epoch:v.epoch})
  assert.equal(new Game(structuredClone(g.snapshot())).s.fleet[id].shield,true)
})

test('jet forward and reverse follow the visor, strafe is level and lift overrides pitch',()=>{
  const g=new Game(firstWorld()),p=g.create('Aviator','#ddaa33',0)
  g.connect(p.id)
  Object.assign(p,{x:5100,y:1300,z:0,yaw:0,jet:true})
  let seq=0
  const act=(op,m)=>g.action(p.id,{seq:++seq,op,seat:null,planet:0,...m})
  act('resume')
  function step(m){
    const start=new Vector3().copy(p)
    const drive={yaw:0,pitch:0,move:0,strafe:0,lift:0,...m}
    const preview=localDrive(),pos=start.clone()
    preview.input(seq+1,drive,0)
    preview.draw(65,.05,{tick:g.s.tick},p,null,new Map([[p.id,{pos,speed:0}]]),()=>true)
    act('input',drive)
    g.step()
    assert.ok(pos.distanceTo(p)<.00001,'first-frame prediction follows accepted 20 Hz movement')
    return new Vector3().copy(p).sub(start)
  }
  for(const pitch of [1.49,-1.49]){
    const d=step({pitch,move:1})
    assert.ok(Math.abs(d.y-Math.sin(pitch))<1e-6&&Math.abs(d.z+Math.cos(pitch))<1e-6)
    assert.ok(d.add(step({pitch,move:-1})).length()<1e-6)
    assert.deepEqual(step({pitch,strafe:1}).toArray(),[1,0,0])
    assert.ok(step({pitch,move:1,lift:-Math.sign(pitch)}).y*pitch<0)
  }
  assert.equal(step({pitch:1.49,lift:-1}).y,-1)
  assert.equal(step({pitch:-1.49,lift:1}).y,1)
})

test('a steep boosted jet approach engages magnetic boots on either side',()=>{
  const g=new Game(firstWorld()),p=g.create('Explorer','#ddaa33',0)
  g.connect(p.id)
  const rock=spawnRock(g.s.asteroids,0,{x:5100,y:30000,z:0},'small')
  let seq=0
  const act=(op,m)=>g.action(p.id,{seq:++seq,op,seat:null,planet:0,...m})
  act('resume')
  for(const sign of [-1,1]){
    Object.assign(p,{x:rock.x,z:rock.z,y:rock.y+sign*36,yaw:0,jet:true,bootSurface:undefined})
    for(let i=0;i<15&&!p.bootSurface;i++){
      act('input',{move:1,lift:0,strafe:0,pitch:-sign*1.49,yaw:0,boost:true})
      g.step()
    }
    assert.equal(p.bootSurface?.id,rock.id)
    assert.ok(!p.jet&&p.bootSurface.y*sign>.6)
  }
})
