import {batch,line} from './forge'
import {sound} from './audio'
import * as T from 'three';
import { piece, group } from './models';
import { hash, planet } from './terrain-data';
const V = T.Vector3;
const labels = ['', 'Sand crawler', 'Ice beast', 'Sky sentinel', 'Magma walker', 'Jungle runner'];
const colors = [0, 0xba5524, 0x4276a9, 0x532589, 0x392635, 0x226447];
const neon = [0, 0xffca47, 0x6dffff, 0xff79c8, 0xff6718, 0xc4ff4d];
const shell = new T.DodecahedronGeometry(1, 1),
  eye = new T.SphereGeometry(1, 18, 13),
  horn = new T.ConeGeometry(1, 1, 12);
export function creature(parent: T.Object3D, k: number, index: number) {
  const body = group(parent),
    head = group(body),
    limbs: T.Group[] = [];
  const c = colors[k],
    n = neon[k];
  const tall = k === 4 ? 1.6 : k === 1 ? 0.65 : 1;
  body.name = labels[k] + " " + index;
  body.scale.setScalar(index === 0 ? 1.3 : 1);
  piece(body,c,0,1.4*tall,0,k===5?1.08:1.48,1.05*tall,1.85,k===4?shell:eye);
  const hide=[0,0x984720,0x8bd3ef,0x804bb6,0x1e1c29,0x519641][k]
  piece(body,hide,0,1.19*tall,.09,1.04,.84*tall,1.83,eye)
  const tail=group(body);tail.position.set(0,tall*1.34,-1.29)
  if(k===5||k===1){
    // Overlap links along the tangent so a raised tail is a continuous taper.
    const arc=(i:number)=>new V(.23*Math.sin(.37*i),.093*i+.037*i*i,-.394*i)
    const up=new V(0,1,0)
    for(let i=0;i<8;i++){
      const a=arc(i),b=arc(i+1),mid=a.clone().lerp(b,.5)
      const r=(k===5?.412:.295)*(1-.093*i)
      const link=piece(tail,i%3?hide:c,mid.x,mid.y,mid.z,r,.5*a.distanceTo(b)+r*.73,r,eye)
      link.quaternion.setFromUnitVectors(up,b.sub(a).normalize())
      if(k===5)for(const side of [-1,1])
        piece(tail,side===1?0x77aa33:hide,side*r+mid.x,mid.y,mid.z,r*.45,.32,.126,eye).rotation.z=-side*.65
    }
    const tip=arc(8)
    piece(tail,n,tip.x,tip.y,tip.z,.12,.22,.14,eye,true).rotation.x=-.46
  }
  head.position.set(0, 1.8 * tall, 1.23);
  piece(head,c,0,0,0,1.22,.98,1.1,k===4?shell:eye);
  piece(head,hide,0,-.36,.81,.73,.46,.61,eye)
  if(k===3){
    piece(head,0xf8c857,0,-.19,1.34,.42,.92,.28,horn).rotation.x=1.78
    for(let i=-2;i<=2;i++)piece(head,i%2?hide:n,i*.212,.93-.05*i*i,-.15,.139,.8,.179,eye).rotation.x=-.94
  }else if(k!==1){
    piece(head,k===4?0xd35827:0x142236,0,-.16,1.383,.335,.158,.17,eye)
    for(const side of [-1,1])piece(head,0x171722,side*.165,-.14,1.51,.05,.064,.028,eye)
  }
  piece(head,0x192337,0,-.52,1.28,.44,.036,.116,eye)
  for (const side of [-1, 1]) {
    piece(head, 0x132139, side * 0.49, 0.15, 0.89, 0.43, 0.48, 0.27, eye);
    piece(head, n, side * 0.49, 0.18, 1.13, 0.24, 0.29, 0.13, eye, true);
    piece(head, 0xffffff, side * 0.43, 0.28, 1.24, 0.07, 0.09, 0.04, eye, true);
    piece(head,hide,side*.52,.574,.82,.56,.153,.25,eye).rotation.z=side*.28
    if(k===4){
      for(let j=0;j<3;j++){
        const x=side*(1.14-j*.09)
        line(head,n,[[x,-.36,.14],[x*.91,-.22,.59],[x*.79,.06,.68],[x*.94,.35,.33]],.022,true)
      }
      line(body,n,[[.98*side,2.56,1.26],[1.39*side,2.43,.63],[1.46*side,2.11,.22],[1.43*side,2.23,-.48],[1.32*side,1.79,-.76]],.061,true)
    }
    if(k===2||k===5){
     const ear=piece(head,c,side*1.02,.68,-.16,.38,k===5?.85:.49,.245,eye)
     ear.rotation.z=-side*.52
     piece(head,k===2?0xc9f3fc:0xdfbd6e,side*1.06,.73,.037,.19,k===5?.63:.37,.064,eye).rotation.z=ear.rotation.z
     for(let i=0;i<4;i++){
      const a=i*.37-.6
      piece(head,k===2?0xaaceed:0x73ad41,side*1.04,-.13+i*.121,-.11,.23,.16,.82,eye).rotation.set(a,.53*-side,0)
     }
    }
    if(k===1){
      piece(head,hide,side*.69,-.64,1.17,.23,.28,.58,eye).rotation.y=-side*.35
      line(head,hide,[[side*.56,.62,.39],[side*.82,1.09,.36],[side*1.36,1.25,.88]],.042)
      piece(head,n,side*1.36,1.25,.88,.092,.092,.092,eye,true)
      if(side===1)for(let j=0;j<5;j++)piece(body,j%2?hide:c,0,1.1,-1.44+j*.58,1.54-j*.022,.59,.47,eye)
    }
    if(k===2||k===4){
      for(let j=0;j<7;j++){
       const a=j*.45-1.12
       const spike=piece(body,k===4?hide:j%2?0xabe8ee:0x629ec9,side*(.74+.46*Math.cos(a)),1.91*tall+.37*Math.cos(a),.61-.37*j,.41,.76+.41*Math.cos(a),.38,k===4?shell:horn)
       spike.rotation.set(-.45,0,-side*.59)
      }
    }
    if(k===5)for(let j=0;j<5;j++){
      const plume=piece(head,j%2?n:hide,side*(.87+j*.062),.35-j*.17,-.32,.23,.74,.22,eye)
      plume.rotation.set(-1,0,-side*.76)
    }
    if (k === 2 || k === 5)
      piece(head, n, side * 0.86, 0.86, 0, 0.35, k === 2 ? 1.6 : 1, 0.39, horn).rotation.z = -side * 0.45;
    if (k === 3) {
      const wing=group(body);wing.position.set(side*.96,1.77,0)
      for(let j=0;j<7;j++){
       piece(wing,j%2?hide:c,side*(.66+.157*j),0,.91-.414*j,1.26,.152,.304,eye).rotation.y=.37*side
       piece(wing,n,side*(1.83+.157*j),0,.53-.414*j,.29,.064,.146,eye,true)
      }
      batch(wing);limbs.push(wing)
      piece(body, n, 0, 0.5, 0, 0.68, 1, 0.68, horn, true).rotation.x = Math.PI;
    } else {
      for (let j = -1; j <= 1; j += k === 1 ? 1 : 2) {
        const leg=group(body)
        leg.position.set(side*.94,1.41*tall,j)
        const reach=k===1?.91:.43
        piece(leg,c,reach*side*.52,-.32*tall,0,.398,.61*tall,.48,eye).rotation.z=side*(k===1?.98:.33)
        piece(leg,hide,side*reach,-.87*tall,.028,.29,.55*tall,.31,k===4?shell:eye)
        piece(leg,c,side*reach,-1.27*tall,.12,.363,.191*tall,.49,eye)
        for(let i=-1;i<2;i++)piece(leg,0xffe4be,side*reach+.16*i,-1.29*tall,.51,.082,.201,.106,horn).rotation.x=1.35
        batch(leg);limbs.push(leg);
      }
    }
  }
  for (let i = 0; i < 4; i++) piece(body, n, 0, 2.22 * tall, -i * 0.48, 0.37, 0.92, 0.37, horn, true);
  batch(tail);batch(head);batch(body)
  // Only animated creature parts are targets. Dust, warnings and health bars are decorative.
  const parts: T.Mesh[] = [];
  body.traverse(o => { if (o instanceof T.Mesh) parts.push(o); });
  const trail: T.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    if (k === 1 || k === 2)
      trail.push(piece(body, k === 1 ? 0xdb9756 : 0xd4f8ff, 0, 0, 0, 0.2, 0.2, 0.2, shell));
    if (k === 4) piece(body, n, 0, 1.28 + i * 0.31, -0.32, 1.51 - i * 0.05, 0.07, 1.4, shell, true);
  }
  const signal = piece(body, 0xffe666, 0, 3.6 * tall, 0, 0.22, 0.98, 0.22, undefined, true);
  const dot = piece(body, 0xffe666, 0, 2.92 * tall, 0, 0.16, 0.16, 0.16, eye, true);
  const bar = group(body);
  bar.position.y = Math.max(3.35, 4.35 * tall);
  function stripe(color: number, width: number, height: number, order: number) {
    const sprite = new T.Sprite(new T.SpriteMaterial({color, depthWrite:false, fog:false, toneMapped:false}));
    sprite.scale.set(width, height, 1);
    sprite.renderOrder = order;
    bar.add(sprite);
    return sprite;
  }
  stripe(0x101728, 2.24, 0.34, 4);
  const fill = stripe(0x58ff95, 2, 0.19, 5);
  function health(hits: number) {
    fill.center.x = hits ? 1 : 0.5;
    fill.scale.x = hits ? 1 : 2;
    fill.material.color.setHex(hits ? 0xffae32 : 0x58ff95);
  }
  return { body, head, tail, limbs, signal, dot, trail, parts, health, bar };
}
export function field(parent: T.Object3D, r: number, color: number) {
  const root = group(parent);
  const surface = new T.Mesh(
    new T.SphereGeometry(r, 48, 28),
    new T.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.085,
      side: T.DoubleSide,
      depthWrite: false,
    }),
  );
  root.add(surface);
  const ring = new T.Mesh(new T.TorusGeometry(r, 0.08, 6, 80), new T.MeshBasicMaterial({ color }));
  ring.rotation.x = Math.PI / 2;
  root.add(ring);
  const grid = new T.LineSegments(
    new T.WireframeGeometry(new T.IcosahedronGeometry(r, 2)),
    new T.LineBasicMaterial({ color, transparent: true, opacity: 0.13, depthWrite: false }),
  );
  root.add(grid);
  root.visible = false;
  return { root, grid, surface };
}
export function guardians(
  scene: T.Scene,
  height: (x: number, z: number) => number,
) {
  const dome = field(scene, 29, 0x44dfff),
    bubble = field(scene, 2.6, 0xff6500);
  bubble.surface.material.opacity = 0.18;
  bubble.grid.material.color.setHex(0xff8a12);
  const glow = new T.PointLight(0x53daff, 0, 24);
  scene.add(glow);
  const pool = Array.from({ length: 5 }, (_, i) =>
    Array.from({ length: 3 }, (_, j) => creature(scene, i + 1, j)),
  );
  for (const set of pool) for (const a of set) a.body.visible = false;
  let hold = 0,
    grace = 0,
    clock = 0,
    warning = 0,
    zone = '',
    status = '',
    chase = false;
  let protectedNow=false,previousActive=false
  const reset = (resume = false) => {
    previousActive=false
    hold = warning = 0;
    grace = resume ? 15 : 0;
    zone = '';
    status = '';
    chase = false;
    for (const set of pool) for (const a of set) a.body.visible = false;
    bubble.root.visible = false;
  };
  const ray = new T.Raycaster();
  function strike(origin: T.Vector3, dir: T.Vector3, limit: number, damage: Record<string,number>) {
    if (!zone || hold) return;
    ray.set(origin, dir);
    ray.far = limit;
    let target;
    for (const set of pool) for (const [j, a] of set.entries()) {
      if (!a.body.visible) continue;
      a.body.updateWorldMatrix(true,true);
      const hit = ray.intersectObjects(a.parts, false)[0];
      if (hit && hit.distance < ray.far) {
        ray.far = hit.distance;
        target = { a, key: zone + ':' + j, point: hit.point };
      }
    }
    if (!target) return;
    const {a, key, point} = target;
    const hits = damage[key] = (damage[key] ?? 0) + 1;
    a.health(hits);
    a.body.visible = hits < 2;
    if(!a.body.visible&&!pool.some(set=>set.some(item=>item.body.visible)))sound.play('reward','interface',.52,.91)
    return {point, gone: !a.body.visible};
  }
  function step(
    dt: number,
    seed: number,
    p: T.Vector3,
    ship: T.Vector3,
    park: boolean,
    aboard: boolean,
    atv: boolean,
    finds: T.Group[],
    reduced: boolean,
    damage: Record<string,number>,
  ) {
    clock += dt;
    const k = planet(seed);
    dome.root.position.copy(ship);
    dome.root.visible = park || dome.root.scale.x > 0.01;
    const size = T.MathUtils.damp(dome.root.scale.x, park ? 1 : 0, 12, dt);
    dome.root.scale.setScalar(size);
    dome.grid.rotation.y = reduced ? 0 : clock * 0.026;
    glow.position.copy(ship);
    glow.position.y += 7;
    glow.intensity = park ? 65 : 0;
    const safe = park && p.distanceTo(ship) <= 29;
    const active = k && k!==6 && !aboard;
    if(active&&previousActive&&safe!==protectedNow)sound.play('shield','interface',.28,safe?1.45:.83)
    protectedNow=safe;previousActive=!!active
    const previousGrace=grace
    grace = Math.max(0, grace - dt);
    if(active&&previousGrace&&grace===0)sound.play('menu','interface',.29,.81)
    if (hold > 0) {
      hold = Math.max(0, hold - dt);
      if (!hold) {
        grace = 5;
        sound.play('shield','interface',.48,1.22);
      }
    }
    if (safe || !active) hold = 0;
    let id = '',
      x = 0,
      z = 0,
      range = 0,
      count = 0;
    if (active) {
      for (const [i, o] of finds.entries())
        if ((o.visible || zone === 'guard' + i) && Math.hypot(o.position.x - p.x, o.position.z - p.z) < 94) {
          id = 'guard' + i;
          x = o.position.x;
          z = o.position.z;
          range = 94;
          count = 3;
          break;
        }
      if (!id) {
        const a = Math.round(p.x / 480),
          b = Math.round(p.z / 480);
        x = a * 480 + hash(a, b, seed) * 140 - 70;
        z = b * 480 + hash(b, a, seed) * 140 - 70;
        if ((a || b) && Math.hypot(x - p.x, z - p.z) < 116 && hash(a, b, seed + 3) > 0.3) {
          id = a + '/' + b;
          range = 116;
          count = 1;
        }
      }
    }
    if (zone !== id) {
      for (const set of pool) for (const a of set) a.body.visible = false;
      zone = id;
      warning = 0;
      chase = false;
    }
    if (count && pool[k-1].slice(0,count).every((_,j) => damage[id + ':' + j] === 2)) count = 0;
    const alert = count > 0 && !!id && !safe && !grace && !hold && Math.hypot(x - p.x, z - p.z) < range - 14;
    if (alert && !chase) {
      sound.play('scan','interface',.68,.73,undefined,110,.1,true);
      warning = 1.25;
    }
    chase = alert;
    warning = Math.max(0, warning - dt);
    for (let j = 0; j < count; j++) {
      const hits = damage[id + ':' + j] ?? 0;
      if (hits === 2) continue;
      pool[k-1][j].health(hits);
      const { body, head, tail, limbs, signal, dot, trail, bar } = pool[k - 1][j],
        v = body.position;
      const phase = j * 2.094 + hash(j, 1, seed) * 0.4 + clock * 0.23;
      let tx = x + Math.sin(phase) * 16,
        tz = z + Math.cos(phase) * 16;
      if (!body.visible) v.set(tx, height(tx, tz), tz);
      body.visible = true;
      const run = alert && !warning;
      if (hold || grace) {
        tx = x + Math.sin(j * 2.094) * 21;
        tz = z + Math.cos(j * 2.094) * 21;
      }
      if (run && !hold) {
        tx = p.x;
        tz = p.z;
      }
      const wave = clock * (run ? 9 : 4) + j * 2;
      const speed = run ? [0, 14, 17, 15, 10, 18][k] : 6;
      const angle = Math.atan2(tx - v.x, tz - v.z),
        dist = Math.min(speed * dt, Math.hypot(tx - v.x, tz - v.z));
      body.rotation.y = angle;
      v.x += Math.sin(angle) * dist;
      v.z += Math.cos(angle) * dist;
      const ds = Math.hypot(v.x - ship.x, v.z - ship.z);
      if (park && ds < 32) {
        const a = Math.atan2(v.x - ship.x, v.z - ship.z);
        v.x = ship.x + 32 * Math.sin(a);
        v.z = ship.z + 32 * Math.cos(a);
      }
      v.y =
        height(v.x, v.z) +
        (k === 3
          ? 2 + Math.sin(wave * 0.55)
          : k === 5
            ? Math.max(0, Math.sin(wave)) * 1.65
            : k === 1 && !alert
              ? -1.15
              : Math.sin(wave) * 0.12);
      head.rotation.y=.118*Math.sin(wave*.49)
      head.rotation.x=(k===1?.15:.065)*Math.cos(wave*.86)
      tail.rotation.y=.37*Math.sin(wave*.63)
      limbs.forEach((l, i) => {
        if (k === 3) l.rotation.z = Math.sin(wave + i * Math.PI) * 0.6;
        else {
          const gait=wave*(k===1?1.64:k===4?.61:1)+(i+Number(k!==1&&i>1))*Math.PI
          l.rotation.x=Math.sin(gait)*(run?.52:.21)
          l.position.y=1.41*(k===4?1.6:k===1?.65:1)+Math.max(0,Math.cos(gait))*(run?.23:.084)
        }
      });
      trail.forEach((l, i) => {
        const f = (clock * 1.25 + i * 0.2) % 1;
        l.position.set(Math.sin(i * 7) * f * 1.9, 0.24 + f * f, -1.2 - f * 3.6);
        l.scale.setScalar((1 - f) * 0.55);
      });
      if(body.visible&&!hold&&!safe)sound.play(['','growl','ice','sky','rock','jungle'][k],'environment',.53,alert?1.08:.92,v,115,alert?3:6)
      if(run)sound.play(['','step','steel','leaf','debris','grass'][k],'environment',.23,1.08,v,48,.48)
      if (k === 4) body.rotation.z = Math.sin(wave * 0.6) * 0.12;
      if (k === 2 && run) body.rotation.z = Math.sin(wave * 0.5) * 0.18;
      if (k === 3 && run) v.y -= 1.3;
      signal.visible = dot.visible = alert;
      if (k === 1) bar.position.y = alert ? 3.15 : 2.48;
      bar.scale.setScalar(T.MathUtils.clamp(v.distanceTo(p) / (18 * body.scale.x), 0.18, 1.5));
      if (run && !hold && Math.hypot(v.x - p.x, v.z - p.z) < (atv ? 3.6 : 2.7)) {
        hold = 2;
        sound.play('shield','combat',.68,.71);
      }
    }
    // Leave the camera clear on the first capture frame.
    if (hold)
      for (const { body } of pool[k - 1]) {
        const v = body.position,
          radius = atv ? 12 : 7;
        if (body.visible && Math.hypot(v.x - p.x, v.z - p.z) < radius) {
          const a = Math.atan2(v.x - p.x, v.z - p.z);
          v.x = p.x + radius * Math.sin(a);
          v.z = p.z + radius * Math.cos(a);
          v.y = height(v.x, v.z) + (k === 3 ? 2 : 0);
        }
      }
    bubble.root.visible = hold > 0;
    bubble.root.position.copy(p);
    bubble.root.position.y += 1;
    bubble.grid.material.opacity = hold < 1 ? 0.85 : 0.56;
    bubble.root.scale.setScalar((atv ? 1.22 : 1) * (1 + (reduced ? 0 : 0.045 * Math.sin(clock * 11))));
    status = !active
      ? ''
      : hold
        ? 'Bubble • ' + Math.ceil(hold) + ' s'
        : grace
          ? 'Protected • ' + Math.ceil(grace) + ' s'
          : safe
            ? 'Safe inside shield'
            : alert
              ? labels[k] + (warning ? ' spotted you!' : ' • Run!')
              : id
                ? (count ? 'Alien territory' : 'Area clear!')
                : '';
  }
  return {
    reset,
    strike,
    step,
    get held() {
      return hold > 0;
    },
    get status() {
      return status;
    },
    get zone() {
      return zone;
    },
    get grace() {
      return grace;
    },
    get dome() {
      return dome.root.visible;
    },
  };
}
