import * as T from 'three'

export function visibility(depth){
  return .0055+.0045*Math.min(1,depth/80)
}

// Both backends aim the same pair of lamps from the pressure hull. A third
// person camera can be in air even when the boat has crossed the waterline.
export function dive(scene,world,renderer){
  const native=!!renderer.engine
  const beam=scene.userData.subBeam={on:false,origin:new T.Vector3(),direction:new T.Vector3()}
  const lights=native?[]:[-1,1].map(side=>{
    const lamp=new T.SpotLight(0xd2f7ff,0,110,.58,.62,2)
    scene.add(lamp,lamp.target)
    return {side,lamp}
  })
  const haze=new T.Color(),dome=world.sky.children.find(o=>o.renderOrder===-30)
  let background,diving=false
  return (camera,sub,pos,direction,level)=>{
    const depth=Math.max(0,level-camera.position.y)
    beam.on=!!sub&&sub.lamps!==false
    beam.narrow=sub?.height===1.6
    beam.origin.copy(pos);beam.origin.y+=sub?.height??1.1
    if(sub){
      const a=sub.lightPitch??0,c=Math.cos(a)
      beam.direction.set(-Math.sin(sub.yaw)*c,Math.sin(a),-Math.cos(sub.yaw)*c)
      if(sub.local)beam.direction.copy(direction)
      beam.origin.addScaledVector(beam.direction,beam.narrow ? .38 : 2.8)
    }
    if(native){
      renderer.submerged=depth>0
      renderer.depth=depth
      return
    }
    for(const {lamp,side} of lights){
      lamp.intensity=beam.on?2500:0
      lamp.position.copy(beam.origin)
      const offset=beam.narrow ? .1 : 1.68
      lamp.position.x-=offset*side*beam.direction.z
      lamp.position.z+=offset*side*beam.direction.x
      lamp.target.position.copy(lamp.position).add(beam.direction)
    }
    if(depth>0){
      if(!diving)background=scene.background
      diving=true
      if(dome)dome.visible=false
      haze.setRGB(.012,.181,.26).multiplyScalar(Math.exp(-Math.min(230,depth)*.014))
      scene.background=haze
      scene.fog.color.copy(haze);scene.fog.density=visibility(depth)
    }else if(diving){
      scene.background=background;diving=false
      if(dome)dome.visible=true
    }
  }
}
