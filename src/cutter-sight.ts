import * as T from 'three'
import {eyes,cutRange} from './cutter'

// Converge offset chase views on the same point as the crosshair. Only
// angles cross the wire. The server traces again from the actual seat.
export function cutAim(camera:T.Camera,world:{rayHit:(eye:T.Vector3,ray:T.Vector3,range:number)=>T.Vector3|null},
  kind:string,pos:{x:number,y:number,z:number}){
  const ray=camera.getWorldDirection(new T.Vector3())
  const eye=new T.Vector3(pos.x,pos.y+eyes[kind],pos.z)
  const offset=camera.position.clone().sub(eye)
  if(offset.clone().cross(ray).lengthSq()>.0004){
    const range=cutRange(kind)
    const hit=world.rayHit(camera.position,ray,offset.length()+range)
    const target=hit??camera.position.clone().addScaledVector(ray,range-offset.dot(ray))
    const delta=target.sub(eye)
    if(delta.lengthSq()>.0001)ray.copy(delta).normalize()
  }
  return {cutYaw:Math.atan2(-ray.x,-ray.z),cutPitch:Math.atan2(ray.y,Math.hypot(ray.x,ray.z))}
}
