// Inputs to the orbit-only pipeline. Points, slopes and the eye are all in
// the same unrotated planet frame. The sun and wind have independent clocks.
struct OrbitalFrame {
  eye:vec4f, light:vec4f, deck:vec4f, drift:vec4f, tint:vec4f, chart:vec4f,
}
@group(0) @binding(12) var<uniform> body:OrbitalFrame;
@group(1) @binding(2) var planetSlopes:texture_2d<f32>;
@group(1) @binding(3) var earlierLand:texture_2d<f32>;
@group(1) @binding(4) var earlierSlopes:texture_2d<f32>;
@group(1) @binding(5) var planetSky:texture_2d<f32>;
@group(1) @binding(6) var earlierSky:texture_2d<f32>;
@group(1) @binding(7) var planetWater:texture_2d<f32>;

fn orbitalPoint(n:vec3f)->vec2f{
  return vec2f(atan2(n.x,n.y),atan2(n.z,length(n.xy)))*body.eye.w;
}
fn reservoir(p:vec2f)->vec4f{
  let tile=vec2i(floor(p/1024.))+vec2i(256);
  let index=tile.y*512+tile.x;
  let page=round(textureLoad(planetWater,vec2i(index%1024,index/1024),0).rg*255.);
  if(page.x<.5){return vec4f(0.);}
  let at=(page-vec2f(1.,0.))*34.+vec2f(1.,257.)+fract(p/1024.)*32.;
  return textureSampleLevel(planetWater,linearSampler,at/1024.,0.);
}
fn orbitalColumn(p:vec2f)->vec3f{
  let uv=p/(vec2f(6.2831853,3.14159265)*body.eye.w)+.5;
  let coord=vec2f(uv.x,clamp(uv.y,.0015,.9985));
  let far=mix(textureSampleLevel(earlierSky,swellSampler,coord,0.).rgb,
    textureSampleLevel(planetSky,swellSampler,coord,0.).rgb,body.light.w);
  let offset=abs(p-body.chart.xy)*body.chart.z;
  let inside=body.drift.w*(1.-smoothstep(.29,.475,max(offset.x,offset.y)));
  return mix(far,localSky(p).rgb,inside);
}
// Intersect the observer or solar ray with the same elevated weather layer.
// Sampling a radial offset here would paint the cloud onto the mountains.
fn toDeck(pos:vec3f,dir:vec3f,height:f32)->vec3f{
  let d=dot(pos,dir);
  let r=body.eye.w+height;
  return normalize(pos+dir*(sqrt(max(0.,r*r-dot(pos,pos)+d*d))-d));
}
fn weatherLobe(n:vec3f,h:f32,soft:f32)->vec2f{
  let point=orbitalPoint(n);
  let sky=orbitalColumn(point);
  let storm=sky.b;
  let xz=cloudUV(point,body.drift.xy,body.deck.zw,sky,h);
  let field=textureSampleLevel(clouds3d,swellSampler,vec3f(xz.x,h,xz.y),0.);
  // A spherical sample bridges the date line and the pole singularities.
  let edge=smoothstep(2.93,3.14,abs(point.x)/body.eye.w);
  let cap=max(edge,smoothstep(.965,.999,abs(n.z)));
  let cube=n*body.eye.w/body.deck.zxx+vec3f(body.drift.x/body.deck.z,h,body.drift.y/body.deck.w);
  var shape=field;
  if(cap>0.){shape=mix(field,textureSampleLevel(clouds3d,swellSampler,cube,0.),cap);}
  let core=mix(shape.r,shape.a,.16+.84*soft);
  let billow=xz*2.73+body.drift.xy*.000024;
  var detail=textureSampleLevel(clouds3d,swellSampler,vec3f(billow.x,.19+h*.64,billow.y),0.).b;
  detail=mix(mix(detail,shape.b,cap),.5,.28+.7*soft);
  let sheet=(.72*(1.-sky.g)*smoothstep(.25,.85,sky.r)+.26*smoothstep(.68,.97,sky.r))*(.18+.78*shape.b);
  let tuft=smoothstep(.26,.76,shape.b*.64+.36*detail);
  let turret=storm*(.44*smoothstep(.04,.47,h)+.62*tuft*tuft+.35*core)*(.24+.76*storm);
  // Break up anvils with the continuous density volume, retaining the
  // forecast's position. At orbital scale subpixel cloudlets lose contrast.
  let billows=smoothstep(.32,.81,.56*shape.b+.28*detail+.37*core);
  let bank=smoothstep(.33,.88,sky.r+.21*(shape.b-.5));
  let shelf=smoothstep(.51,.69,h)*(1.-smoothstep(.76,.94,h))*(.12+.39*tuft);
  let mass=sheet*(.16+.56*billows)*bank+turret*(.08+.98*billows)+storm*shelf+
    max(0.,core*(.52+1.22*detail)-.38*(1.-sky.r)-.15*(1.-detail))*bank;
  let shade=mix(shape.g*(.46+.73*detail),.07+.69*h+.34*tuft,clamp(sheet+storm,0.,1.));
  return vec2f(mass,shade);
}
@fragment fn fs_orbital(v:Surface,@builtin(front_facing) front:bool)->@location(0) vec4f{
  let uv=v.uv.xy;
  let dx=dpdx(uv);
  let dy=dpdy(uv);
  let pixel=max(length(dpdx(v.n)),length(dpdy(v.n)));
  if(!front){discard;}
  let n=normalize(v.n);
  let view=normalize(body.eye.xyz-v.n);
  let sun=body.light.xyz;
  let altitude=dot(sun,n);
  let day=smoothstep(-.16,.23,altitude);
  let facing=clamp(dot(n,view),0.,1.);
  let limb=(1.-facing)*(1.-facing);
  var soil=textureSampleGrad(albedo,linearSampler,uv,dx,dy);
  var slope=textureSampleGrad(planetSlopes,linearSampler,uv,dx,dy);
  if(v.mat.z<1.){
    soil=mix(textureSampleGrad(earlierLand,linearSampler,uv,dx,dy),soil,v.mat.z);
    slope=mix(textureSampleGrad(earlierSlopes,linearSampler,uv,dx,dy),slope,v.mat.z);
  }
  let water=reservoir(orbitalPoint(n));
  let ice=slope.a;
  let wet=clamp((soil.a*(1.-water.g)+water.r)*(1.-ice),0.,1.);
  let height=(water.b*65280.+water.a*255.)/max(.001,water.g)/16.-1024.;
  let pos=v.n+n*max(0.,body.eye.w+height-length(v.n))*water.r;
  let halfDeck=body.deck.x+.47*body.deck.y;
  let soft=smoothstep(12.,165.,pixel);
  var cloud=weatherLobe(toDeck(pos,view,halfDeck),.44,soft);
  if(body.tint.w>6.){
    let top=weatherLobe(toDeck(pos,view,halfDeck+.24*body.deck.y),.68,soft);
    cloud=mix(cloud,top,.43);
    if(body.tint.w>16.){
      cloud=mix(cloud,weatherLobe(toDeck(pos,view,halfDeck-.22*body.deck.y),.24,soft),.29);
    }
  }
  let moisture=1.-exp(-cloud.x*body.deck.y*.0052/max(.64,facing));
  var shade=1.;
  if(altitude>.015&&body.tint.w>0.){
    let cover=weatherLobe(toDeck(pos,sun,halfDeck),.44,min(1.,soft+.17)).x;
    shade=.43+.57*exp(-cover*body.deck.y*.009/max(.45,altitude));
  }
  let normal=normalize(n+2.45*(slope.rgb*2.-1.-n));
  let daylight=max(0.,dot(normal,sun));
  let light=mix(vec3f(1.,.52,.27),vec3f(1.,.985,.96),smoothstep(.0,.39,altitude));
  let ambient=mix(vec3f(.025,.037,.066),vec3f(.23,.275,.33),day);
  let direct=light*shade*day;
  // Fine surface grain is stationary in three dimensions, including the
  // edges of a cube face. Derivatives fade frequencies smaller than a pixel.
  let grain=textureSampleLevel(clouds3d,swellSampler,n*body.eye.w*.00087,0.).b;
  let grainGain=1.+(grain-.5)*.65*(1.-smoothstep(80.,255.,pixel));
  let occlusion=clamp(dot(n,normal),.57,1.);
  let rock=mix(soil.rgb*vec3f(.71,.78,.64),soil.rgb,ice);
  var land=rock*(ambient+1.06*direct*daylight)*grainGain*occlusion;
  if(wet>.001){
    let halfSun=normalize(sun+view);
    let angle=clamp(dot(halfSun,n),0.,1.);
    // Coastal forcing travels east/south along (.28,-.96). Blend the
    // planetary footprint into a shorter wave train over the local water.
    let train=orbitalPoint(n)-body.drift.z*vec2f(2.25,-7.75);
    let wave=textureSampleLevel(clouds3d,swellSampler,vec3f(train.x*.00061,.47,train.y*.00061),0.);
    let ripple=mix(1.,.37+1.5*wave.b,1.-smoothstep(60.,250.,pixel));
    let spec=(.19*pow(angle,65.)+1.36*pow(angle,460.)*ripple)*smoothstep(.0,.25,altitude);
    let deep=mix(soil.rgb*vec3f(.84,.67,.77),vec3f(.013,.088,.14),water.r);
    let sea=deep*(ambient+.85*direct*max(.0,altitude))+.16*day*limb*vec3f(.44,.68,1.)+direct*spec;
    let shallows=4.*wet*(1.-wet)*soil.a;
    land=mix(land,sea,wet)+vec3f(.02,.084,.07)*shallows*direct;
  }
  let silver=body.tint.rgb*(.41+.86*cloud.y);
  let vapour=silver*(ambient+light*day*(.37+.58*max(.0,altitude)));
  let atmosphere=vec3f(.12,.47,1.)*(.052+.91*day);
  let colour=mix(land,vapour,moisture*.965);
  return vec4f(mix(colour,atmosphere,.018+.76*limb),v.tint.a);
}
