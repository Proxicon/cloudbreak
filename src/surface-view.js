import {Vector3,Quaternion,MathUtils,Matrix4} from 'three'
import {surfaceRotation} from './asteroid-contact.js'
import {drillHit} from './space-mining.js'
import {constrainCamera} from './crew-camera.js'

const up=new Vector3(0,1,0)
// Rotate about the centre of the pressure suit on approach, then compress
// the legs on contact. Keep the eye outside the surface even on a ceiling.
export function surfaceView(){
  const rotation=new Quaternion(),offset=new Vector3(),pivot=new Vector3()
  const view={rotation,offset,compression:0,touch:false,surface:undefined}
  let id,started
  return function sample(n,now,dt,reduced){
    if(!n){id=undefined;rotation.identity();return}
    view.surface=n
    view.touch=id!==n.id
    if(view.touch){id=n.id;started=now}
    const t=(now-started)/1000
    const target=surfaceRotation(n)
    rotation.slerp(target,reduced?1:1-Math.exp(-dt*(t<.36?10:22)))
    offset.copy(n).sub(pivot.copy(up).applyQuaternion(rotation)).multiplyScalar(.99)
    view.compression=reduced?0:Math.sin(Math.PI*MathUtils.smoothstep(t,.12,.54))
    return view
  }
}

export function surfaceCamera(camera,pose,feet,planet,belt,yaw,pitch,inside){
  const q=pose.rotation
  camera.rotation.set(pitch,yaw,0,'YXZ')
  camera.quaternion.premultiply(q)
  const pivot=new Vector3(0,1.69-.075*pose.compression,0).applyQuaternion(q).add(feet).add(pose.offset)
  // The smoothed turn onto a shaft wall swings the eye around the suit.
  // Check that arc from the actual torso while the rotation catches up.
  const n=pose.surface
  if(n&&belt?.sites[n.id]?.cuts?.length){
    if(pose.offset.lengthSq()>.0001){
      const torso=new Vector3().copy(feet).addScaledVector(n,.99)
      const hit=drillHit(planet,belt,torso,pivot)
      if(hit)pivot.lerpVectors(torso,pivot,Math.max(0,hit.t-.45))
    }
    // A grazing step or a network correction can leave the visor closer
    // to the wall than the camera's near clipping plane.
    const ahead=pivot.clone().addScaledVector(camera.getWorldDirection(new Vector3()),.32)
    const face=drillHit(planet,belt,pivot,ahead)
    if(face)pivot.addScaledVector(face.normal,.32*(1-face.t))
  }
  camera.position.copy(pivot)
  if(!inside){
    camera.position.add(new Vector3(0,.76,5.8).applyQuaternion(camera.quaternion))
    const hit=drillHit(planet,belt,pivot,camera.position)
    if(hit)camera.position.lerpVectors(pivot,camera.position,Math.max(0,hit.t-.055))
  }
  camera.updateMatrixWorld()
}

// Look across the pilot's left shoulder for the tap. From directly
// behind the backpack both hands are hidden by the pressure suit.
export function frameWrist(camera,feet,pose,yaw,weight,planet,belt,caves){
  const turn=new Quaternion().setFromAxisAngle(up,yaw)
  if(pose)turn.premultiply(pose.rotation)
  const focus=new Vector3(-.1,1.46,-.39).applyQuaternion(turn).add(feet)
  const eye=new Vector3(-1.58,2.55,.32).applyQuaternion(turn).add(feet)
  if(pose){focus.add(pose.offset);eye.add(pose.offset)}
  const track=new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(eye,focus,up.clone().applyQuaternion(turn)))
  camera.position.lerp(eye,weight)
  if(feet.y>=22000&&belt){
    const hit=drillHit(planet,belt,focus,camera.position)
    if(hit)camera.position.lerpVectors(focus,camera.position,Math.max(0,hit.t-.08))
  }else constrainCamera(caves,focus,camera.position)
  camera.quaternion.slerp(track,weight)
  camera.updateMatrixWorld()
}
