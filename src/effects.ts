import {sound as audio} from './audio'
import * as THREE from 'three';

type Quality = 'low' | 'balanced' | 'high';
type EffectsOptions = { volume: number; reducedFlash: boolean; quality: Quality };

const up = new THREE.Vector3(0, 1, 0);
const pulseBlue = new THREE.Color('#69efff');
const pulseGold = new THREE.Color('#ffbc78');
const groundDust = ['#c99471', '#ac765f', '#f1c79b', '#774f48'];
const max = { smoke: 104, sparks: 92, rings: 5 };
const budgets = {
  low: { launch: 5, dust: 15, sparks: 16, trail: .11 },
  balanced: { launch: 9, dust: 31, sparks: 44, trail: .064 },
  high: { launch: 14, dust: 47, sparks: 76, trail: .043 },
};

function makeGlow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, 'rgba(255,255,255,0.97)');
  glow.addColorStop(.11, 'rgba(255,255,255,0.85)');
  glow.addColorStop(.34, 'rgba(255,255,255,0.27)');
  glow.addColorStop(.64, 'rgba(255,255,255,0.07)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeDust() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const u = (x - 63.5) / 63.5;
      const v = (y - 63.5) / 63.5;
      const waves = .09 * Math.sin(13 * u + 9 * v) +
        .054 * Math.sin(25 * v - 17 * u) + .032 * Math.sin(47 * u + 45 * v);
      const radius = Math.sqrt(u * u + v * v) + waves;
      const edge = Math.max(0, 1 - radius * radius) ** 1.7;
      const d = 4 * (x + 128 * y);
      const light = Math.max(0, Math.min(1, .87 + 1.3 * waves - v * .1));
      image.data[d] = image.data[d + 1] = image.data[d + 2] = light * 255;
      image.data[d + 3] = edge * 212;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createEffects(scene: THREE.Scene, onImpact: (point: THREE.Vector3) => void, heightAt:(x:number,z:number)=>number) {
  const root = new THREE.Group();
  root.name = 'Terrain pulse effects';
  scene.add(root);
  const glow = makeGlow();
  const dust = makeDust();

  let options: EffectsOptions = { volume: .55, reducedFlash: false, quality: 'balanced' };

  // Cap overlapping effects too, so continuous bursts respect the selected quality.
  const caps={low:{smoke:40,chips:30,plume:6},balanced:{smoke:78,chips:66,plume:18},high:{smoke:104,chips:92,plume:32}};
  const smoke = Array.from({ length: max.smoke }, () => {
    const material = new THREE.SpriteMaterial({ map: dust, transparent: true, depthWrite: false });
    const view = new THREE.Sprite(material);
    view.visible = false;
    root.add(view);
    return { view, velocity: new THREE.Vector3(), age: Infinity, life: 0, size: 0, spread: 1, opacity: 0, spin: 0 };
  });
  // Lit three-dimensional billows under the soft dust sprites, in one draw.
  const puffGeometry=new THREE.IcosahedronGeometry(1,1);
  const puffPos=puffGeometry.attributes.position;
  for(let i=0;i<puffPos.count;i++){
    const x=puffPos.getX(i),y=puffPos.getY(i),z=puffPos.getZ(i);
    const r=1+.12*Math.sin(x*7+y*3)*Math.cos(z*6-y*4);
    puffPos.setXYZ(i,x*r,y*r,z*r);
  }
  puffGeometry.computeVertexNormals();
  const plume=new THREE.InstancedMesh(puffGeometry,new THREE.MeshLambertMaterial({
    transparent:true,opacity:.34,depthWrite:false
  }),32);
  plume.frustumCulled=false;plume.visible=false;root.add(plume);
  plume.setColorAt(0,new THREE.Color());
  const puffs=Array.from({length:32},()=>({start:new THREE.Vector3(),velocity:new THREE.Vector3(),
    color:new THREE.Color(),size:0,age:10,life:0}));
  const puff=new THREE.Object3D();
  function billow(at:THREE.Vector3,strength:number){
    const count=options.quality==='high'?16:options.quality==='balanced'?10:4;
    for(let i=0;i<count;i++){
      const slot=puffs.find((p,j)=>j<caps[options.quality].plume&&p.age>=p.life);
      if(!slot)return;
      const angle=i*2.4,high=i%3===0;
      const reach=(high?6:23)*strength;
      slot.start.copy(at);slot.age=-i*.021;
      slot.velocity.set(Math.cos(angle)*reach,(high?34:9)*strength,Math.sin(angle)*reach);
      slot.size=(10+Math.random()*9)*strength;slot.life=3+Math.random()*1.7;
      slot.color.set(high?'#7e6053':'#daae84');
    }
  }
  function updatePlume(dt:number){
    plume.count=0;
    for(const p of puffs){
      if(p.age>=p.life)continue;
      p.age+=dt;
      if(p.age<0||p.age>=p.life)continue;
      const u=p.age/p.life;
      puff.position.copy(p.start).addScaledVector(p.velocity,1.6*(1-Math.exp(-p.age)));
      puff.position.x+=p.age*2.4;
      puff.position.y+=p.age*2;
      puff.rotation.set(u*1.7,p.velocity.x+u,.43*u);
      const r=p.size*Math.min(1,.15+u*5)*(1-u*u);
      puff.scale.set(r*1.24,r,r);puff.updateMatrix();
      plume.setMatrixAt(plume.count,puff.matrix);plume.setColorAt(plume.count++,p.color);
    }
    plume.visible=plume.count>0;
    if(plume.visible)plume.instanceMatrix.needsUpdate=plume.instanceColor!.needsUpdate=true;
  }
  const chipGeometry = new THREE.IcosahedronGeometry(1, 0);
  const chips=new THREE.InstancedMesh(chipGeometry,new THREE.MeshBasicMaterial({toneMapped:false}),max.sparks);
  chips.count=0;
  chips.visible=false;
  chips.frustumCulled=false;
  chips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  chips.setColorAt(0,new THREE.Color());
  root.add(chips);
  const sparks = Array.from({ length: max.sparks }, () => {
    const view = new THREE.Object3D();
    view.visible=false;
    return {view,velocity:new THREE.Vector3(),age:Infinity,life:0,size:0,color:new THREE.Color(),heat:false,bounced:false};
  });
  const ringGeometry = new THREE.RingGeometry(.91, 1, 64, 1);
  const rings = Array.from({ length: max.rings }, () => {
    const view = new THREE.Mesh(ringGeometry, new THREE.MeshBasicMaterial({
      color: pulseBlue, transparent: true, side: THREE.DoubleSide, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false,
    }));
    view.visible = false;
    root.add(view);
    return { view, age: Infinity, life: 0, start: 0, end: 0 };
  });

  const orbGeometry = new THREE.SphereGeometry(1, 14, 9);
  const orb = new THREE.Mesh(orbGeometry, new THREE.MeshBasicMaterial({ color: '#edfcff', toneMapped: false }));
  orb.scale.set(.58, 2.2, .58);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    color: pulseBlue, map: glow, opacity: .88, depthWrite: false, transparent: true,
    blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  const tail = new THREE.Mesh(orbGeometry, new THREE.MeshBasicMaterial({
    color: '#74eaff', transparent: true, opacity: .38, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  tail.scale.set(.33, 10, .33);
  const trail = new THREE.Group();
  trail.add(orb, halo, tail);
  trail.visible = false;
  root.add(trail);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({
    color: pulseGold, map: glow, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  flash.visible = false;
  root.add(flash);
  const launchLight = new THREE.PointLight('#7af1ff', 0, 47, 2);
  const impactLight = new THREE.PointLight('#ffbf7b', 0, 95, 2);
  root.add(launchLight, impactLight);

  const position = new THREE.Vector3();
  const move = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const spawnOffset = new THREE.Vector3();
  const yawAxis = new THREE.Vector3(0, 0, 1);
  const scratch = new THREE.Color();
  let flashAge = Infinity;
  let launchAge = Infinity;
  let flight: {
    from: THREE.Vector3; to: THREE.Vector3; hit: boolean; age: number; duration: number;
    emission: number; lift: number; strength:number;
  } | undefined;

  function addSmoke(
    at: THREE.Vector3, velocity: THREE.Vector3, size: number, spread: number,
    life: number, color: THREE.ColorRepresentation, opacity: number,
  ) {
    const grain = smoke.find((slot,i) => i<caps[options.quality].smoke && slot.age >= slot.life);
    if (!grain) return;
    grain.age = 0;
    grain.life = life;
    grain.size = size;
    grain.spread = spread;
    grain.opacity = opacity;
    grain.spin = THREE.MathUtils.randFloatSpread(.42);
    grain.velocity.copy(velocity);
    grain.view.position.copy(at);
    grain.view.scale.set(size, size * .9, 1);
    grain.view.material.color.set(color);
    grain.view.material.opacity = 0;
    grain.view.material.rotation = THREE.MathUtils.randFloatSpread(Math.PI * 2);
    grain.view.visible = true;
  }

  function addRing(
    at: THREE.Vector3, normal: THREE.Vector3, from: number, to: number, life: number, delay = 0,
  ) {
    const ring = rings.find(slot => slot.age >= slot.life);
    if (!ring) return;
    ring.age = -delay;
    ring.life = life;
    ring.start = from;
    ring.end = to;
    ring.view.position.copy(at);
    ring.view.quaternion.setFromUnitVectors(yawAxis, normal);
    ring.view.scale.set(from, from, 1);
    ring.view.material.opacity = 0;
    ring.view.visible = true;
  }

  function burst(at: THREE.Vector3,strength=1) {
    const budget = budgets[options.quality];
    flashAge = 0;
    flash.position.copy(at).addScaledVector(up, 5);
    flash.visible = true;
    impactLight.position.copy(flash.position);
    const small=strength<.6;

    if(!small&&strength<1.45)billow(at,strength);
    if(strength>=1.45){
      const count=Math.floor(budget.dust*.65);
      for(let i=0;i<count;i++){
        const a=2*Math.PI*(i+Math.random()*.8)/count;
        const speed=THREE.MathUtils.randFloat(53,87)*strength;
        move.set(Math.sin(a)*speed,THREE.MathUtils.randFloat(2,10),Math.cos(a)*speed);
        spawnOffset.copy(at).addScaledVector(move,.31+Math.random()*.23);
        addSmoke(spawnOffset,move,THREE.MathUtils.randFloat(16,33),2.4,
          THREE.MathUtils.randFloat(1.5,3.4),groundDust[i%4],.58);
      }
    }

    for (let index = 0; index < (small?5:budget.dust*(strength>=1.45?2:1)); index++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = THREE.MathUtils.randFloat(9, 32)*strength;
      const tall = index < budget.dust / 3;
      const loft = tall ? THREE.MathUtils.randFloat(12, 23)*strength : THREE.MathUtils.randFloat(1, 5);
      move.set(Math.cos(angle) * speed, loft, Math.sin(angle) * speed);
      spawnOffset.copy(at).addScaledVector(move, THREE.MathUtils.randFloat(.05, .32));
      addSmoke(spawnOffset, move, THREE.MathUtils.randFloat(14, 26)*strength, tall ? 5.2 : 3.1,
        THREE.MathUtils.randFloat(3.6, 6.4), groundDust[index % groundDust.length], tall ? .65 : .61);
    }

    for (let index = 0; index < (small?7:budget.sparks); index++) {
      const spark = sparks.find((slot,i) => i<caps[options.quality].chips && slot.age >= slot.life);
      if (!spark) break;
      const angle = Math.random() * Math.PI * 2;
      const speed = THREE.MathUtils.randFloat(12, 44)*strength;
      spark.life = THREE.MathUtils.randFloat(2.1, 4.6);
      spark.size = THREE.MathUtils.randFloat(.32, index%5===1?2.7:1.05)*strength;
      spark.heat = index % 3 === 0;
      spark.age = 0;
      spark.color.set(spark.heat ? '#ffb878' : groundDust[index % groundDust.length]);
      spark.velocity.set(Math.cos(angle) * speed, THREE.MathUtils.randFloat(12, 49)*strength, Math.sin(angle) * speed);
      spark.view.position.copy(at).addScaledVector(spark.velocity, .07);
      spark.view.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      spark.view.scale.setScalar(spark.size);
      spark.bounced=false;
      spark.view.visible = true;
    }

    // Pressure front along the crater lip. Keep the luminous rings for energy weapons.
    if(strength>=1.45)return;
    spawnOffset.copy(at).addScaledVector(up, 1.6);
    addRing(spawnOffset, up, 2, 71*strength, 1.15);
    spawnOffset.addScaledVector(up, 1.85);
    addRing(spawnOffset, up, 4, 94*strength, 1.35, .14);
  }

  function launch(from: THREE.Vector3, to: THREE.Vector3, hit: boolean, velocity = 145,strength=1) {
    if (flight) return;
    const distance = from.distanceTo(to);
    flight = { strength,from: from.clone(), to: to.clone(), hit, age: 0,
      duration: THREE.MathUtils.clamp(distance / velocity, .35, 6), emission: 0, lift: Math.min(16, distance * .045) };
    trail.position.copy(from);
    trail.visible = true;
    launchAge = 0;
    launchLight.position.copy(from);


    forward.copy(to).sub(from).normalize();
    addRing(from, forward, .8, 9, .53);
    spawnOffset.copy(from).addScaledVector(forward, 2);
    addRing(spawnOffset, forward, 1.2, 14, .6, .08);
    for (let index = 0; index < budgets[options.quality].launch; index++) {
      move.set(THREE.MathUtils.randFloatSpread(5.2), THREE.MathUtils.randFloat(.6, 4.1), THREE.MathUtils.randFloatSpread(5.2));
      move.addScaledVector(forward, THREE.MathUtils.randFloat(1.2, 6));
      spawnOffset.copy(from).addScaledVector(move, .19);
      addSmoke(spawnOffset, move, THREE.MathUtils.randFloat(1.8, 3.8), 3,
        THREE.MathUtils.randFloat(1.5, 2.65), index % 2 === 0 ? '#b8d6d6' : '#778f98', .59);
    }
  }

  function stepFlight(dt: number) {
    if (!flight) return;
    flight.age += dt;
    flight.emission -= dt;
    const u = Math.min(1, flight.age / flight.duration);
    position.lerpVectors(flight.from, flight.to, u);
    position.y += Math.sin(u * Math.PI) * flight.lift;
    move.copy(position).sub(trail.position).normalize();
    tail.position.copy(move).multiplyScalar(-5.9);
    tail.quaternion.setFromUnitVectors(up, move);
    orb.quaternion.copy(tail.quaternion);
    halo.scale.setScalar((8.5 + Math.sin(u * Math.PI) * 3) * (options.reducedFlash ? .62 : 1));
    halo.material.opacity = options.reducedFlash ? .58 : .96;

    if (flight.emission <= 0 && u < .98) {
      flight.emission += budgets[options.quality].trail;
      move.multiplyScalar(-.65).add(up);
      addSmoke(trail.position, move, 2.6 + u * 1.43, 2.45, 1.38 + u * .75, '#acd7d9', .62);
    }
    trail.position.copy(position);

    if (u >= 1) {
      const arrival = flight;
      flight = undefined;
      trail.visible = false;
      if (arrival.hit) {
        onImpact(arrival.to.clone());
        burst(arrival.to,arrival.strength);
      } else {
        move.set(0, 3, 0);
        addSmoke(arrival.to, move, 3.6, 3, 1.8, '#cde9df', .52);
      }
    }
  }

  function step(dt: number) {
    stepFlight(dt);
    updatePlume(dt);
    launchAge += dt;
    flashAge += dt;
    launchLight.intensity = options.reducedFlash ? 0 : 1050 * Math.max(0, 1 - launchAge / .42) ** 3;
    impactLight.intensity = options.reducedFlash ? 0 : 6100 * Math.max(0, 1 - flashAge / .87) ** 3;
    if (flash.visible) {
      const envelope = Math.min(1, flashAge * 16) * Math.max(0, 1 - flashAge / .99) ** 2;
      flash.material.opacity = envelope * (options.reducedFlash ? .38 : .91);
      flash.scale.setScalar((25 + flashAge * 36) * (options.reducedFlash ? .76 : 1));
      if (flashAge >= .99) flash.visible = false;
    }

    for (const grain of smoke) {
      if (!grain.view.visible) continue;
      grain.age += dt;
      const t = grain.age / grain.life;
      if (t >= 1) {
        grain.view.visible = false;
        continue;
      }
      grain.view.position.addScaledVector(grain.velocity, dt * (1 - t * .52));
      const scale = grain.size * THREE.MathUtils.lerp(1, grain.spread, Math.sqrt(t));
      grain.view.scale.set(scale * (1 + t * .16), scale * .93, 1);
      grain.view.material.rotation += dt * grain.spin;
      grain.view.material.opacity = grain.opacity * Math.min(1, t * 12) * (1 - t) ** 1.15;
    }

    chips.count=0;
    for (const spark of sparks) {
      if (!spark.view.visible) continue;
      spark.age += dt;
      const t = spark.age / spark.life;
      if (t >= 1) {
        spark.view.visible = false;
        continue;
      }
      spark.velocity.y -= dt * 19;
      spark.view.position.addScaledVector(spark.velocity, dt);
      spark.view.rotation.x += dt * 4;
      spark.view.rotation.y += dt * 2.8;
      const pos=spark.view.position;
      if(spark.velocity.y<0){
        const floor=heightAt(pos.x,pos.z)+spark.size*.35;
        if(pos.y<floor){
          if(spark.heat||spark.bounced){spark.view.visible=false;spark.age=Infinity;continue;}
          pos.y=floor;
          spark.velocity.multiplyScalar(.48);
          spark.velocity.y*=-.58;
          spark.bounced=true;
        }
      }
      const size=spark.size*Math.sqrt(1-t);
      spark.view.scale.set(size,spark.heat?size*.34:size*.69,size*.56);
      spark.view.updateMatrix();
      chips.setMatrixAt(chips.count,spark.view.matrix);
      scratch.copy(spark.color);
      if(spark.heat)scratch.lerp(pulseGold,t*.36).multiplyScalar(1-t*.67);
      chips.setColorAt(chips.count++,scratch);
    }

    chips.visible=chips.count>0;
    if(chips.visible)chips.instanceMatrix.needsUpdate=chips.instanceColor!.needsUpdate=true;
    for (const ring of rings) {
      if (!ring.view.visible) continue;
      ring.age += dt;
      const t = ring.age / ring.life;
      if (t >= 1) {
        ring.view.visible = false;
        continue;
      }
      if (t < 0) continue;
      const size = THREE.MathUtils.lerp(ring.start, ring.end, 1 - (1 - t) ** 2);
      ring.view.scale.set(size, size, 1);
      ring.view.material.opacity = Math.min(1, t * 12) * (1 - t) ** 1.4 * (options.reducedFlash ? .2 : .62);
    }
  }

  function clear() {
    flight = undefined;
    trail.visible = false;
    flash.visible = false;
    launchAge = flashAge = Infinity;
    launchLight.intensity = impactLight.intensity = 0;
    for(const p of puffs)p.age=10;
    plume.visible=false;plume.count=0;
    chips.visible=false;chips.count=0;
    for (const pool of [smoke, sparks, rings]) {
      for (const item of pool) {
        item.age = Infinity;
        item.view.visible = false;
      }
    }
    audio.clear();
  }

  function dispose() {
    clear();
    scene.remove(root);
    root.traverse(object => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) object.material.dispose();
    });
    plume.dispose();puffGeometry.dispose();
    chips.dispose();
    chipGeometry.dispose();
    ringGeometry.dispose();
    orbGeometry.dispose();
    glow.dispose();
    dust.dispose();
    audio.dispose();
  }

  async function prepare(compile: () => Promise<unknown>) {
    const samples = [...smoke.map(p=>p.view), chips, plume, ...rings.map(p=>p.view), trail, flash];
    for (const sample of samples) {
      sample.visible = true;
      sample.traverse(part => { part.frustumCulled = false; });
    }
    try {
      await compile();
    } finally {
      for (const sample of samples) {
        sample.visible = false;
        if(sample!==chips&&sample!==plume)sample.traverse(part => { part.frustumCulled = true; });
      }
    }
  }

  return {
    launch, step, clear, dispose, prepare,
    active: () => flight !== undefined,
    inFlight: () => flight ? trail.position : undefined,
    stats: () => ({
      billows:plume.count,
      inFlight: Number(Boolean(flight)),
      smoke: smoke.filter(item => item.view.visible).length,
      sparks: sparks.filter(item => item.view.visible).length,
      rings: rings.filter(item => item.view.visible).length,
    }),
    setOptions(next: EffectsOptions) {
      options = next;
      audio.setVolume(next.volume);
    },


    audioLayers:audio.ready,
    charge: audio.charge,
    audioStart: audio.soundStart,
    audioSuspend: audio.suspend,
    burst,
  };
}
