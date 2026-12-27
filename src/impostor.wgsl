// Upper hemisphere captures in the tree's local frame. The card plane
// passes through the true centre of its model, including any trunk lean.
// Offsets and weights are constant across the card except the projected UVs.
struct TreeView {
  @builtin(position) clip: vec4f,
  @location(0) first: vec4f,
  @location(1) last: vec4f,
  @location(2) @interpolate(flat) ids: vec3f,
  @location(3) @interpolate(flat) turn: vec4f,
  @location(4) @interpolate(flat) tint: vec4f,
  @location(5) @interpolate(flat) sphere: vec4f,
}
struct TreePixel {
  @location(0) colour: vec4f,
  @builtin(frag_depth) depth: f32,
}

fn treeRight(v:vec3f)->vec3f{
  if(abs(v.y)>.99999){return vec3f(1.,0.,0.);}
  return normalize(vec3f(v.z,0.,-v.x));
}

@vertex fn vs_tree_card(@builtin(vertex_index) index:u32,@location(0) bound:vec4f,
                        @location(1) turn:vec4f,@location(2) tint:vec4f)->TreeView{
  let corner=vec2f(f32(index&1u),f32(index>>1u))*2.-1.;
  let centre=projectGround(bound.xyz,33.);
  let yaw=mat3x3f(vec3f(turn.x,0.,-turn.y),vec3f(0.,1.,0.),vec3f(turn.y,0.,turn.x));
  let v=normalize(f.eye.xyz-centre)*yaw;
  let right=treeRight(v);
  let q=right*corner.x+cross(v,right)*corner.y;

  // Encode into a seven by seven view grid and select the containing
  // triangle. At a boundary both triangles give the same visible pair.
  let plane=v.xz/max(.00001,abs(v.x)+max(v.y,0.)+abs(v.z));
  let atlas=clamp(.5+.5*vec2f(plane.x+plane.y,plane.x-plane.y),vec2f(0.),vec2f(1.))*6.;
  let cell=min(floor(atlas),vec2f(5.));
  let frac=atlas-cell;
  let high=frac.x+frac.y>1.;
  let blend=select(vec2f(1.-frac.x-frac.y,frac.x),vec2f(frac.x+frac.y-1.,1.-frac.x),high);
  var coords:array<vec2f,3>;
  var ids:vec3f;
  for(var k=0;k<3;k++){
    var ij=cell;
    if(k==0){ij+=vec2f(select(0.,1.,high));}
    else{ij+=select(vec2f(1.,0.),vec2f(0.,1.),(k==1)==high);}
    ids[k]=ij.x+ij.y*7.;
    let xz=vec2f(ij.x+ij.y,ij.x-ij.y)/6.-vec2f(1.,0.);
    let d=normalize(vec3f(xz.x,1.-abs(xz.x)-abs(xz.y),xz.y));
    let a=treeRight(d);
    let hit=q-v*(dot(q,d)/max(.25,dot(v,d)));
    coords[k]=.5+.5*vec2f(dot(hit,a),dot(hit,cross(d,a)));
  }
  let clip=f.vp*vec4f(centre+yaw*q*bound.w,1.);
  return TreeView(clip,vec4f(coords[0],coords[1]),vec4f(coords[2],blend),ids,turn,tint,vec4f(centre,bound.w));
}

@fragment fn fs_tree_card(v:TreeView)->TreePixel{
  let coords=array<vec2f,3>(v.first.xy,v.first.zw,v.last.xy);
  let weights=vec3f(v.last.zw,1.-v.last.z-v.last.w);
  let size=vec2f(textureDimensions(albedo));
  let columns=size.x/280.;
  let origin=vec2f(v.turn.z%columns,floor(v.turn.z/columns))*280.;
  let level=clamp(log2(max(.001,length(fwidth(v.first.xy))*22.4)),0.,3.);
  let inset=.5*exp2(ceil(level))/40.;
  if(treeThreshold(v.clip.xy)>=v.turn.w){discard;}
  var colour=vec4f(0.);
  var surface=vec4f(0.);
  for(var k=0;k<3;k++){
    let id=v.ids[k];
    let tile=vec2f(id%7.,floor(id/7.));
    let uv=(origin+(tile+clamp(coords[k],vec2f(inset),vec2f(1.-inset)))*40.)/size;
    let weight=select(0.,weights[k],all(abs(coords[k]-.5)<=vec2f(.5)));
    colour+=weight*textureSampleLevel(albedo,linearSampler,uv,level);
    surface+=weight*textureSampleLevel(albedo,linearSampler,uv+vec2f(0.,.5),level);
  }
  if(treeThreshold(v.clip.yx)>=smoothstep(.09,.58,colour.a)){discard;}
  surface/=colour.a;
  let n=normalize(surface.xyz*2.-1.+vec3f(0.,.0001,0.));
  let xz=mat2x2f(vec2f(v.turn.x,-v.turn.y),vec2f(v.turn.y,v.turn.x))*n.xz;
  let normal=vec3f(xz.x,n.y,xz.y);
  let base=colour.rgb*v.tint.rgb/colour.a;
  let ray=f.eye.xyz-v.sphere.xyz;
  let dist=length(ray);
  let point=v.sphere.xyz+ray/max(.001,dist)*(1.-2.*surface.w)*v.sphere.w;
  let clip=f.vp*vec4f(point,1.);

  // Match the mesh daylight and aerial perspective. Only the nearest
  // meshes are shadow casters. Distant crowns use baked self-shading.
  let day=f.sun.w;
  let diffuse=max(0.,dot(normal,f.sun.xyz));
  let ambient=mix(vec3f(.107,.093,.088),vec3f(.32,.429,.57),.5+.5*normal.y);
  let light=ambient+vec3f(1.,.91,.78)*(1.88*diffuse+.18);
  let rgb=base*(.042+light*day+v.tint.w)*(1.-.17*f.weather.w);
  var fog=1.-exp(-pow(max(0.,dist*f.haze.w),1.55));
  if(f.flags.w==0. && f.eye.y<870. && (point.z>2800.||point.z< -2180.)){
    fog=max(fog,(1.-exp(-max(0.,dist-18.)*.00046))*(1.-smoothstep(180.,650.,f.eye.y))*.94);
  }
  let coast=select(0.,smoothstep(2850.,3500.,f.eye.z),f.flags.w==0.);
  let sea=select(coast,1.,f.flags.w==6.);
  let landFog=select(f.haze.rgb,mix(f.haze.rgb,vec3f(.25,.43,.56)*day,.32),f.flags.w==0.);
  let tint=mix(landFog,vec3f(.41,.7,.98)*(.04+day),sea*.91);
  return TreePixel(vec4f(mix(rgb,tint,fog),1.),clamp(clip.z/clip.w,0.,1.));
}
