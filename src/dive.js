import * as T from 'three'

export function visibility(depth){
  return .0055+.0045*Math.min(1,depth/80)
}

// Reserve the same lights for the entire session. Adding a SpotLight when
// somebody joins would recompile every lit material in the Three renderer.
function lightPair(scene,native){
  const lights=native?[]:[-1,1].map(side=>{
    const lamp=new T.SpotLight(0xd2f7ff,0,110,.58,.62,2)
    scene.add(lamp,lamp.target)
    return {side,lamp}
  })
  const beam={on:false,narrow:false,orbital:false,gain:0,origin:new T.Vector3(),offset:new T.Vector3(),direction:new T.Vector3()}
  function update(){
    for(const {lamp,side} of lights){
      lamp.intensity=beam.on?(beam.orbital?3.2:beam.narrow?80:2500)*beam.gain:0
      if(!beam.on)continue
      // Collimated searchlights. Three applies a smooth squared quartic
      // cutoff even with zero decay, keeping nearby rock faces readable.
      lamp.distance=beam.orbital?620:110
      lamp.decay=beam.orbital?0:beam.narrow?1.15:2
      lamp.position.copy(beam.origin).addScaledVector(beam.offset,side)
      lamp.target.position.copy(lamp.position).add(beam.direction)
    }
  }
  function searchlight(pos,direction){
    beam.on=beam.orbital=true
    beam.narrow=false
    beam.gain=1
    beam.direction.copy(direction).normalize()
    beam.origin.copy(pos).addScaledVector(beam.direction,2.8)
    beam.origin.y+=5
    beam.offset.set(-beam.direction.z,0,beam.direction.x).normalize().multiplyScalar(1.68)
    update()
  }
  function helmet(lenses,yaw,pitch,gain=1){
    beam.orbital=false
    beam.on=!!lenses
    beam.narrow=true
    beam.gain=beam.on?gain:0
    if(lenses){
      // Preserve both world positions even when the head rolls or pitches.
      beam.origin.lerpVectors(lenses[0],lenses[1],.5)
      beam.offset.subVectors(lenses[1],lenses[0]).multiplyScalar(.5)
      const c=Math.cos(pitch)
      beam.direction.set(-Math.sin(yaw)*c,Math.sin(pitch),-Math.cos(yaw)*c)
    }
    update()
  }
  return {beam,helmet,update,searchlight}
}

export function soloLamps(scene,native){
  const pair=lightPair(scene,native)
  scene.userData.subBeam=pair.beam
  return Object.assign(pair.helmet,{searchlight:pair.searchlight})
}

// Both backends aim the same pair of lamps from the pressure hull. A third
// person camera can be in air even when the boat has crossed the waterline.
export function dive(scene,world,renderer){
  const native=!!renderer.engine
  const local=lightPair(scene,native),beam=scene.userData.subBeam=local.beam
  const nearby=[lightPair(scene,native),lightPair(scene,native)]
  scene.userData.crewBeams=nearby.map(slot=>slot.beam)
  const candidates=[]
  const haze=new T.Color(),dome=world.sky.children.find(o=>o.renderOrder===-30)
  let background,diving=false
  function start(camera,sub,pos,direction,level){
    candidates.length=0
    const depth=Math.max(0,level-camera.position.y)
    beam.orbital=false
    beam.on=!!sub&&sub.lamps!==false
    beam.narrow=false
    beam.gain=beam.on?1:0
    beam.origin.copy(pos);beam.origin.y+=sub?.height??1.1
    if(sub?.orbital&&beam.on)local.searchlight(pos,direction)
    else if(sub){
      const a=sub.lightPitch??0,c=Math.cos(a)
      beam.direction.set(-Math.sin(sub.yaw)*c,Math.sin(a),-Math.cos(sub.yaw)*c)
      if(sub.local)beam.direction.copy(direction)
      beam.origin.addScaledVector(beam.direction,2.8)
      beam.offset.set(-beam.direction.z,0,beam.direction.x).normalize().multiplyScalar(1.68)
    }
    if(native){
      renderer.submerged=depth>0
      renderer.depth=depth
      return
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
  function remote(id,lenses,yaw,pitch,distance){
    if(distance>=42)return
    // Keep a small lead for a selected pilot so crossing paths don't make
    // the light jump repeatedly between pilots in a crowded room.
    const rank=distance-(nearby.some(slot=>slot.id===id)?3:0)
    candidates.push({id,lenses,yaw,pitch,distance,rank})
  }
  function finish(){
    if(!beam.narrow&&!beam.orbital)local.update()
    candidates.sort((a,b)=>a.rank-b.rank)
    for(let i=0;i<nearby.length;i++){
      const slot=nearby[i],p=candidates[i]
      slot.id=p?.id
      if(p)slot.helmet(p.lenses,p.yaw,p.pitch,1-T.MathUtils.smoothstep(p.distance,24,42))
      else slot.helmet(null)
    }
  }
  return {start,helmet:local.helmet,remote,finish}
}
