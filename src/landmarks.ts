import {specimen} from './field'
import {stone,crown,trunk,breeze} from './growth'
import * as T from 'three';
import { hash } from './terrain-data';

// Draw repeated formations in batches. Anchor every cluster to its world cell.
export function landmarks(parent: T.Group, h: (x: number, z: number) => number, modern:boolean) {
  const winds:ReturnType<typeof breeze>[]=[]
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
    new T.CylinderGeometry(0.68, 1, 1, 12),
    new T.ConeGeometry(1, 1, 9),
    trunk().scale(1.48,1/7,1.48),
    crown().scale(.273,.269,.273),
    specimen('ivy'),specimen('clematis'),root.setAttribute('color',new T.BufferAttribute(mottling,3)),
    specimen('hoodoo').scale(1,.61,1),specimen('basalt').scale(1,.61,1),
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
    lean = 0,
    glow = false,
  ) {
    const key = shape + '/' + color;
    let batch = batches.get(key);
    if (!batch) {
      const wind=shape===5?breeze(modern,color,.107,-1.2,2.35,1.18):null
      if(wind)winds.push(wind)
      const mat = wind?.mat ?? (glow
        ? new T.MeshBasicMaterial({ color })
        : new T.MeshStandardMaterial({ color, flatShading: false, roughness: 0.76 }));
      if(shape>=6){mat.vertexColors=true;mat.side=T.DoubleSide}
      batch = new T.InstancedMesh(shapes[shape], mat, shape>=6?750:5300);
      batch.count = 0;
      batch.castShadow=shape>=4
      batch.receiveShadow = true;
      batches.set(key, batch);
      parent.add(batch);
    }
    if (batch.count >= batch.instanceMatrix.count) return;
    if (!glow&&shape!==6&&shape!==7&&shape!==8) footprints.push({ x, z, r: Math.max(w, d) * (shape === 1 ? 0.5 : 1) });
    part.position.set(x, y, z);
    part.scale.set(w, t, d);
    part.rotation.set(0, 0, lean);
    part.updateMatrix();
    batch.setMatrixAt(batch.count++, part.matrix);
  }
  const draw=(planet: number, a: number, b: number, seed: number, sites: number[][]) => {
    footprints.length = 0;
    batches.forEach((o) => (o.count = 0));
    for (let i = a - 10; i <= a + 10; i++)
      for (let j = b - 10; j <= b + 10; j++) {
        const f = hash(i, j, seed + 14),
          g = hash(j, i, seed + 5);
        const x = (i + f) * 96,
          z = (j + g) * 96,
          y = h(x, z),
          r = 0.65 + g * 0.84;
        const clear = (x: number, z: number) =>
          Math.hypot(x - 42, z - 62) < 46 || sites.some((q) => Math.hypot(q[0] - x, q[2] - z) < 65);
        if (clear(x, z)) continue;
        const close=Math.abs(i-a)<=4&&Math.abs(j-b)<=4
        if (planet === 1) {
          if (f > 0.8) {
            for (let k = 0; k <= 12; k++) {
              const t = (k * Math.PI) / 12;
              add(
                0,
                k % 3 === 0 ? 0xb74b23 : 0xcf6434,
                x + Math.cos(t) * 36 * r,
                y + Math.sin(t) * 42 * r,
                z,
                10 * r,
                12 * r,
                9 * r,
                t,
              );
            }
          } else
            for (let k = 0; k < 4; k++)
              add(close&&k===3?9:2, k % 2 ? 0xbb522c : 0xe68044, x, y + k * 4 * r, z, (16 - k * 2) * r, 6 * r, (14 - k) * r);
        } else if (planet === 2) {
          // Frostfall relief belongs to the destructible pack. A fixed
          // crystal batch would be left in the air after a shelf collapsed.
          continue;
        } else if (planet === 4) {
          for (let k = -3; k <= 3; k++) {
            const l = (26 - 5 * Math.abs(k)) * r;
            add(close&&k===0?10:2, k % 2 ? 0x271928 : 0x43303a, x + k * 4, y + l * 0.36, z + k * 3, 4, l, 4);
            add(2, 0xff6414, x + k * 4, y + l * 0.86, z + k * 3, 2.7, 0.38, 2.7, 0, true);
          }
        } else {
          for (let k = 0; k < 10; k++) {
            const xx = x + hash(k, i, seed + j) * 72 - 36,
              zz = z + hash(j, k, seed + i) * 72 - 36;
            if (clear(xx, zz)) continue;
            const t = r * (6 + hash(k, j, seed - i) * 20),
              yy = h(xx, zz);
            const near=Math.abs(i-a)<=5&&Math.abs(j-b)<=5
            add(near?4:2, planet === 3 ? 0x33254b : 0x443831, xx, yy + t * 0.44, zz, t * 0.066, t, t * 0.066);
            add(
              near?5:0,
              planet === 3 ? (k % 2 ? 0x106079 : 0x782881) : k % 2 ? 0x326942 : 0x719640,
              xx,
              yy + t,
              zz,
              t * 0.4,
              t * 0.35,
              t * 0.4,
            );
            if(planet===5&&close&&k%4===0&&t>9)
              add(k===4?7:6,0xffffff,xx,yy,zz+t*.05,t*.085,Math.min(2.6,t*.12),1)
            if (planet === 3)
              add(
                0,
                k % 2 ? 0x6cfaff : 0xff78cb,
                xx,
                yy + t * 1.28,
                zz,
                t * 0.21,
                t * 0.13,
                t * 0.21,
                0,
                true,
              );
          }
          if (planet === 5 && g > 0.73) {
            if(Math.abs(h(x-8,z)-y)>4||Math.abs(h(x+8,z)-y)>4)continue
            add(8,0xffffff,x,y,z,1,1,1)
            for(const sign of [-1,1])footprints.push({x:x+sign*8,z,r:2.7})
            if(close)add(7,0xffffff,x+8,y,z+2.45,2.25,3.9,1)
            add(1, 0x76e4ef, x, y + 11, z + 4, 10, 24, 1, 0, true);
            add(0, 0xc0ffff, x, y + 1, z + 5, 9, 1.8, 5);
          }
        }
      }
    batches.forEach((o) => {
      o.visible = o.count > 0;
      o.instanceMatrix.needsUpdate = true;
      if (o.visible) o.computeBoundingSphere();
    });
  };
  return Object.assign(draw,{tick(time:number){for(const wind of winds)wind.now.value=time}})
}
