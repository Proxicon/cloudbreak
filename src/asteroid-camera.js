import {MathUtils,Vector3} from 'three'
import {findRock,asteroidHit} from './asteroids.js'
import {blendShot} from './crew-camera.js'

// Track the rendered hull, including multiplayer interpolation. The route
// supplies timing and a stable view of the outside of the chosen rim.
export function asteroidCamera(){
  let shot
  const focus=new Vector3(),eye=new Vector3(),ray=new Vector3()
  function clear(){shot=undefined}
  function draw(camera,planet,belt,ship,pos,route,elapsed,now,reduced){
    if(!ship||reduced||!belt)return clear()
    if(shot&&(shot.planet!==planet||shot.ship!==ship))clear()
    if(route){
      if(!shot||shot.id!==route.id||shot.out!=null){
        const rock=findRock(planet,route.id,belt)
        if(!rock)return clear()
        const x=route.to.x-rock.x,z=route.to.z-rock.z
        const angle=Math.hypot(x,z)>1?Math.atan2(x,z):route.from.yaw
        shot={kind:'asteroid',planet,ship,id:rock.id,rock,angle,start:now}
      }
      shot.phase=MathUtils.clamp(elapsed/route.seconds,0,1)
      shot.weight=MathUtils.smoothstep(now-shot.start,0,740)
    }else if(shot){
      // Hold the final framing for touchdown. Give control back promptly
      // on cancellation, including a cancellation during the blend in.
      if(shot.out==null){
        shot.out=now+(shot.phase>.95?380:0)
        shot.peak=shot.weight
      }
      shot.weight=shot.peak*(1-MathUtils.smoothstep(now-shot.out,0,740))
      if(shot.weight<=0)return clear()
    }else return
    const u=MathUtils.smoothstep(shot.phase,0,1)
    const bearing=shot.angle+1.1-1.85*u
    const height=MathUtils.smoothstep((pos.y-shot.rock.y)/shot.rock.r,-.9,.5)
    const arm=(77-20*u)*MathUtils.clamp(1.35/camera.aspect,1,1.8)
    focus.copy(pos)
    focus.y+=4
    eye.set(Math.sin(bearing),-.36+.69*height,Math.cos(bearing)).multiplyScalar(arm).add(focus)
    ray.subVectors(focus,eye).normalize()
    blendShot(camera,eye,ray,shot.weight)
    const hit=asteroidHit(planet,focus,camera.position,.65,belt)
    if(hit)camera.position.lerpVectors(focus,camera.position,Math.max(0,hit.t-.025))
    return shot
  }
  return {draw,clear}
}
