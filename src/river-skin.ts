import {bendSurface} from './projection'
import * as T from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { normalGeometry, positionLocal, normalView, positionViewDirection, normalMap, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { hash } from './terrain-data';

// Differentiate a seamless random height field. Broad swells and little
// capillary waves are then advected independently in the fragment shader.
export function riverSkin(modern: boolean) {
  const n = 512,
    h = new Float32Array(n * n),
    pixels = new Uint8Array(n * n * 4);
  for (const [nx, nz, amp] of [
    [9, 13, 4],
    [19, 32, 2.5],
    [37, 65, 1.4],
    [81, 125, 0.62],
    [165, 205, 0.21],
  ]) {
    const sample = (i: number, j: number) => hash(i % nx, j % nz, nx);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = (x * nx) / n,
          v = (y * nz) / n,
          i = u | 0,
          j = v | 0;
        const s = T.MathUtils.smootherstep(u - i, 0, 1),
          t = T.MathUtils.smootherstep(v - j, 0, 1);
        h[x + y * n] +=
          amp *
          ((1 - t) * ((1 - s) * sample(i, j) + s * sample(i + 1, j)) +
            t * ((1 - s) * sample(i, j + 1) + s * sample(i + 1, j + 1)));
      }
  }
  const at = (i: number, j: number) => h[((i + n) % n) + n * ((j + n) % n)];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = (y * n + x) * 4;
      pixels[k] = 128 + 112 * T.MathUtils.clamp(at(x - 1, y) - at(x + 1, y), -1, 1);
      pixels[k + 1] = 128 + 112 * T.MathUtils.clamp(at(x, y - 1) - at(x, y + 1), -1, 1);
      pixels[k + 2] = T.MathUtils.clamp(128+42*(at(x,y)-4.365),0,255);
      pixels[k + 3] = 255;
    }
  const waterNormal = new T.DataTexture(pixels, n, n);
  waterNormal.wrapS = waterNormal.wrapT = T.RepeatWrapping;
  waterNormal.generateMipmaps = true;
  waterNormal.minFilter = T.LinearMipmapLinearFilter;
  waterNormal.magFilter = T.LinearFilter;
  waterNormal.needsUpdate = true;
  const clock = uniform(0);
  const options = {
    vertexColors: true,
    transparent: true,
    opacity: 0.8,
    metalness: 0.27,
    roughness: 0.33,
    side: T.DoubleSide,
  };
  const waterMat = modern ? new MeshStandardNodeMaterial(options) : new T.MeshStandardMaterial(options);
  // Thin sheets have no enclosed volume. Draw both faces in one pass.
  waterMat.userData.surface=2
  waterMat.forceSinglePass = true;
  if (waterMat instanceof MeshStandardNodeMaterial) {
    const p = uv();
    const a = texture(waterNormal, p.mul(0.56).add(vec2(0.002, -0.013).mul(clock))).xy.sub(0.5);
    const b = texture(
      waterNormal,
      vec2(p.x.mul(1.21).add(p.y.mul(0.72)), p.y.mul(1.21).sub(p.x.mul(0.72)))
        .add(vec2(-0.024, -0.035).mul(clock))
        .add(a.mul(0.027)),
    ).xy.sub(0.5);
    const c = texture(waterNormal, p.mul(3.19).add(vec2(0.029, -0.082).mul(clock)).add(b.mul(0.023))).xy.sub(
      0.5,
    );
    // The compatibility path has no Gelatin colour attachment. Match
    // its grazing response and use the same advected capillary normals.
    const fres=normalView.dot(positionViewDirection).abs().oneMinus().pow(4)
    const glimmer=a.x.add(b.y).add(c.x).smoothstep(.26,.67)
    // Store the unperturbed wave field in blue. Both fallback renderers
    // use it to carry lighter aerated water down the face of a drop.
    const slope=normalGeometry.xz.length().smoothstep(.12,.58)
    const chute=vec2(positionLocal.x.add(positionLocal.z.mul(.81)).mul(.21),positionLocal.y.mul(-.073).sub(clock.mul(.53)))
    const ribbon=texture(waterNormal,chute.add(a.mul(.16))).b.add(b.x.mul(.71)).smoothstep(.35,.76).mul(slope)
    waterMat.emissiveNode=vec3(.29,.44,.57).mul(fres.mul(.54).add(glimmer.mul(.17))).add(vec3(.42,.56,.58).mul(ribbon))
    waterMat.opacityNode=fres.mul(.25).add(.75).max(ribbon)
    waterMat.normalNode = normalMap(vec3(a.mul(0.49).add(b.mul(0.34)).add(c.mul(0.22)).add(0.5), 1));
  } else {
    waterMat.normalMap = waterNormal;
    waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.riverTime = clock;
      const varying='varying vec3 riverFace;\n'
      shader.vertexShader=varying+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        riverFace=vec3(.21*(position.x+.81*position.z),-.073*position.y,length(normal.xz));
      `)
      shader.fragmentShader = varying+
        'uniform float riverTime;\n' +
        shader.fragmentShader
          .replace('#include <opaque_fragment>',`
             // Compress only bright direct reflections. Near the twin lamps
             // the reflected spot can otherwise swamp the moving normal map.
             vec3 hot=max(outgoingLight-vec3(.62),vec3(0.));
             outgoingLight+=hot/(1.+hot*1.7)-hot;
             float grazing=pow(max(0.,1.-abs(dot(normal,normalize(vViewPosition)))),4.);
             outgoingLight+=vec3(.29,.44,.57)*(.54*grazing+.17*smoothstep(.26,.67,a.x+b.y+c.x));
             vec2 chute=riverFace.xy-vec2(0.,.53*riverTime);
             float ribbon=smoothstep(.35,.76,texture2D(normalMap,chute+a*.16).b+.71*b.x)*smoothstep(.12,.58,riverFace.z);
             outgoingLight+=vec3(.42,.56,.58)*ribbon;
             diffuseColor.a=max(.75+.25*grazing,ribbon);
             #include <opaque_fragment>
             `)
          .replace(
            '#include <normal_fragment_maps>',
            T.ShaderChunk.normal_fragment_maps.replace(
              /vec3 mapN = texture2D[^;]+;/,
              `
    vec2 p=vNormalMapUv;
    vec2 a=texture2D(normalMap,p*.56+vec2(.002,-.013)*riverTime).xy-.5;
    vec2 b=texture2D(normalMap,mat2(1.21,-.72,.72,1.21)*p+vec2(-.024,-.035)*riverTime+a*.027).xy-.5;
    vec2 c=texture2D(normalMap,p*3.19+vec2(.029,-.082)*riverTime+b*.023).xy-.5;
    vec3 mapN=vec3(2.*(.49*a+.34*b+.22*c),1.);
   `,
            ),
          );
    };
  }
  bendSurface(waterMat)
  return { waterMat, clock, waterNormal };
}
