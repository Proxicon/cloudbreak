import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {attribute,cameraPosition,cameraProjectionMatrix,cameraViewMatrix,glslFn,modelWorldMatrix,texture3D,varying} from 'three/tsl'

// Neither Three path needs a scene copy. Rasterize slabs from far to near
// and let the current depth buffer clip each one against grass and rock.
const vertex=`
mat4 flamePlane(vec3 corner,vec4 root,vec4 shape,vec4 gust,vec2 slope,vec3 eye,mat4 world,mat4 vp){
  vec3 base=(world*vec4(root.xyz,1.)).xyz;
  vec3 lean=vec3(gust.x,0.,gust.y);
  vec3 extent=vec3(root.w,shape.x,root.w);
  vec3 delta=eye-base;
  vec2 azimuth=vec2(cos(shape.w),sin(shape.w));
  mat2 yaw=mat2(azimuth,vec2(-azimuth.y,azimuth.x));
  float lift=(delta.y-dot(delta.xz,slope))/(1.-dot(lean.xz,slope));
  vec2 horizontal=transpose(yaw)*(delta.xz-lean.xz*lift);
  vec3 local=vec3(horizontal.x,lift,horizontal.y)/extent+vec3(.5,0.,.5);
  vec3 side=local-.5, a=abs(side);
  int axis=a.x>=a.y&&a.x>=a.z?0:(a.y>=a.z?1:2);
  float planes=mix(32.,16.,gust.w);
  float z=corner.z/planes;
  if(side[axis]<0.)z=1.-z;
  vec3 p=axis==0?vec3(z,corner.xy):(axis==1?vec3(corner.x,z,corner.y):vec3(corner.xy,z));
  vec3 offset=(p-vec3(.5,0.,.5))*extent;
  vec2 foot=yaw*offset.xz;
  vec3 point=base+vec3(foot.x,offset.y+dot(foot,slope),foot.y)+lean*offset.y;
  vec3 ray=p-local;
  vec3 stepRay=clamp(ray/max(.001,abs(ray[axis])),-1.6,1.6)/planes;
  float d=length(delta)/max(.06,max(root.w,shape.x));
  float power=shape.y*(1.-smoothstep(240.,400.,d));
  return mat4(vp*vec4(point,1.),vec4(p,shape.z),vec4(stepRay,shape.w-gust.z),vec4(power,0.,0.,0.));
}
`

// Integrate the same thin reaction layer as the WebGPU ray marcher over
// the segment centred on this slab. Sampling both ends catches thin tips.
const fragment=`
vec4 flameSlab(sampler3D field,vec4 centre,vec4 stridePhase,float power){
  if(power<=.001)discard;
  vec3 p=centre.xyz;
  float edge=(1.-smoothstep(.35,.495,length(p.xz-.5)))*(1.-smoothstep(.74,1.,p.y))*smoothstep(0.,.058,p.y);
  if(edge<=.001)discard;
  float border=.5/float(textureSize(field,0).x);
  vec2 gas=vec2(0.),enthalpy=vec2(0.),front=vec2(0.);
  for(int i=0;i<2;i++){
    vec3 s=p+(float(i)-.5)*stridePhase.xyz;
    float age=.4*(sqrt(.5329+5.*max(0.,s.y))-.73);
    float roll=stridePhase.w+13.*age;
    vec3 eddy=sin(vec3(roll+9.*s.z,2.*roll+12.*s.x,roll-7.*s.x));
    vec3 uv=s+eddy*vec3(.074,.034,.071)*(.18+1.28*s.y);
    uv.z=(centre.w+clamp(uv.z,border,1.-border))/3.;
    vec2 value=textureLod(field,uv,0.).rg;
    gas[i]=value.r*(1.+.22*eddy.y);
    enthalpy[i]=value.g;
    front[i]=gas[i]-(.14+.10*s.y);
  }
  if(max(gas.x,gas.y)<.015)discard;
  float b=.022;
  vec2 scale=inversesqrt(front*front+b*b),response=front*scale;
  float change=abs(front.x-front.y);
  float tangent=b*scale.x;
  float sheet=mix(tangent*tangent*tangent,b*abs(response.x-response.y)/max(change,.000001),smoothstep(0.,.002,change));
  float hot=smoothstep(.46,.92,.5*(enthalpy.x+enthalpy.y));
  float core=smoothstep(.15,.56,.5*(gas.x+gas.y));
  float density=edge*(sheet*(1.29+4.76*hot)+.61*core);
  float alpha=1.-exp(-6.37*length(stridePhase.xyz)*density*power);
  float heat=clamp(.08+.56*hot+.28*sheet+.24*core-.34*p.y,0.,1.);
  vec3 tint=mix(vec3(1.86,.066,.006),vec3(3.9,1.05,.037),smoothstep(.14,.78,heat));
  return vec4(mix(tint,vec3(5.6,3.6,1.05),smoothstep(.73,1.,heat)),alpha);
}
`

