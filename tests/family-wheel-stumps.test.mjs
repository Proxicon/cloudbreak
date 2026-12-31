import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld,cutterPose} from '../dist-server/index.mjs'
import {profiles} from '../src/driving.ts'
import {harvestTicks} from '../src/harvest.ts'

test('Pangolin holds a front tyre on a felled oak across restart and settles when another pilot uproots it',()=>{
  let g=new Game(firstWorld())
  let driver=g.create('Rider','#7098bc',0),cutter=g.create('Cutter','#88aa44',1)
  for(const p of [driver,cutter])g.connect(p.id)
  const act=(p,op,args={})=>g.action(p.id,{op,seq:g.active.get(p.id).seq+1,planet:0,
    seat:p.seat,epoch:g.s.fleet[p.seat]?.epoch,...args})
  const step=n=>{for(let i=0;i<n;i++)g.step()}
  const w=g.world(0)
  // The same mature Home oak that stops a Pangolin in family-offroad.
  const oak=w.prospect.roadTrees(-798.79646,308,2,g.s.tick/20)
    .find(t=>!t.small&&Math.abs(t.x+798.79646)<.01)
  assert.ok(oak)
  function cut(kind){
    const land=g.world(0),x=oak.x+4,z=oak.z,yaw=Math.PI/2
    Object.assign(cutter,{x,z,y:land.floor(x,z),yaw,vy:0})
    act(cutter,'resume')
    const eye=cutterPose('Pilot',cutter,yaw,0).eye
    const pitch=Math.atan2(oak.y+(kind==='tree'?1.3:.36)-cutter.y-eye,4)
    const hit=land.prospect.target(cutterPose('Pilot',cutter,yaw,pitch),g.s.tick/20)
    assert.equal(hit?.id,oak.tree.key)
    assert.equal(hit.kind,kind)
    const aim={move:0,strafe:0,lift:0,yaw,pitch}
    act(cutter,'input',{...aim,cut:true,harvestOnly:true,lockHarvest:hit.id,lockKind:kind})
    act(cutter,'input',{...aim,cut:false})
    step(hit.health*harvestTicks)
    if(kind==='tree')assert.equal(cutter.stock[hit.item],hit.amount)
    return land.p.prospect.trees.find(t=>t.id===hit.id)
  }
  assert.ok(cut('tree')?.cut!==undefined)
  const stock=structuredClone(cutter.stock)

  Object.assign(driver,{x:252,z:100,y:w.floor(252,100),yaw:0})
  act(driver,'groundCall',{kind:'Pangolin'})
  step(g.s.groundCalls[driver.id].until-g.s.tick) // The tree finishes falling during delivery.
  let v=g.s.fleet[driver.id+'-Pangolin']
  const cfg=profiles.Pangolin,n=cfg.axles.length,front=cfg.axles.at(-1)
  const x=oak.x-cfg.track,z=oak.z-front-2
  Object.assign(v,{x,z,y:w.floor(x,z),yaw:Math.PI})
  delete v.road
  Object.assign(driver,{x:x+3,z,y:v.y})
  act(driver,'board',{target:v.id})
  act(driver,'resume')
  function drive(move,count=1){
    for(let i=0;i<count;i++){
      act(driver,'input',{move,brake:!move,strafe:0,lift:0,yaw:0})
      g.step()
    }
  }
  // Measure the actual shared suspension pose. The +X tyre is on the stump.
  function pose(){
    const d=g.frame(cutter.id).fleet.find(q=>q.id===v.id).drive
    assert.equal(d.boulder,0,'timber contact must not trigger a boulder impact')
    assert.equal(d.bump,0)
    const travel=d.travel[2*n-1]
    const h=(cfg.radius+travel)*Math.cos(d.roll)-cfg.track*Math.sin(d.roll)
    return {roll:d.roll,compression:travel-d.travel[n-1],
      bottom:v.y+h*Math.cos(d.pitch)+front*Math.sin(d.pitch)-cfg.radius}
  }
  drive(0,16)
  for(let i=0;i<60&&v.z+front<oak.z-.15;i++)drive(.12)
  drive(0,30)
  assert.ok(Math.abs(v.z+front-oak.z)<.35,'stop the front axle over the stump')
  const loaded=pose()
  assert.ok(loaded.bottom>oak.y+.55,'tyre must ride over the cut surface')
  assert.ok(loaded.compression>.15,'front suspension must articulate independently')

  g=new Game(structuredClone(g.snapshot()))
  driver=g.connect(driver.id)
  cutter=g.connect(cutter.id)
  v=g.s.fleet[v.id]
  assert.equal(v.driver,driver.id)
  act(driver,'resume')
  drive(0,30)
  const restored=pose()
  assert.ok(Math.abs(restored.bottom-loaded.bottom)<.06,'stump supports the wheel after reload')
  assert.ok(cut('stump')?.removed)
  assert.deepEqual(cutter.stock,stock,'uprooting cannot pay twice for the same tree')
  drive(0,35)
  const clear=pose()
  assert.ok(restored.bottom-clear.bottom>.4,'uprooting releases the loaded wheel')
  assert.ok(restored.compression-clear.compression>.15,'front suspension relaxes')
  assert.ok(clear.roll-restored.roll>.025,'chassis rolls back towards the cleared side')
})
