// A sparse regular water grid. Each indexed vertex has at most six
// incident triangles, stored in winding order as pairs of 16-bit neighbours.
struct GridPoint {
  x: f32, z: f32, bed: f32,
  edges: array<u32,6>
}
@group(0) @binding(0) var<storage,read> grid: array<GridPoint>;
@group(0) @binding(1) var<storage,read> height: array<f32>;
// Match Meridian's three tightly packed float32x3 streams (12 bytes each).
@group(0) @binding(2) var<storage,read_write> positions: array<f32>;
@group(0) @binding(3) var<storage,read_write> normals: array<f32>;
@group(0) @binding(4) var<storage,read_write> colours: array<f32>;

fn point(i:u32)->vec3f{
  return vec3f(grid[i].x,height[i],grid[i].z);
}

@compute @workgroup_size(64)
fn river(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=arrayLength(&height)){return;}
  let p=point(i);
  var n=vec3f(0.);
  for(var j=0u;j<6u;j++){
    let pair=grid[i].edges[j];
    if(pair==0u){break;}
    let b=point(pair & 65535u);
    let c=point(pair >> 16u);
    n+=cross(b-p,c-p);
  }
  n*=inverseSqrt(max(dot(n,n),1e-18));
  // Linear sRGB #55afaa to #125369, matching the Three water material.
  let colour=mix(vec3f(.090841711,.428690497,.401977780),
                 vec3f(.006048833,.086500462,.141263291),clamp((p.y-grid[i].bed)*.25,0.,1.));
  for(var k=0u;k<3u;k++){
    positions[3u*i+k]=p[k];
    normals[3u*i+k]=n[k];
    colours[3u*i+k]=colour[k];
  }
}
