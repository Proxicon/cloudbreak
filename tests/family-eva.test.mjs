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
