import {createSpillway} from '../vendor/wateryjs/src/plunge.js'
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, texture } from 'three/tsl';
import * as T from 'three';
import { east, south } from './flow';
import { hash } from './terrain-data';

// The worker sends only moving edges. These effects have no saved state.
export function whitewater(group: T.Group, modern: boolean, height: (x: number, z: number) => number) {
  const cap = 88,
    verts = cap * 150;
  // WebGPU uploads DynamicDrawUsage every frame. Use explicit needsUpdate on changes.
  const pos = new T.BufferAttribute(new Float32Array(verts * 3), 3);
  const uv = new T.BufferAttribute(new Float32Array(verts * 2), 2);
  const rgba = new T.BufferAttribute(new Float32Array(verts * 4), 4);
  const fadeMask = new T.BufferAttribute(new Float32Array(verts), 1);
  const index = new T.BufferAttribute(new Uint16Array(verts * 6), 1);
  const geo = new T.BufferGeometry()
    .setAttribute('position', pos)
    .setAttribute('uv', uv)
    .setAttribute('color', rgba)
    .setAttribute('foamFade', fadeMask)
    .setIndex(index);
  const pixels = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < 2900; i++) {
    const x = hash(i, 5, 32) * 256,
      y = hash(i, 6, 55) * 256,
      r = 1 + 13 * hash(i, 7, 92) ** 5;
    for (let v = Math.floor(y - r); v < y + r; v++)
      for (let u = Math.floor(x - r); u < x + r; u++) {
        const d = Math.hypot(u - x, v - y) / r;
        if (d >= 1) continue;
        const k = 4 * ((u & 255) + (v & 255) * 256);
        pixels[k] = pixels[k + 1] = pixels[k + 2] = 255;
        pixels[k + 3] = Math.max(
          pixels[k + 3],
          Math.min(255, (1 - d) * 630) * (0.42 + 0.58 * hash(i, 3, 17)),
        );
      }
  }
  const map = new T.DataTexture(pixels, 256, 256);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  const opts = { map, vertexColors: true, side: T.DoubleSide, transparent: true, depthWrite: false };
  const material = modern
    ? new MeshBasicNodeMaterial({ ...opts, vertexColors: false })
    : new T.MeshBasicMaterial(opts);
  if (material instanceof MeshBasicNodeMaterial) {
    material.colorNode = attribute('color', 'vec4').rgb.mul(texture(map).rgb);
    material.opacityNode = attribute('foamFade', 'float').mul(texture(map).a);
  }
  const sheet = new T.Mesh(geo, material);
  sheet.material.forceSinglePass = true;
  const drops = new T.InstancedMesh(
    new T.IcosahedronGeometry(1),
    new T.MeshBasicMaterial({ color: 0xe0ffff, transparent: true, opacity: 0.8, depthWrite: false }),
    cap * 14,
  );
  const o = new T.Object3D();
  sheet.frustumCulled = drops.frustumCulled = false;
  sheet.visible = drops.visible = false;
  sheet.renderOrder = 2;
  drops.renderOrder = 3;
  // Reproject the spillway onto the moving solver edges. The free sheet
  // lands at the measured tailwater even where the downstream pool rises.
  const model=createSpillway({centre:0,width:5,start:0,stage:1})
  const lips=Array.from({length:7},(_,i)=>model.lipAt((i-3)*.54))
  const curtain=new T.BufferGeometry(),tri:number[]=[]
  const cp=new T.BufferAttribute(new Float32Array(cap*63*3),3),cc=new T.BufferAttribute(new Float32Array(cap*63*3),3)
  const flight=new T.BufferAttribute(new Float32Array(cap*63*2),2)
  curtain.setAttribute('uv',flight)
  for(let i=0;i<cap;i++)for(let j=0;j<8;j++)for(let k=0;k<6;k++){
    const a=i*63+j*7+k;tri.push(a,a+1,a+7,a+1,a+8,a+7)
  }
  curtain.setAttribute('position',cp);curtain.setAttribute('color',cc);curtain.setIndex(tri)
  const waterfall=new T.Mesh(curtain,new T.MeshStandardMaterial({vertexColors:true,transparent:true,opacity:.88,side:T.DoubleSide,roughness:.24}))
  waterfall.material.userData.surface=5;waterfall.frustumCulled=false;waterfall.visible=false
  waterfall.material.forceSinglePass=true
  // WebGL otherwise draws every four-metre spill as a nearly opaque
  // rectangle. Reuse the spray mask and WateryJS flight time. Feather
  // across the lip and at both ends while the foam travels down the sheet.
  const drift={value:0}
  waterfall.material.depthWrite=false
  waterfall.material.onBeforeCompile=shader=>{
    shader.uniforms.spillTime=drift
    shader.uniforms.spillMask={value:map}
    shader.vertexShader='varying vec3 fall;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      fall=vec3(uv,float((gl_VertexID%63)/7)/8.);
    `)
    shader.fragmentShader='varying vec3 fall; uniform sampler2D spillMask; uniform float spillTime;\n'+
      shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        float fade=(1.-smoothstep(.64,1.62,abs(fall.x)))*smoothstep(0.,.2,fall.z)*(1.-smoothstep(.74,1.,fall.z));
        vec2 trail=vec2(fall.x*.43,(fall.y-spillTime)*.58);
        float froth=texture2D(spillMask,trail).a;
        float lace=texture2D(spillMask,trail*1.79+froth*.046).a;
        diffuseColor.a*=fade*(.045+.28*froth+.18*lace);
      `)
  }
  group.add(sheet,drops,waterfall);
  const active:number[]=[],scores=new Float64Array(cap),order=new Uint32Array(cap)
  // Edge strength follows the same directed face when spill rankings
  // change. Reusing a slot by rank would transfer the last splash across
  // the river. This table is bounded by the existing 88 visible spills.
  const powerNow=new Float32Array(cap),strength=new Map<number,number>()
  const face=(k:number,j:number)=>4*k+(j===k+1?0:j===k-1?1:j>k?2:3)
  function refresh(edges: ArrayLike<number>, cx: number, cz: number) {
    let n=0
    // Keep the same strongest 88 edges and stable tie order as a full sort.
    // Each candidate needs just one distance calculation, even in a breach.
    for(let i=0;i<edges.length;i+=4){
      const x=east(edges[i])-cx,z=south(edges[i])-cz
      if(Math.abs(x)>=430||Math.abs(z)>=430)continue
      const score=edges[i+2]*edges[i+3]/(500+x*x+z*z)
      if(n===cap&&score<=scores[cap-1])continue
      let lo=0,hi=n
      while(lo<hi){
        const mid=(lo+hi)>>1
        if(scores[mid]<score)hi=mid
        else lo=mid+1
      }
      if(n<cap)n++
      if(lo+1<n){
        scores.copyWithin(lo+1,lo,n-1)
        order.copyWithin(lo+1,lo,n-1)
      }
      scores[lo]=score;order[lo]=i
    }
    strength.clear()
    for(let i=0;i<active.length;i+=4)strength.set(face(active[i],active[i+1]),powerNow[i/4])
    active.length=0
    for(let j=0;j<n;j++){
      const i=order[j]
      active.push(edges[i],edges[i+1],edges[i+2],edges[i+3])
      powerNow[j]=strength.get(face(edges[i],edges[i+1]))??0
    }
  }
  // Foam and spray are cosmetic. Keep the last mesh between animation samples.
  let next = 0, prior = 0
  function animate(t: number, sun: number, low: boolean) {
    drift.value=t
    if (active.length && sheet.visible && t < next) return
    next = t + (low ? 1/18 : active.length<=48 ? 0 : 1/36)
    const blend=1-Math.exp(-Math.max(0,t-prior)*17)
    prior=t
    let sheets=0,n = 0,
      m = 0,
      dropsUsed = 0;
    const light = 0.26 + 0.74 * sun;
    function point(x: number, z: number, u: number, v: number, alpha: number, lift: number) {
      const h = height(x, z);
      pos.setXYZ(n, x, h < -900 ? 0 : h + lift, z);
      fadeMask.setX(n, h < -900 ? 0 : alpha);
      uv.setXY(n, u, v);
      rgba.setXYZW(n, 0.8 * light, 0.98 * light, light, h < -900 ? 0 : alpha);
      n++;
    }
    function quad(w: number) {
      const a = n - w - 2;
      // Do not connect a flowing ribbon across a missing sample or a vertical drop.
      const h=pos.getY(a)
      if(Math.max(Math.abs(h-pos.getY(a+1)),Math.abs(h-pos.getY(a+w+1)),Math.abs(h-pos.getY(a+w+2)))>2.75)return
      index.setXYZ(m, a, a + 1, a + w + 1);
      index.setXYZ(m + 3, a + 1, a + w + 2, a + w + 1);
      m += 6;
    }
    for (let i = 0; i < Math.min(active.length, low ? 96 : Infinity); i += 4) {
      const k = active[i],
        j = active[i + 1],
        drop = active[i + 2],
        flux = active[i + 3];
      const x = east(k),
        z = south(k),
        dx = (east(j) - x) / 4,
        dz = (south(j) - z) / 4;
      const target = Math.min(1, Math.sqrt(Math.max(0, drop - 0.055) * flux * 5));
      const power=powerNow[i/4]+(target-powerNow[i/4])*blend
      powerNow[i/4]=power
      const phase = hash(k, j, 24),
        speed = 0.52 + phase * 0.19;
      if(drop>.52&&power>.16){
        const high=height(x,z),tail=height(east(j),south(j))
        if(tail>-900&&high>tail+.45){
          for(let b=0;b<7;b++){
            const src:any=model.release(lips[b],t+phase,{},1,0)
            for(let a=0;a<=8;a++){
              const f=a/8,p:any=model.flight(src,src.duration*f,{})
              // Join the upper wet edge before throwing the sheet forward.
              // The old .55 m offset left daylight under the crest of deep drops.
              const l=-.06+4.22*f+.29*p.z*f,s=p.x*(.28+power*1.1)*(1-.13*f)
              const v=sheets*63+a*7+b
              flight.setXY(v,src.x,src.duration*f)
              cp.setXYZ(v,x+dx*l-dz*s,a===0?high:tail+(high-tail)*p.y/src.start+.055,z+dz*l+dx*s)
              const foam=.28+.58*f+.14*Math.sin(3*b+f*8-t*6)
              cc.setXYZ(v,foam*.72,.37+foam*.58,.56+foam*.43)
            }
          }
          sheets++
        }
      }
      // Stretched streaks break into shorter bubbles downstream of the plunge.
      for (let a = 0; a <= 12; a++)
        for (let b = 0; b <= 5; b++) {
          const l = a * 0.65 - 0.65 + 0.32 * Math.sin(phase * 33 + b * 1.3 + t * 2),
            s =
              (b / 5 - 0.5) * (5.9 + 0.86 * Math.sin(l + phase * 13)) +
              0.38 * Math.sin(t * 2 + l + phase * 52);
          const fade =
            Math.sin((Math.PI * b) / 5) *
            Math.sin((Math.PI * a) / 12) *
            (0.85 + 0.15 * Math.cos(2 * t + a + b + phase * 16));
          point(
            x + dx * l - dz * s,
            z + dz * l + dx * s,
            s * 0.41 + phase * 13,
            phase * 9 + l * 0.14 + Math.max(0, l - 3.7) * 0.25 - speed * t,
            Math.min(1, power * fade * .64),
            0.046,
          );
          if (a && b) quad(5);
        }
      if (power < 0.09) continue;
      const ix = east(j),
        iz = south(j);
      for (let a = 0; a < 2; a++) {
        const age = (t * 0.84 + phase + a * 0.5) % 1,
          r = 0.35 + age * (2.1 + power * 1.6);
        for (let b = 0; b <= 15; b++) {
          const theta = (b / 15 - 0.5) * 3.75 + phase - 0.5;
          for (let c = 0; c < 2; c++) {
            const radius =
              r * (1 + 0.07 * Math.sin(theta * 5 + t * 2)) + c * (0.14 + 0.1 * Math.sin(b + age * 5));
            const along = radius * Math.cos(theta),
              side = radius * Math.sin(theta);
            point(
              ix + dx * along - dz * side,
              iz + dz * along + dx * side,
              b * 0.16,
              age + c * 0.08,
              Math.min(1, 1.16 * power * (1 - age) * Math.sin((b * Math.PI) / 15)),
              0.064,
            );
          }
          if (b) quad(1);
        }
      }
      for (let b = 0; b < (low ? 5 : 14); b++) {
        const rand = hash(b, j, 88),
          age = (t * (1.25 + rand) + hash(b, k, 7)) % 1;
        const side = (hash(b, k, 8) - 0.5) * (2.6 + age * 2),
          along = age * (0.5 + rand * 2);
        const px = ix + dx * along - dz * side,
          pz = iz + dz * along + dx * side,
          y = height(px, pz);
        if (y < -900) continue;
        const size = (0.042 + rand * 0.075) * power * Math.sin(age * Math.PI);
        o.position.set(px, y + 4 * age * (1 - age) * (0.5 + rand * 1.65) * power, pz);
        o.scale.set(size, size * (1 + Math.abs(1 - 2 * age) * 2), size);
        o.updateMatrix();
        drops.setMatrixAt(dropsUsed++, o.matrix);
      }
    }
    geo.userData.liveVertices=n
    geo.setDrawRange(0, m);
    sheet.visible = m > 0;
    drops.visible = dropsUsed > 0;
    if (m)
      for (const attr of [pos, uv, rgba, index, fadeMask]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, attr === index ? m : n * attr.itemSize);
        attr.needsUpdate = true;
      }
    waterfall.visible=sheets>0
    if(sheets){curtain.userData.liveVertices=sheets*63;curtain.setDrawRange(0,sheets*288);flight.needsUpdate=cp.needsUpdate=cc.needsUpdate=true;curtain.computeVertexNormals()}
    drops.count = dropsUsed;
    if (dropsUsed) {
      drops.material.opacity = light * 0.83;
      drops.instanceMatrix.needsUpdate = true;
    }
  }
  return {
    refresh,
    animate,
    dispose() {
      curtain.dispose();waterfall.material.dispose();geo.dispose();
      sheet.material.dispose();
      drops.dispose();
      drops.geometry.dispose();
      drops.material.dispose();
      map.dispose();
    },
  };
}
