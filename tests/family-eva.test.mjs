import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import * as T from 'three'
import {createGait} from '../src/gait.ts'

registerHooks({
  resolve(s,ctx,next){
    if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
    return next(s,ctx)
  }
})
const {explorer}=await import('../src/explorer.ts')
const {hailView}=await import('../src/wrist-call.ts')
const {packLights}=await import('../src/jet-light.ts')
const {fleetChoices}=await import('../src/hail-panel.ts')

test('A held wrist waits for confirmation and skips no locked or reserved vehicle',()=>{
  const calls=[],sounds=[],scene=new T.Scene(),camera=new T.PerspectiveCamera(56,1.6,.16,400)
  const wrist=hailView(scene,{warm(){},play:key=>sounds.push(key)})
  const choices=fleetChoices([{id:'Kestrel',name:'Kestrel'}],[
    {kind:'Kudu',status:'Aboard'},{kind:'Springbok',status:'Occupied'},{kind:'Pangolin',status:'Parked'}
  ])
  assert.deepEqual(choices.map(h=>h.id),['Kestrel','','Kudu','','Pangolin'])
  wrist.open(choices,id=>calls.push(id))
  wrist.key('ArrowRight')
  wrist.key('KeyE')
  assert(wrist.active())
  const pose=wrist.draw(camera,performance.now()+30000,true,true)
  assert(pose.miner&&pose.lift===1&&!pose.tap&&!pose.called)
  assert(!sounds.includes('wristcall'))
  wrist.key('ArrowRight')
  wrist.key('ArrowRight')
  wrist.key('KeyE')
  assert(wrist.active())
  wrist.key('Escape')
  assert(!wrist.active())
  assert.deepEqual(calls,[])
  wrist.open(choices,id=>calls.push(id))
  wrist.key('ArrowLeft')
  assert(!wrist.draw(camera,performance.now()+550,true,true).miner)
  wrist.key('KeyE')
  assert(!wrist.key('KeyE'))
  assert.deepEqual(calls,['Pangolin'])
})
const {readGauges}=await import('../src/bridge.ts')

function suit(pilot){
  const scene=new T.Scene(),pose=explorer(scene,pilot)
  function frame({distance=3,flight=false,swim=false,flare=0,yaw=0,pitch=0,lit=false,
    gait=createGait(),paint,atv,moving=0,fall=false}={}){
    pose(.25,new T.Vector3(),atv,yaw,true,moving,0,-4,swim,new T.Vector3(0,0,distance),
      false,flight,fall,paint,'methane',0,flare,false,lit,pitch,gait)
    scene.updateMatrixWorld()
  }
  return {scene,pose,frame,get:name=>scene.getObjectByName(name)}
}
const atlas={color:'#ca6140',suit:0,mark:2},lyra={color:'#10cdff',suit:1,mark:4}

test('a hail raises the wrist display, taps once and folds it away in either view',()=>{
  const signals=[],scene=new T.Scene(),camera=new T.PerspectiveCamera(56,1.6,.16,400)
  const hail=hailView(scene,{warm(){},play:key=>signals.push(key)})
  hail.begin()
  const start=performance.now()
  const raise=hail.draw(camera,start+500,true,true)
  assert.equal(raise.lift,1)
  assert.equal(raise.tap,0)
  const press=hail.draw(camera,start+750,true,true)
  assert.equal(press.tap,1)
  const face=scene.getObjectByName('Kestrel · wrist communicator')
  const centre=face.getWorldPosition(new T.Vector3()).project(camera)
  assert.ok(centre.toArray().every(x=>Math.abs(x)<1))
  const call=hail.draw(camera,start+1050,true,false)
  assert.ok(call.called&&!scene.getObjectByName('Kestrel · hail').visible)
  const suit=explorer(scene,atlas)
  suit(.1,new T.Vector3(),null,0,true,0,0,0,false,camera.position,false,false,false,
    atlas.color,'flame',0,0,false,false,0,undefined,undefined,call)
  assert.ok(suit.casters[0].getObjectByName('Kestrel · wrist communicator').visible)
  assert.equal(hail.draw(camera,start+1600,true,true),undefined)
  assert.deepEqual(signals,['wristcall'])
})

