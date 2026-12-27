// The exit surface of each box covers the whole flame, even with the eye
// inside it. Clip against Gelatin's resolved, reversed depth in the fragment.
@group(0) @binding(12) var fireFuel:texture_3d<f32>;
@group(0) @binding(13) var fireFilter:sampler;
struct FireRay {
  @builtin(position) clip:vec4f,
  @location(0) end:vec3f,
  @location(1) @interpolate(flat) origin:vec3f,
  @location(2) @interpolate(flat) profile:vec4f,
}
@vertex fn vs_fire(@builtin(vertex_index) corner:u32,
    @location(0) root:vec4f,@location(1) shape:vec4f,@location(2) gust:vec4f,@location(3) slope:vec2f)->FireRay{
  let faces=array<u32,36>(0,2,3,0,3,1, 4,5,7,4,7,6, 0,1,5,0,5,4,
    2,6,7,2,7,3, 0,4,6,0,6,2, 1,3,7,1,7,5);
  let id=faces[corner];
  let q=vec3f(vec3u(id,id>>1u,id>>2u)&vec3u(1u));
  let anchor=projectGround(root.xyz,1.);
  let extent=vec3f(root.w,shape.x,root.w);
  let lean=vec3f(gust.x,0.,gust.y);
  let centre=vec3f(.5,0.,.5);
  // Neighbours sharing a fuel layer see different faces of the plume.
  // Rotate the inlet only. The slope and gust stay in world coordinates.
  let axis=vec2f(cos(shape.w),sin(shape.w));
  let yaw=mat2x2f(axis,vec2f(-axis.y,axis.x));
  let local=(q-centre)*extent;
  let foot=yaw*local.xz;
  let position=anchor+vec3f(foot.x,local.y+dot(foot,slope),foot.y)+lean*local.y;
  let delta=f.eye.xyz-anchor;
  let lift=(delta.y-dot(delta.xz,slope))/(1.-dot(lean.xz,slope));
  let horizontal=transpose(yaw)*(delta.xz-lean.xz*lift);
  let origin=vec3f(horizontal.x,lift,horizontal.y)/extent+centre;
  let range=length(delta)/max(.06,max(root.w,shape.x));
  let budget=mix(60.,15.,smoothstep(6.,65.,range))*(1.-.43*gust.w);
  let gain=shape.y*(1.-smoothstep(240.,400.,range));
  return FireRay(f.vp*vec4f(position,1.),q,origin,vec4f(gain,shape.z,shape.w-gust.z,budget));
}

// Each port uses one of three independent fuel fields stacked along z.
// Follow a parcel back to its release time so folds travel up the flame.
fn fireAge(height:f32)->f32{
  return .4*(sqrt(.5329+5.*max(0.,height))-.73);
}
fn fireParcel(p:vec3f,layer:f32,phase:f32)->vec2f{
  let roll=phase+13.*fireAge(p.y);
  let eddy=sin(vec3f(roll+9.*p.z,2.*roll+12.*p.x,roll-7.*p.x));
  let uv=p+eddy*vec3f(.074,.034,.071)*(.18+1.28*p.y);
  let border=.5/f32(textureDimensions(fireFuel).x);
  let z=(layer+clamp(uv.z,border,1.-border))/3.;
  let value=textureSampleLevel(fireFuel,fireFilter,vec3f(uv.xy,z),0.).rg;
  return vec2f(value.r*(1.+.22*eddy.y),value.g);
}

// Integrate a thin reaction layer across the interval. A point test
// misses a hot crossing between samples, especially on distant fires.
fn fireResponse(front:f32,b:f32)->vec2f{
  return vec2f(front,b)*inverseSqrt(front*front+b*b);
}
fn fireSheet(change:f32,difference:f32,tangent:f32,b:f32)->f32{
  return mix(tangent*tangent*tangent,b*difference/max(change,1e-6),smoothstep(0.,.002,change));
}
fn fireAbsorption(stepSize:f32,density:f32,power:f32)->f32{
  return 1.-exp(-6.37*stepSize*density*power);
}
// For a point at fraction u along the eye-to-exit ray, reversed depth
// is exitDepth + k*(1/u - 1). k includes the finite far plane.
fn fireInterval(k:f32,exitDepth:f32,opaque:f32,boxEntry:f32)->vec2f{
  let start=max(boxEntry,k/(k+1.-exitDepth));
  let stop=k/(k+max(opaque-exitDepth,0.));
  return vec2f(start,stop);
}
@fragment fn fs_fire(ray:FireRay)->@location(0) vec4f{
  if(ray.profile.x<=.001){discard;}
  let back=ray.end;
  let direction=back-ray.origin;
  let room=select(vec3f(1.)-back,back,direction>=vec3f(0.));
  let span=room/max(abs(direction),vec3f(1e-7));
  let k=(f.vp*vec4f(f.eye.xyz,1.)).z*ray.clip.w;
  let opaque=textureLoad(sceneDepth,vec2i(ray.clip.xy),0);
  let interval=fireInterval(k,ray.clip.z,opaque,1.-min(span.x,min(span.y,span.z)));
  if(interval.y<=interval.x){discard;}
  let entrance=back-(1.-interval.x)*direction;
  let path=(interval.y-interval.x)*direction;
  let travel=length(path);
  let count=max(3,i32(ceil(travel*ray.profile.w)));
  // Offset interior samples in screen space to break up bands at low
  // step counts. Keep both ends exact for the near plane and occluders.
  let jitter=.74*(fract(52.9829189*fract(dot(ray.clip.xy,vec2f(.06711056,.00583715))))-.5);
  var colour=vec3f(0.);
  var through=1.;
  var last=vec4f(0.);
  var previous=0.;
  for(var i=0;i<=count;i++){
    let u=(f32(i)+select(jitter,0.,i==0||i==count))/f32(count);
    let p=entrance+path*u;
    let stepSize=travel*(u-previous);
    previous=u;
    let gas=fireParcel(p,ray.profile.y,ray.profile.z);
    let front=gas.x-(.14+.10*p.y);
    let b=.022;
    let response=fireResponse(front,b);
    let old=last;
    last=vec4f(front,response.x,gas);
    if(i==0||max(gas.x,old.z)<.015){continue;}
    let sheet=fireSheet(abs(front-old.x),abs(response.x-old.y),response.y,b);
    let radius=length(p.xz-vec2f(.5));
    let edge=(1.-smoothstep(.35,.495,radius))*(1.-smoothstep(.74,1.,p.y))*smoothstep(0.,.058,p.y);
    let hot=smoothstep(.46,.92,.5*(gas.y+old.w));
    let core=smoothstep(.15,.56,.5*(gas.x+old.z));
    let density=edge*(sheet*(1.29+4.76*hot)+.61*core);
    let alpha=fireAbsorption(stepSize,density,ray.profile.x);
    let heat=clamp(.08+.56*hot+.28*sheet+.24*core-.34*p.y,0.,1.);
    let tint=mix(vec3f(1.86,.066,.006),vec3f(3.9,1.05,.037),smoothstep(.14,.78,heat));
    let light=mix(tint,vec3f(5.6,3.6,1.05),smoothstep(.73,1.,heat));
    colour+=light*(through*alpha);
    through*=1.-alpha;
    if(through<.004){break;}
  }
  return vec4f(colour/max(1.-through,.0001),1.-through);
}
