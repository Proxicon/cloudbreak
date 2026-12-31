import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {Fn,Loop,mix,cameraPosition,positionWorld,float,vec3,vec4,uniform,texture,texture3D,screenCoordinate,vec2,viewportDepthTexture,cameraNear,cameraFar,cameraViewMatrix,perspectiveDepthToViewZ} from 'three/tsl'
import {chartSize,chartSpan,weatherChart} from './regions.js'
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
 for(let i=0;i<36;i++){
  const u=hash(i,71,413)*n,v=hash(i,13,826)*n
  const span=5+hash(i,44,673)*10,base=1.5+6*hash(i,95,346)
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
 // The empty bottom slice has no condensate. Use its blue channel for
 // wind-sheared, periodic ice filaments independent of the cumulus lobes.
 for(let z=0;z<n;z++)for(let x=0;x<n;x++){
  const u=x/n,v=z/n
  const bend=.19*(noise(u*4,7,v*4,4)-.5)+.055*(noise(u*8,5,v*8,8)-.5)
  const band=noise(u*8,13,(v+bend)*8,8)
  const plume=noise(u*16,17,(v+bend)*32,16)
  const feather=noise(u*32,25,(v+bend)*64,32)
  a[4*(x+n*h*z)+2]=255*clamp((.43*band+.34*plume+.23*feather-.25)*1.85,0,1)
 }
 const m=new T.Data3DTexture(a,n,h,n)
 m.format=T.RGBAFormat;m.minFilter=m.magFilter=T.LinearFilter;m.wrapS=m.wrapR=T.RepeatWrapping;m.needsUpdate=true
 return m
}
export function weather(scene:T.Scene,modern:boolean){
 const cover=uniform(1),map=cloudField(),wind=uniform(new T.Vector2()),samples=uniform(16),light=uniform(new T.Color()),shade=uniform(new T.Color())
 const pulse=uniform(new T.Vector4(0,0,0,0))
 scene.userData.cloudPulse=pulse.value
 // Ember flag, dust ceiling (m), extinction per metre and daylight.
 const veil=uniform(new T.Vector4(0,260,.00082,1))
 scene.userData.precipitationVeil=veil.value
 const deck=uniform(new T.Vector4()),region=uniform(new T.Vector4()),update=weatherChart()
 const chart=new T.DataTexture(null,chartSize,chartSize)
 chart.minFilter=chart.magFilter=T.LinearFilter
 let version=0
 scene.userData.cloudField=map.image.data
 scene.userData.orbitVolume=map
 scene.userData.orbitChart=chart
 const opt={side:T.BackSide,transparent:true,depthWrite:false,fog:false}
 const mat=modern?new MeshBasicNodeMaterial({...opt,depthTest:false}):new T.ShaderMaterial({...opt,
 uniforms:{field:{value:map},pulse,wind,deck,region,veil,samples,light,shade,cover,chart:{value:chart}},
 vertexShader:`varying vec3 ray;void main(){vec4 w=modelMatrix*vec4(position,1.);ray=w.xyz-cameraPosition;gl_Position=projectionMatrix*viewMatrix*w;gl_Position.z=0.;}`,
 fragmentShader:`uniform highp sampler3D field;
 uniform sampler2D chart;
 uniform float samples,cover;
 uniform vec3 light,shade;
 uniform vec4 deck,region,pulse,veil;
 uniform vec2 wind;
 varying vec3 ray;
 uniform mat4 projectionMatrix;
 vec4 skyAt(vec2 p){return textureLod(chart,clamp((p-region.xy)*region.z+.5,.008,.992),0.);}
 void main(){
 vec3 dir=normalize(ray);float dy=dir.y+.00001;
 float a=(deck.x-.12*deck.y-cameraPosition.y)/dy,b=(deck.x+1.88*deck.y-cameraPosition.y)/dy;
 float reach=min(7850.,max(6700.,cameraPosition.y*3.)),start=max(0.,min(a,b)),end=min(reach,max(a,b));
 float quality=smoothstep(6.,22.,samples);
 float count=clamp((end-start)/mix(30.,13.,quality),18.,mix(58.,114.,quality));
 float stepSize=(end-start)/count,alpha=0.,lit=0.,shadow=0.,glow=0.;
 float jitter=.468+.064*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 float soft=smoothstep(24.,88.,stepSize);
 if(end>start)for(int i=0;i<114;i++){
  if(float(i)>=count||alpha>.995)break;
  float weight=min(1.,count-float(i));
  float t=start+(float(i)+jitter*weight)*stepSize;vec3 p=cameraPosition+dir*t;
  vec4 sky=skyAt(p.xz);
  float h=((p.y-deck.x)/deck.y-.24*(1.-sky.r)+.12*sky.b)/(.34+.66*sky.g+.88*sky.b);
  if(h<=0.||h>=1.||sky.r<.07)continue;
  vec2 uv=(p.xz+wind)/deck.zw+(sky.rg-.5)*vec2(.095,.135)+vec2(.082,-.037)*h*sky.b;
  vec4 v=textureLod(field,vec3(uv.x,h,uv.y),0.);
  float core=mix(v.x,v.a,.16+.84*soft);
  vec2 billow=uv*2.73+wind*.000024;
  float detail=mix(textureLod(field,vec3(billow.x,.19+h*.64,billow.y),0.).b,.5,.28+.7*soft);
  float profile=smoothstep(0.,.18,h)*(1.-smoothstep(.49,1.,h));
  float sheet=(.72*(1.-sky.g)*smoothstep(.25,.85,sky.r)+.26*smoothstep(.68,.97,sky.r))*(.18+.78*v.b)*profile;
  float tuft=smoothstep(.26,.76,v.b*.64+.36*detail);
  float billows=smoothstep(.32,.81,.56*v.b+.28*detail+.37*core);
  float bank=smoothstep(.33,.88,sky.r+.21*(v.b-.5)),lift=smoothstep(.04,.47,h);
  float tower=profile*(lift*.44+.62*tuft*tuft+.35*core)*(.08+.98*billows);
  float shelf=smoothstep(.51,.69,h)*(1.-smoothstep(.76,.94,h))*(.12+.39*tuft);
  float turret=sky.b*(tower+shelf)*(.24+.76*sky.b);
  float mass=sheet*(.16+.56*billows)*bank+turret+max(0.,core*(.52+1.22*detail)-.38*(1.-sky.r)-.15*(1.-detail))*bank;
  float q=(1.-exp(-mass*weight*stepSize*.015))*(1.-alpha)*(1.-smoothstep(.63*reach,reach,t));
  float rimLight=lift*(1.-billows)*sky.b*.35;
  alpha+=q;lit+=q*(mix(v.y*(.62+.64*detail),.12+.72*h+.19*tuft,clamp(sheet+sky.b,0.,1.))+rimLight)*(1.-sky.b*(1.-h)*.88);
  shadow+=q*sky.b*(1.-.62*lift);
  if(pulse.w>0.){
   vec3 delta=(p-pulse.xyz)/310.;
   glow+=q/(1.+dot(delta,delta));
  }
 }
 // A ray pointing away from the deck has no cloud entry. Let the first
 // visible veil or shower set its depth so the flash stays behind walls.
 if(end<=start)start=reach;
 vec3 colour=mix(shade,light,clamp(lit/max(alpha,.001),0.,1.))*(1.-.6*shadow);
 colour+=vec3(.49,.67,1.)*glow*pulse.w;
 float veilT=(deck.x+deck.y*2.12-cameraPosition.y)/dy;
 if(veilT>0.&&veilT<reach){
  vec2 p=cameraPosition.xz+dir.xz*veilT,uv=(p+wind*1.53)/deck.zw;
  float wisp=textureLod(field,vec3(uv.x+uv.y*.43,.015625,uv.y-uv.x*.6),0.).b;
  float v=region.w*smoothstep(.34,.84,wisp)*(.06+.53*skyAt(p).r)*(1.-smoothstep(.58*reach,reach,veilT))*smoothstep(0.,90.,veilT);
  float front=dy<0.?1.:1.-alpha;
  alpha+=v*(1.-alpha);colour=mix(colour,light,v*front/max(alpha,.001));
  start=min(start,veilT);
 }
 // Wind carries dust across the ground. Let the moving chart lift the
 // haze over the storm core and feather its edges well below the deck.
 bool dust=veil.x>0.;
 float roof=dust?(veil.y-cameraPosition.y)/dy:a;
 float floorT=(-30.-cameraPosition.y)/dy,low=max(0.,min(roof,floorT)),high=min(reach,max(roof,floorT));
 if(high>low){
  float stride=(high-low)/8.,depth=0.,first=high;
  for(int i=0;i<8;i++){
   float t=low+(float(i)+.5)*stride;
   vec3 p=cameraPosition+dir*t;
   vec4 sky=skyAt(dust?p.xz:p.xz+vec2(.107,-.03)*p.y);
   float rate=sky.a;
   if(dust){
    rate*=1.-smoothstep(.19,.62+.26*sky.b+.12*sky.g,p.y/veil.y);
    // WebGL has one depth for the whole layer. Ease in the leading
    // occupied interval so grazing a front cannot jump a full stride.
    first=min(first,mix(high,t-.5*stride,smoothstep(0.,.06,rate)));
   }
   depth+=rate*stride*smoothstep(45.,360.,t)*(1.-smoothstep(.7*reach,reach,t));
  }
  float v=(1.-exp(-depth*veil.z))*(dy<0.?1.-alpha:1.);
  vec3 tint=dust?vec3(.74,.37,.14)*veil.w:shade;
  alpha+=v*(1.-alpha);colour=mix(colour,tint,v/max(.001,alpha));
  if(v>.001)start=min(start,dust?max(low+90.,first):low+90.);
 }
 if(alpha<.001)discard;
 vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*dir*max(start,4.),1.);
 gl_FragDepth=.5+.5*clip.z/clip.w;gl_FragColor=vec4(colour,alpha*cover);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`})
 if(mat instanceof MeshBasicNodeMaterial)mat.fragmentNode=Fn(()=>{
  const dir=positionWorld.sub(cameraPosition).normalize(),dy=dir.y.add(.00001)
  const a=deck.x.sub(deck.y.mul(.12)).sub(cameraPosition.y).div(dy),b=deck.x.add(deck.y.mul(1.88)).sub(cameraPosition.y).div(dy)
  const start=a.min(b).max(0),depth=perspectiveDepthToViewZ(viewportDepthTexture(),cameraNear,cameraFar)
  const reach=cameraPosition.y.mul(3).max(6700).min(7850)
  const limit=reach.min(depth.div(cameraViewMatrix.mul(vec4(dir,0)).z.min(-.00001)))
  const end=a.max(b).min(limit),quality=samples.smoothstep(6,22)
  const span=end.sub(start).max(0),count=span.div(mix(30,13,quality)).max(18).min(mix(58,114,quality))
  const step=span.div(count)
  const alpha=float(0).toVar(),lit=float(0).toVar(),shadow=float(0).toVar(),glow=float(0).toVar()
  const jitter=screenCoordinate.xy.dot(vec2(.06711056,.00583715)).fract().mul(52.9829189).fract().mul(.064).add(.468)
  const atlas=texture(chart)
  Loop({start:0,end:count.ceil().toInt(),type:'int',condition:'<'},({i})=>{
   const weight=count.sub(i.toFloat()).min(1)
   const t=start.add(i.toFloat().add(jitter.mul(weight)).mul(step)),p=cameraPosition.add(dir.mul(t))
   const s=atlas.sample(p.xz.sub(region.xy).mul(region.z).add(.5).clamp(.008,.992)).level(float(0))
   const h=p.y.sub(deck.x).div(deck.y).sub(s.r.oneMinus().mul(.24)).add(s.b.mul(.12)).div(s.g.mul(.66).add(.34).add(s.b.mul(.88)))
   const uv=p.xz.add(wind).div(deck.zw).add(s.rg.sub(.5).mul(vec2(.095,.135))).add(vec2(.082,-.037).mul(h).mul(s.b))
   const v=texture3D(map,vec3(uv.x,h,uv.y)).level(float(0))
   const core=mix(v.x,v.a,step.smoothstep(24,88).mul(.84).add(.16))
   const profile=h.smoothstep(0,.18).mul(h.smoothstep(.49,1).oneMinus())
   const sheet=s.g.oneMinus().mul(.72).mul(s.r.smoothstep(.25,.85)).add(s.r.smoothstep(.68,.97).mul(.26)).mul(v.b.mul(.78).add(.18)).mul(profile)
   const tuft=v.b.smoothstep(.26,.76)
   const billows=v.b.mul(.84).add(core.mul(.37)).smoothstep(.32,.81)
   const bank=s.r.add(v.b.sub(.5).mul(.21)).smoothstep(.33,.88)
   const tower=profile.mul(h.smoothstep(.04,.47).mul(.44).add(tuft.mul(tuft).mul(.62)).add(core.mul(.35))).mul(billows.mul(.98).add(.08))
   const shelf=h.smoothstep(.51,.69).mul(h.smoothstep(.76,.94).oneMinus()).mul(tuft.mul(.39).add(.12))
   const turret=s.b.mul(tower.add(shelf)).mul(s.b.mul(.76).add(.24))
   const mass=core.mul(v.b.mul(1.22).add(.52)).sub(s.r.oneMinus().mul(.38)).sub(v.b.oneMinus().mul(.15)).max(0).add(sheet.mul(billows.mul(.56).add(.16))).mul(bank).add(turret)
   const q=mass.mul(step).mul(weight).mul(-.015).exp().oneMinus().mul(alpha.oneMinus()).mul(t.div(reach).smoothstep(.63,1).oneMinus()).toVar()
   lit.addAssign(q.mul(mix(v.y,h.mul(.72).add(.12).add(tuft.mul(.19)),sheet.add(s.b).min(1))).mul(s.b.mul(h.oneMinus()).mul(.94).oneMinus()))
   shadow.addAssign(q.mul(s.b));alpha.addAssign(q)
   const delta=p.sub(pulse.xyz).div(310)
   glow.addAssign(q.div(delta.dot(delta).add(1)))
  })
  const colour=mix(shade,light,lit.div(alpha.max(.001)).clamp(0,1)).mul(shadow.mul(.6).oneMinus()).toVar()
  colour.addAssign(vec3(.49,.67,1).mul(glow).mul(pulse.w))
  const high=deck.x.add(deck.y.mul(2.12)).sub(cameraPosition.y).div(dy)
  const point=cameraPosition.xz.add(dir.xz.mul(high))
  const uv=point.add(wind.mul(1.53)).div(deck.zw)
  const cirrus=texture3D(map,vec3(uv.x.add(uv.y.mul(.43)),.015625,uv.y.sub(uv.x.mul(.6)))).level(float(0)).b
  const humid=atlas.sample(point.sub(region.xy).mul(region.z).add(.5).clamp(.008,.992)).level(float(0)).r
  const wisps=cirrus.smoothstep(.34,.84).mul(region.w).mul(humid.mul(.53).add(.06)).mul(high.smoothstep(0,90)).mul(high.div(limit.max(.1)).smoothstep(.58,1).oneMinus())
  const front=dy.lessThan(0).select(float(1),alpha.oneMinus()).toVar()
  alpha.addAssign(wisps.mul(alpha.oneMinus()))
  colour.assign(mix(colour,light,wisps.mul(front).div(alpha.max(.001))))
  const dust=veil.x.greaterThan(0),roof=dust.select(veil.y.sub(cameraPosition.y).div(dy),a)
  const ground=cameraPosition.y.add(30).negate().div(dy),low=ground.min(roof).max(0)
  const stride=ground.max(roof).min(limit).sub(low).max(0).div(8),shaft=float(0).toVar()
  Loop(8,({i})=>{
   const t=low.add(i.toFloat().add(.5).mul(stride))
   const p=cameraPosition.add(dir.mul(t))
   const pos=dust.select(p.xz,p.xz.add(vec2(.107,-.03).mul(p.y)))
   const sky=atlas.sample(pos.sub(region.xy).mul(region.z).add(.5).clamp(.008,.992)).level(float(0)).toVar()
   const loft=p.y.div(veil.y).smoothstep(.19,sky.b.mul(.26).add(.62).add(sky.g.mul(.12))).oneMinus()
   const rate=dust.select(sky.a.mul(loft),sky.a)
   shaft.addAssign(rate.mul(stride).mul(t.smoothstep(45,360)).mul(t.div(reach).smoothstep(.7,1).oneMinus()))
  })
  const rain=shaft.mul(veil.z.negate()).exp().oneMinus().mul(dy.lessThan(0).select(alpha.oneMinus(),float(1))).toVar()
  alpha.addAssign(rain.mul(alpha.oneMinus()))
  const tint=dust.select(vec3(.74,.37,.14).mul(veil.w),shade.rgb)
  return vec4(mix(colour,tint,rain.div(alpha.max(.001))),alpha.mul(cover))
 })()
 mat.userData.surface=24
 const cloud=new T.Mesh(new T.BoxGeometry(2,2,2),mat)
 cloud.name='Regional cloud layers';cloud.renderOrder=4;cloud.frustumCulled=false;scene.add(cloud)
 return (camera:T.Camera,_dt:number,hour:number,quality='medium',submerged=false)=>{
  const air=scene.userData.atmosphere
  if(!air)return
  const strike=air.strike
  if(strike)pulse.value.set(strike.cloudX,air.sourceY,strike.cloudZ,(scene.userData.nativeOcean?1:.52)*(1.35*strike.returnStroke+.68*strike.afterglow))
  else pulse.value.w=0
  const data=update(air,camera.position.x,camera.position.z)
  if(version!==data.version){
   chart.image.data=data.data;chart.needsUpdate=true;version=data.version
   scene.userData.weatherChart=data
   const [base,depth,x,z,,,cirrusGain]=air.layout
   scene.userData.cloudDeck=deck.value.set(base,depth,x,z).toArray()
   scene.userData.cloudRegion=region.value.set(data.x,data.z,1/chartSpan,cirrusGain).toArray()
  }
  const steps=quality==='low'?6:quality==='high'?22:13
  scene.userData.cloudSamples=steps
  cover.value=1-T.MathUtils.smoothstep(camera.position.y,3250,5750)
  // Match the underwater discard in cloudDeck on the Three.js paths.
  // Keep the chart current so the sky is ready on the first frame in air.
  cloud.visible=air.planet!==7&&!submerged&&cover.value>0;cloud.position.copy(camera.position);cloud.scale.setScalar(20)
  wind.value.set(air.x,air.z);samples.value=steps
  const sun=Math.sin((hour-6)*Math.PI/12),day=clamp((sun+.18)*2.4,.07,1)
  const ember=air.planet===1
  veil.value.set(+ember,260,ember ? .0004*T.MathUtils.smoothstep(air.wind??1,0,.65) : .00082,day)
  light.value.set(0xffbd89).lerp(new T.Color(air?.tint??0xfffaf0),clamp(sun*2,0,1)).multiplyScalar(day*1.1)
  shade.value.set(0x635377).lerp(new T.Color(0x788caa),clamp(sun*2,0,1)).multiplyScalar(day).addScalar(air?.flash??0)
 }
}
