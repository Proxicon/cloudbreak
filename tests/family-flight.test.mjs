import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {flare} from '../server/flight.mjs'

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
