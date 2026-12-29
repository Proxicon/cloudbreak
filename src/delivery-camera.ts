import {MathUtils,PerspectiveCamera,Vector3} from 'three'
import {blendShot,constrainCamera} from './crew-camera.js'

type Point={x:number,y:number,z:number}
type Delivery={site:Point,hover:Point,seconds:number}
type Caves={solid:(x:number,y:number,z:number)=>boolean}
const point=(p:Point)=>new Vector3(p.x,p.y,p.z)
const ease=MathUtils.smoothstep

// Frame the drop across the line between the waiting pilot and the wheels.
// Anchor the camera once so interpolation of server poses cannot shake it.
function compose(camera:PerspectiveCamera,origin:Vector3,caves:Caves,task:Delivery){
  const site=point(task.site),hover=point(task.hover)
  const span=origin.clone().sub(site)
  span.y=0
  const width=span.length()
  if(width<.1)span.set(0,0,1)
  span.normalize()
  const side=new Vector3(span.z,0,-span.x)
  const centre=site.clone().lerp(origin,.36).lerp(hover,.18)
  centre.y=(Math.min(site.y,origin.y)+hover.y)*.5+3.05
  const tan=Math.tan(camera.fov*Math.PI/360)
  const distance=Math.max(39,(centre.y-Math.min(site.y,origin.y)+4.6)/tan+8,
    (22+width*.4)/(tan*camera.aspect))
  // Try the opposite shoulder and a higher angle at a cliff. Never
  // stretch through a wall just to fit the entire wingspan in frame.
  let eye=centre.clone()
  for(const [sign,height] of [[1,.16],[-1,.16],[1,.53],[-1,.53]]){
    const candidate=centre.clone().addScaledVector(side,sign*distance*.84).addScaledVector(span,distance*.54)
    candidate.y+=height*distance
    const clear=constrainCamera(caves,centre,candidate)
    if(clear||candidate.distanceToSquared(centre)>eye.distanceToSquared(centre))eye=candidate
    if(clear)break
  }
  return {eye,centre,aspect:camera.aspect}
}

export function deliveryCamera(){
  let shot:ReturnType<typeof compose>&{origin:Vector3,at:number,weight:number,end?:number,release?:number}|undefined
  function clear(){shot=undefined}
  function draw(camera:PerspectiveCamera,player:Point,caves:Caves,task:Delivery|undefined,now:number,reduced=false){
    if(task&&!shot&&task.seconds>=1.8){
      const origin=point(player)
      shot={origin,at:now,weight:0,...compose(camera,origin,caves,task)}
    }
    if(!shot)return false
    const left=shot.origin.distanceToSquared(point(player))>25
    if(!task||left||shot.end!==undefined){
      if(shot.end===undefined){
        shot.end=now+(left?0:360)
        shot.release=shot.weight
      }
      shot.weight=shot.release!*(1-ease(now-shot.end,0,850))
      if(!shot.weight){
        // Walking away dismisses this shot through the end of the call.
        if(!task)clear()
        return false
      }
    }else{
      if(shot.aspect!==camera.aspect)Object.assign(shot,compose(camera,shot.origin,caves,task))
      shot.weight=ease(now-shot.at,0,1050)
    }
    const focus=shot.centre.clone()
    if(!reduced)focus.y-=1.55*ease(now-shot.at,1700,3970)
    const eye=shot.eye.clone()
    if(shot.weight<1){
      // Clip the partial dolly too, including the return to a moving player.
      const pivot=camera.position.clone()
      const mixed=pivot.clone().lerp(eye,shot.weight)
      if(!constrainCamera(caves,pivot,mixed)&&shot.weight>0)
        eye.lerpVectors(pivot,mixed,1/shot.weight)
    }
    blendShot(camera,eye,focus.sub(shot.eye).normalize(),shot.weight)
    return shot.weight>0
  }
  return {draw,clear,get weight(){return shot?.weight??0}}
}
