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
 // Grow clusters of overlapping lobes. A gently sloping base and towers
 // at different heights let a pilot recognise the same bank from either side.
 const domes=new Float32Array(n*n*h)
 function dome(u:number,v:number,d:number,w:number,bottom:number,top:number){
  const centre=(top+bottom)/2,ry=(top-bottom)/2
  for(let z=Math.floor(v-w);z<=v+w;z++)for(let x=Math.floor(u-d);x<=u+d;x++){
   const r=1-((x-u)/d)**2-((z-v)/w)**2
   if(r<=0)continue
   for(let y=Math.max(1,Math.floor(bottom));y<Math.min(h-1,top);y++){
    const j=(x&127)+n*(y+h*(z&127))
    domes[j]=Math.max(domes[j],r-((y-centre)/ry)**2)
   }
  }
 }
 for(let i=0;i<64;i++){
  const u=hash(i,71,413)*n,v=hash(i,13,826)*n
  const span=4+hash(i,44,673)*7,base=1.5+6*hash(i,95,346)
  for(let j=0;j<9;j++){
   const r=span*(.21+.55*hash(i,j,873)),lift=6+17*hash(i,j,39)
   dome(u+span*(hash(i,j,782)-.5)*2,v+span*(hash(i,j,349)-.5)*1.38,r,r*.86,base,base+lift)
  }
 }
 for(let z=0;z<n;z++)for(let x=0;x<n;x++){
  let shadow=0
  for(let y=h-1;y>=0;y--){
   let f=0
   for(let r=4;r<=64;r*=2)f+=noise(x*r/n,1+y*r/320,z*r/n,r)*Math.pow(4/r,.77)
   const i=4*(x+n*(y+h*z)),t=y/31
   const shape=domes[i>>2],fray=noise(x*.5,y*.35,z*.5,64)-.5
   const d=clamp(shape*1.8+.48*(f-1.24)+.41*fray-.16,0,1)*clamp(Math.min(t,1-t)*10,0,1)
   a[i]=d*255
   a[i+1]=255*clamp(Math.exp(-shadow*.182)*.87+.13*(1-shape),0,1)
   a[i+2]=255*clamp(.5+fray*.85+.3*(f-1.14),0,1)
   a[i+3]=255
   shadow+=d
  }
 }
 // Separable five-tap filter, wrapping horizontally only. Alpha stores
 // the footprint of a long grazing step. Keep the fine core for overhead rays.
 const tmp=new Float32Array(n*h*n)
 for(let z=0;z<n;z++)for(let y=0;y<h;y++)for(let x=0;x<n;x++){
  const k=n*(y+h*z)
  const at=(u:number)=>a[4*(k+(u&127))]
  tmp[k+x]=(at(x-2)+4*at(x-1)+6*at(x)+4*at(x+1)+at(x+2))/16
 }
 for(let z=0;z<n;z++)for(let y=0;y<h;y++)for(let x=0;x<n;x++){
  const at=(v:number)=>tmp[x+n*(y+h*(v&127))]
  a[4*(x+n*(y+h*z))+3]=(at(z-2)+4*at(z-1)+6*at(z)+4*at(z+1)+at(z+2))/16
 }
 const m=new T.Data3DTexture(a,n,h,n)
 m.format=T.RGBAFormat;m.minFilter=m.magFilter=T.LinearFilter;m.wrapS=m.wrapR=T.RepeatWrapping;m.needsUpdate=true
 return m
}
export function weather(scene:T.Scene,modern:boolean){
 const cover=uniform(1),map=cloudField(),clock=uniform(0),drift=uniform(0),samples=uniform(16),light=uniform(new T.Color()),shade=uniform(new T.Color())
 const cell=uniform(new T.Vector4(0,0,1,0)),longitude=uniform(1)
 scene.userData.cloudField=map.image.data
 const opt={side:T.BackSide,transparent:true,depthWrite:false,fog:false}
 const mat=modern?new MeshBasicNodeMaterial({...opt,depthTest:false}):new T.ShaderMaterial({...opt,
 uniforms:{field:{value:map},clock,drift,samples,light,shade,cover,cell,longitude},
 vertexShader:`varying vec3 ray;void main(){vec4 w=modelMatrix*vec4(position,1.);ray=w.xyz-cameraPosition;gl_Position=projectionMatrix*viewMatrix*w;gl_Position.z=0.;}`,
 fragmentShader:`uniform highp sampler3D field;uniform float clock,drift,samples,cover;uniform vec3 light,shade;uniform vec4 cell;uniform float longitude;varying vec3 ray;uniform mat4 projectionMatrix;
 void main(){
 vec3 dir=normalize(ray);float a=(165.-cameraPosition.y)/(dir.y+.00001),b=(354.-cameraPosition.y)/(dir.y+.00001);
 float reach=max(5400.,cameraPosition.y*3.),start=max(0.,min(a,b)),end=min(reach,max(a,b));if(end<=start)discard;
 float d=length((cameraPosition.xz+dir.xz*(start+end)*.5-cell.xy)*vec2(longitude,1.));
 float storm=cell.w*(1.-smoothstep(.55*cell.z,cell.z,d));
 float count=clamp((end-start)/14.,18.,min(92.,60.+samples));
 float stepSize=(end-start)/count,alpha=0.,lit=0.;
 float jitter=.468+.064*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 for(int i=0;i<92;i++){
  if(float(i)>=count||alpha>.995)break;
  float weight=min(1.,count-float(i));
  float t=start+(float(i)+jitter*weight)*stepSize;vec3 p=cameraPosition+dir*t;
  float h=(p.y-165.)/189.;
  vec4 v=texture(field,vec3((p.x+clock+sin(clock*.02)*h*20.)/2550.,h,(p.z+drift)/2550.));
  v.x=mix(v.x,v.a,.16+.84*smoothstep(20.,78.,stepSize));
  float q=(1.-exp(-(v.x+storm*h*(1.-h)*(.28+1.43*v.b))*weight*stepSize*.028))*(1.-alpha)*(1.-smoothstep(.57*reach,reach,t));
  alpha+=q;lit+=q*v.y*(1.-storm*(1.-h)*.81);
 }
 vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*dir*max(start,4.),1.);
 gl_FragDepth=.5+.5*clip.z/clip.w;gl_FragColor=vec4(mix(shade,light,lit/max(alpha,.001)),alpha*min(1.,cover*(1.+storm)));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`})
 if(mat instanceof MeshBasicNodeMaterial)mat.fragmentNode=Fn(()=>{
  const dir=positionWorld.sub(cameraPosition).normalize(),dy=dir.y.add(.00001)
  const a=float(165).sub(cameraPosition.y).div(dy),b=float(354).sub(cameraPosition.y).div(dy)
  const start=a.min(b).max(0),depth=perspectiveDepthToViewZ(viewportDepthTexture(),cameraNear,cameraFar)
  const reach=cameraPosition.y.mul(3).max(5400)
  const end=a.max(b).min(reach).min(depth.div(cameraViewMatrix.mul(vec4(dir,0)).z.min(-.00001)))
  const d=cameraPosition.xz.add(dir.xz.mul(start.add(end).mul(.5))).sub(cell.xy).mul(vec2(longitude,1)).length()
  const storm=d.div(cell.z).smoothstep(.55,1).oneMinus().mul(cell.w)
  const span=end.sub(start).max(0),count=span.div(14).max(18).min(samples.add(60).min(92))
  const step=span.div(count)
  const alpha=float(0).toVar(),lit=float(0).toVar()
  const jitter=screenCoordinate.xy.dot(vec2(.06711056,.00583715)).fract().mul(52.9829189).fract().mul(.064).add(.468)
  Loop({start:0,end:count.ceil().toInt(),type:'int',condition:'<'},({i})=>{
   const weight=count.sub(i.toFloat()).min(1)
   const t=start.add(i.toFloat().add(jitter.mul(weight)).mul(step)),p=cameraPosition.add(dir.mul(t))
   const h=p.y.sub(165).div(189)
   const v=texture3D(map,vec3(p.x.add(clock.add(clock.mul(.02).sin().mul(h).mul(20))).div(2550),h,p.z.add(drift).div(2550))).level(float(0))
   const q=mix(v.x,v.a,step.smoothstep(20,78).mul(.84).add(.16)).add(storm.mul(h).mul(h.oneMinus()).mul(v.b.mul(1.43).add(.28))).mul(step).mul(weight).mul(-.028).exp().oneMinus().mul(alpha.oneMinus()).mul(t.div(reach).smoothstep(.57,1).oneMinus()).toVar()
   lit.addAssign(q.mul(v.y).mul(storm.mul(h.oneMinus()).mul(.81).oneMinus()));alpha.addAssign(q)
  })
  return vec4(mix(shade,light,lit.div(alpha.max(.001))),alpha.mul(cover.mul(storm.add(1)).min(1)))
 })()
 mat.userData.surface=24
 const cloud=new T.Mesh(new T.BoxGeometry(2,2,2),mat)
 cloud.name='Cloudbank • 165–354 m';cloud.renderOrder=3;cloud.frustumCulled=false;scene.add(cloud)
 return (camera:T.Camera,dt:number,hour:number,steps:number)=>{
  const air=scene.userData.atmosphere
  const first=air?.near?.[0]
  cell.value.set(first?.x??0,first?.z??0,first?.r??1,first?.strength??0)
  longitude.value=first?.scale??1
  scene.userData.cloudSamples=steps
  cover.value=(.33+.67*Math.min(1,(air?.cover??.42)*1.9))*(1-T.MathUtils.smoothstep(camera.position.y,3250,5750));cloud.visible=cover.value>0;cloud.position.copy(camera.position);cloud.scale.setScalar(20);clock.value=air?.x??clock.value+dt*3.3;drift.value=air?.z??0;samples.value=steps
  const sun=Math.sin((hour-6)*Math.PI/12),day=clamp((sun+.18)*2.4,.07,1)
  light.value.set(0xffbd89).lerp(new T.Color(air?.tint??0xfffaf0),clamp(sun*2,0,1)).multiplyScalar(day*1.1)
  shade.value.set(0x677995).multiplyScalar(day*(1-.52*(air?.cloud??0))).addScalar(air?.flash??0)
 }
}
