import * as T from 'three'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { attribute, positionLocal, screenCoordinate, screenSize, uniform, vec3 } from 'three/tsl'
import { treeModel, treeTexture, treeTextureTiles } from './tree-models'
import { specimen } from './field'
import type { ForestTree } from './forest'
import { rootSink } from './tree-section'
import { stumpHeight } from './prospect'

type Level = 0 | 1 | 2
type Batch = {
  mesh: T.InstancedMesh
  fade: T.InstancedBufferAttribute
  last: number
}

// The exporter uses UV0 for leaf classification and flexibility. UV1 samples
// bark and foliage. The same cutout and wind must affect shadow casters.
function treeMaterial(modern:boolean, map:T.DataTexture, glow:number){
  const now=uniform(0)
  const conf={map,vertexColors:true,side:T.DoubleSide,alphaTest:.28,roughness:.87}
  const mat=modern?new MeshStandardNodeMaterial(conf):new T.MeshStandardMaterial(conf)
  const depth=new T.MeshDepthMaterial({map,alphaTest:.28,side:T.DoubleSide,depthPacking:T.RGBADepthPacking})
  mat.userData.surface=32
  mat.userData.treeGlow=glow
  if(mat instanceof MeshStandardNodeMaterial){
    const plant=attribute('uv','vec2')
    const phase=positionLocal.x.mul(.072).add(positionLocal.z.mul(.046)).add(now)
    const push=phase.sin().mul(.21).add(phase.mul(3.1).sin().mul(.034).mul(plant.x))
    mat.positionNode=positionLocal.add(vec3(push,0,phase.mul(1.31).cos().mul(.115)).mul(plant.y))
    // WebGL's fragment Y runs upwards, Three's screenCoordinate runs down.
    const noise=screenCoordinate.x.mul(.06711056).add(screenSize.y.sub(screenCoordinate.y).mul(.00583715)).fract().mul(52.9829189).fract()
    mat.maskNode=noise.greaterThanEqual(attribute('treeFade','float'))
    if(glow)mat.emissiveNode=attribute('color','vec3').mul(plant.x).mul(glow)
  }else{
    for(const m of [mat,depth]){
      m.customProgramCacheKey=()=> 'forest-'+glow+'-'+m.type
      m.onBeforeCompile=shader=>{
        shader.uniforms.treeTime=now
        shader.vertexShader='uniform float treeTime; attribute float treeFade; varying vec2 vForest;\n'+
          shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          vForest=vec2(treeFade,uv.x);
          float phase=treeTime+dot(instanceMatrix[3].xz,vec2(.072,.046));
          float push=.21*sin(phase)+.034*sin(3.1*phase+position.y*4.)*uv.x;
          vec3 offset=vec3(push,0.,.115*cos(1.31*phase))*uv.y;
          transformed+=offset*mat3(instanceMatrix)/max(.01,dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz));`)
        shader.fragmentShader='varying vec2 vForest;\n'+shader.fragmentShader
          .replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
          if(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))<vForest.x) discard;`)
          .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
          totalEmissiveRadiance+=diffuseColor.rgb*vForest.y*${glow.toFixed(3)};`)
      }
    }
  }
  return {mat,depth,now}
}

// One instanced draw per visible form and level, independent of terrain tile
// boundaries. Capacity grows geometrically. Cold batches age out after travel.
export function treeBatches(scene:T.Scene,modern:boolean){
  const batches=new Map<string,Batch>()
  const matrix=new T.Matrix4(),fall=new T.Matrix4(),axis=new T.Vector3()
  let ivy:T.InstancedMesh<T.BufferGeometry,T.MeshStandardMaterial>|undefined
  // Fit the climber to the bark at the base of the actual close model.
  function climber(tree:ForestTree, geometry:T.BufferGeometry){
    if(!ivy){
      ivy=new T.InstancedMesh(specimen('ivy'),new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide}),64)
      ivy.name='Woodland ivy'
      ivy.count=0
      ivy.receiveShadow=true
      ivy.frustumCulled=false
      scene.add(ivy)
    }
    if(ivy.count>=ivy.instanceMatrix.count)return
    if(geometry.userData.bark===undefined){
      const {position:p,uv}=geometry.attributes
      let z=0
      for(let i=0;i<p.count;i++)if(!uv.getX(i)&&p.getY(i)<.11&&Math.abs(p.getX(i))<.026)z=Math.max(z,p.getZ(i))
      geometry.userData.bark=Math.min(.038,z*.77)
    }
    const s=tree.height*.055,offset=tree.height*geometry.userData.bark
    const c=Math.cos(tree.yaw),a=Math.sin(tree.yaw)
    matrix.set(c*s,0,a*s,tree.x+offset*a, 0,1.26*s,0,tree.y, -a*s,0,c*s,tree.z+offset*c, 0,0,0,1)
    ivy.setMatrixAt(ivy.count++,matrix)
  }
  let frame=0,glow=0,low=false
  let expanded=0,deadline=0
  let texture:T.DataTexture|undefined
  let pending:ReturnType<typeof treeTextureTiles>|undefined
  let surface:ReturnType<typeof treeMaterial>|undefined
  function release(b:Batch){
    scene.remove(b.mesh)
    b.mesh.dispose()
    b.mesh.geometry.dispose()
  }
  function reset(){
    if(ivy){
      scene.remove(ivy)
      ivy.geometry.dispose()
      ivy.material.dispose()
      ivy.dispose()
      ivy=undefined
    }
    batches.forEach(release)
    batches.clear()
    surface?.mat.dispose()
    surface?.depth.dispose()
    surface=undefined
  }
  function begin(time:number,lumina:boolean,shadowsOff:boolean,landing=false){
    frame++
    // Keep the shared bark and foliage map across biomes. Never upload a
    // partial texture or allocate another one if the trees arrive early.
    if(landing&&!texture)pending??=treeTextureTiles()
    for(let i=0;pending&&i<3;i++){
      const step=pending.next()
      if(step.done){texture=step.value;pending=undefined}
    }
    expanded=0
    low=shadowsOff
    if(ivy)ivy.count=0
    const next=lumina?.26:0
    if(glow!==next)reset()
    glow=next
    if(surface)surface.now.value=time
    for(const b of batches.values())b.mesh.count=0
  }
  function create(species:string, variant:number, level:Level, old?:Batch,section?:T.BufferGeometry){
    texture??=treeTexture(pending)
    pending=undefined
    surface??=treeMaterial(modern,texture,glow)
    const capacity=old?old.fade.count*2:section?1:level===0?8:level===1?32:128
    const geometry=old?.mesh.geometry??section??treeModel(species,variant,level)
    const mesh=new T.InstancedMesh(geometry,surface.mat,capacity)
    mesh.name='Forest / '+species+' / '+variant+' / '+level
    mesh.frustumCulled=false // filtered per instance before filling the batch
    mesh.receiveShadow=true
    mesh.customDepthMaterial=surface.depth
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage)
    const fade=new T.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(T.DynamicDrawUsage)
    mesh.userData.treeFade=fade.array
    mesh.userData.treeLevel=level
    if(old){
      mesh.instanceMatrix.array.set(old.mesh.instanceMatrix.array)
      mesh.instanceColor.array.set(old.mesh.instanceColor!.array)
      fade.array.set(old.fade.array)
      scene.remove(old.mesh)
      old.mesh.dispose()
      // Release the old instanced attribute and VAO before replacing it.
      geometry.dispose()
    }
    geometry.setAttribute('treeFade',fade)
    mesh.count=old?.mesh.count??0
    scene.add(mesh)
    return {mesh,fade,last:frame}
  }
  function add(tree:ForestTree, variant:number, level:Level, tint:T.Color, fade:number,tilt=0,angle=0,flatten?:number,section?:T.BufferGeometry,
               condition?:{key:string,prepare:(g:T.BufferGeometry)=>T.BufferGeometry}){
    const form=tree.species+'/'+variant+'/'+(condition?condition.key+'/':'')
    if(section)level=0
    let id=section?'cut/'+section.id:form+level,b=batches.get(id)
    // A sudden arrival can expose dozens of cold forms in one frame.
    // Keep drawing their matching simpler meshes while the bank warms.
    if(!section&&!b&&level<2){
      const now=performance.now()
      if(!expanded)deadline=now+3
      if(expanded>=3||now>=deadline){
        if(level===0){
          level=1
          id=form+level
          b=batches.get(id)
        }
        if(!b){
          level=2
          id=form+level
          b=batches.get(id)
        }
      }else expanded++
    }
    if(!b||b.mesh.count===b.fade.count){
      const geometry=!b&&condition?condition.prepare(treeModel(tree.species,variant,level)):section
      b=create(tree.species,variant,level,b,geometry)
      batches.set(id,b)
    }
    const mesh=b.mesh,n=mesh.count++,h=tree.height
    const c=h*Math.cos(tree.yaw),s=h*Math.sin(tree.yaw)
    matrix.set(c,0,s,tree.x, 0,h,0,tree.y, -s,0,c,tree.z, 0,0,0,1)
    if(tilt){
      const hinge=flatten===undefined?stumpHeight+rootSink(h):Math.min(.28,h*.03)
      const a=Math.sin(angle),b=Math.cos(angle),u=Math.sin(tilt)*hinge
      matrix.setPosition(0,0,0)
      if(flatten){
        // Compress branches normal to the resting slope. Keep the length
        // of the trunk and the width across the track.
        const f=.86*flatten
        matrix.premultiply(fall.set(1-f*a*a,0,-f*a*b,0, 0,1,0,0, -f*a*b,0,1-f*b*b,0, 0,0,0,1))
      }
      matrix.premultiply(fall.makeRotationAxis(axis.set(b,0,-a),tilt))
      matrix.setPosition(tree.x-u*a,tree.y+hinge*(1-Math.cos(tilt)),tree.z-u*b)
      if(section){
        // Squeeze against the closing beam, then open a narrow split
        // above the fixed cut plane before the crown swings away.
        const load=1-T.MathUtils.smoothstep(tilt,.01,.08)
        const lift=.13*T.MathUtils.smoothstep(tilt,0,.045)*(1-T.MathUtils.smoothstep(tilt,.06,.25))
        matrix.elements[5]*=1-.012*load
        matrix.elements[13]+=lift+.012*load*hinge
      }
    }
    mesh.setMatrixAt(n,matrix)
    mesh.setColorAt(n,tint)
    b.fade.setX(n,fade)
    if(!section&&!tilt&&level===0&&tree.seed%4===0&&tree.habitat==='woodland')climber(tree,mesh.geometry)
    return level
  }
  function end(){
    if(ivy){
      ivy.visible=ivy.count>0
      ivy.castShadow=!low
      if(ivy.visible)ivy.instanceMatrix.needsUpdate=true
    }
    for(const [id,b] of batches){
      const mesh=b.mesh
      mesh.visible=mesh.count>0
      if(!mesh.visible){
        if(frame-b.last>180){release(b);batches.delete(id)}
        continue
      }
      b.last=frame
      mesh.castShadow=!low&&mesh.userData.treeLevel<2
      mesh.instanceMatrix.needsUpdate=true
      mesh.instanceColor!.needsUpdate=true
      b.fade.needsUpdate=true
    }
  }
  return {begin,add,end,reset,dispose(){reset();texture?.dispose();texture=undefined;pending=undefined}}
}
