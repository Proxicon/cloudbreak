import * as T from 'three'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, glslFn, texture, uniform, varying } from 'three/tsl'
import { block, grid, levels, tile } from './impostor-grid.js'

// The compatibility renderer runs Three's GLSL node backend. Use the same
// equations there and in the regular WebGL2 material. The three frame
// projections are affine across a card, so do this work only at its corners.
const vertex = `
mat4 treeViews(vec3 corner, vec4 sphere, vec4 form, vec3 eye, mat4 vp) {
  vec3 ray = normalize(eye-sphere.xyz);
  mat3 yaw = mat3(form.x,0.,-form.y, 0.,1.,0., form.y,0.,form.x);
  vec3 v = ray * yaw;
  vec3 right = abs(v.y) > .99999 ? vec3(1.,0.,0.) : normalize(cross(vec3(0.,1.,0.),v));
  vec3 q = right*corner.x + cross(v,right)*corner.y;
  vec2 plane = v.xz / max(.00001,abs(v.x)+max(v.y,0.)+abs(v.z));
  vec2 atlas = clamp(.5+.5*vec2(plane.x+plane.y,plane.x-plane.y),0.,1.)*${grid-1}.;
  vec2 cell = min(floor(atlas),vec2(${grid-2}.));
  vec2 f = atlas-cell;
  bool high = f.x+f.y>1.;
  vec2 weights = high ? vec2(f.x+f.y-1.,1.-f.x) : vec2(1.-f.x-f.y,f.x);
  vec2 uv[3];
  vec3 ids;
  for(int k=0;k<3;k++) {
    vec2 ij = cell+(k==0?vec2(high?1.:0.):((k==1)==high?vec2(0.,1.):vec2(1.,0.)));
    ids[k] = ij.x+ij.y*${grid}.;
    vec2 xz = vec2(ij.x+ij.y,ij.x-ij.y)/${grid-1}.-vec2(1.,0.);
    vec3 d = normalize(vec3(xz.x,1.-abs(xz.x)-abs(xz.y),xz.y));
    vec3 a = d.y>.99999 ? vec3(1.,0.,0.) : normalize(cross(vec3(0.,1.,0.),d));
    vec3 hit = q-v*(dot(q,d)/max(.25,dot(v,d)));
    uv[k] = .5+.5*vec2(dot(hit,a),dot(hit,cross(d,a)));
  }
  vec4 clip = vp*vec4(sphere.xyz+yaw*q*sphere.w,1.);
  return mat4(clip,vec4(uv[0],uv[1]),vec4(uv[2],weights),vec4(ids,distance(eye,sphere.xyz)));
}
`

const fragment = `
vec4 treeColour(sampler2D atlas, vec4 first, vec4 last, vec4 ids, vec4 form, vec4 tint, vec4 sphere, vec4 light, vec4 fogData, vec3 eye, mat4 vp) {
  vec2 coords[3] = vec2[3](first.xy,first.zw,last.xy);
  vec3 weights = vec3(last.zw,1.-last.z-last.w);
  vec2 size = vec2(textureSize(atlas,0));
  float columns = size.x/${block}.;
  float model = round(form.z);
  vec2 origin = vec2(mod(model,columns),floor(model/columns))*${block}.;
  float level = clamp(log2(max(.001,length(fwidth(first.xy))*${tile * .56})),0.,${levels-1}.);
  float inset = .5*exp2(ceil(level))/${tile}.;
  vec4 colour = vec4(0.), surface = vec4(0.);
  for(int k=0;k<3;k++) {
    float id = round(ids[k]);
    vec2 tile = vec2(mod(id,${grid}.),floor(id/${grid}.));
    vec2 uv = (origin + (tile+clamp(coords[k],inset,1.-inset))*${tile}.)/size;
    float weight = max(abs(coords[k].x-.5),abs(coords[k].y-.5))<=.5 ? weights[k] : 0.;
    colour += weight*textureLod(atlas,uv,level);
    surface += weight*textureLod(atlas,uv+vec2(0.,.5),level);
  }
  float threshold = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float coverage = fract(52.9829189*fract(dot(gl_FragCoord.yx,vec2(.06711056,.00583715))));
  // Keep the body of a crown opaque. Dither only the soft leaf fringe,
  // which is otherwise conspicuous when the internal resolution drops.
  if (threshold>=form.w || coverage>=smoothstep(.09,.58,colour.a)) discard;
  surface /= colour.a;
  vec3 n = normalize(surface.xyz*2.-1.+vec3(0.,.0001,0.));
  n.xz = mat2(form.x,-form.y,form.y,form.x)*n.xz;
  vec3 base = colour.rgb*tint.rgb / colour.a;
  float diffuse = .24+.15*n.y+1.13*max(0.,dot(n,light.xyz));
  vec3 rgb = base*(.09+light.w*diffuse+tint.w);
  vec3 point = sphere.xyz + normalize(eye-sphere.xyz)*(1.-2.*surface.w)*sphere.w;
  vec4 clip = vp*vec4(point,1.);
  gl_FragDepth = clamp(.5+.5*clip.z/clip.w,0.,1.);
  float fog = ids.w*fogData.w;
  return vec4(mix(fogData.rgb,rgb,exp(-fog*fog)),1.);
}
`

export function treeCardMaterial(modern, atlas, light, fog) {
  let material
  if (modern) {
    const form = attribute('treeForm','vec4'), sphere = attribute('treeSphere','vec4')
    const vp = cameraProjectionMatrix.mul(cameraViewMatrix)
    const views = glslFn(vertex)(attribute('position','vec3'), sphere, form, cameraPosition, vp)
    // TSL's native texture argument is named "texture". GLSL's declaration
    // for the very same bound resource is sampler2D.
    const read = glslFn('#define texture sampler2D\n#pragma main\n' +
      fragment.replace('sampler2D atlas','texture atlas').replace(' {',' {\n#undef texture\n'))
    material = new MeshBasicNodeMaterial({ fog:false, side:T.DoubleSide })
    material.vertexNode = views.element(0)
    material.fragmentNode = read(texture(atlas),
      varying(views.element(1)), varying(views.element(2)), varying(views.element(3)),
      varying(form), varying(attribute('treeTint','vec4')), varying(sphere),
      uniform(light), uniform(fog), cameraPosition, vp)
  } else {
    const vary = 'varying vec4 vFirst, vLast, vIds, vForm, vTint, vSphere;\n'
    material = new T.ShaderMaterial({
      uniforms: { atlas: {value:atlas}, sunVector:{value:light}, haze:{value:fog} },
      side:T.DoubleSide,
      vertexShader: vary + vertex + `
        attribute vec4 treeForm, treeTint, treeSphere;
        void main() {
          mat4 views=treeViews(position,treeSphere,treeForm,cameraPosition,projectionMatrix*viewMatrix);
          gl_Position=views[0];
          vFirst=views[1]; vLast=views[2]; vIds=views[3];
          vForm=treeForm; vTint=treeTint; vSphere=treeSphere;
        }`,
      fragmentShader: vary + fragment + `
        uniform sampler2D atlas;
        uniform vec4 sunVector, haze;
        uniform mat4 projectionMatrix;
        void main() {
          gl_FragColor=treeColour(atlas,vFirst,vLast,vIds,vForm,vTint,vSphere,sunVector,haze,cameraPosition,projectionMatrix*viewMatrix);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    })
  }
  material.userData.surface = 33
  material.userData.treeAtlas = atlas
  return material
}
