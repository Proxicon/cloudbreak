// WebGL 2 uses the same planet-space coordinates, RGBA channels and atlas
// as fs_orbital. Reduce secondary cloud samples on the compatibility path.
export default `
precision highp sampler3D;
uniform sampler2D landMap,rockMap,oldLand,oldRock,highSky,oldSky,waterMap,regionMap;
uniform sampler3D volumeMap;
uniform vec4 body[6];
uniform float fade,opacity;
varying vec3 point;
varying vec2 coord;
vec2 locationOnBody(vec3 n){
  return vec2(atan(n.x,n.y),atan(n.z,length(n.xy)))*body[0].w;
}
vec4 reservoir(vec2 p){
  ivec2 tile=ivec2(floor(p/1024.))+ivec2(256);
  int index=tile.y*512+tile.x;
  vec2 page=round(texelFetch(waterMap,ivec2(index%1024,index/1024),0).rg*255.);
  if(page.x<.5)return vec4(0.);
  vec2 address=(page-vec2(1.,0.))*34.+vec2(1.,257.)+fract(p/1024.)*32.;
  return textureLod(waterMap,address/1024.,0.);
}
vec2 weatherLobe(vec3 pos,vec3 dir,float h,float soft){
  vec4 deck=body[2];
  float r=body[0].w+deck.x+deck.y*(h+.03),d=dot(pos,dir);
  vec3 n=normalize(pos+dir*(sqrt(max(0.,r*r-dot(pos,pos)+d*d))-d));
  vec2 p=locationOnBody(n);
  vec2 uv=p/(vec2(6.2831853,3.14159265)*body[0].w)+.5;
  vec3 sky=mix(textureLod(oldSky,uv,0.).rgb,textureLod(highSky,uv,0.).rgb,body[1].w);
  vec2 delta=(p-body[5].xy)*body[5].z;
  sky=mix(sky,textureLod(regionMap,delta+.5,0.).rgb,body[3].w*(1.-smoothstep(.29,.475,max(abs(delta.x),abs(delta.y)))));
  vec2 xz=(p+body[3].xy)/deck.zw+(sky.rg-.5)*vec2(.095,.135)+vec2(.082,-.037)*h*sky.b;
  vec4 field=textureLod(volumeMap,vec3(xz.x,h,xz.y),0.);
  float cap=max(smoothstep(2.93,3.14,abs(p.x)/body[0].w),smoothstep(.965,.999,abs(n.z)));
  vec3 cube=n*body[0].w/deck.zxx+vec3(body[3].x/deck.z,h,body[3].y/deck.w);
  field=mix(field,textureLod(volumeMap,cube,0.),cap);
  float core=mix(field.r,field.a,.16+.84*soft);
  vec2 billow=xz*2.73+body[3].xy*.000024;
  float detail=mix(mix(textureLod(volumeMap,vec3(billow.x,.19+h*.64,billow.y),0.).b,field.b,cap),.5,.28+.7*soft);
  float sheet=(.72*(1.-sky.g)*smoothstep(.25,.85,sky.r)+.26*smoothstep(.68,.97,sky.r))*(.18+.78*field.b);
  float tuft=smoothstep(.26,.76,field.b*.64+.36*detail);
  float turret=sky.b*(.44*smoothstep(.04,.47,h)+.62*tuft*tuft+.35*core)*(.24+.76*sky.b);
  float billows=smoothstep(.32,.81,.56*field.b+.28*detail+.37*core);
  float bank=smoothstep(.33,.88,sky.r+.21*(field.b-.5));
  float shelf=smoothstep(.51,.69,h)*(1.-smoothstep(.76,.94,h))*(.12+.39*tuft);
  float mass=sheet*(.16+.56*billows)*bank+turret*(.08+.98*billows)+sky.b*shelf+max(0.,core*(.52+1.22*detail)-.38*(1.-sky.r)-.15*(1.-detail))*bank;
  return vec2(mass,mix(field.g*(.46+.73*detail),.07+.69*h+.34*tuft,clamp(sheet+sky.b,0.,1.)));
}
void main(){
  vec3 n=normalize(point),view=normalize(body[0].xyz-point),sun=body[1].xyz;
  float pixel=max(length(dFdx(point)),length(dFdy(point)));
  vec4 soil=mix(texture2D(oldLand,coord),texture2D(landMap,coord),fade);
  vec4 slope=mix(texture2D(oldRock,coord),texture2D(rockMap,coord),fade);
  vec4 water=reservoir(locationOnBody(n));
  float wet=clamp((soil.a*(1.-water.g)+water.r)*(1.-slope.a),0.,1.);
  float height=(water.b*65280.+water.a*255.)/max(.001,water.g)/16.-1024.;
  vec3 pos=point+n*max(0.,body[0].w+height-length(point))*water.r;
  float alt=dot(n,sun),day=smoothstep(-.16,.23,alt),facing=clamp(dot(n,view),0.,1.);
  float limb=(1.-facing)*(1.-facing),soft=smoothstep(12.,165.,pixel);
  vec2 cloud=weatherLobe(pos,view,.44,soft);
  if(body[4].w>6.)cloud=mix(cloud,weatherLobe(pos,view,.68,soft),.43);
  float moisture=1.-exp(-cloud.x*body[2].y*.0052/max(.64,facing));
  float shade=1.;
  if(alt>.015&&body[4].w>0.)shade=.43+.57*exp(-weatherLobe(pos,sun,.44,min(1.,soft+.17)).x*body[2].y*.009/max(.45,alt));
  vec3 normal=normalize(n+2.45*(slope.rgb*2.-1.-n));
  vec3 light=mix(vec3(1.,.52,.27),vec3(1.,.985,.96),smoothstep(0.,.39,alt));
  vec3 ambient=mix(vec3(.025,.037,.066),vec3(.23,.275,.33),day),direct=light*shade*day;
  float grain=textureLod(volumeMap,n*body[0].w*.00087,0.).b;
  float gain=1.+(grain-.5)*.65*(1.-smoothstep(80.,255.,pixel));
  vec3 land=mix(soil.rgb*vec3(.71,.78,.64),soil.rgb,slope.a)*(ambient+1.06*direct*max(0.,dot(normal,sun)))*gain*clamp(dot(n,normal),.57,1.);
  if(wet>.001){
    float angle=clamp(dot(normalize(sun+view),n),0.,1.);
    vec2 train=locationOnBody(n)-body[3].z*vec2(2.25,-7.75);
    vec4 wave=textureLod(volumeMap,vec3(train.x*.00061,.47,train.y*.00061),0.);
    float spec=(.19*pow(angle,65.)+1.36*pow(angle,460.)*mix(1.,.37+1.5*wave.b,1.-smoothstep(60.,250.,pixel)))*smoothstep(0.,.25,alt);
    vec3 deep=mix(soil.rgb*vec3(.84,.67,.77),vec3(.013,.088,.14),water.r);
    land=mix(land,deep*(ambient+.85*direct*max(0.,alt))+.16*day*limb*vec3(.44,.68,1.)+direct*spec,wet)+vec3(.02,.084,.07)*4.*wet*(1.-wet)*soil.a*direct;
  }
  vec3 cloudLight=body[4].rgb*(.41+.86*cloud.y)*(ambient+light*day*(.37+.58*max(0.,alt)));
  vec3 colour=mix(land,cloudLight,moisture*.965);
  gl_FragColor=vec4(mix(colour,vec3(.12,.47,1.)*(.052+.91*day),.018+.76*limb),opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`