function material(modern,field){
  const settings={transparent:true,forceSinglePass:true,depthWrite:false,side:T.DoubleSide,fog:false}
  if(modern){
    const surface=new MeshBasicNodeMaterial(settings)
    const plane=glslFn(vertex)(attribute('position','vec3'),attribute('fireRoot','vec4'),
      attribute('fireShape','vec4'),attribute('fireGust','vec4'),attribute('fireSlope','vec2'),cameraPosition,modelWorldMatrix,
      cameraProjectionMatrix.mul(cameraViewMatrix))
    // TSL names the argument texture3D, while the GLSL binding is sampler3D.
    const slab=glslFn('#define texture3D sampler3D\n#pragma main\n'+
      fragment.replace('sampler3D field','texture3D field').replace('{','{\n#undef texture3D\n'))
    surface.vertexNode=plane.element(0)
    surface.fragmentNode=slab(texture3D(field),varying(plane.element(1)),varying(plane.element(2)),varying(plane.element(3)).x)
    return surface
  }
  const vary='varying vec4 vFireCentre,vFireRay; varying float vFirePower;\n'
  return new T.ShaderMaterial({...settings,uniforms:{fuel:{value:field}},
    vertexShader:vary+vertex+`
      attribute vec4 fireRoot,fireShape,fireGust;
      attribute vec2 fireSlope;
      void main(){
        mat4 plane=flamePlane(position,fireRoot,fireShape,fireGust,fireSlope,cameraPosition,modelMatrix,projectionMatrix*viewMatrix);
        gl_Position=plane[0]; vFireCentre=plane[1]; vFireRay=plane[2]; vFirePower=plane[3].x;
      }`,
    fragmentShader:vary+'uniform highp sampler3D fuel;\n'+fragment+`
      void main(){
        gl_FragColor=flameSlab(fuel,vFireCentre,vFireRay,vFirePower);
        // The classic path blends straight into the sRGB canvas. Compress
        // the orange ramp before blending and compensate for the darker
        // blend space. Tone mapping every transparent slab bleaches it.
        gl_FragColor.rgb=min(vec3(1.),gl_FragColor.rgb*vec3(1.,.41,.55));
        gl_FragColor.a*=2.-gl_FragColor.a;
        #include <colorspace_fragment>
      }`})
}

export function fireSlices(scene,batch,modern){
  const geometry=new T.InstancedBufferGeometry(),points=[],indices=[]
  for(let i=0;i<32;i++){
    const j=4*i,z=i+.5
    points.push(0,0,z, 0,1,z, 1,1,z, 1,0,z)
    indices.push(j,j+1,j+2,j,j+2,j+3)
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geometry.setIndex(indices)
  const buffer=new T.InstancedInterleavedBuffer(batch.records,14).setUsage(T.DynamicDrawUsage)
  for(const [i,name] of ['fireRoot','fireShape','fireGust'].entries())
    geometry.setAttribute(name,new T.InterleavedBufferAttribute(buffer,4,4*i))
  geometry.setAttribute('fireSlope',new T.InterleavedBufferAttribute(buffer,2,12))
  const mesh=new T.Mesh(geometry,material(modern,batch.texture))
  mesh.name='Ground fire volumes'
  mesh.frustumCulled=false
  mesh.renderOrder=4
  geometry.boundingSphere=new T.Sphere()
  scene.add(mesh)
  return {
    draw(count,low){
      mesh.visible=count>0
      if(!count)return
      geometry.boundingSphere.center.fromArray(batch.records)
      geometry.instanceCount=count
      geometry.setDrawRange(0,6*(low?16:32))
      buffer.needsUpdate=true
    },
    dispose(){
      scene.remove(mesh)
      mesh.material.dispose()
      geometry.dispose()
    }
  }
}