test('jetpack reversals ease through hover and keep the visor level for both suits and solo',()=>{
  for(const pilot of [atlas,lyra,undefined]){
    const a=suit(pilot),body=a.get('EVA • pressure shell'),helmet=a.get('Helmet')
    const step=move=>{
      a.pose(1/60,new T.Vector3(),undefined,.38,true,move,0,-4,false,new T.Vector3(0,0,5),false,true)
      assert.ok(Math.abs(body.rotation.x+helmet.rotation.x)<1e-6)
      return body.rotation.x
    }
    for(let i=0;i<60;i++)step(1)
    let before=step(1),crossed=false
    assert.ok(before>.7)
    for(let i=0;i<60;i++){
      const after=step(-1)
      assert.ok(after<before&&before-after<.13)
      if(Math.abs(after)<.06)crossed=true
      before=after
    }
    assert.ok(crossed&&before<-.58)
    assert.ok(a.get('Boot 1').position.z>.29)
    for(let i=0;i<60;i++)step(0)
    assert.ok(Math.abs(step(0))<.07)
  }
})

test('the pack lights the posed suit and mirrors both jets only above water',()=>{
  const {scene,pose}=suit(lyra),lights=packLights(scene)
  const at=new T.Vector3(8,1,9),eye=new T.Vector3(8,4,14)
  const hover=(yaw,native=true,flight=true)=>pose(.25,at,undefined,yaw,true,0,0,0,false,eye,
    false,flight,false,lyra.color,'methane',0,0,native)
  const reflection=hover(0)
  assert.equal(reflection.limbs.length,6)
  const fx=reflection.exhaust
  assert.ok(fx.gain>.8)
  assert.ok(fx.ports.every(p=>p.halo.visible&&p.root.y>p.tip.y+.9))
  const spacing=.42*scene.getObjectByName('Flight unit').scale.x
  assert.ok(Math.abs(fx.ports[0].root.distanceTo(fx.ports[1].root)-spacing)<.001)
  lights.start();lights.add(fx,0)
  const lamp=scene.getObjectByName('Flight pack spill')
  assert.ok(lamp.intensity>5&&lamp.position.equals(fx.source)&&lamp.color.equals(fx.tint))
  hover(Math.PI,false)
  assert.ok(lamp.position.distanceTo(fx.source)>.3)
  const mirror=scene.children.find(p=>p.isInstancedMesh)
  assert.ok(mirror.visible&&mirror.count>60&&mirror.count<=mirror.instanceMatrix.count)
  eye.y=-1
  assert.equal(hover(0),undefined)
  assert.ok(!mirror.visible)
  lights.start();lights.add(fx,50)
  assert.ok(!lamp.intensity)
  hover(0,true,false)
  assert.ok(!fx.gain&&fx.ports.every(p=>!p.halo.visible))
})

test('cabin instruments use local water, bed, heading and wheel contact',()=>{
  const [speed,sub]=readGauges('Bubble',-7.5,-22,-Math.PI/2,-41,-8)
  assert.deepEqual([speed.value,speed.reading,sub.label,sub.value,sub.reading],[7.5,'090°','DEPTH',14,'19.0 m'])
  assert.equal(readGauges('Bubble',0,2,0,0,.6)[1].caution,true)
  const [drive,bank]=readGauges('Pangolin',10,12,0,0,0,{travel:[0,0,0,0,0,0],contacts:55,roll:Math.PI/6,grounded:true})
  assert.deepEqual([drive.value,drive.unit,bank.reading],[36,'KM/H','5 / 6'])
  assert.ok(Math.abs(bank.value-30)<1e-5)
  assert.equal(readGauges('Anchor',2,.6,0,-21,0)[1].value,21.6)
  assert.equal(readGauges('Rail',10,18,0,0,0)[0].value,36)
})

test('shared castings isolate each paint job, its visor and the lights',()=>{
  const a=suit(atlas),b=suit(lyra)
  a.frame({lit:true});b.frame()
  const shell='Armour · shell',visor='Sun shield · visor'
  assert.equal(a.get(shell).geometry,b.get(shell).geometry)
  assert.equal(a.get(visor).material,b.get(visor).material)
  assert.notEqual(a.get('Sun shield · lamps').material,b.get('Sun shield · lamps').material)
  assert.ok(a.get('Cuirass').scale.x>b.get('Cuirass').scale.x)
  a.frame({paint:'#331199'})
  for(const name of ['Upper arm 1','Forearm -1','Shin 1','Plasma flight pack']){
    const part=name+' · enamel'
    assert.equal(a.get(part).geometry,b.get(part).geometry)
    assert.equal(a.get(part).material.color.getHex(),0x331199)
    assert.equal(b.get(part).material.color.getHex(),0x10cdff)
  }
  assert.notEqual(a.get(shell).material,a.get('Upper arm 1 · enamel').material)
  for(const mount of ['Cuirass','Flight unit']){
    const bars=a.get(mount).getObjectByName('Pilot mark').children
    assert.equal(bars.length,4)
    const {geometry,material}=bars[1]
    assert.equal(material,a.get('Upper arm 1 · enamel').material)
    assert.equal(geometry.attributes.color.count,geometry.attributes.position.count)
    assert.ok(geometry.attributes.color.array.every(c=>c===1))
  }
})

