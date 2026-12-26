import * as T from 'three'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { attribute, cameraPosition, modelWorldMatrix, positionLocal, uniform, vec3, vec4 } from 'three/tsl'

import {radii} from './globe'
let radius=radii[0]
export function setGlobe(index:number){radius=radii[index]}
export function flightProjection(y:number){
  const high=T.MathUtils.smoothstep(y,1200,9000)
  return [radius,1,Math.acos(radius/(radius+Math.max(1,y))),high] as const
}

const globe=uniform(new T.Vector4())
// Terrain and water store world positions with at most a tile translation.
// Apply the same camera-relative curvature in both Three compatibility paths.
export function bendSurface(m:T.MeshStandardMaterial|MeshStandardNodeMaterial,trees=false){
  if(m instanceof MeshStandardNodeMaterial){
    const offset=modelWorldMatrix.mul(vec4(0,0,0,1)).xyz
    let p=positionLocal.add(offset)
    if(trees){
      const h=attribute('rootHeight','float')
      const uv=attribute('uv','vec2')
      const root=vec3(uv.x,h.abs(),uv.y)
      const d=root.xz.sub(cameraPosition.xz).length()
      const start=h.greaterThan(0).select(495,338)
      const weight=d.smoothstep(start,start.mul(1.45)).mul(d.smoothstep(1150,1740).oneMinus())
      p=root.add(p.sub(root).mul(weight))
    }
    const delta=p.xz.sub(cameraPosition.xz),r=delta.length().max(.001)
    const angle=r.div(globe.x).min(globe.z)
    const height=p.y.mul(angle.smoothstep(globe.z.mul(.91),globe.z).oneMinus())
    const radius=globe.x.add(height)
    const xz=cameraPosition.xz.add(delta.mul(radius.mul(angle.sin()).mul(globe.y).div(r)))
    const result=vec3(xz.x,radius.mul(angle.cos()).sub(globe.x).mul(globe.y),xz.y)
    m.positionNode=p.add(result.sub(p).mul(cameraPosition.y.smoothstep(55,260))).sub(offset)
  }else{
    const old=m.onBeforeCompile
    const key=m.customProgramCacheKey()
    m.customProgramCacheKey=()=>key+'-curve-'+trees
    m.onBeforeCompile=function(shader,renderer){
      old.call(this,shader,renderer)
      shader.uniforms.globe=globe
      const canopy=trees?`
        vec3 root=vec3(uv.x,abs(rootHeight),uv.y);
        float start=rootHeight>0.?495.:338.;
        float d=length(root.xz-cameraPosition.xz);
        surface=mix(root,surface,smoothstep(start,start*1.45,d)*(1.-smoothstep(1150.,1740.,d)));`:''
      shader.vertexShader='uniform vec4 globe;\n'+(trees?'attribute float rootHeight;\n':'')+
        shader.vertexShader.replace('#include <project_vertex>',`
        vec3 surface=transformed+modelMatrix[3].xyz;
        ${canopy}
        vec2 delta=surface.xz-cameraPosition.xz;
        float r=max(.001,length(delta)),a=min(r/globe.x,globe.z);
        float rad=globe.x+surface.y*(1.-smoothstep(.91*globe.z,globe.z,a));
        vec2 xz=cameraPosition.xz+delta*(rad*sin(a)*globe.y/r);
        transformed=mix(surface,vec3(xz.x,(rad*cos(a)-globe.x)*globe.y,xz.y),smoothstep(55.,260.,cameraPosition.y))-modelMatrix[3].xyz;
        #include <project_vertex>`)
    }
  }
}

// Small assemblies can be translated as a unit. Only touch render matrices
// after scene traversal, then rebuild them from the original simulation pose.
export function compatibilityFlight(scene:T.Scene){
  const center=new T.Vector3(),move=new T.Matrix4()
  let changed=false
  scene.onBeforeRender=(_renderer,_scene,camera)=>{
    const eye=camera.position
    const params=flightProjection(eye.y)
    globe.value.set(...params)
    if(eye.y<=55)return
    changed=true
    const [radius,scale,limit]=params
    const fade=T.MathUtils.smoothstep(eye.y,55,260)
    scene.traverseVisible(o=>{
      if(o.userData.projectedDust)return
      if(o.userData.strikeOrigin){
        // Keep the bolt and its lights registered to the same ground point.
        center.copy(o.userData.strikeOrigin)
      }else{
        if(!(o instanceof T.Mesh||o instanceof T.Line||o instanceof T.Sprite)||o.renderOrder<0)return
        const mat=Array.isArray(o.material)?o.material[0]:o.material
        if(mat?.userData.surface===17){
          // Keep the globe on the same camera rays as the native crossfade.
          // Otherwise the local hills cut holes through its translucent face.
          if(mat.opacity<1){
            move.makeScale(.22,.22,.22)
            move.setPosition(.78*eye.x,.78*eye.y,.78*eye.z)
            o.matrixWorld.premultiply(move)
          }
          return
        }
        if([1,2,13,16].includes(mat?.userData.surface))return
        if(o instanceof T.InstancedMesh){
          if(!o.boundingSphere)o.computeBoundingSphere()
          center.copy(o.boundingSphere!.center)
        }else{
          if(!o.geometry.boundingSphere)o.geometry.computeBoundingSphere()
          center.copy(o.geometry.boundingSphere!.center)
        }
        center.applyMatrix4(o.matrixWorld)
      }
      if(center.y>500||!Number.isFinite(center.y))return
      const dx=center.x-eye.x,dz=center.z-eye.z,r=Math.max(.001,Math.hypot(dx,dz))
      const a=Math.min(limit,r/radius),k=(radius+center.y)*Math.sin(a)*scale/r
      const size=T.MathUtils.lerp(1,scale*(1-T.MathUtils.smoothstep(a,limit*.90,limit)),fade)
      const dy=((radius+center.y)*Math.cos(a)-radius)*scale-center.y
      move.makeScale(size,size,size)
      move.setPosition(center.x*(1-size)+dx*(k-1)*fade,center.y*(1-size)+dy*fade,center.z*(1-size)+dz*(k-1)*fade)
      o.matrixWorld.premultiply(move)
    })
  }
  scene.onAfterRender=()=>{if(changed){scene.updateMatrixWorld(true);changed=false}}
}
