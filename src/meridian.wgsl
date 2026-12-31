// Cloudbreak's metre-scale, Y-up world. The engine supplies the reversed Z camera.
struct Headlight { centre:vec4f, axis:vec4f, offset:vec4f }
struct RoadLamp { front:vec4f, axis:vec4f, lateral:vec4f, rear:vec4f, spacing:vec4f }
struct Floodlight { lens:vec4f, axis:vec4f }
struct Frame {
  vp: mat4x4f, light: mat4x4f, eye: vec4f, sun: vec4f, haze: vec4f, flags: vec4f,
  lamps: array<vec4f,16>, globe:vec4f, wash:vec4f, drift:vec4f, lens:vec4f, calving:vec4f,
  beam:vec4f, axis:vec4f, atmosphere:vec4f, cloudTint:vec4f,
  cells:array<vec4f,4>, scales:vec4f, weather:vec4f,
  helmet:vec4f, suit:vec4f, paint:vec4f, deck:vec4f, chart:vec4f,
  strikeFoot:vec4f, strikeChannel:vec4f, cloudPulse:vec4f, precipitationVeil:vec4f,
  beamOffset:vec4f, crewBeams:array<Headlight,2>,
  limbs:array<vec4f,6>, plumes:array<vec4f,4>, exhaust:vec4f,
  road:array<RoadLamp,3>,
  floodlights:array<Floodlight,12>, orbitalUp:vec4f,
  skyLight:vec4f, groundLight:vec4f, horizonLight:vec4f, keyLight:vec4f,
}
@group(0) @binding(0) var<uniform> f: Frame;
@group(0) @binding(7) var background: texture_2d<f32>;
@group(0) @binding(10) var weatherMap:texture_2d<f32>;
@group(0) @binding(9) var clouds3d:texture_3d<f32>;
struct GrassTarget { pos:vec3f, normal:vec3f, colour:vec3f }
@group(0) @binding(11) var<storage,read> grassTargets:array<GrassTarget>;
@group(0) @binding(8) var sceneDepth: texture_depth_2d;
@group(0) @binding(1) var shadow: texture_depth_2d;
@group(0) @binding(2) var compare: sampler_comparison;
@group(1) @binding(0) var albedo:texture_2d<f32>;
@group(1) @binding(1) var linearSampler:sampler;
@group(0) @binding(3) var tiles:texture_2d_array<f32>;
@group(0) @binding(4) var grainMap:texture_2d<f32>;
@group(0) @binding(6) var minerals:texture_2d<f32>;
@group(0) @binding(5) var swellSampler:sampler;
struct Vertex {
  @builtin(vertex_index) index:u32,
  @location(9) uv:vec3f,
  @location(0) pos: vec3f, @location(1) normal: vec3f, @location(2) colour: vec3f,
  @location(3) x: vec4f, @location(4) y: vec4f, @location(5) z: vec4f,
  @location(6) origin: vec4f, @location(7) tint: vec4f, @location(8) material: vec4f,
}
struct Surface {
  @location(4) uv:vec3f,
  @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) n: vec3f,
  @location(2) tint: vec4f, @location(3) @interpolate(flat) mat: vec4f,
}
fn thinGrass(source:Vertex)->Vertex{
  var v=source;
  if(v.material.x==26. && v.y.w>0.){
    let next=grassTargets[u32(v.z.w)+v.index];
    v.pos=mix(v.pos,next.pos,v.y.w);
    v.normal=mix(v.normal,next.normal,v.y.w);
    v.colour=mix(v.colour,next.colour,v.y.w);
  }
  return v;
}
fn world(v:Vertex)->vec3f{
  var p=v.origin.xyz+v.pos.x*v.x.xyz+v.pos.y*v.y.xyz+v.pos.z*v.z.xyz;
  if(v.material.x==16.){
    let root=vec3f(v.uv.x,abs(v.uv.z),v.uv.y);
    let d=distance(f.eye.xz,root.xz);
    let start=select(338.,495.,v.uv.z>0.);
    let end=1450.+min(f.flags.y,3.)*205.;
    let fade=smoothstep(start,start*1.45,d)*(1.-smoothstep(end*.68,end,d));
    p=mix(root,p,fade);
  }else if(v.x.w>0.){
    let d=distance(f.eye.xz,v.origin.xz);
    p=mix(p,v.origin.xyz,smoothstep(.68*v.x.w,v.x.w,d));
  }
  if(v.material.x==11.||v.material.x==12.){
    let h=max(0.,v.pos.y);
    let gust=sin(p.z*.15+p.x*.12+f.axis.w*1.23)+.5*sin(p.x*.35+f.axis.w*2.53);
    let swing=gust*(.002*h*h+.021*min(h,1.));
    p+=vec3f(swing,.14*swing,swing*.4);
  }
  if(v.material.x==32.){
    // Bend in world metres. UV.z stores a signed flexibility so that
    // only leaves flutter independently of the slower branch motion.
    let phase=f.axis.w+dot(v.origin.xz,vec2f(.072,.046));
    let leaf=select(0.,1.,v.uv.z>0.);
    let sway=.21*sin(phase)+.034*sin(3.1*phase+v.pos.y*4.)*leaf;
    p+=vec3f(sway,0.,.115*cos(1.31*phase))*max(0.,abs(v.uv.z)-1.);
  }
  return p;
}
@vertex fn vs_shadow(v:Vertex)->@builtin(position) vec4f{
  return f.light*vec4f(world(thinGrass(v)),1.);
}
fn treeThreshold(pixel:vec2f)->f32{
  return fract(52.9829189*fract(dot(pixel,vec2f(.06711056,.00583715))));
}
struct TreeCaster {
  @builtin(position) clip: vec4f,
  @location(0) uvFade: vec3f,
}
@vertex fn vs_tree_shadow(v:Vertex)->TreeCaster{
  return TreeCaster(f.light*vec4f(world(v),1.),vec3f(v.uv.xy,v.material.z));
}
@fragment fn fs_tree_shadow(v:TreeCaster){
  if(textureSampleLevel(albedo,linearSampler,v.uvFade.xy,0.).a<.28 || treeThreshold(v.clip.xy)<v.uvFade.z){discard;}
}
// Exponential map from the flight's tangent plane. Bend every ground
// layer identically, retaining unprojected coordinates for light and flow.
fn projectGround(p:vec3f,kind:f32)->vec3f{
  if(kind==38.||kind==24.||kind==17.||kind==6.||kind==9.||(p.y>550.&&kind!=1.)||f.eye.y<55.){return p;}
  let delta=p.xz-f.eye.xz;
  let r=length(delta);
  let radius=f.globe.x;
  let angle=min(r/radius,f.globe.z+.062+.34*(1.-smoothstep(55.,260.,f.eye.y)));
  let h=p.y*(1.-smoothstep(.90*f.globe.z,f.globe.z+.05,r/radius)*smoothstep(100.,650.,f.eye.y));
  let ground=vec2f((radius+h)*sin(angle),(radius+h)*cos(angle)-radius)*f.globe.y;
  let xy=f.eye.xz+delta*(ground.x/max(.001,r));
  let amount=smoothstep(55.,260.,f.eye.y)*select(1.-smoothstep(420.,550.,p.y),1.,kind==1.);
  return mix(p,vec3f(xy.x,ground.y,xy.y),amount);
}
const span=vec4f(1./264.,1./31.,1./5.75,1.08);
fn shorePhase(p:vec2f,t:f32)->f32{
  let shore=3710.+180.*sin(p.x/480.)+80.*sin(p.x/127.);
  return (p.y-.87*shore)*.259+p.x*.017+1.63*t+1.12*sin(.051*p.x+.011*p.y-.18*t)+.46*sin(.097*p.x-.023*p.y+.29*t);
}
fn impact(p:vec2f)->f32{
  if(f.calving.w<=0.){return 0.;}
  let age=f.calving.z;
  let x=distance(p,f.calving.xy)-age*15.+1.92*sin(.36*p.x+.61*sin(.42*p.y));
  return f.calving.w*(1.-smoothstep(0.,7.,age))*smoothstep(0.,.24,age)*
    (exp(-x*x*.053)-.44*exp(-pow(abs(x+7.),2.)*.037));
}
@vertex fn vs_main(input:Vertex)->Surface{
  let v=thinGrass(input);
  var p=world(v);
  let axes=mat3x3f(v.x.xyz,v.y.xyz,v.z.xyz);
  let lengths=max(vec3f(dot(v.x.xyz,v.x.xyz),dot(v.y.xyz,v.y.xyz),dot(v.z.xyz,v.z.xyz)),vec3f(.0000001));
  let n=axes*(v.normal/lengths);
  var uv=v.uv;
  var material=v.material;
  // Only duplicated spill vertices encode flight in [-8192,-8191]. Strip
  // the offset before interpolation. Water has no emissive material, so
  // its flat glow slot can identify these triangles without another draw.
  if(material.x==15. && abs(uv.y+8191.5)<=.5){
    uv.y+=8192.;
    material.w=-1.;
  }
  if(v.material.x==4.){
    uv=vec3f(p.xz,uv.z);
    // The shared surface already includes swell and impact displacement.
    // Open Sea spectral tiles still supply short-wave normals and light.
  }
  if(v.material.x==8.){uv.z=v.pos.y;}
  // Neutralize missing coverage before interpolation. Comparing an
  // interpolated 1.0 sentinel in the fragment shader made bare rock flash.
  if(v.material.x==1. && f.flags.w==2. && v.y.w==0.){uv.z=0.;}
  var clip=f.vp*vec4f(projectGround(p,v.material.x),1.);
  // Gelatin writes reversed depth even for the sky dome. Keep it behind the entire globe.
  if(v.material.x==24.){clip.z=clip.w*.99999;}
  if(v.material.x==6.){clip.z=clip.w*0.00000001;}
  // Draw the globe after the local water. Move it partway along the
  // same view ray during the crossfade to clear the shallow depth buffer
  // differences between tessellations, without covering the near ship.
  if(v.material.x==17. && v.tint.a<1.){
    clip=f.vp*vec4f(mix(f.eye.xyz,p,.22),1.);
  }
  return Surface(uv,clip,p,select(normalize(n+vec3f(0,.000001,0)),v.pos,v.material.x==17.),v.tint*vec4f(v.colour,1.),material);
}
fn hash(p:vec2f)->f32{
  var a=fract(vec3f(p.xyx)*vec3f(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);
}
fn noise(p:vec2f)->f32{
  let i=floor(p);let a=fract(p);let t=a*a*(3.-2.*a);
  return mix(mix(hash(i),hash(i+vec2f(1,0)),t.x),mix(hash(i+vec2f(0,1)),hash(i+1.),t.x),t.y);
}
fn fbm(q:vec2f)->f32{
  let r=mat2x2f(vec2f(1.68,1.16),vec2f(-1.16,1.68));
  let b=r*q;let c=r*b;let d=r*c;
  return .51*noise(q)+.26*noise(b)+.15*noise(c)+.08*noise(d);
}
fn shade(p:vec3f,n:vec3f)->f32{
  if(f.flags.x==0.){return 1.;}
  let q=(f.light*vec4f(p+n*.07,1.)).xyz;
  let k=max(abs(q.x),abs(q.y));
  if(k>=.99||q.z<=0.||q.z>=1.){return 1.;}
  let uv=q.xy*vec2f(.5,-.5)+.5;
  let v=textureSampleCompareLevel(shadow,compare,uv,q.z-.00018);
  let depthFade=smoothstep(0.,.08,q.z)*(1.-smoothstep(.87,1.,q.z));
  return mix(1.,v,depthFade*(1.-smoothstep(.72,.99,k))*f.flags.x);
}
fn air(d:vec3f)->vec3f{
  if(f.flags.w==7.){return vec3f(.003,.005,.013);}
  let day=f.sun.w;
  let h=max(d.y,0.);
  let s=clamp(dot(d,f.sun.xyz),0.,1.);
  let sky=mix(vec3f(.29,.713,1.1),vec3f(.004,.082,.271),pow(h,.29));
  let dusk=1.-smoothstep(.04,.45,f.sun.y);
  let warmth=vec3f(1.4,.45,.18)*exp(-h*4.)*(.4+1.4*s*s*s);
  let sunset=mix(sky,sky*vec3f(.54,.28,.44)+warmth,dusk);
  return mix(vec3f(.004,.009,.031),sunset,day)+vec3f(1.,.85,.58)*(pow(s,12.)*.2+pow(s,400.)*1.94)*day;
}
fn relief(uv:vec2f,lod:f32)->vec4f{
  return textureSampleLevel(minerals,swellSampler,uv,max(0.,lod));
}
fn seaNormal(p:vec2f,t:f32)->vec3f{
  // Two crossing wave trains. Slow gusts change their local amplitude and
  // the phase field bends the crests without rotating the whole lake.
  let wind=vec2f(noise(p*.017+vec2f(-.033,.011)*t),noise(p.yx*.032+vec2f(.017,.025)*t));
  let q=p+wind*9.+vec2f(noise(p*.23),noise(p.yx*.164))*2.1;
  let a=vec2f(.42,-.73)*t;
  let r=mat2x2f(vec2f(.59,.807),vec2f(-.807,.59))*q;
  let m=sin(r*vec2f(.89,1.19)+a+2.7*noise(q*.49+a*.37));
  let s=sin(q.yx*vec2f(2.26,3.81)-a.yx*1.83+3.8*noise(r*.84-a*.52));
  let z=sin(r.yx*8.6+q*2.17+a*3.+s*1.45);
  let slope=m*(.025+.054*wind.x)+s*(.019+.044*wind.y)+z*.022;
  return vec3f(slope.x,0.,slope.y);
}
// Adapted from the WateryJS 0.8.4 falling sheet (surface-wgsl.js).
// Each cross-stream projection has its own material coordinate. Blend the
// samples instead of projecting onto x+z, which collapses diagonal falls.
fn fallGrain(chute:vec2f,lod:f32,smear:f32)->vec4f{
  let coarse=textureSampleLevel(grainMap,swellSampler,chute*vec2f(.61,.44),lod);
  let tongue=coarse.a-.5;
  let slip=chute+vec2f(.13*tongue,.082*tongue+.024*(coarse.r-.5));
  let fibre=textureSampleLevel(grainMap,swellSampler,slip*vec2f(2.74,.94),lod+.3+.35*smear).a;
  let tear=textureSampleLevel(grainMap,swellSampler,vec2f(.84*slip.x+.29*slip.y,slip.y-.21*slip.x)*2.12,lod+.24).a;
  let strand=textureSampleLevel(grainMap,swellSampler,slip*vec2f(6.6,2.1),lod+.78+.6*smear).a;
  let veil=clamp(.24*tongue+.66*fibre+.34*tear,0.,1.);
  let air=.38*veil+.22*tear+.21*tongue+.19*(strand-.44);
  return vec4f(.42*(fibre-.5)+.22*tongue,.19*(tear-.5),air,veil);
}
fn rotorWash(p:vec3f)->f32{
    var foam=0.;
    // Four lift columns entrain foam on the water itself. Advect the
    // disturbance along the flight path and break crests with existing waves.
    if(f.wash.w>.005&&abs(p.y-f.drift.z)<2.&&distance(p.xz,f.wash.xy)<45.){
      let offset=p.xz-f.wash.xy+f.drift.xy*.084;
      let c=cos(f.wash.z);let s=sin(f.wash.z);
      let local=abs(vec2f(offset.x*c-offset.y*s,offset.x*s+offset.y*c));
      let zone=length(local-vec2f(4.6,4.3));
      let field=normalize(offset+.001);
      let age=f.drift.w;
      // Crossfade two advected samples before their coordinates stretch.
      let phase=fract(age*.66);
      let curlNoise=fbm(p.zx*2.6+vec2f(.51,-.77)*age);
      let warp=fbm(p.xz*.32+vec2f(.43,.25)*age);
      let flowDir=field*4.+vec2f(field.y,-field.x)*(warp-.5)*4.;
      let q=offset*.62+vec2f(warp,curlNoise)*.89;
      let churn=mix(fbm(q-flowDir*phase),fbm(q-flowDir*fract(phase+.5)),abs(phase*2.-1.));
      let fall=(1.-smoothstep(1.,16.,zone))*min(1.,f.wash.w*1.8);
      let foamEdge=smoothstep(.46,.78,churn+.48*(curlNoise-.5)+.24*(warp-.5));
      foam=max(foam,fall*(.035+.93*foamEdge));
    }
    return foam;
}
// Use one optical path for the sea, the sky beyond its mesh, and the
// terrain. Scale WateryJS's short demo tank to a navigable diving range.
fn diveWater()->vec4f{
  return vec4f(vec3f(.012,.194,.30)*(.23+.77*f.sun.w),mix(.035,.078,smoothstep(0.,85.,f.lens.z)));
}
// Both emitters follow the helmet's actual span even when looking down.
// Reject distant fragments before paying for two cones and their falloff.
// Match the spot angle, penumbra, range and falloff of the
// paired road lights. Range is relative to each fixture, including in the
// fortress chase camera where the eye trails the lamps by over 150 metres.
fn roadPair(delta:vec3f,offset:vec3f,dir:vec3f,n:vec3f,radius:f32,cone:vec2f,forward:bool)->f32{
  var sum=0.;
  for(var i=0;i<2;i++){
    let ray=delta+select(-offset,offset,i==0);
    let d2=max(.01,dot(ray,ray));
    let inv=inverseSqrt(d2);
    let l=ray*inv;
    let fade=max(0.,1.-d2*d2/(radius*radius*radius*radius));
    sum+=max(0.,dot(n,-l))*smoothstep(cone.x,cone.y,dot(l,dir))*fade*fade*select(inv*inv,inv,forward);
  }
  return sum;
}
// Wide, feathered reflectors with a soft shoulder on the combined energy.
// A broad core keeps a wall readable from the lens out to the far gallery.
fn floodEnergy(delta:vec3f,axis:vec3f,n:vec3f,reach:f32)->f32{
  let d2=dot(delta,delta);
  if(d2>=reach*reach){return 0.;}
  let ray=delta*inverseSqrt(max(d2,.01));
  let cone=smoothstep(.2,.82,dot(axis,ray));
  let face=.15+.85*max(0.,dot(n,-ray));
  return cone*face*(1.-smoothstep(.16,1.,sqrt(d2)/reach));
}
fn floodTint(energy:f32)->vec3f{
  return vec3f(1.,.875,.72)*energy/(.58+.57*energy);
}
fn galleryLight(p:vec3f,n:vec3f)->vec3f{
  var total=0.;
  for(var i=0;i<12;i++){
    let light=f.floodlights[i];
    if(light.lens.w<=0.){break;}
    total+=floodEnergy(p-light.lens.xyz,light.axis.xyz,n,light.lens.w);
  }
  return floodTint(total);
}
fn roadLight(b:RoadLamp,p:vec3f,n:vec3f)->vec3f{
  let scale=b.axis.w;
  let axis=b.axis.xyz;
  let delta=p-b.front.xyz;
  let ahead=dot(axis,delta);
  let up=cross(axis,b.lateral.xyz);
  // Roof offsets are relative to the front lenses in the sprung chassis.
  // Use Helios optics without consuming a fixed cavern light slot.
  var flood=vec3f(0.);
  if(b.spacing.z>0. && ahead>b.spacing.w){
    let ray=delta-up*b.spacing.z-axis*b.spacing.w;
    flood=floodTint(floodEnergy(ray,axis,n,max(180.,108.*scale)));
  }
  if(ahead>0.&&ahead<54.*scale&&b.front.w>0.){
    let energy=roadPair(delta,b.lateral.xyz*b.spacing.x,normalize(axis-.06*up),n,54.*scale,vec2f(.936,.992),true);
    return flood+vec3f(1.,.899,.66)*min(3.,energy*134.*scale);
  }
  let behind=p-b.rear.xyz;
  let aft=-dot(axis,behind);
  if(aft>0.&&aft<10.*scale){
    let energy=roadPair(behind,b.lateral.xyz*b.spacing.y,normalize(-axis-.45*up),n,10.*scale,vec2f(.606,.946),false);
    let colour=select(vec3f(1.,.022,.005)*b.lateral.w*29.,vec3f(1.,.899,.66)*43.,b.rear.w>0.);
    return min(vec3f(4.),energy*colour*scale*scale);
  }
  return flood;
}
// Matched to the two collimated Three searchlights. Evaluate distance from
// the ship, independent of the chase camera and the landing shot.
fn searchlight(p:vec3f,n:vec3f)->f32{
  let v=p-f.beam.xyz;
  let d2=dot(v,v);
  if(d2>=620.*620.){return 0.;}
  let ray=v*inverseSqrt(max(d2,.01));
  let cone=smoothstep(.837,.976,dot(ray,f.axis.xyz));
  let k=d2/(620.*620.);
  let fade=1.-k*k;
  return 2.04*cone*fade*fade*(.16+.84*max(0.,-dot(n,ray)));
}
fn lampPair(p:vec3f,n:vec3f,origin:vec3f,axis:vec3f,offset:vec3f,helmet:bool)->f32{
  let centre=origin-p;
  let d2=dot(centre,centre);
  let axial=-dot(centre,axis);
  // Conservative cone around both lenses, including a tilted or rolled
  // mount. Outside it the fragment cannot receive light from either side.
  let padded=axial+select(3.1,.51,helmet);
  if(d2>16129.||padded<=0.||padded*padded<.7*d2){return 0.;}
  if(helmet&&d2>100.){
    // At ten metres the two emitting surfaces are each less than 1.5°
    // off centre. Sample their combined flux once across the broad cone.
    let r=sqrt(d2);
    let cone=smoothstep(.837,.965,axial/r);
    return cone*(1.-smoothstep(70.,125.,r))*6200./(1550.+d2)*(.33+.67*abs(dot(n,centre)/r));
  }
  var illumination=0.;
  for(var i=-1;i<=1;i+=2){
    let delta=centre+offset*f32(i);
    let r=max(.05,length(delta));
    let cone=smoothstep(.837,.965,dot(-delta/r,axis));
    // Keep the old reach. Soften near-field glare when several pilots
    // point at the same surface or at another pilot's bright armour.
    let energy=(1.-smoothstep(70.,125.,r))*3100./(select(125.,1550.,helmet)+r*r);
    illumination+=cone*energy*(.33+.67*abs(dot(n,delta/r)));
  }
  return illumination;
}
fn immerse(ray:vec3f,leg:f32,rgb:vec3f)->vec3f{
  let colour=seaTransport(ray,leg,rgb,min(210.,f.lens.z)*.19,diveWater(),vec4f(f.sun.xyz,1.67));
  if(f.beam.w<=0.){return colour;}
  // Single scattering along the view ray keeps the lamp visible even
  // over deep, open water where the beam cannot reach the bottom.
  var scatter=0.;
  let stride=min(leg,60.)*.125;
  for(var i=0.;i<8.;i+=1.){
    let t=(i+.5)*stride;
    let p=f.eye.xyz+t*ray-f.beam.xyz;
    let z=dot(p,f.axis.xyz);
    let r=length(p-f.axis.xyz*z);
    let cone=1.-smoothstep(.105,.44,r/max(1.,z));
    scatter+=cone*smoothstep(0.,3.,z)*exp(-.063*t)*stride;
  }
  return colour+vec3f(.0015,.004,.005)*scatter;
}
fn openSea(p:vec3f,label:vec2f,lit:f32)->vec3f{
  let light=vec4f(1.,.89,.70,f.lens.y);
  let diving=f.flags.z>0.;
  let time=vec4f(f.eye.w,0.,select(f.eye.y-.6,-min(210.,f.lens.z)*.19,diving),.00047);
  let gauge=vec4f(0.,0.,.6,f32(textureDimensions(tiles).x));
  let sun=vec4f(f.sun.xyz,1.67);
  let sea=oceanPixel(p,label,select(1.,-1.,diving),gauge,vec4f(f.eye.xyz,.67*f.lens.x),span,vec4f(0.),vec4f(0.),
      sun,light,vec4f(.50,.73,.90,5.2),vec4f(.07,.25,.58,.34),select(vec4f(.009,.064,.089,1.04),diveWater(),diving),
      time,vec4f(.64,0.,0.,0.),tiles,swellSampler,grainMap,swellSampler);
  if(diving){return sea.rgb*vec3f(.5,1.12,1.54);}
  let blue=sea.rgb*mix(vec3f(.54,1.07,1.35),vec3f(1.14,1.21,1.29),smoothstep(.08,.58,sea.r));
  let water=mix(blue,vec3f(1.3,1.64,1.78),smoothstep(.42,1.98,impact(label))*.71);
  return water*(.06+1.18*f.sun.w)*(.47+.53*lit);
}
// Project each travelling front into the local east/north chart. Longitude
// contracts towards a pole. Inactive uniforms have zero weight.
// Distance to a reflected moving limb or nozzle segment. Clip against
// the local waterline before testing the ray so no submerged part shines.
fn mirrorSpan(p:vec3f,ray:vec3f,a:vec3f,b:vec3f)->f32{
  let d=b-a;
  let v=a-p;
  let axis=d-ray*dot(d,ray);
  let u=clamp(-dot(v,axis)/max(dot(axis,axis),.00001),0.,1.);
  let h=v+u*d;
  let t=dot(h,ray);
  return select(100.,length(h-ray*t),t>0. && h.y>=0.);
}
fn suitReflection(p:vec3f,n:vec3f,eye:vec3f,water:vec3f)->vec3f{
  if(f.helmet.w<=0.||eye.y<=0.||distance(p,f.helmet.xyz)>14.){return water;}
  let normal=normalize(mix(vec3f(0.,1.,0.),n,.24));
  let ray=reflect(-eye,normal);
  if(ray.y<=0.){return water;}
  var cover=0.;
  for(var i=0;i<2;i++){
    let piece=select(f.helmet,f.suit,i==1);
    let v=piece.xyz-p;
    let t=dot(v,ray);
    if(t<=0.||v.y< -piece.w||ray.y<=0.){continue;}
    let r=length(v-t*ray)/piece.w;
    cover=max(cover,(1.-smoothstep(.56,1.23,r))*smoothstep(-piece.w,piece.w,v.y));
  }
  var heat=0.;
  for(var side=0;side<2;side++){
    let elbow=mirrorSpan(p,ray,f.suit.xyz,f.limbs[side*3].xyz);
    let knee=f.limbs[side*3+1].xyz;
    let shin=mirrorSpan(p,ray,knee,f.limbs[side*3+2].xyz);
    let thigh=mirrorSpan(p,ray,f.suit.xyz,knee);
    cover=max(cover,1.-smoothstep(.11,.2,min(elbow,min(shin,thigh))));
    if(f.exhaust.w>0.){
      let r=mirrorSpan(p,ray,f.plumes[2*side].xyz,f.plumes[2*side+1].xyz);
      heat+=1.55*exp(-100.*r*r)+.28*exp(-12.*r*r);
    }
  }
  let blend=.40+.49*pow(1.-clamp(dot(eye,normal),0.,1.),3.);
  let light=f.exhaust.w*f.exhaust.rgb;
  let suit=f.paint.rgb*(.12+.58*f.sun.w)+.14*light;
  let spread=p-f.suit.xyz;
  return mix(water,suit,blend*cover)+light*(heat+.54/(1.+dot(spread,spread)));
}
fn cloudUV(p:vec2f,wind:vec2f,scale:vec2f,sky:vec3f,h:f32)->vec2f{
  return (p+wind)/scale+(sky.rg-.5)*vec2f(.095,.135)+vec2f(.082,-.037)*h*sky.b;
}
fn localSky(point:vec2f)->vec4f{
  let uv=(point-f.chart.xy)*f.chart.z+.5;
  return textureSampleLevel(weatherMap,swellSampler,clamp(uv,vec2f(.008),vec2f(.992)),0.);
}
// The lower hemisphere sees the surface, not the blue zenith. Smooth
// finishes resolve the local moving weather deck in the upper hemisphere.
// Rougher finishes sample a wider band of the horizon instead.
fn hullLight(p:vec3f,n:vec3f,eye:vec3f,h:vec3f,base:vec3f,metal:f32,roughness:f32,lit:f32,sun:vec3f)->vec3f{
  let skylight=f.skyLight.rgb;
  let ground=f.groundLight.rgb;
  let vacuum=f.horizonLight.a;
  let open=f.groundLight.a;
  let day=f.sun.w;
  let occlusion=mix(.66,1.,lit);
  let rough=clamp(roughness,.19,.98);
  let a=rough*rough;
  let r=reflect(-eye,n);
  let band=.075+.72*a;
  let zenith=mix(f.horizonLight.rgb,skylight,smoothstep(0.,.74,r.y));
  // Use the same atmosphere as the visible sky and the water. Limit
  // the sharp solar disc here because GGX resolves the direct sun below.
  let atmosphere=min(air(r),vec3f(1.15))*open*(1.-vacuum);
  var sky=mix(atmosphere,mix(zenith,skylight,a),min(.94,a+.33*f.skyLight.a));
  if(r.y>.07&&p.y<f.deck.x&&vacuum<.01&&f.flags.y>0.&&rough<.7){
    let at=p.xz+r.xz*(f.deck.x+.38*f.deck.y-p.y)/max(.16,r.y);
    let bank=localSky(at);
    let uv=(at+f.atmosphere.xy)/f.deck.zw;
    let mass=textureSampleLevel(clouds3d,swellSampler,vec3f(uv.x,.43,uv.y),0.).r;
    let overcast=smoothstep(.21,.72,mass+.49*bank.r)*smoothstep(.07,.32,r.y);
    let cloud=f.cloudTint.rgb*day*(.81-.53*bank.b)*open;
    sky=mix(sky,cloud,overcast*(1.-a)*.72);
  }
  let env=mix(ground,sky,smoothstep(-band,band,r.y))*occlusion;
  let amb=mix(ground,skylight,.5+.5*n.y);
  let bounced=amb*occlusion+vec3f(.041,.054,.078)*(.7+.3*open)+day*.105*(1.-vacuum)*open;
  let nl=max(0.,dot(n,f.sun.xyz));
  let nv=clamp(dot(n,eye),.001,1.);
  let nh=clamp(dot(n,h),0.,1.);
  let vh=clamp(dot(eye,h),0.,1.);
  // GGX distribution, Smith visibility and Schlick Fresnel. Direct
  // reflections share the sun shadow and close at the terminator.
  let f0=mix(vec3f(.04),base,metal);
  let dh=nh*nh*(a*a-1.)+1.;
  let distribution=(a*a)/max(.000001,3.141593*dh*dh);
  let visibility=.5/max(.002,nl*mix(nv,1.,a)+nv*mix(nl,1.,a));
  let fresnel=mix(f0,vec3f(1.),pow(1.-vh,5.));
  let specular=min(vec3f(5.),distribution*visibility*fresnel);
  // The terrain already projects cloud shadow into lit. Tint the
  // warmer low sun and the night key without dimming overcast twice.
  let solar=mix(f.keyLight.rgb*(.17+2.16*f.keyLight.a),sun,smoothstep(.05,.48,f.sun.y));
  let key=solar*open*nl*lit;
  let diffuse=base*(1.-metal*.82);
  let rim=mix(f0,max(f0,vec3f(1.-rough)),pow(1.-nv,5.));
  return diffuse*bounced+key*(diffuse*(1.-fresnel)+specular)+env*rim*(1.-.41*rough);
}
// Weather illumination has its own inputs, independent of the eight lamps.
fn dischargeLight(p:vec3f,n:vec3f,source:vec4f,reach:f32)->f32{
  let offset=source.xyz-p;
  let d2=max(dot(offset,offset),1.);
  let facing=max(0.,dot(n,offset)*inverseSqrt(d2));
  let window=max(0.,1.-d2*d2/(reach*reach*reach*reach));
  return source.w*facing*window*window/max(100.,d2);
}
fn cloudDeck(dir:vec3f,pixel:vec2i)->vec4f{
  if(f.flags.z>0.){discard;}
  let origin=f.eye.xyz;
  let dy=dir.y+.00001;
  let a=(f.deck.x-.12*f.deck.y-origin.y)/dy;
  let b=(f.deck.x+1.88*f.deck.y-origin.y)/dy;
  let z=textureLoad(sceneDepth,pixel,0);
  let q=f.vp*vec4f(dir,0.);
  let o=f.vp*vec4f(origin,1.);
  let opaqueT=(o.z-z*o.w)/max(.0000001,z*q.w-q.z);
  let reach=min(7850.,max(6700.,origin.y*3.));
  let limit=min(reach,opaqueT);
  let start=max(0.,min(a,b));
  let end=min(limit,max(a,b));
  let wind=f.atmosphere.xy;
  let day=f.sun.w+.055;
  let dusk=1.-smoothstep(.04,.48,f.sun.y);
  let edge=pow(max(0.,dot(dir,f.sun.xyz)),5.);
  let top=mix(vec3f(1.74,1.86,2.),vec3f(2.9,1.06,.42),dusk)*f.cloudTint.rgb;
  let base=mix(vec3f(.20,.30,.48),vec3f(.16,.09,.24),dusk);
  let quality=smoothstep(6.,22.,f.cloudTint.w);
  let jitter=.5+.064*(hash(vec2f(pixel))-.5);
  var alpha=0.;var lit=0.;var shadow=0.;var glow=0.;
  if(end>start){
    // Keep the footprint filter at shallow angles and integrate a fractional
    // final step. A hard change of sample count produces bands near the limb.
    let span=end-start;
    let stride=mix(30.,13.,quality);
    let budget=clamp(f.scales.x,.55,1.);
    let samples=clamp(span/stride,18.,mix(58.,114.,quality))*budget;
    let stepSize=span/samples;
    let soft=smoothstep(24.,88.,stepSize);
    for(var i=0.;i<samples;i+=1.){
      if(alpha>.993){break;}
      let weight=min(1.,samples-i);
      let t=start+(i+jitter*weight)*stepSize;
      let pos=origin+dir*t;
      let sky=localSky(pos.xz);
      let storm=sky.b;
      let h=((pos.y-f.deck.x)/f.deck.y-.24*(1.-sky.r)+.12*storm)/(.34+.66*sky.g+.88*storm);
      if(h<=0.||h>=1.||sky.r<.07){continue;}
      let xz=cloudUV(pos.xz,wind,f.deck.zw,sky.rgb,h);
      let field=textureSampleLevel(clouds3d,swellSampler,vec3f(xz.x,h,xz.y),0.);
      let core=mix(field.x,field.w,.16+.84*soft);
      let billow=xz*2.73+wind*.000024;
      let detail=mix(textureSampleLevel(clouds3d,swellSampler,vec3f(billow.x,.19+h*.64,billow.y),0.).b,.5,.28+.7*soft);
      let profile=smoothstep(0.,.18,h)*(1.-smoothstep(.49,1.,h));
      let sheet=(.72*(1.-sky.g)*smoothstep(.25,.85,sky.r)+.26*smoothstep(.68,.97,sky.r))*(.18+.78*field.b)*profile;
      // Turbulent lobes below a broader anvil. A uniform radial mask
      // alone produces a smooth dark disc at the foot of each cell.
      let tuft=smoothstep(.26,.76,field.b*.64+.36*detail);
      let lift=smoothstep(.04,.47,h);
      let billows=smoothstep(.32,.81,.56*field.b+.28*detail+.37*core);
      let bank=smoothstep(.33,.88,sky.r+.21*(field.b-.5));
      let tower=profile*(lift*.44+.62*tuft*tuft+.35*core)*(.08+.98*billows);
      let shelf=smoothstep(.51,.69,h)*(1.-smoothstep(.76,.94,h))*(.12+.39*tuft);
      let turret=storm*(tower+shelf)*(.24+.76*storm);
      let mass=sheet*(.16+.56*billows)*bank+turret+max(0.,core*(.52+1.22*detail)-.38*(1.-sky.r)-.15*(1.-detail))*bank;
      let opacity=(1.-exp(-mass*stepSize*weight*.015))*(1.-alpha)*(1.-smoothstep(reach*.63,reach,t));
      let glint=(1.-core)*smoothstep(.38,.84,detail)*(1.-soft);
      let skylight=mix(field.y*(.62+.64*detail)+glint*.24,.12+.72*h+.19*tuft,clamp(sheet+storm,0.,1.));
      let rimLight=lift*(1.-billows)*storm*(.24+.53*edge);
      lit+=opacity*(skylight+rimLight)*(1.-storm*(1.-h)*.88);
      shadow+=opacity*storm*(1.-.62*lift);
      if(f.cloudPulse.w>0.){
        let delta=(pos-f.cloudPulse.xyz)/310.;
        glow+=opacity/(1.+dot(delta,delta));
      }
      alpha+=opacity;
    }
  }
  let rim=dusk*smoothstep(-.08,.1,f.sun.y)*(1.-smoothstep(.72,.99,alpha));
  var colour=mix(base,top,clamp(lit/max(alpha,.001)*(.94+edge*.55),0.,1.))*day*(1.-shadow*.6)
    +vec3f(1.6,.43,.094)*rim*(.18+edge)+f.weather.z*.85+vec3f(.49,.67,1.)*glow*f.cloudPulse.w;
  // Fine ice filaments on a separate, faster shear layer catch the last
  // sunlight above the lower deck. Composite in front when descending.
  let veilT=(f.deck.x+f.deck.y*2.12-origin.y)/dy;
  if(veilT>0.&&veilT<limit){
    let p=origin.xz+dir.xz*veilT;
    let uv=(p+wind*1.53)/f.deck.zw;
    let wisp=textureSampleLevel(clouds3d,swellSampler,vec3f(uv.x+uv.y*.43,.015625,uv.y-uv.x*.6),0.).b;
    let v=f.chart.w*smoothstep(.34,.84,wisp)*(.06+.53*localSky(p).r)*(1.-smoothstep(.58*reach,reach,veilT))*smoothstep(0.,90.,veilT);
    let front=select(1.-alpha,1.,dy<0.);
    alpha+=v*(1.-alpha);
    colour=mix(colour,mix(top,vec3f(2.75,.58,.58),dusk*.62)*day,v*front/max(.001,alpha));
  }
  // Limit the same eight samples to low drifting dust on Ember. The chart
  // carries the front even when the observer is standing in still air.
  let layer=f.precipitationVeil;
  let dust=layer.x>0.;
  let roof=select(a,(layer.y-origin.y)/dy,dust);
  let floorT=(-30.-origin.y)/dy;
  let shaftStart=max(0.,min(floorT,roof));
  let shaftEnd=min(limit,max(floorT,roof));
  // The rain ramp is zero for every sample before 45 metres.
  if(shaftEnd>shaftStart&&shaftEnd>45.){
    let step=(shaftEnd-shaftStart)/8.;
    var depth=0.;
    for(var i=0.;i<8.;i+=1.){
      let t=shaftStart+(i+.5)*step;
      let p=origin+dir*t;
      let sky=localSky(select(p.xz+vec2f(.107,-.03)*p.y,p.xz,dust));
      let rate=sky.a;
      var drift:f32;
      if(dust){drift=1.-smoothstep(.19,.62+.26*sky.b+.12*sky.g,p.y/layer.y);}
      else{drift=.72+.28*noise((p.xz+wind)*.014);}
      depth+=rate*step*drift*smoothstep(45.,360.,t)*(1.-smoothstep(.7*reach,reach,t));
    }
    let veil=(1.-exp(-depth*layer.z))*select(1.,1.-alpha,dy<0.);
    alpha+=veil*(1.-alpha);
    let tint=select(vec3f(.25,.32,.44),vec3f(.69,.78,.93),f.flags.w==2.);
    let shade=select(tint*f.cloudTint.rgb*day,vec3f(.74,.37,.14)*layer.w,dust);
    colour=mix(colour,shade,veil/max(alpha,.001));
  }
  if(alpha<.001){discard;}
  return vec4f(colour,alpha*(1.-smoothstep(3250.,5750.,origin.y)));
}
fn clipSurface(p:vec3f,kind:f32,arc:f32){
  if(f.eye.y>=5750.&&kind!=6.&&kind!=9.&&p.y<1100.){discard;}
  // The transparent rear ocean must never fold back onto the near side.
  if(kind!=6. && kind!=9. && p.y<550. && f.eye.y>260. && arc>f.globe.z+.055){discard;}
}
fn surfaceTint(v:Surface,kind:f32,texel:vec4f)->vec4f{
  var colour=select(v.tint*texel,v.tint,v.mat.y<0.);
  if(kind==10.){colour.a*=clamp(v.uv.z,0.,1.);}
  return colour;
}
// Lines, points and lightning share the mesh tint and clipping rules without
// compiling the lit planet, water and cloud code for each pipeline.
@fragment fn fs_unlit(v:Surface)->@location(0) vec4f{
  clipSurface(v.p,v.mat.x,length(f.eye.xz-v.p.xz)/f.globe.x);
  return surfaceTint(v,v.mat.x,textureSampleLevel(albedo,linearSampler,v.uv.xy,0.));
}
@fragment fn fs_main(v:Surface,@builtin(front_facing) front:bool)->@location(0) vec4f{
  return surfaceColour(v,front,v.mat.x,true);
}
// All land tiles use the same opaque rock and soil material. Below the
// horizon clipping altitude, no land fragment needs a discard.
@fragment fn fs_land(v:Surface,@builtin(front_facing) front:bool)->@location(0) vec4f{
  return surfaceColour(v,front,1.,false);
}
@fragment fn fs_cave(v:Surface,@builtin(front_facing) front:bool)->@location(0) vec4f{
  return surfaceColour(v,front,20.,false);
}
@fragment fn fs_falls(v:Surface,@builtin(front_facing) front:bool)->@location(0) vec4f{
  return surfaceColour(v,front,5.,false);
}
@fragment fn fs_flow(v:Surface,@builtin(front_facing) front:bool)->@location(0) vec4f{
  return surfaceColour(v,front,15.,false);
}
@fragment fn fs_sky(v:Surface,@builtin(front_facing) front:bool)->@location(0) vec4f{
  return surfaceColour(v,front,6.,false);
}
@fragment fn fs_weather(v:Surface,@builtin(front_facing) front:bool)->@location(0) vec4f{
  return surfaceColour(v,front,24.,true);
}
// Use the air along the sightline instead of switching haze at a fragment's
// map coordinate. The river, terrain, close meshes and distant tree cards
// share the same smooth transition through the coastal and reservoir air.
fn valleyMist(base:f32,dist:f32,z:f32)->f32{
  if(f.flags.w!=0. || f.eye.y>=650.){return base;}
  let middle=(z+f.eye.z)*.5;
  let bank=smoothstep(-520.,520.,max(middle-2800.,-2180.-middle));
  let amount=smoothstep(0.,.00079,f.haze.w);
  let range=1.-exp(-max(0.,dist-18.)*.00046);
  let extra=range*(1.-smoothstep(180.,650.,f.eye.y))*.94;
  return mix(base,max(base,extra),bank*amount);
}
fn surfaceColour(v:Surface,front:bool,kind:f32,clipHorizon:bool)->vec4f{
  let view=f.eye.xyz-v.p;let dist=length(view);let eye=view/max(.0001,dist);
  let p=v.p;let t=select(f.eye.w,f.orbitalUp.w,kind==15.||kind==5.);let l=f.sun.xyz;let day=f.sun.w;
  let halfV=normalize(l+eye);
  var n=normalize(v.n);
  let altitude=f.globe.w;
  let arc=length(view.xz)/f.globe.x;
  if(kind==24.){return cloudDeck(-eye,vec2i(v.clip.xy));}
  if(kind==39.){
    let u=v.uv.xy;
    let ball=vec3f(-cos(u.x*6.283185)*sin(u.y*3.141593),-cos(u.y*3.141593),sin(u.x*6.283185)*sin(u.y*3.141593));
    let angle=abs(dot(n,eye));
    let w=sin(ball.y*14.+v.mat.z+sin(ball.x*7.+v.mat.z*.8)*1.5+sin(ball.z*7.-v.mat.z));
    let core=pow(angle,4.)+.52*pow(.5+.5*w,8.)+.8*pow(max(0.,1.-angle),3.);
    return vec4f(v.tint.rgb*(.44+.25*w)+core*vec3f(.91,1.,1.),1.);
  }
  if(kind==38.){
    let pitch=vec2f(1.,1.73205);
    let h=v.uv.xy/pitch;
    let a=(fract(h)-.5)*pitch;
    let b=(fract(h+.5)-.5)*pitch;
    let q=abs(select(b,a,dot(a,a)<dot(b,b)));
    let edge=max(dot(q,vec2f(.5,.866025)),q.x);
    let cell=smoothstep(.476,.501,edge)*(1.-smoothstep(.15,.65,dist/105000.));
    let rim=pow(max(0.,1.-abs(dot(eye,n))),3.);
    let flow=sin(v.uv.y*.65-v.mat.z+sin(v.uv.x*.23+v.mat.z*.38)*1.5);
    let streak=pow(max(0.,flow),24.);
    let wave=1.-smoothstep(0.,.045,abs(v.uv.y/120.-v.mat.y));
    let power=.047+.63*rim+.084*cell+.054*streak+.5*wave;
    return vec4f(mix(v.tint.rgb,vec3f(.78,.98,1.),rim*.58+cell*.14),min(.94,power*v.tint.a));
  }
  if(clipHorizon){clipSurface(p,kind,arc);}
  let texel=textureSampleLevel(albedo,linearSampler,v.uv.xy,0.);
  let tinted=surfaceTint(v,kind,texel);
  if(kind==9.||kind==10.||kind==27.){return tinted;}
  var base=tinted.rgb;var alpha=tinted.a;
  var rough=clamp(abs(v.mat.y),.04,1.);
  if(v.mat.y<0.){rough*=texel.g;}
  if(kind==32.){
    if(alpha<.28 || treeThreshold(v.clip.xy)<v.mat.z){discard;}
    alpha=1.;
    if(!front){n=-n;}
    if(v.uv.z>0.){n=normalize(n+vec3f(0.,.35,0.));}
  }
  let metallic=select(v.mat.z,0.,kind==32.);
  // The clipped rock shell is two-sided. Illuminate the face toward
  // the air, matching Three's DoubleSide normal handling on tunnel walls.
  let spill=kind==15. && v.mat.w<0.;
  if((kind==20.||spill)&&!front){n=-n;}
  let sun=vec3f(1.,.91,.78)*day*2.24;
  // A sealed wall multiplies its direct sunlight by zero. Its diffuse
  // cover, local lamps and underwater attenuation still run normally.
  let sealed=kind==20.&&v.uv.y<=0.;
  var lit=0.;
  if(!sealed){lit=shade(p,n);}
  if(kind!=6.&&p.y<f.deck.x){
    if(f.flags.x>0.&&!sealed){
      let projected=p.xz+l.xz*(f.deck.x+.32*f.deck.y-p.y)/max(.27,l.y);
      let bank=localSky(projected);
      let uv=cloudUV(projected,f.atmosphere.xy,f.deck.zw,bank.rgb,.43);
      let volume=textureSampleLevel(clouds3d,swellSampler,vec3f(uv.x,.43,uv.y),0.);
      let billows=smoothstep(.32,.81,.73*volume.b+.37*volume.r+.06);
      let cloud=bank.b*(.16+.68*billows)+volume.r*smoothstep(.33,.88,bank.r);
      lit*=1.-.57*(1.-exp(-cloud*2.));
    }
    if(kind==1.||kind==7.||kind==11.||kind==12.||kind==25.||kind==26.||kind==32.){
      let wet=f.weather.w*(1.-smoothstep(320.,1280.,dist));
      base*=1.-wet*.26;
      rough=mix(rough,.31,wet);
      base=mix(base,vec3f(.79,.88,1.),smoothstep(.4,.95,n.y)*f.weather.y*.49);
    }
  }
  let fog=1.-exp(-pow(max(.0,dist*f.haze.w),1.55));
  // The offshore shader already includes aerial perspective. Fade out
  // the scene haze when mixing into it to avoid a second, angular fog line.
  var seaHaze=0.;
  var rgb=base;
  if(kind==23.||kind==28.){
    let ripple=fbm(p.xz*.36+vec2f(.27,-.48)*p.y+vec2f(t*.049,-t*.035));
    let drift=select(vec2f(.031,.014)*t,vec2f(0.),kind==28.);
    let flow=v.uv.xy+drift+vec2f(.034,-.02)*ripple;
    let molten=textureSampleLevel(albedo,linearSampler,flow,0.).rgb;
    let coal=vec3f(.036,.012,.009)*ripple;
    return vec4f(mix(coal+v.tint.rgb*molten*(.82+.44*ripple),f.haze.rgb,fog),1.);
  }
  if(kind==22.){
    let u=v.uv.y;
    let a=v.uv.x*6.283185;
    let noise=fbm(vec2f(2.*cos(a)+u*4.,2.*sin(a)+u*8.-t*4.));
    let rim=1.-smoothstep(.21,.93,u+.61*(noise-.5));
    let chord=smoothstep(.02,.82,abs(dot(n,eye)));
    return vec4f(base*(1.16+1.31*noise),alpha*rim*(.05+.95*chord)*(1.-fog));
  }
  if(kind==14.){
    let a=v.uv.x;let b=v.uv.y;
    let q=vec2f((p.x+p.z)*1.85+.15*sin(11.*b+t),b*3.6-1.56*t);
    let flow=fbm(q);
    let drop=fbm(q*vec2f(3.65,1.42)+vec2f(.34*flow,-t));
    let strands=relief(q*vec2f(.21,.046)+.023*flow,dist*.016).r;
    let fringe=smoothstep(0.,.19,min(a,1.-a));
    let veil=smoothstep(.36,.75,flow*.33+drop*.36+strands*.31);
    let volume=(.07+.8*veil)*fringe*smoothstep(.0,.14,b)*(1.-smoothstep(.89,1.,b));
    let shadeMist=mix(vec3f(.24,.72,.83),vec3f(1.78,2.05,2.19),veil);
    return vec4f(shadeMist*(.17+.83*day)*(.52+.48*lit),volume);
  }
  if(kind==19.){
    let fluff=fbm(p.xz*2.3+vec2f(.84*p.y-t,.63*p.y+t));
    let veil=pow(abs(dot(eye,n)),1.34)*smoothstep(.29,.77,fluff);
    return vec4f(vec3f(1.63,1.91,2.04)*(.11+day)*(.71+.29*lit),veil*.51);
  }
  if(kind==8.){
    let fuzz=fbm(p.xz*1.7+vec2f(p.y*1.1-t*1.3,t*.31));
    return vec4f(vec3f(1.5,1.8,1.9)*(.16+.84*day)*(.74+.26*lit),smoothstep(.25,.76,fuzz)*.36*pow(abs(dot(n,eye)),1.46)*smoothstep(-.49,-.08,v.uv.z));
  }
  if(kind==6.){
    if(f.flags.z>0.){return vec4f(immerse(-eye,1500.,vec3f(0.)),1.);}
    let d=-eye;
    let projected=d.xz/(max(d.y,.0)+.145);
    let spectrum=acos(clamp(-dot(d,l),-1.,1.));
    let x=(spectrum-.715)*22.;
    let rainbow=exp(-pow(abs(x),2.))*vec3f(smoothstep(-.4,.75,x),1.-smoothstep(.05,.8,abs(x)),1.-smoothstep(-.8,.34,x));
    let arcLight=rainbow*max(0.,f.weather.w-f.weather.x)*day*smoothstep(0.,.13,d.y);
    let sky=air(d)+f.weather.z*.54+.42*arcLight;
    let stars=smoothstep(.997,1.,hash(floor(projected*220.)))*(1.-smoothstep(.13,.35,day));
    let limb=abs(asin(clamp(dot(d,f.orbitalUp.xyz),-1.,1.))+f.globe.z);
    let glow=exp(-limb*(16.+40.*altitude))*altitude;
    let starCell=d.xz/(1.22+abs(d.y))*510.;
    let dust=smoothstep(.996,1.,hash(floor(starCell)))*(1.-smoothstep(.06,.43,length(fract(starCell)-.5)));
    let space=vec3f(.001,.003,.012)+dust*.59+vec3f(.07,.35,.95)*glow*(.12+.88*day);
    if(f.flags.w==7.){return vec4f(vec3f(.001,.002,.008)+dust*.46,1.);}
    let result=mix(sky+stars,space,altitude);
    return vec4f(select(result,vec3f(.026,.31,.39),f.flags.z>0.),1.);
  }
  let liquid=kind==2. || kind==4. || kind==5. || kind==13. || kind==15.;
  if(spill){
    // A thin sheet can be seen from underneath, even at the ocean rim.
    // Its second UV is flight time, so constant advection accelerates
    // along the parabolic drop. Keep the clear film between foam trails.
    let flight=v.uv.y;
    let flow=vec2f(v.uv.x,.86*flight-.036*p.y-t);
    let drift=fbm(flow*vec2f(4.7,1.45))-.5;
    let chute=flow+vec2f(.08,.06)*drift;
    let lod=log2(max(2.2,dist*.116));
    let grain=fallGrain(chute,lod,flight);
    let streak=fbm(chute*vec2f(17.,2.4));
    let bubbles=textureSampleLevel(grainMap,swellSampler,chute*vec2f(2.7,1.3),lod).r;
    let toe=smoothstep(.65,1.,flight);
    let tongues=smoothstep(.16,.49,grain.z+.56*(streak-.46)+.37*(bubbles-.4)+.14*toe);
    let foam=(.08+.92*tongues)*(.32+.43*smoothstep(.015,.41,flight)+.24*toe);
    let across=normalize(vec3f(n.z,0.,-n.x)+vec3f(.0001,0.,0.));
    n=normalize(n+across*grain.x+cross(n,across)*grain.y);
    let grazing=pow(1.-min(1.,abs(dot(eye,n))),3.);
    let gloss=air(reflect(-eye,n))*(.13+.28*grazing);
    let glass=vec3f(.014,.21,.255)+.064*streak;
    let froth=mix(vec3f(.29,.59,.65),vec3f(.98,1.17,1.24),grain.w);
    rgb=mix(glass,froth,foam)*(.08+.92*day)*(.48+.52*lit)
       +(gloss+sun*lit*.28*pow(max(0.,dot(n,halfV)),74.))*(1.-foam);
    alpha=.73+.09*grazing+.18*foam;
  }else if(liquid){
    let k=1.-smoothstep(120.,1500.,dist);
    // Match water-surface.ts. The earliest possible shore blend starts at z=3282.
    var coast=select(0.,1.,kind==4.);
    if(kind==15.&&p.z>=3200.){
      let shore=3710.+180.*sin(p.x/480.)+80.*sin(p.x/127.);
      coast=smoothstep(-168.,-34.,p.z-shore);
    }
    let ocean=coast>0.;
    let spectral=kind==4.&&textureDimensions(tiles).x>1u;
    if(f.flags.z>0.&&eye.y<0.&&kind!=5.&&abs(n.y)>.55){
      if(spectral){
        let sea=openSea(p,v.uv.xy,lit);
        // The offshore model assumes open sky. Through the refracting
        // window, a nearby roof or hull obscures that sky and its sun.
        let extent=vec2i(textureDimensions(background));
        if(extent.x>1){
          let pix=vec2i(v.clip.xy);
          let depth=textureLoad(sceneDepth,pix,0);
          let gap=dist*(v.clip.z-depth)/max(depth,.0000001);
          if(depth>0.&&gap>=0.&&gap<120.){
            let ripple=seaNormal(p.xz,t);
            let cap=normalize(n+ripple);
            let window=smoothstep(.54,.74,abs(dot(eye,cap)));
            let shift=vec2i(ripple.xz*min(gap,16.)*f32(extent.y)*.018);
            let hit=clamp(pix+shift,vec2i(0),extent-vec2i(1));
            let z=textureLoad(sceneDepth,hit,0);
            let uv=select(hit,pix,z>v.clip.z||z<depth*.5);
            let cover=textureLoad(background,uv,0).rgb;
            return vec4f(mix(sea,cover,window*(1.-smoothstep(45.,120.,gap))),1.);
          }
        }
        return vec4f(sea,1.);
      }
      let cap=normalize(vec3f(0.,1.,0.)+.8*seaNormal(p.xz,t));
      let mu=dot(-eye,cap);
      let shine=smoothstep(.6,.74,mu)*vec3f(.14,.86,1.58)*(.2+day);
      return vec4f(immerse(-eye,dist,shine),1.);
    }
    var bed=v.uv.z;
    // Flight uses a coarse mesh. Reconstruct the vertical depth from the
    // actual opaque seabed where it is in view. Reversed Z is proportional
    // to inverse distance along the same view ray. Ice has its own shelf.
    if(spectral&&f.flags.w!=2.&&dist<960.&&f.eye.y>52.&&eye.y>.09&&textureDimensions(background).x>1u){
      let solidZ=textureLoad(sceneDepth,vec2i(v.clip.xy),0);
      let depth=clamp((f.eye.y-p.y)*(v.clip.z-solidZ)/max(solidZ,.0000001),0.,90.);
      let coverage=smoothstep(52.,75.,f.eye.y)*smoothstep(.09,.31,eye.y)*(1.-smoothstep(620.,960.,dist));
      bed=mix(bed,p.y-depth,coverage);
    }
    let deepMix=select(0.,smoothstep(2.,11.,.6-bed),spectral);
    seaHaze=deepMix;
    if(deepMix>=1.&&(f.flags.w!=2.||dist>540.)&&altitude==0.){
      let colour=openSea(p,v.uv.xy,lit);
      let wake=rotorWash(p);
      return vec4f(suitReflection(p,normalize(n+seaNormal(p.xz,t)),eye,mix(colour,vec3f(1.44,1.64,1.79)*(.08+day),wake)),1.);
    }
    let surfaceN=n;
    let slope=length(n.xz);
    let rush=select((1.-coast)*smoothstep(.11,.52,slope),1.,kind==5.);
    let falls=kind==5.;
    let q=p.xz+vec2f(.71,.95)*p.y;
    var swell=seaNormal(q,t);
    let windPatch=noise(p.xz*.009+vec2f(.012,-.015)*t);
    let fineScale=1.-smoothstep(110.,940.,dist);
    let currents=vec2f(noise(q*.064+vec2f(.08,-.11)*t),noise(q.yx*.093+vec2f(-.06,.04)*t))-.5;
    swell=swell*(.27+.73*fineScale)*(.53+.72*windPatch)+vec3f(currents.x,0.,currents.y)*.11;

    if(f.flags.y>=2. && dist<900. && coast<1.){
      let turbulence=vec2f(fbm(q*2.6+vec2f(.51,-.73)*t),fbm(q.yx*2.3+vec2f(.23,.58)*t))-.5;
      swell+=vec3f(turbulence.x,0.,turbulence.y)*.25*(1.-coast)*fineScale;
    }
    let fineRipple=1.-smoothstep(12.,85.,dist)*(1.-smoothstep(.08,.35,abs(eye.y)));
    let micro=relief(q*.193+vec2f(t*.029,-t*.061)+swell.xz*.04,log2(max(1.,dist*.24)));
    n=normalize(n+swell*(.22+1.48*k)*(.35+.65*fineRipple)+vec3f(micro.g-.5,0.,micro.b-.5)*.4*fineRipple);
    // Orient wave faces toward the air even at grazing angles. Reflections use both sides.
    if(!falls&&n.y<0.){n=-n;}
    let fres=.025+.975*pow(1.-clamp(abs(dot(eye,n)),0.,1.),4.);
    let sky=air(reflect(-eye,n));
    let spark=pow(max(dot(n,halfV),0.),740.)*8.+pow(max(dot(n,halfV),0.),98.)*.32;
    // The depth channel comes from the edited seabed. At a receding front
    // the shell of microbubbles stays behind over the newly exposed sand.
    let mountain=kind==13.;
    let waterDepth=select(select(4.,max(0.,v.uv.z),mountain),max(0.,p.y-bed),ocean||kind==15.);
    let lod=log2(max(1.,dist*.054));
    let foamUV=p.xz+vec2f(.22,-.71)*t;
    let film=fbm(q*.39+vec2f(t*.17,-t*.43));
    let eddy=relief(foamUV*.061+.058*film,lod-1.);
    var spray=relief(foamUV*.341+eddy.gb*.021+film*.064,lod+.25);
    // Drift the surface texture down the changing head gradient. Two
    // overlapping short traces avoid stretching or a visible reset as a
    // new bank opens. Keep flat pools and the sea on their own motion.
    let stream=select(0.,smoothstep(.024,.32,slope)*(1.-smoothstep(110.,320.,dist)),kind==15.&&!ocean);
    if(stream>0.){
      let phase=fract(t*.92);
      let drift=surfaceN.xz*(.82/(.14+slope));
      let origin=p.xz*.32+eddy.gb*.044+currents*.053;
      let a=relief(origin-drift*phase,lod+.25);
      let b=relief(origin-drift*fract(phase+.5),lod+.25);
      spray=mix(spray,mix(a,b,abs(phase*2.-1.)),stream);
    }
    let froth=mix(eddy.a,spray.a,.52);
    let turbulence=clamp(.22+froth*.76+1.24*(spray.r-.42)+.57*(film-.48),.03,1.);
    let crest=smoothstep(.74,1.,film+(.948-n.y)*1.54);
    let lace=smoothstep(.26,.75,turbulence)*(.34+.6*spray.a+.21*eddy.a);
    let grazing=pow(max(0.,1.-abs(eye.y)),2.);
    // Only contact, spilling sheets and coastal breakers use bubble grain.
    // Read the same opaque depth as refraction, including freshly dug rock.
    let extent=vec2i(textureDimensions(background));
    let refracting=!falls && extent.x>1 && dist<680.;
    let pix=vec2i(v.clip.xy);
    var column=0.;
    if(refracting){
      let groundZ=textureLoad(sceneDepth,pix,0);
      column=clamp((v.clip.z-groundZ)/max(v.clip.z,.000001)*dist,0.,42.);
    }
    let atEdge=refracting&&dist<330.&&column<1.28;
    let spilling=rush>.002&&dist<1100.;
    var bubblesAtSurface=0.;
    if(ocean||atEdge||spilling){
      let surgeUV=p.xz+vec2f(-.26,.84)*t+currents*.59;
      bubblesAtSurface=textureSampleLevel(grainMap,swellSampler,surgeUV*.182+eddy.gb*.088,max(0.,lod)).a;
    }
    var body=mix(vec3f(.006,.339,.328),vec3f(.004,.163,.181),smoothstep(.35,6.,waterDepth));
    var foam=k*(crest*.18+select(0.,.14*lace*(1.-smoothstep(.02,.46,waterDepth)),mountain||kind==15.));
    foam=max(foam,stream*.4*smoothstep(.38,.77,spray.a*.44+spray.r*.6)*lace);
    var offshore=0.;
    var through=1.;
    // The inlet shares the river mesh. Keep its continuous blend, but skip
    // reef noise and the breaker train where their weight is exactly zero.
    if(ocean){
      let coastalNoise=fbm(p.xz*.042+currents*.34);
      let phase=shorePhase(select(p.xz,v.uv.xy,kind==4.),t);
      let ride=sin(phase+(coastalNoise-.5)*1.24+currents.y*.69);
      let reef=fbm(p.xz*.029+noise(p.xz*.075)*.57);
      let reefMask=smoothstep(.493,.72,reef+.105*(eddy.r-.5));
      let lagoon=vec3f(.006,.391,.391)*(1.-reefMask*.81);
      let deep=vec3f(.004,.064,.116);
      let shallow=vec3f(.078,.58,.556);
      let sea=mix(mix(shallow,lagoon,smoothstep(.26,5.8,waterDepth)),deep,smoothstep(3.,21.,waterDepth));
      offshore=coast*smoothstep(6.,22.,waterDepth);
      let coastalBody=mix(sea,vec3f(.014,.31,.39),offshore*.52*smoothstep(.43,.86,coastalNoise+.27*(windPatch-.5)));
      body=mix(body,coastalBody,coast);
      let shoaling=(1.-smoothstep(1.6,9.,waterDepth))*smoothstep(.17,.55,coastalNoise)*k;
      let runup=1.-smoothstep(.0,.36,waterDepth+.124*(film-.52));
      let breaker=smoothstep(.61,1.02,ride*.88+.64*(film-.39)+.46*(eddy.r-.5))*shoaling;
      let curl=smoothstep(.836,1.093,ride*.94+.21*(film-.35)+.29*(spray.r-.45));
      let lip=curl*shoaling*(.32+.91*turbulence+.29*spray.a);
      let streaks=smoothstep(.19,.72,turbulence+film*.49-.33);
      let entrainment=clamp(.5+1.15*(film-.46)+.6*(eddy.r-.45)+.67*(bubblesAtSurface-.42),0.,1.);
      let raft=smoothstep(.36,.78,entrainment+.4*(spray.r-.47));
      let spent=smoothstep(.1,.93,sin(phase-.88+.93*(film-.5)))*shoaling;
      let rim=(1.-smoothstep(.06,1.3,waterDepth+.46*(coastalNoise-.5)))*k;
      let white=clamp(.17*crest*k+breaker*(.37*lace+.62*raft)+
        runup*k*(lace*.37+.15*streaks)+lip*(.44+.53*raft)+spent*raft*.34+rim*raft*.48,0.,.98);
      foam=mix(foam,white,coast);
      foam=max(foam,offshore*smoothstep(.66,.85,coastalNoise+.31*(film-.5))*lace*streaks*.72);
      through=1.-coast*shoaling*.27*smoothstep(.36,.93,ride)*grazing;
    }
    let water=body*(.86+.26*windPatch+.17*currents.x)*(.59+film*.44+.25*eddy.r);
    let wake=rotorWash(p);
    foam=max(foam,wake);
    // Broad sky response and small sun flashes through the capillary waves.
    let diffuseSky=sky*vec3f(.47,.78,.96)*(.35+grazing*.14+film*.27);
    let glint=pow(max(0.,dot(n,halfV)),194.)*.72;
    let glitter=(.025+.6*pow(max(0.,dot(n,normalize(vec3f(.12,.935,.31)))),16.))*pow(max(0.,(spray.r-.32)*1.47),4.);
    let glints=pow(clamp(eddy.g+spray.b*.76-.23,0.,1.),13.)*smoothstep(.16,.56,film)*mix(.086,.36,coast);
    let lightScale=(.1+.9*fineScale)*(.48+.64*windPatch);
    rgb=mix(water*(.09+day*.81)*(.44+.56*lit)*through,diffuseSky,fres*.86)+sun*((spark+glint+glitter)*lightScale+glints*k)*lit;
    if(!ocean){
      // Keep reflected flashes local and retain detail on shallow rock.
      rgb=rgb/(1.+.64*rgb);
    }
    rgb=mix(rgb,vec3f(1.52,1.67,1.76)*(.065+day)*(.57+.43*lit),foam);
    if(deepMix>0.){
      let foamLight=vec3f(1.44,1.64,1.79)*(.08+day);
      rgb=mix(rgb,mix(openSea(p,v.uv.xy,lit),foamLight,wake),deepMix);
    }
    alpha=clamp(.34+.62*smoothstep(.06,mix(1.65,3.8,coast),waterDepth)+fres*.74+foam,.24,1.);
    alpha=mix(alpha,1.,smoothstep(2.,7.,waterDepth));
    // Same-frame refraction. Reject foreground samples on the raised side of a rock.
    if(refracting){
      let limit=extent-vec2i(1);
      let warpUV=vec2i((n.xz*vec2f(1.,-.68)+.024*currents)*min(68.,column*29.)*f32(extent.y)/880.);
      let hit=clamp(pix+warpUV,vec2i(0),limit);
      let sampleUV=select(hit,pix,textureLoad(sceneDepth,hit,0)>v.clip.z);
      let bedLight=textureLoad(background,sampleUV,0).rgb;
      let penetration=exp(-vec3f(.39,.155,.105)*column);
      let caustic=pow(max(0.,1.-abs(eddy.g-spray.b)*5.),3.)*.37;
      let transmission=mix(bedLight*(.97+caustic*day),rgb,(1.-coast)*(.58+.24*film));
      // Opaque geometry gives an instantaneous contact contour for stones,
      // freshly excavated shores and hulls as the swash rises or drains.
      var optics=mix(rgb,transmission,penetration*(1.-fres)*(1.-foam)*.94);
      if(atEdge){
        let edgeband=(1.-smoothstep(.0,1.28,column))*(1.-smoothstep(90.,330.,dist));
        let contact=smoothstep(.42,.86,.58*spray.r+.32*eddy.g+.33*bubblesAtSurface+.11*sin(column*11.-2.*t));
        let laceContact=edgeband*contact*mix(.05,1.,coast);
        optics=mix(optics,vec3f(1.32,1.49,1.56)*(.06+day),laceContact*.86);
      }
      if(dist<540.){
        let mir=clamp(pix+vec2i(warpUV.x*2,-max(1,i32(column*9.))+warpUV.y),vec2i(0),limit);
        let reflected=textureLoad(background,mir,0).rgb;
        let mirror=select(1.-offshore*.83,1.,f.flags.w==2.);
        let reflectivity=smoothstep(.015,.88,fres)*.52*(1.-foam)*mirror*(1.-smoothstep(330.,540.,dist));
        optics=mix(optics,reflected,reflectivity);
      }
      let useCoast=select(1.-deepMix,1.,f.flags.w==2.);
      rgb=mix(rgb,optics,useCoast);
      alpha=mix(1.,alpha,smoothstep(540.,680.,dist));
    }
    if(!falls){rgb=suitReflection(p,n,eye,rgb);}
    if(spilling){
      let across=normalize(surfaceN.xz+vec2f(.0001));
      let tangent=vec3f(across.y,0.,-across.x);
      let speed=select(.65,1.,falls);
      let age=select(-p.y*.089,v.uv.y,falls);
      let travel=age-speed*t;
      let level=max(0.,log2(max(2.2,dist*.116)));
      let wind=fbm(q*.36+vec2f(.14*travel,travel))-.5;
      let trail=vec2f(.084*wind,.08*wind);
      let shear=smoothstep(.13,.78,slope);
      let alongX=fallGrain(vec2f(.09*p.x,travel)+trail,level,shear);
      let alongZ=fallGrain(vec2f(.09*p.z,travel)+trail,level,shear);
      let detail=mix(alongX,alongZ,across.x*across.x);
      let ripple=(spray.gb-.5)*.14;
      let wave=detail.xy+ripple;
      let face=normalize(surfaceN+tangent*wave.x*1.46+cross(surfaceN,tangent)*wave.y*1.4);
      let scatter=pow(1.-min(1.,abs(dot(eye,face))),3.);
      let light=pow(max(0.,dot(face,halfV)),78.);
      // Keep clear tongues between the bubble trails. At the toe, advect
      // the broken foam across the pool rather than stretching it at y=0.
      let tongues=fbm(q*.17+vec2f(.31*travel,.64*travel));
      let damping=smoothstep(.19,.60,slope);
      let entrained=.035+.19*shear+.74*wind+.2*detail.w+.85*(tongues-.43);
      let aeration=smoothstep(.24,.82,.54*entrained+mix(.8*spray.r,detail.z,damping));
      let bubbles=smoothstep(.32,.76,spray.a*.34+bubblesAtSurface*.41+detail.w*.47);
      let glaze=air(reflect(-eye,face))*(.17+.31*scatter);
      let glass=mix(rgb,vec3f(.016,.20,.24)*(.08+day),.55)+glaze+sun*light*.31;
      let veil=mix(vec3f(.16,.46,.49),vec3f(1.04,1.30,1.37),.22+.78*bubbles);
      let frothLight=veil*(.09+.91*day)*(.59+.41*lit);
      let rolling=smoothstep(.09,.36,slope)*(1.-smoothstep(.41,.78,slope));
      let breakers=smoothstep(.36,.83,.46*film+.38*spray.r+.31*detail.w+.21*wind);
      let sheet=mix(mix(rgb,glass,damping),frothLight,max(aeration,rolling*breakers*.68));
      rgb=mix(rgb,sheet,rush*(1.-smoothstep(750.,1100.,dist)));
      if(falls){alpha=.48+.49*aeration;}
    }
  }else if(kind!=3.){
    if(f.flags.w==2.&&(kind==18.||kind==1.||kind==7.)){
      // Filter in metres per pixel, including grazing views across the
      // pack. The 512 px relief map carries its own mip chain.
      let footprint=dist*f.lens.x/max(.24,abs(dot(n,eye)));
      let lod=log2(max(1.,32.*footprint));
      let close=1.-smoothstep(.14,1.4,footprint);
      let q=p.xz+vec2f(.31,-.53)*p.y;
      let drift=mix(fbm(q*.014),.5,smoothstep(2.,14.,footprint));
      if(kind==18.){
        // The sheet already has a weather coat in its vertex tint.
        // Keep its fine wind scour separate from exposed vertical seams.
        let cliff=1.-smoothstep(.37,.91,abs(n.y));
        if(cliff<1.){
          let snow=relief(p.xz*vec2f(.041,.060)+vec2f(.23,-.37)*drift,lod);
          let scour=smoothstep(.5,.82,drift+.13*(snow.r-.5));
          base=mix(base,vec3f(.38,.55,.63),.25*scour)*(.91+.18*snow.r);
          n=normalize(n+vec3f(snow.g-.5,0.,snow.b-.5)*.16*close);
        }
        if(cliff>0.){
          let offset=vec2f(.006*p.y+.18*drift,p.y*.017);
          let a=relief(vec2f(p.x*.068,0.)+offset,lod);
          let b=relief(vec2f(p.z*.068,0.)+offset,lod);
          let grain=mix(a,b,abs(n.x));
          let seam=(1.-smoothstep(.12,.42,grain.r))*close;
          let depth=smoothstep(-3.,17.,p.y+4.*(drift-.5));
          let glass=mix(vec3f(.055,.19,.29),vec3f(.27,.48,.61),depth);
          let rime=mix(vec3f(.28,.49,.59),vec3f(.78,.85,.9),depth);
          let wall=mix(glass,rime,smoothstep(.13,.83,grain.r+.36*(drift-.5)));
          base=mix(base,wall*(1.-.17*seam),cliff);
          n=normalize(n+vec3f(a.g-.5,grain.b-.5,b.g-.5)*.36*cliff*close);
        }
        rough=mix(.74,.37,cliff);
      }else{
        // Decide where snow settles on the geometric slope, before adding
        // mineral normals. Tiny changes in shading cannot uncover rock.
        let grain=relief(q*.055+vec2f(.26,-.19)*drift,lod);
        let slope=smoothstep(.37,.81,n.y+.25*(drift-.5)+.10*close*(grain.r-.5));
        let coat=select(0.,clamp(v.uv.z,0.,1.),kind==1.);
        let cover=mix(slope,1.,coat);
        let rock=mix(vec3f(.076,.091,.113),vec3f(.27,.28,.29),.61*grain.r+.39*drift);
        let snow=mix(vec3f(.54,.63,.72),vec3f(.79,.84,.88),drift+.19*coat);
        base=mix(rock,snow,cover)*(.94+.12*grain.r);
        n=normalize(n+vec3f(grain.g-.5,grain.r-.5,grain.b-.5)*mix(.54,.16,cover)*close);
        rough=mix(.64,.83,cover);
      }
    }else if(kind==18.){
      let cliff=1.-smoothstep(.37,.91,abs(n.y));
      let lod=log2(max(1.,dist*.078));
      // Independent projections keep the striations vertical even when a
      // face runs along a diagonal. Dense blue ice shows through the snow.
      let drift=fbm(p.xz*.044+vec2f(.018,-.033)*p.y);
      let offset=vec2f(.059*p.y+.81*drift,p.y*.25);
      let a=vec2f(p.x,0.)+offset;
      let b=vec2f(p.z,0.)+offset;
      let grain=mix(relief(a*.23,lod),relief(b*.23,lod),abs(n.x));
      let chalk=mix(fbm(a*.46),fbm(b*.46),abs(n.x));
      let vein=mix(fbm(a*vec2f(.18,.036)),fbm(b*vec2f(.18,.036)),abs(n.x));
      let fissure=abs(vein+.11*(grain.r-.5)+.07*(chalk-.5)-.437);
      let fracture=1.-smoothstep(.001,.025,fissure);
      let edge=smoothstep(.36,.79,grain.r*.45+chalk*.55+vein*.22-.25*fracture);
      let depth=smoothstep(-2.,18.,p.y+5.*(drift-.5));
      let clear=mix(vec3f(.008,.071,.24),vec3f(.042,.41,.89),depth);
      let salt=mix(vec3f(.17,.56,.78),vec3f(1.61,1.86,2.02),depth);
      // Project snow and pressure cracks onto the plane of the floes.
      // Keep the vertical ice grain confined to exposed faces.
      let snow=relief(p.xz*.085+vec2f(drift*.69,-drift*.33),lod);
      let strain=fbm(p.xz*vec2f(.045,.026)+.36*drift);
      let fiss=1.-smoothstep(.0,.028,abs(strain+.12*(snow.r-.5)-.446));
      let melt=smoothstep(.51,.73,drift+.19*(snow.r-.5));
      let sheet=mix(base*(.85+.31*snow.r),vec3f(.056,.52,.79),.26*fiss*melt+.57*melt);
      base=mix(sheet,mix(clear,salt,edge)*( .46+.65*chalk)*(1.-.54*fracture),cliff);
      let detail=mix(snow,grain,cliff);
      n=normalize(n+vec3f(detail.g-.5,detail.r-.5,detail.b-.5)*(.08+.78*cliff));
      rough=mix(.52,.24,cliff);
    }else if(kind==1.||kind==7.){
      let weight=pow(abs(n),vec3f(4.));
      let w=weight/max(.001,weight.x+weight.y+weight.z);
      let q=p.xz+vec2f(.58,1.2)*p.y+smoothstep(.11,.49,1.-n.y)*vec2f(.36,-.41)*sin(.22*p.y+.13*p.z-.061*p.x);
      let far=fbm(q*.043);
      let small=fbm(q*1.32);
      var grain=.5;
      if(dist<135.){grain=mix(noise(q*14.),.5,smoothstep(30.,135.,dist));}
      let cliff=select(smoothstep(.075,.42,1.-n.y),1.,kind==7.);
      let layer=abs(fract(p.y*.38+q.x*.043+small*.24+far*1.1)-.5);
      var chips=.5;
      if(cliff>.1 && dist<450.){
        let r=p*.34+small*.17;
        chips=dot(w,vec3f(fbm(r.zy),fbm(r.xz),fbm(r.xy)));
      }else if(cliff>0.||dist<165.||f.flags.w==4.){
        // Even flat terrain can expose rock through lava.
        chips=fbm(q*.31+far*1.2);
      }
      let vein=smoothstep(.008,.064,layer);
      let rock=mix(vec3f(.042,.056,.067),vec3f(.29,.262,.221),smoothstep(.09,.91,chips+small*.18-.09))*(.66+.34*vein);
      let moss=vec3f(.033,.113,.018);
      let breakup=smoothstep(.392,.655,small*.4+far*.6);
      let sand=vec3f(.82,.68,.48);
      if(f.flags.w==0. && p.z>2940.){
        let shore=3710.+180.*sin(p.x/480.)+80.*sin(p.x/127.);
        let lush=mix(moss*.61,base,far*.095);
        let beach=mix(sand*(.62+.38*smoothstep(.6,2.2,p.y)),lush,smoothstep(3.,10.,p.y+far*2.));
        base=mix(base,beach,smoothstep(shore-480.,shore-195.,p.z));
      }
      if(f.flags.w==0. && p.z< -2048.){base=mix(base,mix(vec3f(.015,.061,.022),vec3f(.086,.16,.037),far),smoothstep(2048.,2400.,-p.z));}
      let wall=select(mix(rock,moss,breakup*.8*max(n.y,0.)),v.tint.rgb*(.56+.8*chips),f.flags.w==7.);
      base=mix(base,wall,cliff);
      if(f.flags.w==0. && p.z>3300. && p.y<1.35){ base*=.67+.33*smoothstep(.45,1.35,p.y); }
      var broad=.5;
      if(dist>400.){broad=fbm(p.xz*.0037);}
      let field=mix(.12+.53*far+.71*small+.36*grain,.54+.46*far+.62*broad,smoothstep(400.,1950.,dist));
      base*=field;
      if(cliff>.035){
        // Triplanar mineral grains prevent stretches on vertical faces.
        let mip=log2(max(dist*.066,1.));
        let stone=p*vec3f(.055,.078,.061)+vec3f(.075*far,.024*small+.04*far,.026*chips);
        let a=relief(stone.zy,mip);let b=relief(stone.xz,mip);let c=relief(stone.xy,mip);
        let strata=a*w.x+b*w.y+c*w.z;
        let finePos=vec3f(p.z*.62+p.x*.24,p.y*.66+p.x*.19,p.x*.55-p.y*.24);
        let fine=relief(finePos.xy+.05*strata.r,mip+1.3)*w.x+relief(finePos.zx+.05*strata.r,mip+1.3)*w.y+relief(finePos.yz+.05*strata.r,mip+1.3)*w.z;
        let mantle=smoothstep(.49,.729,far*.57+strata.r*.26+.247*max(n.y,0.)+.19*(small-.52)-.04*layer);
        let rockTone=.39*strata.r+.35*chips+.26*far;
        let wetRock=mix(vec3f(.028,.061,.086),vec3f(.413,.37,.313),smoothstep(.22,.84,rockTone));
        let lichen=mix(vec3f(.016,.054,.022),vec3f(.09,.17,.025),smoothstep(.32,.78,fine.r+.25*far));
        let humid=select(0.,1.,f.flags.w==0.||f.flags.w==5.||f.flags.w==6.);
        let mossMask=humid*smoothstep(.14,.87,mantle*(.69+.47*small))*.79*select(1.,smoothstep(1.,12.,p.y),p.z>2600.);
        let seam=1.-smoothstep(.153,.317,strata.r);
        let stoneColor=select(wetRock,mix(v.tint.rgb,wetRock,.22),kind==1.);
        let patina=mix(stoneColor,lichen,mossMask*.63)*(.26+.39*strata.r+.91*fine.r)*(1.-.27*seam);
        base=mix(base,patina*(.76+.24*vein),cliff*.99);
        let reliefNormal=vec3f((c.g-.5)*w.z+(b.g-.5)*w.y,(a.b-.5)*w.x+(c.b-.5)*w.z,(a.g-.5)*w.x+(b.b-.5)*w.y);
        n=normalize(n+reliefNormal*cliff*.82+vec3f(fine.g-.5,fine.b-.5,fine.r-.5)*cliff*.42);
        rough=mix(rough,.55+.34*mossMask,cliff);
      }
      if(((f.flags.w==0. && p.z>3040.)||f.flags.w==6.) && kind==1. && p.y<5.){
        let detail=relief(p.xz*.21,log2(max(1.,dist*.23)));
        let fine=relief(p.xz*1.16,log2(max(1.,dist*1.02)));
        let fleck=noise(q*53.);
        let pits=smoothstep(.65,.86,grain*.55+fleck*.45);
        base*=mix(.46+.51*fine.r+.21*detail.r+.34*fleck-.73*pits,1.,smoothstep(9.,48.,dist));
        n=normalize(n+vec3f(detail.g-.5,0.,detail.b-.5)*.18);
        let margin=3710.+180.*sin(p.x/480.)+80.*sin(p.x/127.);
        let surge=shorePhase(p.xz,t);
        let swash=.81+.48*sin(surge-.49)-.091*cos(surge*2.)+.104*sin(p.x*.31-p.z*.145+1.24*t)+.21*(small-.5);
        let beach=select(smoothstep(-16.,5.,p.z-margin),1.,f.flags.w==6.)*(1.-cliff);
        // Retain the last up-rush, decaying through the receding half cycle.
        var recent=swash;
        for(var sample=1;sample<=5;sample++){
          let lag=f32(sample)*.59;
          let prev=surge-lag;
          recent=max(recent,.81+.48*sin(prev-.49)-.091*cos(prev*2.)-.071*lag);
        }
        // A negative channel marks measured wetness in a finite coastal
        // cell. An intact bank must hide the procedural run-up behind it.
        let managed=v.uv.z<0.;
        let wet=select(beach*(1.-smoothstep(recent+.03,recent+.41,p.y+.16*detail.r)),clamp(-v.uv.z-1.,0.,1.),managed);
        rough=mix(rough,.14,wet);
        base*=1.-.36*wet;
        let run=select(beach*(1.-smoothstep(swash-.06,swash+.057,p.y)),0.,managed);
        let left=relief(p.xz*.36+vec2f(0.,t*.12)+.045*small,log2(max(1.,dist*.38)));
        let trace=1.-smoothstep(.0,.12,abs(p.y-swash+.035));
        let bubbles=clamp(.06+left.a*.43+detail.a*.39+2.16*(left.r-.51)+.46*trace+.34*(small-.44),0.,1.);
        let tide=mix(vec3f(.17,.27,.255),vec3f(.96,1.,.97),bubbles);
        base=mix(base,tide,run*(.39+.54*bubbles));
        base=mix(base,vec3f(.038,.146,.112),smoothstep(.32,6.,-p.y)*.41);
      }
      if(f.flags.w==0. && p.z< -2050. && kind==1.){
        base*=mix(vec3f(.3,.43,.37),vec3f(.82,.92,.69),smoothstep(.12,.8,far+small*.21));
      }
      if(f.flags.w==4. && kind==1.){
        base=mix(v.tint.rgb,rock*vec3f(.64,.36,.44),cliff)*(.64+.47*chips);
      }
      // Bedding crosses triangle edges in world metres. Break the seams
      // with local weathering and fade their fine detail in the distance.
      if(kind==1. && cliff>.035 && dist<690.){
        let exposure=cliff*(1.-smoothstep(260.,690.,dist));
        let fold=p.y+.08*p.x-.034*p.z+2.6*sin(dot(p.xz,vec2f(.039,.019)))+.34*sin(dot(p.xz,vec2f(.12,.2)));
        let face=vec2f(dot(p.xz,vec2f(.71,.74)),p.y);
        let cleft=relief(face*vec2f(.026,.011)+vec2f(.02*chips,.023*far),log2(max(1.,dist*.046)));
        let course=fold+4.3*(far-.5)+1.37*(chips-.5)+.55*(small-.5)+.86*(cleft.r-.5);
        let hard=smoothstep(.17,.8,noise(vec2f(course*.32,far+.72*chips)));
        let split=fract(course*.18+.23*sin(course*.43))-.5;
        let lip=1.-smoothstep(.01,.147+.096*(1.-hard),abs(split));
        let wear=smoothstep(.22,.74,far+.85*(chips-.5)+.48*(cleft.r-.5));
        let fracture=1.-smoothstep(.14,.405,cleft.r+.23*(small-.5));
        let oxide=mix(vec3f(.66,.48,.35),vec3f(1.34,1.28,1.19),hard);
        let tone=select(mix(vec3f(.58),vec3f(1.25),hard),oxide,f.flags.w==0.||f.flags.w==1.||f.flags.w==5.);
        let ledge=.91+.22*cleft.r-.46*lip*wear-.57*fracture;
        base*=mix(vec3f(1.),tone*max(.23,ledge),exposure);
        n=normalize(n+exposure*vec3f(.29*(cleft.g-.5),lip*wear*split*3.,.29*(cleft.b-.5)));
      }
      n=normalize(n+vec3f(grain-.5,small-.5,chips-.5)*(.23+cliff*.59)*(1.-smoothstep(12.,165.,dist)));
    }
    if(kind==20.||kind==34.){
      // The large sedimentary units and near-surface soil are coloured at
      // their world coordinates. Warp the mineral relief on a different
      // scale, with small inclusions that fall away across a large room.
      let weight=pow(abs(n),vec3f(4.));
      let w=weight/max(.001,weight.x+weight.y+weight.z);
      let fold=p.y-.085*p.x+.04*p.z;
      let q=vec2f(p.x+.68*p.z,fold-.19*p.z);
      let drift=fbm(q*.017);
      let flake=fbm(vec2f(q.x*.067,fold*.146)+drift*1.35);
      let stone=p*vec3f(.0093,.0147,.0111)+vec3f(.22*drift,.07*flake+.13*drift,.21*drift);
      let mip=log2(max(1.,dist*.012));
      let a=relief(stone.zy,mip);let b=relief(stone.xz,mip);let c=relief(stone.xy,mip);
      let mineral=a*w.x+b*w.y+c*w.z;
      let close=1.-smoothstep(35.,180.,dist);
      let detail=relief(vec2f(.31*p.z+.22*p.x,.34*fold-.16*p.x)+.27*mineral.r,mip+1.2);
      let joint=(1.-smoothstep(.09,.36,mineral.r))*smoothstep(.26,.71,drift);
      // A calcite lens follows the dip, pinches out and never tiles.
      let ridge=fbm(vec2f(q.x*.018,fold*.061)+drift+.14*flake);
      let lens=(1.-smoothstep(.016,.125,abs(ridge-.52)))*smoothstep(.31,.68,drift);
      let tone=.53+.39*mineral.r+.47*flake-.25*joint+.09*lens+.77*close*(detail.r-.5);
      base=v.tint.rgb*tone;
      if(kind==20.){base/=max(.28,v.uv.x);}
      let bump=vec3f((c.g-.5)*w.z+(b.g-.5)*w.y,(a.b-.5)*w.x+(c.b-.5)*w.z,(a.g-.5)*w.x+(b.b-.5)*w.y);
      n=normalize(n+.42*bump+.29*close*vec3f(detail.g-.5,detail.b-.5,detail.r-.5));
    }
    if(kind==16.){
      let canopy=fbm(p.xz*.47+p.y*.19);
      base*=vec3f(.54,.88,.59)*(.29+1.22*canopy);
      n=normalize(n+vec3f(.24*canopy,.86,.19));
    }
    if(kind==11.||kind==12.){
      let detail=relief((p.xz+vec2f(p.y*.34,p.y*.71))*.16,log2(max(1.,dist*.17)));
      let twig=detail.r-.5;
      let vein=relief((p.xz+vec2f(p.y*.44,p.y*.09))*.3,log2(max(1.,dist*.24)));
      if(kind==12. && detail.r+.34*vein.r<.61 && base.g>base.r){discard;}
      let leaf=clamp((base.g-base.r)*16.,0.,1.);
      base*=mix(vec3f(.34,.38,.33),vec3f(1.31,1.29,.91),clamp(.51+twig*1.92,.04,1.));
      base*=mix(vec3f(.71,.7,.6),vec3f(.67,.83,.75),leaf);
      n=normalize(n+vec3f(detail.g-.5,.39*leaf,detail.b-.5)*.82);
      if(kind==12.&&leaf>.2){base*=vec3f(.43,.5,.57)*(.69+.92*vein.r); n=normalize(vec3f(n.x*.32+detail.g-.5,.56+.31*leaf+vein.r-.5,n.z*.32+detail.b-.5));}
      if(n.y<0. && leaf>.3){n=-n;}
      rough=.73;
    }

    if(kind==34.){
      // Asteroid strata. Local variation at three scales keeps vertical
      // cavern walls and broken ridges readable across a long approach.
      if(!front){n=-n;}
      let axis=abs(n);
      let pitch=select(select(p.xy,p.zy,axis.x>axis.z),p.xz,axis.y>=max(axis.x,axis.z));
      let lod=log2(max(1.,dist*.019));
      let stone=relief(pitch*.013,lod);
      let cracks=relief(pitch*.072+.036*stone.gb,lod+2.);
      let grit=relief(pitch*.65+.09*cracks.gb,lod+4.);
      let stratum=abs(sin(p.y*.42+p.x*.073+p.z*.083+stone.r*3.+cracks.r*.6));
      let lamina=smoothstep(.62,.93,stone.r*.61+.37*cracks.r+.21*stratum);
      let seam=smoothstep(.49,.82,cracks.a+.21*stone.r);
      let shade=.35+stone.r*.65+cracks.r*.44+grit.r*.4;
      base*=mix(vec3f(.53,.61,.73),vec3f(1.23,1.12,.87),lamina)*shade*(1.-.56*seam);
      n=normalize(n+vec3f(cracks.g-.5,stone.b-.5,cracks.b-.5)*.88+vec3f(grit.gb-.5,grit.r-.5)*.4);
      rough=.83;
    }
    if(kind==25.){
      let uv=(p.xz+vec2f(p.y*.56,p.y*.83));
      let grain=relief(uv*.35,log2(max(1.,dist*.17)));
      let chip=relief(uv*1.15,log2(max(1.,dist*.45)));
      let stratum=abs(fract(p.y*2.7+p.x*.29+grain.r*.85+chip.r*.29)-.5);
      let veins=.64+.36*smoothstep(.008,.065,stratum);
      base*=veins*(.28+grain.r*.8+chip.r*.62);
      n=normalize(n+vec3f(grain.g-.5,chip.b-.5,grain.b-.5)*.65);
    }
    let diffuse=max(.0,dot(n,l));
    let amb=mix(vec3f(.107,.093,.088),vec3f(.32,.429,.57),.5+.5*n.y);
    if(kind==0.&&metallic>.05){
      let rain=f.weather.w*(1.-smoothstep(f.deck.x,f.deck.x+f.deck.y,p.y))*f.groundLight.a;
      let film=rain*smoothstep(-.25,.8,n.y);
      rgb=hullLight(p,n,eye,halfV,base*(1.-.09*film),metallic,rough*(1.-.33*film),lit,sun)+base*v.mat.w;
    }else{
      let shine=pow(max(dot(n,halfV),0.),mix(220.,4.,rough*rough));
      let refl=mix(vec3f(.036),base,metallic);
      rgb=base*(.042+amb*day+sun*diffuse*lit)*(1.-metallic*.56)+refl*(shine*sun*lit*(2.8-rough*2.)+metallic*air(reflect(-eye,n))*.52)+base*v.mat.w;
    }
    if(kind==26.&&f.flags.z>0.){rgb+=base*vec3f(1.1,.63,.58)*day;}
    // Diffuse wash from the carrier's luminous overhead panels.
    rgb+=base*vec3f(.91,1.12,1.29)*f.lens.w*(.72+.28*n.y);
    if(kind==20.){
      // A sealed room receives no directional sun, even outside the
      // shadow map. The low, cool adaptation level keeps ledges legible.
      let opening=clamp((v.uv.x-.28)/.72,0.,1.);
      let sky=clamp(v.uv.y,0.,1.);
      let cover=vec3f(.072,.086,.106)*(.96+.38*n.y);
      let scatter=(amb+vec3f(.18,.195,.215))*opening*day;
      rgb=base*(cover+scatter+sun*diffuse*lit*sky*sky);
    }
    if(kind==11.||kind==12.){rgb+=base*sun*.35*pow(max(0.,dot(-eye,l)),2.)*lit;}
    if(kind==32.){
      if(v.uv.z>0.){
        // Transmission through the two-sided leaf surface, including
        // violet foliage. The bark receives no artificial night light.
        rgb+=base*sun*(.1+.28*pow(max(0.,dot(-eye,l)),2.))*lit;
      }else{rgb-=base*v.mat.w;}
    }
    if(f.strikeFoot.w>0.||f.strikeChannel.w>0.){
      let foot=dischargeLight(p,n,f.strikeFoot,235.);
      let channel=dischargeLight(p,n,f.strikeChannel,460.);
      rgb+=base*(vec3f(1.,.88,.76)*foot+vec3f(.41,.61,1.)*channel);
    }
    for(var i=0;i<8;i++){
      let lamp=f.lamps[i*2];if(lamp.w<=0.){break;}
      let delta=lamp.xyz-p;let d=length(delta);
      let light=f.lamps[i*2+1];
      let energy=lamp.w*max(0.,1.-d/light.w)/max(d*d,1.);
      rgb+=base*light.rgb*max(.0,dot(n,normalize(delta)))*energy;
    }
  }else{rgb*=1.38;}
  if(f.floodlights[0].lens.w>0.&&kind!=3.){
    rgb+=select(base,.2*rgb+vec3f(.018,.055,.067),liquid)*galleryLight(p,n);
  }
  if(f.road[0].axis.w>0.&&kind!=3.){
    var driving=vec3f(0.);
    for(var i=0;i<3;i++){
      if(f.road[i].axis.w<=0.){break;}
      driving+=roadLight(f.road[i],p,n);
    }
    rgb+=select(base,.15*rgb+vec3f(.01,.036,.045),liquid)*driving;
  }
  if(f.flags.z>0.){
    let a=p.xz*1.24+fbm(p.zx*.56+t*.44)*2.5;
    let ray=pow(.5+.5*cos(a.x+sin(a.y*1.47+t)+t)*cos(a.y+sin(a.x+t*.39)),5.)*2.4;
    let ambient=exp(-min(200.,f.lens.z)*.014);
    rgb*=mix(vec3f(1.),vec3f(.68,.94,1.)*(.81+.27*ray),smoothstep(0.,7.,f.lens.z))*ambient;
  }
  if(f.beam.w>2.5){
    rgb+=base*vec3f(.72,.93,1.)*searchlight(p,n);
  }
  if(((f.beam.w>0.&&f.beam.w<2.5)||f.crewBeams[0].centre.w>0.)&&dist<145.){
      var illumination=0.;
      var incident=f.axis.xyz;
      if(f.beam.w>0.&&f.beam.w<2.5){
        illumination=lampPair(p,n,f.beam.xyz,incident,f.beamOffset.xyz,f.beam.w>1.5);
      }
      for(var j=0;j<2;j++){
        let b=f.crewBeams[j];
        if(b.centre.w<=0.){break;}
        let lit=b.centre.w*lampPair(p,n,b.centre.xyz,b.axis.xyz,b.offset.xyz,true);
        if(lit>illumination){incident=b.axis.xyz;}
        illumination+=lit;
      }
      if(liquid){
        // Light the existing wave and transmission result. A white vertex
        // tint on a pool is not its albedo. Limit both lamps together.
        let fill=illumination/(2.5+illumination);
        let sheen=pow(max(0.,dot(reflect(incident,n),eye)),48.);
        rgb+=fill*(.58*rgb+vec3f(.009,.090,.105)+vec3f(.16,.22,.26)*sheen);
      }else{
        rgb+=base*vec3f(.85,1.36,1.58)*illumination;
      }
    }
  if(f.flags.z>0.){
    rgb=immerse(-eye,dist,rgb);
  }else{
    // Frostfall uses the same exponential squared density as Three's FogExp2.
    let depth=dist*f.haze.w;
    let mist=valleyMist(select(fog,1.-exp(-depth*depth),f.flags.w==2.),dist,p.z);
    let coastal=select(0.,smoothstep(2850.,3500.,f.eye.z),f.flags.w==0.);
    let maritime=select(coastal,1.,f.flags.w==2.||f.flags.w==6.);
    let landFog=select(f.haze.rgb,mix(f.haze.rgb,vec3f(.25,.43,.56)*day,.32),f.flags.w==0.);
    let tint=mix(landFog,vec3f(.41,.7,.98)*(.04+day),maritime*.91);
    // Keep landmarks registered through ascent. The slant path through
    // the atmosphere grows near the limb, even as the zenith turns black.
    let lower=mix(rgb,tint,mist*(1.-seaHaze));
    if(f.flags.w!=7. && altitude>0. && p.y<550.){
      let radial=clamp(arc/f.globe.z,0.,1.);
      let sunward=dot(normalize(p.xz-f.eye.xz+.001),l.xz);
      let sunlight=clamp(day*(.89+.44*sunward*sin(arc)),.06,1.);
      let rim=pow(radial,5.);
      let airlight=mix(vec3f(.04,.21,.50),vec3f(.28,.69,1.4),rim);
      var planet=rgb*(.68+.37*sunlight);
    if(kind==1.){
      let continental=mix(v.tint.rgb*vec3f(.74,.96,.87),vec3f(.012,.123,.23),smoothstep(.0,.07,v.tint.b-v.tint.g));
      planet=mix(planet,continental*sunlight,smoothstep(2000.,6400.,dist));
    }
      // The weather pass owns the deck. Never paint a second, moving
      // cloud pattern onto distant ground while the globe is fading.
      planet=mix(planet,airlight*sunlight,.06+.21*radial+.69*rim);
      rgb=mix(lower,planet,altitude);
    }else{rgb=lower;}
  }
  return vec4f(rgb,alpha);
}
