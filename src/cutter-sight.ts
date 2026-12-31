import * as T from 'three'
import {cutterPose,eyes,cutRange} from './cutter'
import type {Prospect,Hit} from './prospect'

// Converge offset chase views on the crosshair. Send the angles and a
// no-dig flag. The server traces again from the actual seat.
export function cutAim(camera:T.Camera,world:{rayHit:(eye:T.Vector3,ray:T.Vector3,range:number)=>T.Vector3|null,prospect?:Prospect},
  kind:string,pos:{x:number,y:number,z:number},extraReach=1){
  const ray=camera.getWorldDirection(new T.Vector3())
  const eye=new T.Vector3(pos.x,pos.y+eyes[kind],pos.z)
  const offset=camera.position.clone().sub(eye)
  let face:Hit|undefined
  if(offset.clone().cross(ray).lengthSq()>.0004){
    const range=cutRange(kind)*extraReach
    // Chase cameras can be behind a completely different tree. Trace the
    // line from the pilot's depth and converge on the visible resource.
    const skip=Math.max(0,-offset.dot(ray)-1)
    const from=camera.position.clone().addScaledVector(ray,skip)
    const check=cutterPose(kind,from,Math.atan2(-ray.x,-ray.z),Math.asin(T.MathUtils.clamp(ray.y,-1,1)))
    check.eye=0;check.reach=range+1
    face=world.prospect?.target(check)
    const target=face?new T.Vector3(face.x,face.y,face.z):
      world.rayHit(camera.position,ray,offset.length()+range)??camera.position.clone().addScaledVector(ray,range-offset.dot(ray))
    const delta=target.sub(eye)
    if(delta.lengthSq()>.0001)ray.copy(delta).normalize()
  }
  const cutYaw=Math.atan2(-ray.x,-ray.z),cutPitch=Math.atan2(ray.y,Math.hypot(ray.x,ray.z))
  const pose=cutterPose(kind,pos,cutYaw,cutPitch)
  pose.reach*=extraReach
  const hit=world.prospect?.target(pose)
  return {cutYaw,cutPitch,hit,harvestOnly:!!(face||hit)}
}
