import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {Fn,Loop,mix,cameraPosition,positionWorld,float,vec3,vec4,uniform,texture3D,screenCoordinate,vec2,viewportDepthTexture,cameraNear,cameraFar,cameraViewMatrix,perspectiveDepthToViewZ} from 'three/tsl'
import {hash,clamp} from './terrain-data'

// Seamless periodic density volume. Green stores how much light reaches each voxel.
function cloudField(){
 const n=128,h=32,a=new Uint8Array(n*n*h*4)
 const lattice=new Float32Array(n*n*h)
 for(let i=0;i<lattice.length;i++)lattice[i]=hash(i,27,943)
 function noise(x:number,y:number,z:number,r:number){
  const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z),mask=r-1
  const u=x-ix,v=y-iy,w=z-iz
  let f=0
  for(let k=0;k<2;k++)for(let j=0;j<2;j++)for(let i=0;i<2;i++)
   f+=lattice[((ix+i)&mask)+128*((iz+k)&mask)+16384*((iy+j)&31)]*(i?u:1-u)*(j?v:1-v)*(k?w:1-w)
  return f
 }
 for(let z=0;z<n;z++)for(let x=0;x<n;x++){
  let shadow=0
  for(let y=h-1;y>=0;y--){
   let f=0
   for(let r=4;r<=64;r*=2)f+=noise(x*r/n,1+y*r/320,z*r/n,r)*Math.pow(4/r,.77)
   const i=4*(x+n*(y+h*z)),t=y/31
   const d=clamp((f-1.11-Math.abs(t-.44)**2*2.3)*3,0,1)*clamp(Math.min(t,1-t)*10,0,1)
   a[i]=d*255;a[i+1]=255*Math.exp(-shadow*.25);a[i+3]=255;shadow+=d
  }
 }
 const m=new T.Data3DTexture(a,n,h,n)
 m.format=T.RGBAFormat;m.minFilter=m.magFilter=T.LinearFilter;m.wrapS=m.wrapR=T.RepeatWrapping;m.needsUpdate=true
 return m
}
export function weather(scene:T.Scene,modern:boolean){
 const cover=uniform(1),map=cloudField(),clock=uniform(0),drift=uniform(0),samples=uniform(16),light=uniform(new T.Color()),shade=uniform(new T.Color())
 const opt={side:T.BackSide,transparent:true,depthWrite:false,fog:false}
 const mat=modern?new MeshBasicNodeMaterial({...opt,depthTest:false}):new T.ShaderMaterial({...opt,
 uniforms:{field:{value:map},clock,drift,samples,light,shade,cover},
 vertexShader:`varying vec3 ray;void main(){vec4 w=modelMatrix*vec4(position,1.);ray=w.xyz-cameraPosition;gl_Position=projectionMatrix*viewMatrix*w;}`,
 fragmentShader:`uniform highp sampler3D field;uniform float clock,drift,samples,cover;uniform vec3 light,shade;varying vec3 ray;uniform mat4 projectionMatrix;
 void main(){
 vec3 dir=normalize(ray);float a=(165.-cameraPosition.y)/(dir.y+.00001),b=(354.-cameraPosition.y)/(dir.y+.00001);
 float start=max(0.,min(a,b)),end=min(5400.,max(a,b));if(end<=start)discard;
 float stepSize=(end-start)/samples,alpha=0.,lit=0.;
 float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 for(int i=0;i<36;i++){
  if(float(i)>=samples||alpha>.995)break;
  float t=start+(float(i)+jitter)*stepSize;vec3 p=cameraPosition+dir*t;
  vec2 v=texture(field,vec3((p.x+clock)/2550.,(p.y-165.)/189.,(p.z+drift)/2550.)).rg;
  float q=(1.-exp(-v.x*stepSize*.028))*(1.-alpha)*(1.-smoothstep(3000.,5400.,t));
  alpha+=q;lit+=q*v.y;
 }
 vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*dir*max(start,4.),1.);
 gl_FragDepth=.5+.5*clip.z/clip.w;gl_FragColor=vec4(mix(shade,light,lit/max(alpha,.001)),alpha*cover);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`})
 if(mat instanceof MeshBasicNodeMaterial)mat.fragmentNode=Fn(()=>{
  const dir=positionWorld.sub(cameraPosition).normalize(),dy=dir.y.add(.00001)
  const a=float(165).sub(cameraPosition.y).div(dy),b=float(354).sub(cameraPosition.y).div(dy)
  const start=a.min(b).max(0),depth=perspectiveDepthToViewZ(viewportDepthTexture(),cameraNear,cameraFar)
  const end=a.max(b).min(5400).min(depth.div(cameraViewMatrix.mul(vec4(dir,0)).z.min(-.00001)))
  const step=end.sub(start).max(0).div(samples)
  const alpha=float(0).toVar(),lit=float(0).toVar()
  const jitter=screenCoordinate.xy.dot(vec2(.06711056,.00583715)).fract().mul(52.9829189).fract()
  Loop({start:0,end:samples.toInt(),type:'int',condition:'<'},({i})=>{
   const t=start.add(i.toFloat().add(jitter).mul(step)),p=cameraPosition.add(dir.mul(t))
   const v=texture3D(map,vec3(p.x.add(clock).div(2550),p.y.sub(165).div(189),p.z.add(drift).div(2550))).level(float(0))
   const q=v.x.mul(step).mul(-.028).exp().oneMinus().mul(alpha.oneMinus()).mul(t.smoothstep(3000,5400).oneMinus()).toVar()
   lit.addAssign(q.mul(v.y));alpha.addAssign(q)
  })
  return vec4(mix(shade,light,lit.div(alpha.max(.001))),alpha.mul(cover))
 })()
 const cloud=new T.Mesh(new T.BoxGeometry(2,2,2),mat)
 cloud.name='Cloudbank • 165–354 m';cloud.renderOrder=3;cloud.frustumCulled=false;scene.add(cloud)
 return (camera:T.Camera,dt:number,hour:number,steps:number)=>{
  const air=scene.userData.atmosphere
  cover.value=(.33+.67*Math.min(1,(air?.cover??.42)*1.9))*(1-T.MathUtils.smoothstep(camera.position.y,472,600));cloud.visible=cover.value>0;cloud.position.copy(camera.position);clock.value=air?.x??clock.value+dt*3.3;drift.value=air?.z??0;samples.value=steps
  const sun=Math.sin((hour-6)*Math.PI/12),day=clamp((sun+.18)*2.4,.07,1)
  light.value.set(0xffbd89).lerp(new T.Color(air?.tint??0xfffaf0),clamp(sun*2,0,1)).multiplyScalar(day*1.1)
  shade.value.set(0x677995).multiplyScalar(day)
 }
}