test('pilot detail is shared and returns without flicker or resource growth',()=>{
  const a=suit(atlas),mesh=a.get('Armour · shell')
  const sample=distance=>{
    a.frame({distance,lit:true})
    let triangles=0
    a.scene.traverseVisible(o=>{
      if(!o.isMesh)return
      const g=o.geometry
      triangles+=(g.index?.count??g.attributes.position.count)/3
      assert.ok(Number.isFinite(g.boundingSphere?.radius??0))
    })
    return {triangles,geo:mesh.geometry}
  }
  const near=sample(3),mid=sample(15),far=sample(80)
  assert.ok(near.triangles>2*mid.triangles)
  assert.ok(mid.triangles>2*far.triangles)
  for(let i=0;i<5;i++){
    assert.equal(sample(36).geo,far.geo)
    assert.equal(sample(20).geo,mid.geo)
    assert.equal(sample(11).geo,mid.geo)
    assert.equal(sample(4).geo,near.geo)
    assert.equal(sample(11).geo,near.geo)
    assert.equal(sample(41).geo,far.geo)
  }
})

test('the same pilot and two fire outlets survive solo takeoff, turns and recovery',()=>{
  for(const pilot of [undefined,atlas,lyra]){
    const a=suit(pilot),helmet=a.get('Helmet'),pack=a.get('Flight unit')
    const ports=pack.children.filter(o=>o.children[0]?.material?.userData.surface===22)
    assert.equal(ports.length,2)
    a.frame()
    assert.equal(helmet.visible,!!pilot)
    for(const yaw of [0,1.73,-2.6]){
      a.frame({yaw,flight:true,moving:1,lit:true,pitch:-.33})
      assert.ok(helmet.visible)
      assert.equal(a.get('Flight unit'),pack)
      assert.ok(a.pose.lamps[0].distanceTo(a.pose.lamps[1])>.4)
      for(const port of ports){
        assert.ok(port.visible)
        const lip=new T.Vector3(Math.sign(port.position.x)*.21,.025,-.32)
        const vent=lip.applyMatrix4(pack.matrixWorld)
        assert.ok(vent.distanceTo(port.getWorldPosition(new T.Vector3()))<1e-6)
        assert.ok(new T.Vector3(0,1,0).transformDirection(port.matrixWorld).y<-.6)
      }
    }
    a.frame({swim:true})
    assert.ok(ports.every(p=>!p.visible))
    a.frame({atv:new T.Object3D()})
    assert.ok(helmet.visible&&ports.every(p=>!p.visible))
    a.frame()
    assert.equal(helmet.visible,!!pilot)
  }
})

test('a planted boot stays on its moving support as the landing flexes the knees',()=>{
  const a=suit(atlas),gait=createGait()
  const knee=a.get('Shin 1'),hip=a.get('EVA • pressure shell')
  const sole=()=>new T.Box3().setFromObject(a.get('Boot 1'),true).min.y
  Object.assign(gait,{grounded:true,last:'steel'})
  a.frame({gait})
  const height=hip.position.y,z=knee.position.z
  assert.ok(Math.abs(sole())<.001)
  gait.compression=1
  a.frame({gait})
  assert.ok(hip.position.y<height-.1&&knee.position.z>z+.05)
  assert.ok(Math.abs(sole())<.001)
  Object.assign(gait,{compression:0,weight:1,phase:0,speed:5,drop:.18})
  a.frame({gait})
  assert.ok(Math.abs(sole()+.18)<.001)
  const start=a.get('Boot 1').position.z
  gait.phase=.12
  a.frame({gait})
  const stride=.84+.165*gait.speed
  assert.ok(Math.abs(start-a.get('Boot 1').position.z-.12*stride)<1e-5)
})
