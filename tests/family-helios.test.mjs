import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {actionSave,cursors} from '../server/action-save.mjs'
import {store,token} from '../server/storage.mjs'
import {craft,placeLight,validSupplies,MAX_STACK} from '../src/industry.ts'
import {lightTarget,supported} from '../src/helios.ts'

const room=(x,y,z)=>Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>=10
const eye={x:0,y:-1.73,z:0}
test('Helios attaches to every rock face, including a tilted grade, and cannot mount to ore',()=>{
  for(const [yaw,pitch,n] of [[0,0,[0,0,1]],[Math.PI/2,0,[1,0,0]],[-Math.PI/2,0,[-1,0,0]],
    [Math.PI,0,[0,0,-1]],[0,Math.PI/2,[0,-1,0]],[0,-Math.PI/2,[0,1,0]]]){
    const {light,op}=lightTarget(eye,0,yaw,pitch,[],room,room)
    assert.equal(op,'mountLight')
    assert.deepEqual([light.nx,light.ny,light.nz],n)
    assert.ok(supported(light,room))
    assert.equal(lightTarget(eye,0,yaw,pitch,[light],room,room).op,'recoverLight')
  }
  const grade=(x,y)=>y<-4+x*.5
  const l=lightTarget(eye,2,0,-Math.PI/2,[],grade,grade).light
  assert.ok(l.nx<0&&l.ny>.8)
  assert.equal(lightTarget(eye,0,0,0,[],room,()=>false),undefined)
  assert.equal(lightTarget(eye,0,NaN,0,[],room,room),undefined)
})
test('craft a stack at a workbench, isolate planets and reject invalid saved mounts',()=>{
  const bag={iron:1,copper:1},crate={iron:1}
  assert.ok(!craft([bag,crate],'helios',false))
  assert.ok(craft([bag,crate],'helios',true))
  assert.deepEqual(bag,{helios:5})
  assert.deepEqual(crate,{})
  const {light}=lightTarget(eye,0,0,0,[],room,room)
  const list=[]
  placeLight(bag,list,'mountLight',light)
  assert.throws(()=>placeLight(bag,list,'mountLight',light),/between/)
  assert.equal(bag.helios,4)
  assert.equal(lightTarget(eye,1,0,0,list,room,room).op,'mountLight')
  const valid=lights=>validSupplies({time:12,stock:bag,stores:{},lights})
  assert.ok(valid(list)&&valid(undefined))
  assert.ok(valid([light,{...light,planet:7}]),'the same coordinates on Home and Moon are distinct')
  for(const invalid of [[light,light],null,[null],[{...light,owner:'someone'}],
    [{...light,nz:0}],[{...light,x:Infinity}],[{...light,planet:8}]])assert.ok(!valid(invalid))
  assert.throws(()=>placeLight({helios:MAX_STACK},list,'recoverLight',light),/full/)
  assert.equal(list.length,1)
})
test('jetpack placement is traced by the host, replay safe, recoverable and refunded on excavation',()=>{
  const g=new Game(firstWorld()),w=g.world(0)
  const a=g.create('Day','#aaffee',0),b=g.create('Night','#223344',1)
  const rows=[]
  for(let i=90;i<=92;i++)for(let j=-24;j<=-22;j++)for(let k=0;k<=3;k++)rows.push([i,j,k,-10000])
  w.append(rows)
  let seq=0
  const send=(p,op,data={})=>g.action(p.id,{op,planet:0,seq:++seq,cmd:'helios-'+(100+seq),
    rev:g.s.industry.rev,yaw:0,pitch:0,...data})
  for(const p of [a,b]){
    g.connect(p.id)
    send(p,'resume')
    Object.assign(p,{x:366,y:-92,z:10,yaw:0,jet:true})
  }
  const count=()=>w.p.lights?.length??0
  assert.throws(()=>send(a,'mountLight'),/forge/)
  a.stock={helios:5}
  assert.throws(()=>send(a,'mountLight',{planet:4}),/Planet/)
  assert.throws(()=>send(a,'mountLight',{pitch:Infinity}),/Aim/)
  assert.throws(()=>send(a,'mountLight',{seat:'alpha'}),/Seat/)
  assert.throws(()=>send(a,'mountLight',{rev:-1}),/Supplies/)
  send(a,'hold')
  assert.throws(()=>send(a,'mountLight'),/pack/)
  send(a,'resume')
  const before=w.p.modules
  w.p.modules=[{x:366,y:-92,z:10,k:1,r:0,hp:100}]
  assert.throws(()=>send(a,'mountLight'),/line of sight/)
  w.p.modules=[{x:373,y:-92,z:8,k:11,r:0,hp:100}]
  assert.throws(()=>send(a,'mountLight'),/protected/)
  w.p.modules=before
  assert.equal(count(),0)
  assert.equal(a.stock.helios,5)
  const replay={cmd:'helios-300',x:8,z:-4000,y:-999,rev:g.s.industry.rev}
  send(a,'mountLight',replay)
  send(a,'mountLight',replay)
  assert.equal(count(),1)
  assert.equal(a.stock.helios,4)
  const lamp=w.p.lights[0]
  assert.equal(lamp.owner,a.id)
  assert.equal(lamp.x,366)
  assert.ok(Math.abs(lamp.z)<.002)
  assert.equal(lamp.nz,1)
  assert.throws(()=>send(b,'recoverLight'),/installer/)
  assert.equal(b.stock.helios,undefined)
  const state=structuredClone(g.snapshot()),restored=new Game(state)
  assert.deepEqual(restored.world(0).p.lights,[lamp])
  const bad=structuredClone(state)
  bad.planets[0].lights[0].owner='unknown'
  assert.throws(()=>new Game(bad),/checkpoint/)
  send(a,'recoverLight')
  assert.equal(count(),0)
  assert.equal(a.stock.helios,5)
  send(a,'mountLight')
  g.disconnect(a.id)
  w.append([[91,-23,-1,-10000]])
  g.step()
  assert.equal(a.stock.helios,5)
  assert.equal(count(),0)
  g.step()
  assert.equal(a.stock.helios,5)
})

