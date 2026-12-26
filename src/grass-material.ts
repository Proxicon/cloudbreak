import * as T from 'three'
import {MeshStandardNodeMaterial,type Node} from 'three/webgpu'
import {attribute,mix,normalGeometry,normalLocal,positionGeometry,positionLocal,referenceAttribute,varying,vec4} from 'three/tsl'

function blendPosition(source:string){
 return `attribute float grassBlend;
 attribute vec3 grassPosition;
 `+source.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   transformed=mix(position,grassPosition,grassBlend);`)
}

export function grassMaterial(modern:boolean){
 const options={side:T.DoubleSide,roughness:.79}
 if(modern){
  const material=new MeshStandardNodeMaterial(options)
  material.userData.surface=26
  const blend=attribute('grassBlend','float')
  const position=mix(positionGeometry,attribute('grassPosition','vec3'),blend)
  const normal=mix(normalGeometry,attribute('grassNormal','vec3'),blend)
  // Three applies positionNode after instancing. Blend both local attributes
  // first so its stock instance and normal transforms still run together.
  const setup=material.setupPosition.bind(material)
  material.setupPosition=builder=>{
   positionLocal.assign(position)
   normalLocal.assign(normal)
   return setup(builder)
  }
  // Shadow overrides consume the final instanced position, bypassing setup above.
  const matrix=referenceAttribute('instanceMatrix','mat4') as unknown as Node<'mat4'>
  material.castShadowPositionNode=matrix.mul(vec4(position,1)).xyz
  // Read vertex colours here once. Three still multiplies by the instance tint.
  const color=mix(attribute('color','vec3'),attribute('grassColor','vec3'),blend)
  material.colorNode=vec4(varying(color),1)
  return {material,depth:undefined}
 }
 const material=new T.MeshStandardMaterial({...options,vertexColors:true})
 material.userData.surface=26
 material.onBeforeCompile=shader=>{
  shader.vertexShader=`attribute vec3 grassNormal;
   attribute vec3 grassColor;
   `+blendPosition(shader.vertexShader)
   .replace('#include <beginnormal_vertex>',`
    #include <beginnormal_vertex>
    objectNormal=mix(normal,grassNormal,grassBlend);`)
   .replace('#include <color_vertex>',`
    vColor=vec4(mix(color,grassColor,grassBlend),1.);
    #ifdef USE_INSTANCING_COLOR
     vColor.rgb*=instanceColor;
    #endif`)
 }
 const depth=new T.MeshDepthMaterial({side:T.DoubleSide})
 depth.onBeforeCompile=shader=>{shader.vertexShader=blendPosition(shader.vertexShader)}
 return {material,depth}
}
