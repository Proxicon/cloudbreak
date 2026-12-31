import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {localDrive} from '../src/crew-drive.js'
import {hoverChase} from '../src/crew-camera.js'
import {spawnRock} from '../src/space-mining.js'

function pilot(y=30000){
  const g=new Game(firstWorld()),p=g.create('Pilot','#55aadd',0)
  const v=g.s.fleet[p.id+'-Kestrel']
  const at={x:5100,y,z:75}
  Object.assign(v,at,{air:true,yaw:0})
  g.connect(p.id);Object.assign(p,at);g.board(p,v)
  let seq=0
  const action=(op,input={})=>g.action(p.id,{seq:++seq,op,seat:p.seat,epoch:v.epoch,planet:0,yaw:0,pitch:0,...input})
  const fly=input=>{
    action('input',{strafe:0,move:0,lift:0,...input})
    const before=new Vector3().copy(v)
    g.step()
    return new Vector3().copy(v).sub(before)
  }
  action('resume')
  return {g,p,v,action,fly}
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b)

test('the chase arm clips against water and rock but keeps a stable offset in clear flight',()=>{
  const pitch=1.12,yaw=.8
  const dir=new Vector3(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
  const eye=new Vector3(),ship=new Vector3(0,10,0)
  hoverChase(eye,ship,dir,yaw,pitch,{level:()=>0,solid:()=>false})
  close(eye.y,1)
  hoverChase(eye,ship,dir,yaw,pitch,{level:()=>-100,solid:(x,y)=>y<4})
  assert.ok(eye.y>=4&&eye.y<6)
  ship.y=30000
  hoverChase(eye,ship,dir,yaw,pitch,{level:assert.fail,solid:assert.fail})
  const pivot=ship.clone()
  pivot.y+=4
  const arm=eye.sub(pivot)
  close(arm.dot(dir),-46)
  close(arm.addScaledVector(dir,46).length(),12)
})

test('hover thrust and the first client step agree at the surface and in space',()=>{
  const yaw=-.94,strafeAxis=new Vector3(Math.cos(yaw),0,-Math.sin(yaw))
  for(const y of [920,30000]){
    const {g,p,v,fly}=pilot(y)
    for(const pitch of [-1.2,.66])for(const [move,strafe] of [[1,0],[-1,0],[0,1],[0,-1]]){
      v.velocity=v.side=0
      const input={pitch,yaw,move,strafe,lift:0,boost:false}
      const dir=new Vector3(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
      const drive=localDrive(),moving=new Map([v,p].map(t=>[t.id,{pos:new Vector3().copy(t),speed:0}]))
      drive.input(1,input,10)
      drive.draw(75,.05,g.frame(p.id),p,v,moving,()=>true)
      const delta=fly(input)
      close(delta.normalize().dot(move?dir:strafeAxis),move||strafe)
      close(v.pitch,pitch)
      close(v.yaw,yaw)
      close(moving.get(v.id).pos.distanceTo(v),0)
    }
  }
})

test('cutting decouples aim from hover altitude, leaving lift and cruise intact',()=>{
  const {v,action,fly}=pilot(920)
  assert.ok(fly({pitch:.65,move:1}).y>0)
  const cut={pitch:.65,move:1,cut:true,cutYaw:0,cutPitch:-.84}
  close(fly(cut).y,0)
  close(v.pitch,0)
  assert.ok(fly({...cut,lift:1}).y>0)
  assert.ok(fly({pitch:.65,move:1}).y>0)
  action('flight')
  assert.ok(fly(cut).y>0)
  close(v.pitch,.65)
})

test('a Kestrel lock or a real miner pull levels hover until the last beam releases',()=>{
  for(const miner of [false,true]){
    const {g,p,v,action,fly}=pilot()
    if(miner)v.miner=true
    spawnRock(g.s.asteroids,0,{x:v.x,y:v.y,z:0},'small')
    fly({})
    action('fire',{focus:75})
    for(let i=0;i<4;i++)fly({})
    action('orbitCut')
    fly({})
    assert.ok(g.extractors.pulling(p.id))
    close(fly({move:1,pitch:-.6}).y,0)
    if(miner){
      for(let i=0;i<70;i++)fly({})
      assert.ok(g.extractors.auto.has(p.id))
    }else action('orbitCut',{cancel:true})
    assert.ok(!g.extractors.pulling(p.id))
    assert.ok(fly({move:1,pitch:-.6}).y<0)
  }
})