test('foreground light transactions survive older checkpoints, crash recovery and receipt replay',t=>{
  const dir=mkdtempSync(join(tmpdir(),'cloudbreak-lamp-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const g=new Game(firstWorld()),w=g.world(0),pilot=g.create('Test','#cceeaa',0)
  const {id}=pilot
  g.connect(id)
  g.action(id,{op:'resume',seq:1})
  w.append([[91,-23,1,-10000],[91,-23,0,-10000]])
  Object.assign(pilot,{x:366,y:-92,z:6,jet:true,stock:{helios:1}})
  const base=cursors(g.s),pending=structuredClone(g.snapshot())
  const db=store(dir,{admin:token(),world:pending})
  const mount={op:'mountLight',cmd:'helios-receipt',rev:g.s.industry.rev,planet:0,yaw:0,pitch:0,seq:2}
  try{
    db.startPlay()
    g.action(id,mount)
    db.action(actionSave(g,base),1)
    db.periodic(pending,0)
  }finally{db.close()}
  const reopened=store(dir)
  try{
    const next=new Game(reopened.read()),lights=next.world(0).p.lights
    const p=next.s.players[id]
    assert.deepEqual(p.stock,{})
    assert.equal(lights.length,1)
    assert.equal(lights[0].owner,id)
    next.connect(id)
    next.action(id,{op:'resume',seq:1})
    next.action(id,mount)
    assert.equal(next.frame(id).industry.receipt.cmd,mount.cmd)
    assert.equal(lights.length,1)
    next.action(id,{...mount,op:'recoverLight',cmd:'helios-return',rev:next.s.industry.rev,seq:3})
    reopened.action(actionSave(next,base),2)
    const result=reopened.read()
    assert.deepEqual(result.planets[0].lights,[])
    assert.equal(result.players[id].stock.helios,1)
    assert.equal(result.industry.history[id].length,2)
  }finally{reopened.close()}
})
