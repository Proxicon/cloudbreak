import test from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {meridianCeiling,meridianRoof,nearMeridianHull,onMeridianRoof} from '../src/meridian-roof.js'

function pilot(){
  const g=new Game(firstWorld()),p=g.create('Visitor','#eeee88',0)
  const ark=g.s.fleet.meridian
  g.connect(p.id)
  let seq=0
  const act=(op,data)=>g.action(p.id,{op,seq:++seq,planet:0,seat:null,...data})
  act('resume')
  function move(n,drive){
    for(let i=0;i<n;i++){
      act('input',{move:0,strafe:0,lift:0,yaw:0,pitch:0,...drive})
      g.s.tick++
      g.motion(p,null,g.active.get(p.id))
    }
  }
  return {g,p,ark,act,move}
}

test('rotated Meridian has raised panels, pressure hull, bridge and nacelle supports outside its hangar',()=>{
  const a={x:100,y:17400,z:-300,planet:2,yaw:Math.PI/2}
  const at=(x,z,h)=>({x:a.x+z,y:a.y+h,z:a.z-x,planet:a.planet})
  const above=(x,z)=>meridianRoof(a,at(x,z,360),at(x,z,50))-a.y
  assert.equal(above(300,198),187)
  assert.equal(above(0,-930),294)
  assert.equal(above(0,245),229.5)
  assert.equal(above(-530,-400),129.5)
  assert.ok(Math.abs(above(0,-1510)-170)<.001)
  assert.equal(above(300,470),-Infinity)
  assert.equal(meridianRoof(a,at(300,198,20)),-Infinity)
  assert.equal(meridianCeiling(a,at(300,198,60)),a.y+149.5)
  assert.equal(meridianCeiling(a,at(300,470,60)),Infinity)
  assert.equal(meridianRoof(a,{...at(300,198,300),planet:0}),-Infinity)
})

test('an orbital free fall and a boosted jet drop both end on the outer hangar panels',()=>{
  for(const jet of [false,true]){
    const {g,p,ark,act,move}=pilot()
    Object.assign(p,{x:ark.x+300,z:ark.z+198,y:jet?ark.y+310:25900,vy:jet?0:-191,jet})
    move(jet?100:1750,{lift:jet?-1:0,boost:jet})
    assert.equal(p.y,ark.y+187)
    assert.ok(onMeridianRoof(ark,p))
    assert.ok(!g.boarding(p).includes(ark.id))
    move(35,{move:1})
    assert.ok(p.z<ark.z+191&&p.y===ark.y+187)
    const restored=new Game(structuredClone(g.snapshot()))
    assert.equal(restored.connect(p.id).y,p.y)
    if(jet)continue
    act('recall')
    const ship=g.s.fleet[p.id+'-Kestrel']
    assert.equal(ship.task.route.hover,true)
    for(let i=0;i<80&&ship.task;i++)g.step()
    assert.ok(ship.recalled&&ship.air&&!nearMeridianHull(ark,ship))
    assert.ok(g.boarding(p).includes(ship.id))
  }
})

test('the stern entrance still reaches the hangar and the jet cannot punch through its ceiling',()=>{
  const {p,ark,move}=pilot()
  Object.assign(p,{x:ark.x-300,z:ark.z+475,y:ark.y+75,jet:true})
  move(125,{move:1})
  assert.ok(p.z<ark.z+400&&p.y===ark.y+75)
  move(90,{lift:1,boost:true})
  assert.ok(p.y<=ark.y+148&&p.y>ark.y+145)
  move(110,{lift:-1,boost:true})
  assert.equal(p.y,ark.y+20)
})
