import {MathUtils,Vector3} from 'three'

const point=q=>new Vector3(q.x,q.y,q.z)
const ease=MathUtils.smoothstep

// Offset along camera up, not world up. The ship stays below the reticle
// on steep climbs and dives. Only the hull rolls during a strafe.
export function hoverChase(eye,ship,direction,yaw,pitch,caves,reveal=0,lunar=false){
  const up=new Vector3(Math.sin(yaw)*Math.sin(pitch),Math.cos(pitch),Math.cos(yaw)*Math.sin(pitch))
  // The nose levels during a cut. Give it clearance before the click so
  // a steep lunar lock stays visible without moving the selected sight.
  const apron=lunar?ease(-pitch,.32,1.3):0
  eye.copy(ship)
  eye.y+=4
  eye.addScaledVector(direction,-46-20*reveal-15*apron).addScaledVector(up,12+4*reveal+11*apron)
  // Shorten the chase arm near dry slopes and water. In orbit the rock
  // sweep replaces terrain sampling, including when the nose points up.
  if(ship.y<1200){
    const pivot=point(ship)
    pivot.y+=4
    const water=caves.level(eye.x,ship.y,eye.z)
    if(water<pivot.y-1&&eye.y<water+1)eye.lerp(pivot,(water+1-eye.y)/(pivot.y-eye.y))
    constrainCamera(caves,pivot,eye)
  }
}

const clearance=[[0,0,0],[.38,0,0],[-.38,0,0],[0,.38,0],[0,-.38,0],[0,0,.38],[0,0,-.38]]
export function constrainCamera(caves,pivot,eye){
  const delta=eye.clone().sub(pivot),steps=Math.ceil(delta.length()/.5)
  const p=pivot.clone()
  for(let j=1;j<=steps;j++){
    p.copy(pivot).addScaledVector(delta,j/steps)
    for(const [a,b,c] of clearance)if(caves.solid(p.x+a,p.y+b,p.z+c)){
      eye.copy(pivot).addScaledVector(delta,Math.max(0,j-2)/steps)
      return false
    }
  }
  return true
}

// Match the two gates in server/operations.mjs. Only fold the model at the
// bay door. Keep it full size over the rest of the visible beam.
export function tractorPose(task,top,tick){
  const gate=task.kind==='retrieve'?.62:.27,down=task.kind==='deploy'
  const u=(tick-task.start)/task.duration,travel=ease(u,gate,1)
  const site=point(task.site),out=down?travel:1-travel
  const strength=ease(u,gate-.05,gate+.02)*(1-ease(u,.94,1))
  return {site,down,strength,pos:top.clone().lerp(site,out),scale:ease(out,0,.23)}
}

function subject(fleet,me,crew,tick){
  if(me.transit)return
  if(crew?.task?.cargo)return crew
  if(crew?.lock)return fleet.find(v=>v.id===crew.lock&&v.task?.cargo===crew.id)
  if(!me.seat)return fleet.find(v=>v.kind==='Kestrel'&&v.owner===me.id&&v.task?.kind==='recall'&&
    (!v.task.jump||tick>=v.task.crossAt))
}

// Frame the whole reserved span, independent of the position of the rider
// (which switches endpoints at handover). A diagonal drop is viewed across
// its line. For a vertical one use a rear quarter view of the Kestrel.
function compose(camera,task,clip){
  const recall=task.kind==='recall',hover=point(task.to)
  const site=recall?hover:point(task.site),centre=site.clone().lerp(hover,.5)
  centre.y+=recall?4:2
  const dx=hover.x-site.x,dz=hover.z-site.z,width=Math.hypot(dx,dz)
  const yaw=task.to.yaw+(recall?.69:1.02)
  const away=new Vector3(Math.sin(yaw),0,Math.cos(yaw))
  if(width>3){
    const normal=new Vector3(dz,0,-dx).normalize()
    away.copy(normal.multiplyScalar(normal.dot(away)<0?-1:1))
  }else if(!task.jump){
    // Stay to the side of the inbound lane, never directly underneath it.
    const lane=point(task.from).sub(hover);lane.y=0
    if(lane.length()>18&&lane.normalize().dot(away)>.48){
      const side=new Vector3(lane.z,0,-lane.x)
      away.copy(side.multiplyScalar(side.dot(away)<0?-1:1))
    }
  }
  const half=Math.tan(camera.fov*Math.PI/360)
  const range=Math.max(recall?36:47,(.5*width+20)/(half*camera.aspect),
    (.5*Math.abs(hover.y-site.y)+10)/half+9)
  const eye=centre.clone().addScaledVector(away,range)
  eye.y+=range*(recall?.115:.235)
  // A submerged pickup can start well below sea level. Keep the outside
  // observation point above the water at the Kestrel end of the lift.
  if(task.kind==='retrieve')eye.y=Math.max(eye.y,hover.y-14)
  clip(centre,eye)
  return {eye,centre,base:eye.clone(),away}
}

