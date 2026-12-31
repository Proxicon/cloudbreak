import {specimen} from './field'
import {stone} from './growth'
import * as T from 'three';
import { hash } from './terrain-data';

// Only Verdara's living portals belong to the solo scenery. Both editions
// draw solid arches and basalt columns through the shared prospect view.
export function landmarks(parent: T.Group, h: (x: number, z: number) => number) {
  const arch=new T.CatmullRomCurve3([[-8,-4,0],[-8,9,.7],[-6,19,0],[-2,22,1],[5,20,0],[8,13,-1],[8,-4,0]].map(p=>new T.Vector3(...p)))
  const root=new T.TubeGeometry(arch,24,2.66,8)
  const bark=root.getAttribute('position'),mottling=new Float32Array(bark.count*3)
  for(let i=0;i<bark.count;i++){
    const x=bark.getX(i),y=bark.getY(i),z=bark.getZ(i)
    const h=.7+.27*Math.sin(x*3+z*2+y*.27)+hash(i,84,73)*.18
    const moss=y>16&&root.getAttribute('normal').getY(i)>.13
    mottling.set(moss?[h*.12,h*.29,h*.042]:[h*.165,h*.097,h*.051],i*3)
    bark.setXYZ(i,x+.18*Math.sin(y*.45+z),y,z+.13*Math.cos(x*2+y*.27))
  }
  root.computeVertexNormals()
  const shapes = [
    stone(),
    new T.BoxGeometry(),
    specimen('ivy'),specimen('clematis'),root.setAttribute('color',new T.BufferAttribute(mottling,3)),
  ];
  const batches = new Map<string, T.InstancedMesh>();
  const part = new T.Object3D();
  const footprints: { x: number; z: number; r: number }[] = [];
  parent.userData.footprints = footprints;
  function add(
    shape: number,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    t: number,
    d: number,
    glow = false,
  ) {
    const key = shape + '/' + color;
    let batch = batches.get(key);
    if (!batch) {
      const mat = glow
        ? new T.MeshBasicMaterial({ color })
        : new T.MeshStandardMaterial({ color, flatShading: false, roughness: 0.76 });
      if(shape>=2){mat.vertexColors=true;mat.side=T.DoubleSide}
      batch = new T.InstancedMesh(shapes[shape], mat, 441);
      batch.count = 0;
      batch.castShadow=shape>=2
      batch.receiveShadow = true;
      batches.set(key, batch);
      parent.add(batch);
    }
    if (batch.count >= batch.instanceMatrix.count) return;
    if (!glow&&shape===0) footprints.push({x,z,r:Math.max(w,d)});
    part.position.set(x, y, z);
    part.scale.set(w, t, d);
    part.updateMatrix();
    batch.setMatrixAt(batch.count++, part.matrix);
  }
  const draw=(planet: number, a: number, b: number, seed: number, sites: number[][]) => {
    footprints.length = 0;
    batches.forEach((o) => (o.count = 0));
    if(planet===5)for (let i = a - 10; i <= a + 10; i++)
      for (let j = b - 10; j <= b + 10; j++) {
        const f = hash(i, j, seed + 14),
          g = hash(j, i, seed + 5);
        const x = (i + f) * 96,
          z = (j + g) * 96,
          y = h(x, z);
        const clear = (x: number, z: number) =>
          Math.hypot(x - 42, z - 62) < 46 || sites.some((q) => Math.hypot(q[0] - x, q[2] - z) < 65);
        if (clear(x, z)) continue;
        const close=Math.abs(i-a)<=4&&Math.abs(j-b)<=4
        if(g<=.73||Math.abs(h(x-8,z)-y)>4||Math.abs(h(x+8,z)-y)>4)continue
        add(4,0xffffff,x,y,z,1,1,1)
        for(const sign of [-1,1])footprints.push({x:x+sign*8,z,r:2.7})
        if(close){
          add(3,0xffffff,x+8,y,z+2.45,2.25,3.9,1)
          add(2,0xffffff,x-8,y,z+2.45,2.2,3.7,1)
        }
        add(1,0x76e4ef,x,y+11,z+4,10,24,1,true)
        add(0,0xc0ffff,x,y+1,z+5,9,1.8,5)
      }
    batches.forEach((o) => {
      o.visible = o.count > 0;
      o.instanceMatrix.needsUpdate = true;
      if (o.visible) o.computeBoundingSphere();
    });
  };
  return draw
}
