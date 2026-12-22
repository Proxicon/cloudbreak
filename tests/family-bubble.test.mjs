import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'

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