// Blend angles along the short arc. Interpolating two look-at points with
// different focal distances causes a one-frame whip, particularly in cabin
// view. Explicit yaw and pitch keep the horizon level throughout.
export function blendShot(camera,eye,ray,weight){
  const current=camera.getWorldDirection(new Vector3())
  const yaw=Math.atan2(-current.x,-current.z),turn=Math.atan2(-ray.x,-ray.z)-yaw
  const pitch=MathUtils.lerp(Math.asin(MathUtils.clamp(current.y,-1,1)),Math.asin(MathUtils.clamp(ray.y,-1,1)),weight)
  camera.position.lerp(eye,weight)
  camera.rotation.set(pitch,yaw+Math.atan2(Math.sin(turn),Math.cos(turn))*weight,0,'YXZ')
}

export function fleetCamera(){
  let shot
  function clear(){shot=undefined}
  function draw(camera,fleet,me,crew,moving,tick,now,clip,reduced=false){
    const ship=subject(fleet,me,crew,tick)
    const task=ship?.task
    if(task&&(!shot||shot.ship!==ship.id||shot.start!==task.start)){
      shot={kind:task.kind,ship:ship.id,cargo:task.cargo,start:task.start,at:now,
        origin:point(me),planet:me.planet,aspect:camera.aspect,...compose(camera,task,clip)}
    }
    if(!shot)return
    if(shot.planet!==me.planet||me.transit)return clear()
    const recall=shot.kind==='recall'
    // Let a walking pilot leave the landing view. Do not recapture the
    // camera every frame while the same recall continues in the background.
    const left=recall&&(me.seat||shot.origin.distanceToSquared(me)>16)
    if(task&&!left&&shot.end===undefined){
      if(shot.aspect!==camera.aspect)Object.assign(shot,compose(camera,task,clip),{aspect:camera.aspect})
      const focus=recall?moving.get(ship.id).pos.clone().add(new Vector3(0,4,0)):shot.centre
      // In a kilometre-high arrival the ship can be entirely behind
      // clouds from ground level. Follow the descent from its rear
      // quarter and settle at the pad for the hover and boarding ramp.
      shot.eye.copy(shot.base)
      if(recall&&!reduced&&task.jump&&task.jump.y-task.to.y>=900){
        const above=Math.max(0,focus.y-shot.centre.y-15)
        const pull=118*(1-Math.exp(-above/280))
        shot.eye.addScaledVector(shot.away,pull)
        shot.eye.y+=above+.65*pull
      }
      shot.ray=focus.clone().sub(shot.eye).normalize()
      shot.weight=ease(now-shot.at,0,recall?700:610)
      shot.phase=shot.weight<1?'opening':'outside'
    }else{
      if(shot.end===undefined){
        // Leave time for the landing gear and ramp before flying back to
        // the current seat. Cancellation and boarding skip the landing hold.
        shot.end=now+(recall&&!left?580:0)
        shot.release=shot.weight
        shot.elapsed=0;shot.previous=shot.end
      }
      // Shader compilation on the first visit to a seat must not skip
      // the entire camera return. Never delay the authoritative handover.
      shot.elapsed+=MathUtils.clamp(now-shot.previous,0,100)
      shot.previous=Math.max(shot.previous,now)
      shot.weight=shot.release*(1-ease(shot.elapsed,0,720))
      shot.phase=now<shot.end?'landing':'return'
      if(!shot.weight){
        if(!task)clear()
        return
      }
    }
    blendShot(camera,shot.eye,shot.ray,shot.weight)
    return shot
  }
  return {draw,clear}
}
