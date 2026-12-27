import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Scene,Vector3,FogExp2} from 'three'
import {dive,soloLamps} from '../src/dive.js'

const lenses=[new Vector3(-.25,1.7,.2),new Vector3(.25,1.65,.19)]
const near=(a,b)=>assert.ok(a.distanceTo(b)<1e-8)

for(const native of [true,false]){
  const mode=native?'Gelatin':'Three'
  test(mode+' keeps both solo emitters at the lenses and clears light on exit',()=>{
    const scene=new Scene()
    const update=soloLamps(scene,native)
    const count=scene.children.length
    update(lenses,Math.PI/2,.4)
    const {subBeam:b}=scene.userData
    near(b.origin.clone().sub(b.offset),lenses[0])
    near(b.origin.clone().add(b.offset),lenses[1])
    near(b.direction,new Vector3(-Math.cos(.4),Math.sin(.4),0))
    const lamps=scene.children.filter(l=>l.isSpotLight)
    assert.equal(lamps.length,native?0:2)
    lamps.forEach((l,i)=>{
      near(l.position,lenses[i])
      near(l.target.position.clone().sub(l.position),b.direction)
    })
    update(null,0,0)
    assert.ok(!b.on&&lamps.every(l=>l.intensity===0))
    assert.equal(scene.children.length,count)
  })

  test(mode+' protects the wearer and fades the two closest other helmets',()=>{
    const scene=new Scene(),camera={position:new Vector3(0,1,0)},renderer={engine:native}
    scene.fog=new FogExp2()
    const rig=dive(scene,{sky:{children:[]}},renderer)
    const {subBeam,crewBeams}=scene.userData
    const count=scene.children.length
    function pose(d,vehicle=null){
      rig.start(camera,vehicle,new Vector3(),new Vector3(0,0,-1),0)
      if(!vehicle)rig.helmet(lenses,0,.3)
      d.forEach((r,i)=>rig.remote(i,lenses,0,i*.1,r))
      rig.finish()
    }
    pose([5,33,34])
    assert.ok(subBeam.on&&subBeam.narrow)
    assert.deepEqual(crewBeams.map(b=>b.gain),[1,.5])
    pose([5,33,31])
    near(crewBeams[1].direction,new Vector3(0,Math.sin(.1),-Math.cos(.1)))
    pose([5,33,29])
    near(crewBeams[1].direction,new Vector3(0,Math.sin(.2),-Math.cos(.2)))
    pose([42,43,50])
    assert.ok(subBeam.on&&crewBeams.every(b=>!b.on))
    pose([5],{local:true,lamps:true})
    near(subBeam.origin,new Vector3(0,1.1,-2.8))
    near(subBeam.offset,new Vector3(1.68,0,0))
    assert.ok(subBeam.on&&!subBeam.narrow&&crewBeams[0].on)
    pose([],{local:true,lamps:false})
    assert.ok(!subBeam.on&&crewBeams.every(b=>!b.on))
    assert.equal(scene.children.length,count)
    assert.ok(scene.children.every(o=>!o.isSpotLight||o.intensity===0))
  })
}
