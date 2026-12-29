import {MOON,MOON_SEED,BELT,beginLunar,lunarAim,lunarSight,lunarStep} from './lunar.js'
import {moduleBlocked} from './modules'
import {undermines,type Destination} from './outpost'
import {unsafeCrater} from './crater-risk'
import {lunarObstruction,padApproach,padPose,padOffset,padRange,samePad} from './lunar-pad'
import {steerGallery,type WingContact} from './wing-clearance'
import {PlanetFluids} from './planet-fluids.js'
import {amplitude,crest} from './swell'
import {advanceIce,freshIce,iceTop,fracture} from './pack'
import {province} from './frontier'
import {floodRooms} from './habitat'
import {distantLevel,distantTransfer,distantFlood,invalidateFlood} from './caverns'
import {flightStep,canonical,radii,rangeBearing,homeRegion} from './globe'
import {flightPitch} from './drive.js'
import {hoverChase} from './crew-camera.js'
import {asteroidFloor,asteroidHit} from './asteroids.js'
import {recoverSoloAsteroids} from './asteroid-recovery.js'
import {canBoardInOrbit,orbitalPickupAltitude,planAsteroidLanding,planAsteroidRecall,sampleAsteroidLanding} from './asteroid-landing.js'
import {fieldAltitude,hullBlocked,landingDeck,transit,manualScale} from './orbital-flight.js'
import {arrivalAltitude,arrivalPitch,brakingHeight,descentHeight} from './orbit-approach'
import {ORBIT,CX,CZ,CEILING,FLOOR,orbitMix,inBay,newSky,worlds,liftX,liftZ} from './orbital'
import {carrier} from './carrier'
import {batch} from './forge'
import {sound} from './audio'
import {newSea,anchored,dives} from './tides'
import {orbit,orbitalStars} from './orbit'
import { guardians } from './guardians';
import {specimen} from './field'
import { landmarks } from './landmarks';
import {counts} from './transport'
import * as T from 'three';
import {Prospect} from './prospect'
import {createImpactStore} from './fire-impacts'
import {rainfall,routeGuard,settle} from './runoff'
import {upgradeGround} from './geology.js'
import { TerrainData, hash, track, clamp, planet, LIMITS } from './terrain-data';
import { freshRail, motion, railway, nodes, names, snap, followGrade, type Pair } from './rail';
import { models, group, piece, relic, relicNames } from './models';
import {drift} from './fronts.js'
import type { createWorld } from './world';
type World = ReturnType<typeof createWorld>;
type Ground = ReturnType<World['snapshot']>;
const V = T.Vector3;
const tint = ['#8fd7fd', '#ed945a', '#b4f3ff', '#bd80ff', '#fd694e', '#60efad','#33dfef','#0a0f20'];
type Point = [number, number, number];
export type Reserve={
  stowed?:number
  dock:number;hull:{position:number[];yaw:number;ramp:boolean;deck:number};place:number;bay:boolean;wet:boolean;
  atvs:{position:number[];yaw:number;attached:boolean;place:number}[]
  machines:ReturnType<typeof newSea>['craft']
}
const start = () => ({
  lunar:null as ReturnType<typeof beginLunar>|null,
  lunarRecall:null as ReturnType<typeof beginLunar>|null,
  lunarPad:null as string|null,
  reserve:null as Reserve|null,
  sea:newSea(),sky:newSky(),bravo:false,
  dropId:0,charges:[] as {place:number;x:number;y:number;z:number;speed:number;deep:boolean;water:number;entered?:boolean;seed?:number;age?:number;id?:number}[],deep:false,cooldown:0,floodClock:0,
  ship: [42, 0, 62] as Point,
  yaw: 0,
  ride: '',
  flight: 'park',
  dock: -1,
  velocity: 0,
  rail: freshRail(),railCab:false,
  pads: [] as Point[],
  homePads: [] as Point[],
  cargo: [] as number[],
  gallery: [] as number[],
  sites: [] as Point[],
  visited: [] as number[],
  visit: null as Ground | null,
  laser: false,
  rescue: null as null|{slot:number;stage:number;drop?:number[]},
  damage: {} as Record<string, number>,
  summon: null as Point | null,
  orbit: false,
  carrier: { slot: -1, stowed: false, rider: -1 },
  view: 0,
  pitch: -0.18,
  weapon: 0,
});
export type State = ReturnType<typeof start>;
const el = (id: string) => document.getElementById(id)!;
const vec = (a: number[]) => new V().fromArray(a);
export function expedition(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  world: World,
  p: T.Vector3,
  homeObjects: T.Object3D[],
  move: (v: T.Vector3) => void,
  notify: (text: string) => void,
  save: () => void,
  burst: (v: T.Vector3) => void,
  blocked: (v: T.Vector3) => boolean,
  fortress:ReturnType<typeof import('./fortress').createFortress>,
  padBusy:(point:T.Vector3)=>boolean,
  plasma:import('./plasma').Plasma,
  groundBusy:(v:T.Vector3)=>boolean,
) {
  const root = group(scene),
    home = group(root),
    alien = group(root),
    m = models(root),
    rails = railway(home, world.heightAt);
  const space=orbit()
  let jumping=-1,jumpTime=0,landAfter=false,reduced=false
  const wild = guardians(scene, world.heightAt);
  const h = world.heightAt,
    ship = m.ship.position,
    train = m.train.position;
  let s = start(),
    base: Ground | null = null,
    place = 0,
    menu = '',
    selection = 0,
    landing: T.Vector3 | null = null,
    recall: T.Vector3 | null = null,
    age = 0,
    beamAge = 0,
    scanTime = 0;
  let lift = 0,flightSpeed=0,followHorizon=false;
  // Like the other solo assists, a save during an approach reloads safely
  // in hover. Keep elapsed time and the route out of the persisted sky.
  type Approach=Extract<ReturnType<typeof planAsteroidLanding>,{legs:unknown[]}>
  type Pickup=Extract<ReturnType<typeof planAsteroidRecall>,{legs:unknown[]}>
  let outpostFlight:(id?:string)=>Destination|undefined=()=>undefined
  let padRoute:NonNullable<ReturnType<typeof padApproach>>|undefined
  let orbitalPickup:Pickup|undefined
  let asteroidRoute:Approach|undefined,asteroidElapsed=0
  function clearLanding(){
    landing=null
    padRoute=undefined
    orbitalPickup=undefined
    asteroidRoute=undefined
    asteroidElapsed=0
  }
  const probe=new V()
  function shelfBusy(at:{x:number,y:number,z:number}){
    probe.set(at.x,at.y,at.z)
    return padBusy(probe)||ark.busy(probe,22)
  }
  function pickupBlocked(at:{x:number,y:number,z:number}){
    return p.distanceTo(at)<17||ark.nearHull(at)||shelfBusy(at)
  }
  function inPickupZone(){
    return p.y>=orbitalPickupAltitude&&!ark.inHall()&&!(ark.here()&&fortress.aboard(p))
  }
  function boardingRange(){
    return inPickupZone()&&ship.y>=orbitalPickupAltitude&&ark.local()&&!recall&&!orbitalPickup&&
      !s.sky.shipBay&&!s.sky.route&&!s.sky.portal&&!s.rescue&&s.flight!=='cruise'&&!ark.nearHull(ship)&&
      canBoardInOrbit(place,{...p,bootSurface:s.sea.bootSurface},ship,s.sky.asteroids)
  }
  function hail(yaw:number){
    if(recallMoon())return
    if(!inPickupZone()||s.ride||s.sky.piloting||![-1,4].includes(s.sea.pilot))return
    if(recall||orbitalPickup||s.sky.route||s.sky.portal||s.sky.dispatch||s.rescue||jumping!==-1||menu){
      notify('Wait for the ship to finish its approach');return
    }
    if(boardingRange()){notify('Starship in reach • E Board');return}
    const caller={...p,yaw,jet:s.sea.pilot===4,bootSurface:s.sea.bootSurface}
    const route=planAsteroidRecall(place,caller,s.sky.asteroids,pickupBlocked)
    if(!route||!('legs' in route)){notify(route?.reason||'Move clear and hail again');return}
    // As in a deck call, jump to the clear approach first. Never save this
    // as a terrestrial summon, which would seek a ground site on reload.
    clearLanding()
    orbitalPickup=route
    ship.copy(route.from);s.yaw=route.from.yaw
    s.sky.shipPlace=place;s.sky.shipBay=false;s.sky.afterburner=0;s.sea.afloat=false
    s.summon=null;s.dock=-1;s.flight='hover';s.velocity=flightSpeed=lift=0
    sound.play('rift','vehicles',.64,1,ship,220)
    notify(route.hover?'Ship approaching • X Cancel':'Ship landing nearby • X Cancel')
  }
  let wingBump:(WingContact&{id:number})|undefined,wingSerial=0,lastBump=-Infinity
  const ark=carrier(scene,world,fortress,()=>s,()=>place,p,ship,move,notify,save,()=>{
    if(!s.sky.route&&!s.sky.portal&&!recall){menu='space';selection=0;sound.play('menu','interface',.41)}
  },q=>groundBusy(q)||world.treeOccupied(q.x,q.z,10)||!!place&&(props.userData.footprints??[]).some((o:{x:number,z:number,r:number})=>Math.hypot(o.x-q.x,o.z-q.z)<o.r+10))
  const local = (v: T.Vector3) => v.clone().sub(ship).applyAxisAngle(T.Object3D.DEFAULT_UP, -s.yaw);
  const port = (x: number, z: number) =>
    new V(x, 0, z).applyAxisAngle(T.Object3D.DEFAULT_UP, s.yaw).add(ship);
  const overFort=(v:T.Vector3,margin=0)=>ark.here()&&fortress.overHull(v.x,v.z,margin)
  const support=(x:number,z:number)=>ship.y>=fieldAltitude?
    Math.max(h(x,z),asteroidFloor(place,x,ship.y+.15,z,s.sky.asteroids)):
    ark.here()&&s.dock>=0&&fortress.overHull(x,z)?fortress.root.position.y+fortress.deck:s.sky.shipBay?FLOOR:h(x,z)
  function choosePad(from:T.Vector3,called:boolean){
    const slots=[0,1].map(slot=>({...fortress.pad(slot),slot}))
    if(!called)slots.sort((a,b)=>a.point.distanceToSquared(from)-b.point.distanceToSquared(from))
    const target=slots.find(({point})=>(!called||point.distanceTo(p)>15)&&!padBusy(point))
      ?? slots.find(({point})=>point.distanceTo(p)>10&&!padBusy(point))
    if(!target)return null
    s.dock=target.slot
    s.yaw=target.yaw
    return target.point
  }
  function cancelDispatch(){
    const a=s.sky,d=a.dispatch
    if(!d)return
    ship.fromArray(d.position);a.shipPlace=d.planet;a.shipBay=d.bay
    s.yaw=d.yaw;s.flight=d.flight;s.velocity=d.velocity;s.sea.afloat=d.wet;s.dock=-1
    recall=null;s.summon=null;a.dispatch=null
    sound.play('servo','vehicles',.42);notify('Ship returned to '+worlds[a.shipPlace]);save()
  }
  function requestDeck(){
    if(recallMoon())return
    if(recall||!ark.here()||s.sky.route||s.sky.portal||s.sky.flying){notify('Wait for the deck to be clear');return}
    if(s.dock>=0&&s.flight==='park'){notify('Ship on rear deck • E beside ship');return}
    const origin={position:ship.toArray(),planet:s.sky.shipPlace,yaw:s.yaw,velocity:s.velocity,flight:s.flight,bay:s.sky.shipBay,wet:s.sea.afloat}
    const target=choosePad(p,true)
    if(!target){sound.play('menu','interface',.42,.56);notify('Deck blocked • Y to board ship');return}
    s.sky.dispatch=origin
    if(!ark.local()||s.sky.shipBay||s.sky.fortBay||ship.y>ORBIT){
      ship.copy(target);ship.y+=s.sky.fortBay?42:148;sound.play('rift','vehicles',.64)
    }
    s.sky.shipPlace=place;s.sky.shipBay=false;s.sea.afloat=false
    recall=target;clearLanding();s.flight='hover';s.velocity=0
    notify('Ship incoming • rear deck   X Cancel')
  }
  function deck(v: T.Vector3) {
    const q = local(v);
    if (!ark.local()||s.sea.afloat||s.flight !== 'park' || Math.abs(q.x) > 2.9 || q.z < -5 || q.z > 10.4) return -Infinity;
    return T.MathUtils.lerp(ship.y + 0.72, support(v.x, v.z), clamp((q.z - 5) / 5.4, 0, 1));
  }
  const line = piece(root, 0x42cbff, 0, 0, 0, 0.09, 0.09, 1, undefined, true);
  line.visible = false;
  const bridge = group(home);
  bridge.position.set(-108, 0, 148);
  piece(bridge, 0x374655, 0, 1.5, -10, 39, 3, 8);
  piece(bridge, 0x596877, 0, 1.36, -19, 39, 0.28, 10.5).rotation.x = -0.292;
  piece(bridge, 0xfbb954, 0, 3, -14, 39, 0.12, 0.5);
  for (const x of [-16, 16]) piece(bridge, 0x66fffb, x, 6, -9, 0.3, 6, 0.3, undefined, true);
  for(const x of [-18.4,18.4]){
    for(let j=0;j<7;j++)piece(bridge,0xe2b873,x,3.02,-12.8+j,.35,.07,.55)
    piece(bridge,0x596578,x,3.49,-9.71,.26,.98,6.4)
  }
  const gallery = group(home);
  gallery.position.set(12, 0, 43);
  piece(gallery, 0x204252, 0, 0.03, 0, 44, 0.12, 5);
  for(let i=0;i<18;i++){
    const x=(i-8.5)*2.38
    piece(gallery,0x202737,x,.087,0,2.27,.11,3.49)
    piece(gallery,0xe2b873,x,.149,1.45,1.47,.045,.14)
  }
  const display = relicNames.map((_, i) => {
    const r = relic(gallery, i);
    r.position.x = (i - 8.5) * 2.38;
    return r;
  });
  batch(gallery,false);batch(bridge)
  const finds = relicNames.map((_, i) => {
    const r = relic(alien, i);
    piece(r, 0xffdf66, 0, 12, 0, 0.12, 19, 0.12, undefined, true);
    return r;
  });
  const props = group(alien),
    detail = landmarks(props,h);
  const rock = new T.DodecahedronGeometry(),
    spire = new T.ConeGeometry(1, 1, 6);
  const landforms = [0xc45324, 0xb5efff, 0x53308a, 0x231928, 0x23744c].map((c, i) => {
    const a = new T.InstancedMesh(
      i===2?specimen('tsingy'):i === 1 || i === 3 ? spire : rock,
      new T.MeshStandardMaterial({ color: i===2?0xb58aef:c, vertexColors:i===2,flatShading: true }),
      220,
    );
    props.add(a);
    return a;
  });
  const lights = new T.InstancedMesh(rock, new T.MeshBasicMaterial({ color: 0x64ecff }), 220);
  props.add(lights);
  let last = '';
  function scenery() {
    if (!place||place>=6){if(place>=6){landforms.forEach(o=>o.visible=false);lights.visible=false;props.visible=false}return}props.visible=true;
    const a = Math.floor(p.x / 96),
      b = Math.floor(p.z / 96),
      id = [a, b, s.visit!.seed].join();
    if (id === last) return;
    last = id;
    detail(place, a, b, s.visit!.seed, s.sites);
    const obj = new T.Object3D(),
      mesh = landforms[place - 1];
    landforms.forEach((o) => (o.visible = o === mesh && place === 3));
    lights.visible = place === 3;
    lights.material.color.set(tint[place]);
    let n = 0;
    for (let i = a - 6; i <= a + 6; i++)
      for (let j = b - 6; j <= b + 6; j++) {
        const f = hash(i, j, s.visit!.seed),
          x = (i + f) * 96,
          z = (j + hash(j, i, s.visit!.seed)) * 96,
          r = 4 + f * 12;
        if (Math.hypot(x - 42, z - 62) < 50 || s.sites.some((q) => Math.hypot(x - q[0], z - q[2]) < 35))
          continue;
        const y = h(x, z);
        obj.position.set(x, y, z);
        obj.scale.set(r, r * (place === 2 ? 5 : place === 3 ? 0.65 : 2), r);
        obj.rotation.y = f * 6;
        obj.updateMatrix();
        mesh.setMatrixAt(n, obj.matrix);
        obj.position.y += place === 3 ? r * 0.51 : r;
        obj.scale.setScalar(place === 5 ? r * 1.4 : r * 0.18);
        obj.updateMatrix();
        lights.setMatrixAt(n++, obj.matrix);
      }
    for (const o of [mesh, lights]) {
      o.count = n;
      o.instanceMatrix.needsUpdate = true;
      o.computeBoundingSphere();
    }
  }
  const moon = group(alien);
  const orb = new T.Mesh(
    new T.SphereGeometry(74, 44, 26),
    new T.MeshStandardMaterial({ color: 0xaadfff, fog: false, roughness: 0.94 }),
  );
  moon.add(orb);
  for (let i = 0; i < 5; i++) {
    const ring = new T.Mesh(
      new T.RingGeometry(90 + i * 7, 96 + i * 7, 112),
      new T.MeshBasicMaterial({
        color: i % 2 ? 0xd7b7ea : 0xffe4c7,
        transparent: true,
        opacity: 0.48 - i * 0.065,
        side: T.DoubleSide,
        fog: false,
      }),
    );
    ring.rotation.set(1.25, 0.22, 0.4);
    moon.add(ring);
  }
  const stars=orbitalStars(root)
  const initial = new Map<T.Object3D, boolean>();
  function sites() {
    place = planet(s.visit?.seed ?? 0);
    home.visible = m.train.visible = !place;
    alien.visible = !!place;
    for (const o of homeObjects) {
      if (place) {
        if (!initial.has(o)) initial.set(o, o.visible);
        o.visible = false;
      } else if (initial.has(o)) {
        o.visible = initial.get(o)!;
        initial.delete(o);
      }
    }
    if(place===6){props.userData.footprints=[];s.sites=dives.map(([x,z])=>[x,h(x,z)+2,z])}
    if (place&&place!==MOON)
      for (let k = 0; k < 3; k++) {
        const i = (place - 1) * 3 + k,
          seed = s.visit!.seed;
        if (s.sites[k]) {
          finds[i].position.fromArray(s.sites[k]);
          continue;
        }
        for (let j = 0; j < 200; j++) {
          const angle = k * 2.094 + hash(j, i, seed) * 1.5,
            d = [450, 2100, 5200][k] * (0.7 + hash(i, j, seed) * 0.6);
          const x = Math.cos(angle) * d,
            z = Math.sin(angle) * d,
            y = h(x, z);
          if (j < 199 && !flat(x, z, 9)) continue;
          finds[i].position.set(x, y, z);
          s.sites[k] = [x, y, z];
          break;
        }
      }
    refresh();
  }
  let storedRelic=(_index:number)=>false
  function refresh() {
    world.reserveTrees([
      ...(place?s.sites.map(([x,,z])=>({x,z,r:65})):[]),
      ...s.pads.map(([x,,z])=>({x,z,r:5})),
    ])
    display.forEach((r, i) => (r.visible = s.gallery.includes(i)));
    finds.forEach(
      (r, i) =>
        (r.visible = place === 1 + Math.floor(i / 3) && !s.gallery.includes(i) && !s.cargo.includes(i)&&!storedRelic(i)),
    );
    m.pads.forEach((o, i) => {
      o.visible = !!s.pads[i];
      if (o.visible) o.position.fromArray(s.pads[i]);
    });
  }
  function settlement(x:number,z:number){
    let best=world.caves.nearestSection(x,z,1800**2)
    function check(u:number,v:number){best=Math.min(best,(x-u)**2+(z-v)**2)}
    for(const m of world.baseworks.save())if(m.hp)check(m.x,m.z)
    if(ark.here())check(fortress.root.position.x,fortress.root.position.z)
    for(const v of s.sea.craft)if(v.place===place)check(v.x,v.z)
    const other=s.reserve
    if(other){
      if(other.place===place)check(other.hull.position[0],other.hull.position[2])
      for(const v of other.machines)if(v.place===place)check(v.x,v.z)
      other.atvs.forEach((v,i)=>{if(!v.attached&&v.place===place&&other.stowed!==i+3)check(v.position[0],v.position[2])})
    }
    for(const pad of s.pads)check(pad[0],pad[2])
    api.groundVehicles(check)
    return best
  }
  function groundAt(id:number){
    return id===place?world.snapshot():id?s.sea.worlds[id]?.ground:base
  }
  // Only a completed V landing grants access to a pad's unloading link.
  // Never infer delivery from proximity, a cancelled approach or a recall.
  function checkBerth(){
    if(!s.lunarPad)return
    const parts=place===MOON?world.baseworks.save():s.sea.worlds[MOON]?.ground.modules
    const deck=parts?.find(m=>m.k===14&&m.uid===s.lunarPad&&m.hp)
    if(!deck||s.sky.shipPlace!==MOON||s.flight!=='park'||recall||s.lunarRecall||s.sky.dispatch||
      ship.x!==deck.x||ship.z!==deck.z||Math.abs(ship.y-deck.y-.18)>.001)s.lunarPad=null
  }
  function snapshot() {
    checkBerth()
    s.sea.hydro.streams=world.saveStreams();
    s.ship = ship.toArray();
    s.orbit = menu === 'space';
    s.summon = recall?.toArray() ?? null;
    if (place) s.visit = world.snapshot();
    if(base)base.flood=world.flood();
    return { world: base ?? world.snapshot(), expedition: s };
  }
  function restore(state?: State) {
    resetPreview=-1;together=false;jumping=-1;jumpTime=0;landAfter=false;m.lift.rotation.z=0;
    s = state ? structuredClone(state) : start();s.bravo??=false;s.reserve??=null;s.charges??=[];s.deep??=false;s.cooldown??=0;if(!(s.floodClock>=0&&s.floodClock<.2))s.floodClock=0;if(!s.sea)s.sea=newSea();s.sea.views??=0;s.sky??=newSky(planet(s.visit?.seed??0));s.sky.meridian??=planet(s.visit?.seed??0);world.hydro(s.sea.hydro)
    const active=planet(s.visit?.seed??0)===2
    const legacy=active?s.visit:s.sea.worlds[2]?.ground
    if(legacy&&!legacy.waterVersion&&!legacy.ice){
      const terrain=new TerrainData(legacy.seed,world.homeData(),legacy.geology)
      terrain.edits=legacy.edits
      const region=active?s:s.sea.worlds[2]
      for(const [x,,z] of [...region.pads,...region.sites])terrain.retainFoundation(x,z,32)
      for(const m of legacy.modules??[])terrain.retainFoundation(m.x,m.z,10)
      if(s.sky.shipPlace===2&&s.flight==='park')terrain.retainFoundation(s.ship[0],s.ship[2],48)
      if(active&&p.y<terrain.raw(p.x,p.z,false,false,true)+6)terrain.retainFoundation(p.x,p.z,12)
      legacy.waterVersion=1
    }
    if(s.dock!==0&&s.dock!==1)s.dock=-1
    s.rescue ??= null;
    s.damage ??= {};
    s.carrier ??= start().carrier;
    lift = 0;
    base = null;
    recall=null;clearLanding()
    menu = s.orbit && (s.ride === 'ship'||s.sky.level===2) ? 'space' : '';
    selection = 0;
    last = '';
    if (s.visit) {
      base = world.snapshot();
      world.reset(s.visit.seed);
      world.restore(s.visit);
    }
    sites();
    wild.reset(!!s.visit&&place!==MOON);
    ship.fromArray(s.ship);ark.reset();
    s.lunarPad??=null
    checkBerth()
    recoverSoloAsteroids(s,place,p,ship)
    m.ramp.rotation.x = s.flight === 'park' ? 0.135 : -Math.PI / 2;
    if (s.summon) recall = vec(s.summon);
    if(s.sky.shipPlace!==s.sky.fortPlace||(!recall&&s.flight!=='park'))s.dock=-1
    resetLunarLock()
    if(s.lunar)stopLunar()
    s.sky.afterburner=flightSpeed=0
    if(ship.y<fieldAltitude&&ark.local()&&!s.sky.shipBay&&!s.sky.fortBay&&!s.sky.flying&&s.flight==='park'&&s.dock<0&&overFort(ship)){
      // Recover an older save where the ship sank through the carrier.
      const target=choosePad(p,!s.ride)
      if(target){ship.copy(target);if(s.ride==='ship')p.copy(ship)}
      else {s.flight='hover';ship.y=fortress.root.position.y+65}
    }
    world.prepare(p.x, p.z);
    syncTrain();
  }
  let together=false,resetPreview=-1,resetting=false
  function relocate(dest:number,overhead=false){
    const a=s.sky
    const radius=radii[dest]
    // Leave space for an inbound ship and a 1 km approach lane at a chart edge.
    const [x,z]=overhead?[clamp(ship.x,-Math.PI*radius+1100,Math.PI*radius-1100),clamp(ship.z-1250,-Math.PI*radius/2+1100,Math.PI*radius/2-1100)]:[42,-1780]
    const dx=x-CX,dz=z-CZ
    if(a.fortBay)fortress.root.position.add(new V(dx,0,dz))
    if(s.reserve?.bay){const v=s.reserve.hull.position;v[0]+=dx;v[2]+=dz}
    if(a.shipBay||s.dock>=0&&a.fortBay||s.reserve?.bay&&s.reserve.dock>=0)ship.add(new V(dx,0,dz))
    if(a.level)p.add(new V(dx,0,dz))
    a.anchor=[x,z];ark.syncStation()
    a.meridian=dest
    if(s.reserve?.bay){if(s.reserve.dock>=0)a.shipPlace=dest;s.reserve.place=dest;for(const v of s.reserve.atvs)if(v.attached)v.place=dest}
    if(a.fortBay)a.fortPlace=dest
    if(a.shipBay||s.dock>=0&&a.fortBay)a.shipPlace=dest
    a.follow=3.5
  }
  function travel(dest: number, arrival=false,crew=false,assisted=false) {
    if (dest === place) return;
    const bridgeTrip=s.sky.level===2&&!s.ride
    const oldHour=api.clock()
    const old = world.snapshot(),
      oldBase = base,
      oldState = structuredClone(s),
      oldP = p.clone(),
      oldShip = ship.clone();
    try {
      if(!crew&&!s.carrier.stowed&&s.carrier.slot>=0){s.sea.atvs[s.carrier.slot]=place;s.carrier.slot=-1}
      if(!crew&&s.carrier.slot>=0)s.sea.atvs[s.carrier.slot]=0
      if(place)s.sea.worlds[place]={ground:old,pads:s.pads,sites:s.sites,visited:s.visited,damage:s.damage,hour:api.clock()}
      const memory=s.sea.worlds[dest]
      if(!bridgeTrip&&!crew)s.sea.afloat=false
      if (!place) {
        base = old;
        s.homePads = s.pads;
      }
      const seed = memory?memory.ground.seed:dest===MOON?MOON_SEED:dest ? -(1 + Math.floor(Math.random() * 10000000)) * 10 - dest : base!.seed;
      if(base)base.flood=world.flood();
      if(old.caves.length)world.caves.depart(old.caves)
      if(world.fires.records.length)remoteFires(old,place).resume(world.fires.records,world.weatherTime())
      const stored=dest?memory?.ground:base
      world.reset(seed,assisted);
      if (!dest) {
        world.restore(base!,assisted);
        base = null;
      }
      if(memory){world.restore(memory.ground,assisted);api.clock(memory.hour);delete s.sea.worlds[dest]}
      if(stored)resumeFires(stored)
      s.visit = dest ? world.snapshot() : null;
      s.pads = memory?.pads??(dest ? [] : s.homePads);
      s.visited = memory?.visited??[];
      s.sites = memory?.sites??[];
      s.damage = memory?.damage??{};
      if(!assisted)world.prepare(42, 62);
      sites();
      recall=null;clearLanding()
      wild.reset();
      const a=s.sky
      if(crew){menu='';return}
      if(bridgeTrip||together)relocate(dest)
      together=false
      if(bridgeTrip){
        menu='';fortress.root.visible=ark.here()
        notify('Meridian • '+worlds[dest]+' • G Hangar');save();return
      }
      a.shipPlace=dest;a.shipBay=false;a.level=0
      if(assisted){menu='';return}
      s.dock=-1;ship.set(42,arrivalAltitude,62);m.lift.rotation.z=0;
      p.copy(ship);
      s.flight = 'hover';
      s.view = s.yaw = 0;
      s.pitch = arrivalPitch(radii[place],ship.y);
      s.velocity = a.afterburner = flightSpeed = 0;
      menu = '';
      notify(worlds[dest]+' orbit  •  V Soft landing  •  '+(a.meridian===place?'M Dock':'T then M Summon'));
      save();
    } catch (e) {
      api.clock(oldHour);base = oldBase;
      s = oldState;world.hydro(s.sea.hydro);
      world.reset(old.seed);
      world.restore(old);
      resumeFires(old)
      sites();
      p.copy(oldP);
      ship.copy(oldShip);
      menu = '';
      sound.play('menu','interface',.43,.57);notify('Travel cancelled. Try again.');
      console.error(e);
    }
  }
  function flat(x: number, z: number, r: number) {
    const y = h(x, z);
    if(r!==9 && world.treeOccupied(x,z,r))return false
    if (
      place &&
      s.sites.length === 3 &&
      r !== 9 &&
      (props.userData.footprints as { x: number; z: number; r: number }[]).some(
        (a) => (a.x - x) ** 2 + (a.z - z) ** 2 < (a.r + r) ** 2,
      )
    )
      return false;
    if (!place && r > 3 && x > -98 && x < 33 && z > -65 && z < 54) return false;

    if (

      y < 0 || world.water(x,z)>y+.12 || world.ridge(x,y,z,r,9) ||
      (!place && (track(x, z).d < (r > 3 ? 63 : 12) || blocked(new V(x, y, z))))
    )
      return false;
    for (let i = 0; i < 8; i++)
      if (Math.abs(h(x + r * Math.cos(i * 0.785), z + r * Math.sin(i * 0.785)) - y) > Math.max(0.65, r * 0.4))
        return false;
    return true;
  }
  function blockedPad(q:{x:number,y:number,z:number,yaw:number},pad:string){
    const {x,y,z,yaw}=q
    if(lunarObstruction(world.baseworks.save(),q,pad)||y<h(x,z)-.05||
      padBusy(probe.set(x,y,z))||world.prospect.blocksHull('Kestrel',x,y,z,yaw))return true
    const reserve=s.reserve
    if(reserve?.place===MOON){
      const [a,b,c]=reserve.hull.position
      if(Math.abs(y-b)<12&&padRange({x:a,z:c},q)<40)return true
    }
    if(y>h(x,z)+15)return false
    let busy=false
    api.groundVehicles((a,b)=>{if(Math.abs(padOffset(a-x))<23&&Math.abs(b-z)<23)busy=true},MOON)
    return busy
  }
  function clear(x: number, z: number, heading = s.yaw) {
    if (
      (ark.here()&&fortress.overHull(x,z,16))||
      !flat(x, z, 14) ||
      world.prospect.blocksHull('Kestrel',x,h(x,z),z,heading) ||
      finds.some((o) => o.visible && Math.hypot(o.position.x - x, o.position.z - z) < 100)
    )
      return false;
    const y = h(x, z);
    if(place===MOON&&lunarObstruction(world.baseworks.save(),{x,y,z}))return false
    if(padBusy(new V(x,y,z))||world.baseworks.blocked(x,y,z,15,9)||world.caves.floor(x,z,y)<y-1.6)return false
    for (const d of [-4, 4, 10]) {
      const a = x + Math.sin(heading) * d,
        b = z + Math.cos(heading) * d;
      if (Math.abs(world.caves.floor(a,b,h(a,b)) - y) > 1.6) return false;
    }
    return true;
  }
  function waterPad(x:number,z:number){
    const at=world.water(x,z)
    if(world.prospect.blocksHull('Kestrel',x,at,z,s.yaw))return null
    if(world.ridge(x,at-1,z,16,10)||world.baseworks.blocked(x,at,z,12,9)||at-h(x,z)<2||ark.here()&&fortress.overHull(x,z,22))return null
    for(let i=0;i<16;i++){
      const a=x+Math.cos(i*Math.PI/8)*17,b=z+Math.sin(i*Math.PI/8)*17
      if(Math.abs(world.water(a,b)-at)>1||at-h(a,b)<2||padBusy(new V(a,at,b)))return null
    }
    return new V(x,at,z)
  }
  function meetDiver(){
    const start=world.caves.exit(p)
    if(!start)return null
    // Search from the swimmer outwards and reject disconnected shores.
    for(let r=20;r<=260;r+=12)for(let i=0;i<24;i++){
      const dx=Math.sin(i*2.4),dz=Math.cos(i*2.4)
      const at=waterPad(start.x+r*dx,start.z+r*dz)
      if(!at)continue
      let connected=true
      for(let j=0;j<r;j+=3){
        const x=start.x+j*dx,z=start.z+j*dz
        if(world.water(x,z)-h(x,z)<.8){connected=false;break}
      }
      if(connected)return at
    }
    return null
  }
  function site(v: T.Vector3, min = 0) {
    const goal = finds.find((o) => o.visible && Math.hypot(o.position.x - v.x, o.position.z - v.z) < 100);
    if (goal) {
      for (let i = 0; i < 300; i++) {
        const a =
            Math.atan2(v.z - goal.position.z, v.x - goal.position.x) +
            (i % 2 ? 1 : -1) * Math.min(3.14, Math.ceil(i / 2) * 0.025),
          r = 101 + (i % 49);
        const x = goal.position.x + Math.cos(a) * r,
          z = goal.position.z + Math.sin(a) * r;
        if (!clear(x, z) || !clear(x, z, Math.atan2(goal.position.x - x, goal.position.z - z))) continue;
        let ok = true,
          last = h(x, z);
        for (let k = 1; k <= 40; k++) {
          const y = h(x - ((x - goal.position.x) * k) / 40, z - ((z - goal.position.z) * k) / 40);
          if (Math.abs(y - last) > (r / 40) * 0.75) {
            ok = false;
            break;
          }
          last = y;
        }
        if (ok) return new V(x, h(x, z), z);
      }
    }
    for (let i = 0; i < 1100; i++) {
      const radius = min + i * 0.32,
        x = v.x + Math.sin(2.4 * i) * radius,
        z = v.z + Math.cos(2.4 * i) * radius;
      if (clear(x, z)) return new V(x, h(x, z), z);
    }
    return null;
  }
  function near() {
    let best = -1,
      d = Infinity;
    finds.forEach((o, i) => {
      if (o.visible && p.distanceTo(o.position) < d) {
        best = i;
        d = p.distanceTo(o.position);
      }
    });
    return { best, d };
  }
  function bearing(v: T.Vector3) {
    const {bearing:a,range}=rangeBearing(p.x,p.z,v.x,v.z,radii[place]);
    return (
      ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][(Math.round((a * 4) / Math.PI) + 8) % 8] +
      ' ' +
      Math.round(Math.hypot(range,p.y-v.y)) +
      ' m'
    );
  }
  function board() {
    orbitalPickup=undefined
    s.sea.pilot=-1
    s.sea.bootSurface=undefined
    if(s.lunarRecall!=null){notify('Ship returning from Moon');return}
    if(ark.rescue())return
    if(s.sky.portal||s.sky.route==='return'){notify('Wait for docking');return}
    s.sky.level=0
    if (recall) {
      s.sky.dispatch=null;s.dock=-1; s.flight = 'hover';
      if (!s.carrier.stowed&&s.carrier.slot>=0){s.sea.atvs[s.carrier.slot]=place;s.carrier.slot=-1}
    }
    s.ride = 'ship';
    s.view = s.yaw;
    s.pitch = -0.24;
    p.copy(ship);
    recall = null;
    save();
  }
  function syncTrain() {
    const r = s.rail;
    const heading = Math.atan2(-r.dx, -r.dz);
    if (train.x===r.x && train.z===r.z && m.train.rotation.y===heading) return;
    train.set(r.x, track(r.x, r.z).y, r.z);
    m.train.rotation.y = heading;
    followGrade(r,m.coachBody,m.axles);
  }
  function interaction() {
    if(!menu&&!s.ride&&!s.sky.piloting&&[-1,4].includes(s.sea.pilot)&&boardingRange())
      return {label:'Board starship',act:board}
    if (menu || lift > 0||s.sea.afloat&&s.ride==='ship'||s.sea.pilot>=0) return null;
    const act = (label: string, fn: () => void) => ({
      label,
      act: () => {
        fn();
        save();
      },
    });
    const dockAction=ark.interaction()
    if(dockAction)return dockAction
    if (s.ride === 'ship')
      return s.flight === 'park'
        ? act('Step outside', () => {
            s.ride = '';
            const q = s.sky.shipBay?port(6,14):port(5,8);
            q.y = support(q.x, q.z);
            move(q);
            if(s.sky.shipBay)ark.face(Math.atan2(q.x-liftX,q.z-liftZ),.022)
            if (s.carrier.stowed) notify('V • Drive your ATV out');
          })
        : null;
    const r = s.rail;
    if (s.ride)
      return act(r.speed ? 'Stop train' : 'Step off', () => {
        if (r.speed) {
          r.speed = 0;
          r.goal = null;
          return;
        }
        s.ride = '';
        const x = r.x + r.dz * 5,
          z = r.z - r.dx * 5;
        move(new V(x, train.y, z));
      });
    const { best, d } = near();
    if (place && place!==6 && d < 6)
      return act('Collect ' + relicNames[best], () => {
        if (s.cargo.length === 3) return sound.play('menu','interface',.46,.58),notify('Cargo full! Fly home to unload');
        s.cargo.push(best);
        sound.play('reward','interface',.68);notify(relicNames[best] + ' found!');
        refresh();
      });
    const j = s.pads.findIndex((a) => vec(a).distanceTo(p) < 2.6);
    if (j >= 0 && s.pads.length === 2)
      return act('Warp to other pad', () => {
        const q = vec(s.pads[1 - j]);
        if (Math.abs(h(q.x, q.z) - q.y) > 1 || (blocked(q) && !place))
          return sound.play('menu','interface',.45,.54),notify('Exit blocked • pick up a pad with X');
        world.prepare(q.x, q.z);
        move(q);
        sound.play('portal','environment',.84);sound.play('menu','interface',.26,1.17);notify('Warp complete');
      });
    if (ark.local()&&p.distanceTo(ship) < (s.sky.shipBay?17:s.sea.afloat?22:13) && !recall && s.flight === 'park') return act('Board starship', board);
    if (!place) {
      if (Math.abs(p.x - 12) < 23 && Math.abs(p.z - 43) < 5)
        return act('Discovery gallery • ' + s.gallery.length + '/18', () => {
          sound.play('menu','interface',.41);menu = 'gallery';
        });
      if (train.distanceTo(p) < 16 && !r.speed)
        return act('Board rail fortress', () => {
          s.ride = 'train';
          p.copy(train);
          s.view = m.train.rotation.y;
          s.pitch = -0.18;
        });
      if (track(p.x, p.z).d < 21 && Math.abs(p.x) < 8730 && Math.abs(p.z) < 7962)
        return act('Call rail fortress', () => {
          r.goal = snap(p.x, p.z);
          r.calling = true;
          sound.play('horn','vehicles',.38,.96);notify('Train approaching');
        });
    }
    return null;
  }
  function unload() {
    if (!place && ship.distanceTo(new V(42, 0, 62)) < 105 && s.cargo.length) {
      s.gallery.push(...s.cargo);
      s.cargo = [];
      refresh();
      sound.play('reward','music',.7);if(s.gallery.length%3===0)sound.play('shield','interface',.44,s.gallery.length===18?1.42:1.05);notify('Delivered! Gallery ' + s.gallery.length + ' /18');
    }
  }
  function key(code: string, animate=false) {
    if(code==='KeyX'&&orbitalPickup){
      clearLanding();notify('Pickup cancelled • ship hovering');return true
    }
    if(code==='KeyX'&&s.sky.dispatch){cancelDispatch();return true}
    if(jumping!==-1){
      if(code==='KeyM'&&s.ride==='ship'){s.sky.queued=true;landAfter=false}
      if((code==='KeyL'||code==='KeyV')&&s.ride==='ship'){landAfter=true;s.sky.queued=false}
      return true
    }
    if(s.rescue){
      if(code==='KeyY'){board();notify('Rescue in progress')}
      return true
    }
    if (menu) {
      if(resetting)return true
      if(menu==='space'&&resetPreview>0){
        const id=resetPreview;resetPreview=-1
        if(code==='KeyB'){
          resetting=true
          void api.regenerate(id).finally(()=>{resetting=false;menu=''})
        }
        return true
      }
      if(menu==='space'&&code==='KeyR'){
        if(!selection)notify('Home is protected')
        else if(selection===place||!s.sea.worlds[selection])notify('Select a visited world you have left')
        else if(s.sky.meridian===selection)notify('Summon Meridian here with M first')
        else if(s.charges.some(c=>c.place===selection))notify('Wait for impacts to resolve')
        else resetPreview=selection
        return true
      }
      if(menu==='space'&&code==='KeyF'&&s.sky.level!==2){together=!together;return true}
      if(menu==='space'&&code==='KeyM'&&s.sky.level!==2){
        if(s.sky.route||s.sky.portal||s.sky.dispatch||s.sky.follow||s.sky.reserveETA||s.sky.meridian===place&&ship.distanceTo(ark.entry)<690){notify('Clear the docking route first');return true}
        relocate(place,true);menu='';notify('Meridian inbound • 3.5 s');save();return true
      }
      if (code === 'KeyM' || code==='KeyT' || code === 'Escape' || (code === 'KeyE' && menu === 'gallery')) {
        sound.play('menu','interface',.33,.79);menu = '';
        return true;
      }
      const count = menu === 'space' ? 7 : 9;
      const change = (
        {
          ArrowLeft: -1,
          ArrowRight: 1,
          ArrowUp: -3,
          ArrowDown: 3,
          KeyA: -1,
          KeyD: 1,
          KeyW: -3,
          KeyS: 3,
        } as Record<string, number>
      )[code];
      if(change)sound.play('click','interface',.29,1.35)
      if (change) selection = (selection + change + count) % count;
      if (code === 'Enter' || code === 'KeyE' || /^Digit[1-9]$/.test(code)) {
        if(menu==='space'&&(s.sky.follow||s.sky.reserveETA)){notify('Wait for arrival');return true}
        const i = code.startsWith('Digit') ? Number(code.slice(-1)) - 1 : selection;
        if (menu === 'space' && i < 7) {
          if (i === place) menu = '';
          else if(animate){
            jumping=i;jumpTime=.65;landAfter=false;menu=''
            space.warp(worlds[i],reduced);sound.play('warp','vehicles',.7)
          }else travel(i);
        } else if (menu === 'rail') {
          sound.play('click');s.rail.goal = nodes[i];
          s.rail.calling = false;
          menu = '';
        }
      }
      return true;
    }
    if(code==='KeyC'&&recallMoon())return true
    if(code==='KeyY'&&!s.ride&&place===MOON){
      s.sea.pilot=-1;s.sea.bootSurface=undefined
      travel(0,false,true)
      if(!place){
        move(new V(42,h(42,62)+2,62))
        notify('Home • press C to recall your ship');save()
      }
      return true
    }
    if((s.lunar||place===MOON)&&(code==='KeyT'||code==='KeyM')){
      notify('Aim at '+(place?'Home':'the Moon')+' • F to fly');return true
    }
    if(s.lunar&&['KeyL','KeyV','KeyY','KeyE'].includes(code))return true
    if(code==='KeyM'&&s.ride==='ship'&&ship.y>=ORBIT)clearLanding()
    if(ark.key(code))return true
    if (code === 'KeyE') {
      const a = interaction();
      if (a) {
        a.act();
        return true;
      }
    }
    if (s.ride === 'train') {
      if(code==='KeyK'){s.railCab=!s.railCab;sound.play('click','vehicles',.42);return true}
      if(code==='KeyY'){s.rail.speed=0;s.rail.goal=null;board();return true}
      if (code === 'KeyM') {
        sound.play('menu','interface',.41);menu = 'rail';
        selection = 4;
      }
      if (code === 'KeyA' || code === 'KeyD') s.rail.turn = code === 'KeyA' ? -1 : 1;
      if (code === 'Space') {
        s.rail.goal = null;
        s.rail.speed = 0;
      }
      if (code === 'KeyR') {
        s.weapon = (s.weapon + 1) % 3;
        sound.play('servo','vehicles',.27,1.42);notify(['Pulse', 'Nova', 'Twin plasma'][s.weapon]);
      }
      if (code === 'KeyH') sound.play('horn','vehicles',.65);
      return true;
    }
    if (s.ride) {
      if (lift > 0) return true;
      if(code==='KeyB'){s.deep=!s.deep;notify(s.deep?'Heavy • seabed detonation':'Heavy • surface detonation');save();return true}
      if (code === 'KeyF' && s.flight !== 'park') {
        if(s.lunar&&!s.lunar.paused){stopLunar();return true}
        if(s.flight==='hover'&&!api.mining()&&acquire(0,true))return true
        if(s.lunar?.paused){notify('Aim at Home or the Moon • F to resume');return true}
        clearLanding();s.dock=-1;resetLunarLock()
        s.flight = s.flight === 'cruise' ? 'hover' : 'cruise';if(s.flight==='hover')s.velocity=0;sound.play('servo','vehicles',.4,s.flight==='hover'?.79:1.22)
      }
      if ((code==='KeyV'||code==='KeyL'&&asteroidRoute) && landing) {
        clearLanding();s.dock=-1;s.flight='hover';s.velocity=s.sky.afterburner=0
        sound.play('servo','vehicles',.4,.79);notify('Landing cancelled • hovering')
        return true
      }
      if ((code === 'KeyL' || code === 'KeyV') && s.flight !== 'park') {
        if(ship.y>=fieldAltitude){
          const from={x:ship.x,y:ship.y,z:ship.z,yaw:s.yaw}
          const route=planAsteroidLanding(place,from,s.sky.asteroids,shelfBusy)
          if(route){
            clearLanding();s.dock=-1;s.flight='hover';s.velocity=s.sky.afterburner=0
            s.sky.queued=followHorizon=false
            if(!('legs' in route)){notify(route.reason??'Approach unavailable • hovering');return true}
            asteroidRoute=route
            landing=new V().copy(route.to)
            sound.play('servo','interface',.49);notify('Asteroid landing • V Cancel')
            return true
          }
          if(code==='KeyL'){notify('Move within 900 m of a giant asteroid');return true}
        }
        if(ark.aboveHull(ship)){notify('Move clear of Meridian first');return true}
        const above=overFort(ship,4)
        if(!above&&(ship.y<h(ship.x,ship.z)-.1||Number.isFinite(world.caves.roof(ship.x,ship.y,ship.z)))){
          notify('Fly clear of the cavern before landing');return true
        }
        s.dock=-1
        if(place===MOON&&code==='KeyV'){
          const target=outpostFlight()
          const plan=padApproach(target,{x:ship.x,y:ship.y,z:ship.z,yaw:s.yaw},blockedPad)
          if(plan!==undefined){
            clearLanding();s.flight='hover';s.velocity=s.sky.afterburner=0
            s.sky.queued=followHorizon=false
            if(!plan){sound.play('postAlert','interface',.48);notify('All pads occupied or obstructed • hovering');return true}
            padRoute=plan
            landing=new V().copy(plan.to)
            sound.play('padAim','vehicles',.52);notify(target!.name+' • aligning with pad • V Cancel')
            return true
          }
        }
        landing = above?choosePad(ship,false):waterPad(ship.x,ship.z)??site(ship);
        if(above&&!landing){notify('Deck blocked • clear the landing area');return true}
        const find = finds.findIndex(o => o.visible && landing && Math.hypot(o.position.x - landing.x, o.position.z - landing.z) < 151);
        if (landing && find >= 0) {
          const v = finds[find].position;
          if (Math.hypot(v.x - landing.x, v.z - landing.z) < 151) {
            const orig = s.yaw;
            s.yaw = Math.atan2(v.x - landing.x, v.z - landing.z);
            if (!clear(landing.x, landing.z)) s.yaw = orig;
          }
        }
        s.flight = 'hover';
        s.velocity = s.sky.afterburner = 0;
        if(landing)s.sky.queued=false
        followHorizon=ship.y>=ORBIT&&Math.abs(s.pitch-arrivalPitch(radii[place],ship.y))<.02
        sound.play(landing?'servo':'menu','interface',.49,landing?1:.58);notify(landing ? 'Soft landing • V Cancel' : 'No clear ground • move and try again');
      }
      if (code === 'KeyT' && ship.y >= ORBIT&&!s.sky.shipBay) {
        sound.play('menu','interface',.41);menu = 'space';
        selection = 0;
      }
      return true;
    }
    if (code === 'Digit1') {
      s.laser = !s.laser;
      sound.play('servo','combat',.39,s.laser?1.39:.8);notify(s.laser ? 'Laser ready • click to fire' : 'Laser stowed');
    } else if (code === 'PlacePad') {
      if (s.pads.length === 2) {sound.play('menu','interface',.44,.56);notify('Both pads deployed • stand on one and press X');}
      else if (
        !flat(p.x, p.z, 2) ||
        Math.abs(h(p.x, p.z) - p.y) > 1 ||
        s.pads.some((a) => vec(a).distanceTo(p) < 5)
      )
        {sound.play('menu','interface',.44,.67);notify('Find open level ground');}
      else {
        s.pads.push(p.toArray());
        refresh();
        sound.play(s.pads.length===2?'shield':'click','interface');notify(s.pads.length === 2 ? 'Linked • E to warp' : 'Place one more pad');
        save();
      }
    } else if (code === 'KeyX') {
      if(s.pads.some(a=>vec(a).distanceTo(p)<=3))sound.play('click','environment',.5,.83)
      s.pads = s.pads.filter((a) => vec(a).distanceTo(p) > 3);
      refresh();
      save();
    } else if (code === 'KeyC') {
      if(inPickupZone()){hail(s.view);return true}
      if(ark.here()&&fortress.aboard(p)){requestDeck();return true}
      if(!ark.local()||ark.inHall()||s.sky.shipBay){notify('Use C on the fortress deck • Y Rescue');return true}
      const swimming=world.baseworks.waterLevel(p.x,p.y,p.z,world.caves.level(p.x,p.y,p.z))>p.y+.7
      recall = swimming?meetDiver():site(p,25);
      if (recall) {
        s.sea.afloat=false;s.dock=-1;
        s.flight = 'hover';
        clearLanding()
      }
      sound.play(recall?'scan':'menu','interface',.49,recall?1:.58);notify(recall ? swimming?'Follow Pickup • ship landing on floats':'Ship on the way' : swimming?'No open water nearby • Y Rescue':'No landing site • press Y for rescue');
    } else if (code === 'KeyY') {
      s.sea.bootSurface=undefined
      if(recallMoon()||ark.rescue())return true
      if(s.sky.portal||s.sky.route==='return')return true
      world.prepare(ship.x, ship.z);
      board();
      sound.play('click','vehicles');notify('Rescued!');
    } else if (place && (code === 'KeyG' && !ark.here() || code === 'KeyB')) notify('Available at home');
    else return false;
    return true;
  }
  function canDrop(){
    return s.ride==='ship'&&s.flight!=='park'&&!menu&&jumping<0&&!lift&&!landing&&!s.rescue&&!s.sky.route&&!s.sky.queued&&!ark.inHall()
  }
  function drop(){
    if(!canDrop()||s.cooldown>0||s.charges.length>=256)return
    const {x,y,z}=ship
    s.dropId=(s.dropId??0)+1
    s.charges.push({id:s.dropId,age:0,seed:world.seed(),x,y:y-2.3,z,place,speed:28,deep:s.deep,water:world.water(x,z)})
    s.cooldown=.74
    sound.play('orbfall','combat',.46,1,ship,560);sound.play('orbcast','combat',.75)
    save()
  }

  // Keep off-planet catchments live without allocating a renderer. The
  // existing Home river continues in its own worker during travel.
  const absent=new WeakMap<Ground,PlanetFluids>()
  function remoteFlow(g:Ground,id:number){
    let store=absent.get(g)
    if(!store){
      const land=new TerrainData(g.seed,world.homeData(),upgradeGround(g));land.edits=g.edits
      store=new PlanetFluids(land,id,radii[id]);store.restore(g.fluids)
      if(id===4)store.rock.cut(g.fluids?[]:g.caves??[],g.ramps)
      const ice=g.ice??freshIce()
      store.lid=(x,z)=>iceTop(land,g.ice??ice,x,z)
      store.shore=(x,z,t)=>amplitude(id,x,z)*crest(x,z,t,id)
      store.wall=(a,b)=>!!g.modules?.length&&moduleBlocked(g.modules,(a.x+b.x)/2,Math.max(a.low??a.bed,b.low??b.bed),(a.z+b.z)/2,.1,.2)
      store.shelter=(x,y,z)=>g.modules?.some(m=>m.hp&&Math.abs(m.x-x)<6&&Math.abs(m.z-z)<6&&m.y>y-.3)??false
      store.occupied=(x,z)=>s.sea.craft.some(c=>c.place===id&&Math.hypot(c.x-x,c.z-z)<15)||
        parkedGround(x,z,id)||
        !!g.modules?.some(m=>m.hp&&Math.abs(m.x-x)<8&&Math.abs(m.z-z)<8)
      absent.set(g,store)
    }
    return store
  }
  // Erosion has to run on untouched, dry sites too. Keep sparse support
  // indices with the dormant planet, never with a former observer's camera.
  const dormant=new WeakMap<Ground,{rocks:Prospect,blocked:(x:number,z:number,r:number)=>boolean,cleared:Set<string>,ground:(x:number,z:number)=>boolean}>()
  function awayRocks(g:Ground,id:number,store:PlanetFluids){
    let view=dormant.get(g)
    if(view)return view
    const land:TerrainData=store.land
    const cuts=new Set(g.caves?.map(([i,,k])=>i*160001+k))
    const ground=(x:number,z:number)=>cuts.has(Math.floor(x/4)*160001+Math.floor(z/4))
    const blocked=(x:number,z:number,r:number,protectEdits=true)=>{
      if(routeGuard(land,x,z,r)||reservedGround(x,z,r,id)||g.modules?.some(m=>m.hp&&Math.hypot(m.x-x,m.z-z)<r+10)||
        s.sea.craft.some(c=>c.place===id&&Math.hypot(c.x-x,c.z-z)<r+15)||
        s.sky.shipPlace===id&&Math.hypot(ship.x-x,ship.z-z)<r+26||
        s.sea.worlds[id]?.sites.some(([u,,v])=>Math.hypot(u-x,v-z)<r+25))return true
      for(let i=Math.floor((x-r)/4);i<=Math.ceil((x+r)/4);i++)for(let k=Math.floor((z-r)/4);k<=Math.ceil((z+r)/4);k++){
        if(cuts.has(i*160001+k))return true
        const value=land.edits[(i>>5)+','+(k>>5)]?.[(k&31)*32+(i&31)]
        if(protectEdits&&Number.isFinite(value)&&land.geology.wear[(i*4)+','+(k*4)]===undefined)return true
      }
      return false
    }
    const cleared=new Set(g.cleared)
    const rocks=new Prospect({data:()=>land,opened:ground,cleared:()=>cleared,
      solid:(x,y,z)=>!ground(x,z)&&land.height(x,z)>=y,
      wet:(x,z)=>store.owns(x,z)?store.level(x,z):id?-10000:world.homeLevel(x,z),
      blocked:(x,y,z,r)=>blocked(x,z,r,false)})
    rocks.restore(g.prospect,g.caves,g.modules)
    view={rocks,blocked,cleared,ground}
    dormant.set(g,view)
    return view
  }
  // Keep the session separate from world snapshots. Loading a save creates
  // new Ground objects and cannot restore an old fire or its audio.
  const dormantFires=new WeakMap<Ground,ReturnType<typeof createImpactStore>>()
  function remoteFires(g:Ground,id:number){
    let fires=dormantFires.get(g)
    if(!fires){
      const store=remoteFlow(g,id),{ground,cleared}=awayRocks(g,id,store)
      fires=createImpactStore({
        terrain:()=>store.land,cleared:()=>cleared,opened:ground,
        rock:(x,z)=>store.rock.floor(x,z),ice:(x,z)=>store.lid(x,z),
        water:(x,z)=>store.owns(x,z)?store.level(x,z):id?-10000:world.homeLevel(x,z)
      },world.weatherTime())
      dormantFires.set(g,fires)
    }
    fires.step(world.weatherTime())
    return fires
  }
  function resumeFires(g:Ground){
    const fires=dormantFires.get(g)
    if(fires)world.fires.resume(fires.records,world.weatherTime())
  }
  function awayRain(g:Ground,id:number){
    const time=world.weatherTime()
    if(id===1||id===2||id===4||g.geology&&Math.floor(time/10)<=g.geology.last)return
    const store=remoteFlow(g,id),land:TerrainData=store.land
    const {rocks,blocked}=awayRocks(g,id,store)
    const e=rainfall(land,time,[],rocks,blocked)
    if(!e)return
    const publish=!id&&homeRegion(e.x,e.z)?world.awayRunoff(e.x,e.z,land,e.radius):undefined
    const tiles=land.deform(e.x,e.z,e.radius,0,e.drift)
    settle(land,e)
    if(store.owns(e.x,e.z))store.patch(e.x,e.z,e.radius)
    publish?.(tiles)
    if(rocks.recheck(e.x,e.z,e.radius).length)g.prospect=rocks.save()
    g.fluids=store.save()
  }
  function falling(dt:number){
    s.floodClock+=dt
    while(s.floodClock>=.2-1e-8){
      s.floodClock=Math.max(0,s.floodClock-.2)
      world.caves.flow(.2,world.exchange)
      world.baseworks.flow(world.caves.level,(x,y,z,q)=>world.caves.transfer(x,y,z,q)??world.exchange(x,z,q))
      for(const id of [0,1,2,3,4,5,6]){
        const g=id===0?base:s.sea.worlds[id]?.ground
        if(g&&id!==place)awayRain(g,id)
        if(g&&id!==place)dormantFires.get(g)?.step(world.weatherTime())
        if(g?.ice&&id!==place)advanceIce(g.ice,.2)
        if(!g||id===place||!g.caves?.length&&!g.modules?.length&&!g.fluids)continue
        const store=remoteFlow(g,id)
        store.step(.2,world.weatherTime(),s.sea.worlds[id]?.hour??12)
        const water=(x:number,z:number)=>store.owns(x,z)?store.level(x,z):id?-10000:world.homePressure(x,z)
        const exchange=(x:number,z:number,q:number,head?:number)=>store.owns(x,z)?store.exchange(x,z,q,head):id?0:world.homeExchange(x,z,q,head)
        if(g.caves?.length)distantFlood(g.caves,store.land,.2,water,g.modules,exchange,g.ramps)
        if(g.modules?.length)floodRooms(g.modules,(x,y,z)=>distantLevel(g.caves,x,y,z,water),undefined,(x,y,z,q)=>distantTransfer(g.caves,x,y,z,q)??exchange(x,z,q))
        g.fluids=store.save()
      }

    }
    s.cooldown=Math.max(0,s.cooldown-dt)
    for(let i=s.charges.length-1;i>=0;i--){
      const c=s.charges[i],local=c.place===place
      c.speed=Math.min(690,c.speed+102*dt)
      const before=c.y
      c.age=(c.age??0)+dt;c.y-=c.speed*dt
      const {x,z}=c
      if(local&&c.y<32000&&Math.abs(c.y-p.y)<42000&&!c.entered)
        for(let py=before;py>c.y;py-=12)plasma.trail(new V(x,py,z),c.speed)
      if(c.y>1600)continue
      const away=c.place?s.sea.worlds[c.place]:null
      const record=local?null:c.place?away?.ground:base
      if(!local&&!record)continue
      const data=record?new TerrainData(record.seed,world.homeData(),record.geology):null
      if(data&&record)data.edits=record.edits
      const bed=data?data.height(x,z):world.bedAt(x,z)
      if(c.seed!==undefined&&c.seed!==(record?.seed??world.seed())){s.charges.splice(i,1);continue}
      const store=record?remoteFlow(record,c.place):null
      const lake=local?world.water(x,z):store?.owns(x,z)?store.level(x,z):c.place===0?world.homeLevel(x,z):-10000
      const lid=record&&data?iceTop(data,record.ice??freshIce(),x,z):world.ice.top(x,z)
      const frozen=lid>Math.max(lake,bed)
      const wet=lake>bed,target=c.deep?bed:Math.max(bed,lake,lid)
      if(frozen&&c.deep&&!c.entered&&c.y<=lid){
        if(record)fracture(record.ice??=freshIce(),x,z,17)
        else world.ice.cut(x,z,17)
        save()
      }
      if(wet&&c.deep&&c.y<=lake&&!c.entered){
        c.entered=true
        if(local)plasma.splash(new V(x,lake,z))
        save()
      }
      if(c.y>target)continue
      s.charges.splice(i,1)
      const point=new V(x,target,z)
      const protectedSite=local?finds.some(o=>o.visible&&o.position.distanceTo(point)<50):away?.sites.some(v=>vec(v).distanceTo(point)<50)
      if(!protectedSite){
        if(local){
          const shot={family:'orbcast' as const,origins:[point],target:point,speed:0,size:3.5,radius:145,depth:160}
          if(c.deep&&wet)world.ice.pressure(x,z,lake-bed)
          if(frozen&&!c.deep){world.fires.ice(x,lid,z);world.ice.cut(x,z,145)}
          else if(wet&&!c.deep)plasma.contact({point:new V(x,lake,z),wet:true},shot)
          if(!wet||c.deep)plasma.contact({point,wet:false},shot)
        }else if(record&&frozen&&!c.deep){
          remoteFires(record,c.place).ice(x,lid,z)
          fracture(record.ice??=freshIce(),x,z,145)
        }else if(c.place===MOON&&data&&record?.modules?.length&&
          unsafeCrater(data,x,z,145,160,(q,r)=>undermines(record.modules!,q,r))){
          notify('Charge stopped • lunar foundations protected')
        }else if(record&&data&&(!wet||c.deep)&&awayRocks(record,c.place,remoteFlow(record,c.place)).rocks.safeErosion(x,z,145,160)){
          const impact=wet?undefined:remoteFires(record,c.place).prepare(point,145)
          // A charge dropped from the belt can hit after departure. Capture the
          // held Home river's depth before changing its shared terrain tiles.
          const publish=!c.place&&homeRegion(x,z)?world.awayRunoff(x,z,data,145):undefined
          const tiles=data.deform(x,z,145,160,undefined,impact?.changed)
          if(!tiles.size){save();continue}
          publish?.(tiles)
          const {rocks}=awayRocks(record,c.place,remoteFlow(record,c.place))
          if(rocks.recheck(x,z,145).length)record.prospect=rocks.save()
          if(c.deep&&wet&&(c.place===2||!c.place&&Math.abs(z)>1.28*radii[0]))(record.ice??=freshIce()).waves.push([x,z,Math.max(.18,(lake-bed)/112)])
          if(store){
            if(c.place===4)store.rock.mine(x,target,z,145)
            store.patch(x,z,145)
            record.fluids=store.save()
          }
          invalidateFlood(record.caves)
          impact?.finish()
          record.count++
          if(c.place!==MOON)for(const m of record.modules??[])if(Math.hypot(m.x-x,m.y-target,m.z-z)<145)m.hp=0
        }
      }
      save()
    }
  }
  function fire() {
    if (s.sky.piloting||s.sky.route||ark.inHall()||jumping!==-1 || menu || (!s.ride && !s.laser) || beamAge > 0) return;
    const dir = camera.getWorldDirection(new V())
    const protectedSite=(point:T.Vector3)=>{
      if(!finds.some(o=>o.visible&&o.position.distanceTo(point)<50))return false
      sound.play('shield','combat',.45);notify('Treasure protected');return true
    }
    if(s.ride){
      const flying=s.ride==='ship',twin=s.weapon===2
      const origins=flying?[-1,1].map(k=>m.hull.localToWorld(new V(k*15.06,2.18,-3.18))):
        (twin?[-1,1]:[0]).map(k=>train.clone().add(new V(k*1.25,7,-2.6).applyAxisAngle(T.Object3D.DEFAULT_UP,s.view)))
      plasma.send({family:flying?'wingorb':'railorb',origins,target:plasma.aim(),
        speed:flying?930:415,size:flying?1.56:twin?1:1.8,radius:flying?43:[43,95,9][s.weapon],
        depth:!flying&&twin?4:28,spread:!flying&&twin,protected:protectedSite},.82)
      return
    }
    const end=world.rayHit(camera.position,dir),from=m.tool.position.clone()
    const hit=wild.strike(camera.position,dir,end?camera.position.distanceTo(end):900,s.damage)
    const to=hit?.point??end??camera.position.clone().addScaledVector(dir,900)
    line.position.lerpVectors(from, to, 0.5);
    line.lookAt(to);
    line.scale.z = from.distanceTo(to);
    line.visible = true;
    beamAge = 0.17;
    sound.shot('hand')
    if (hit) {
      sound.play('spark','combat',.57,hit.gone?.77:1.24);
      notify(hit.gone ? 'Alien defeated!' : 'Hit! One more!');
      return;
    }

    if(end&&!protectedSite(end)){
      if(end.y<h(end.x,end.z)-.5){world.drill(end,dir,false);burst(end);return}
      sound.impact(end,world.water(end.x,end.z)>end.y,6)
      world.deform(end,6,3,false,true)
      burst(end)
    }
  }

  let lunarLock=0,breakaway=0,requireRetarget=false
  function resetLunarLock(){
    lunarLock=breakaway=0;requireRetarget=false
  }
  function stopLunar(){
    resetLunarLock();requireRetarget=true
    if(s.lunar?.leg==='cross'){
      s.lunar.paused=true;s.lunar.speed=0
    }else s.lunar=null
    s.flight='hover';s.velocity=s.sky.afterburner=flightSpeed=0
  }
  const lunarGround=(_planet:number,x:number,z:number)=>h(x,z)
  function acquire(dt:number,instant=false){
    const r=s.lunar
    let aim=lunarAim(place,ship,s.view,s.pitch,r)
    if(r?.paused&&!aim?.on)aim=lunarAim(place,ship,s.view,s.pitch,r,r.to===0?MOON:0)
    if(!aim?.on){resetLunarLock();return false}
    if(!instant&&(requireRetarget||!aim.centered)){lunarLock=0;return false}
    if(ark.inHall()||Number.isFinite(world.caves.roof(ship.x,ship.y,ship.z))||
       !lunarSight(place,ship,aim,lunarGround,s.sky.asteroids)){
      lunarLock=0;return false
    }
    lunarLock+=dt
    if(!instant&&lunarLock<1-1e-7)return false
    clearLanding();s.sky.queued=false;s.dock=-1
    const site=aim.to!==MOON?undefined:r?.to===MOON?
      r.beacon?outpostFlight(r.beacon):undefined:outpostFlight()
    s.lunar=beginLunar(place,ship,aim.to,r,site)
    s.flight='cruise';s.velocity=0;resetLunarLock()
    notify(aim.to?(site?.name??'Moon')+' locked • F to hover':'Home locked • returning to the belt')
    return true
  }
  function guide(dt:number,steer:boolean,working:boolean){
    if(steer||working){
      if(s.lunar&&!s.lunar.paused)stopLunar()
      lunarLock=0
    }else if(!s.lunar&&s.flight==='cruise'&&!landing&&!s.sky.queued)acquire(dt)
    const route=s.lunar
    if(!route)return false
    if(route.paused)return true
    const oldPlace=place
    const target=route.beacon?outpostFlight(route.beacon):undefined
    const next=lunarStep(route,place,ship,dt,lunarGround,
      (id:number,from:T.Vector3,to:T.Vector3,yaw:number)=>{
        const end=probe.set(to.x,to.y,to.z)
        return ark.nearHull(end)||hullBlocked(id,from,end,s.yaw,yaw,s.sky.asteroids)||
          (end.y<2000&&(end.y<h(end.x,end.z)||Number.isFinite(world.caves.roof(end.x,end.y,end.z))||
          world.prospect.blocksHull('Kestrel',end.x,end.y,end.z,yaw,{x:from.x,y:from.y,z:from.z,yaw:s.yaw})))
      },target)
    if(next.diverted)sound.play('postAlert','interface',.48)
    if(next.diverted&&!next.blocked)notify('Beacon unavailable • continuing to the usual Moon arrival point')
    if(next.planet!==place){
      travel(next.planet,false,false,true)
      if(place!==next.planet){stopLunar();return true}
    }
    ship.set(next.x,next.y,next.z)
    p.copy(ship)
    s.yaw=s.view=next.yaw;s.pitch=next.pitch
    s.sky.afterburner=next.boost;flightSpeed=route.speed
    if(next.done){
      s.lunar=null;stopLunar()
      notify(next.blocked?next.diverted?'Beacon unavailable • hovering clear':'Course blocked • hovering':
        place===MOON?(target?.name??'Moon')+' • 1.5 km above terrain • V to land':'Home • outside the asteroid belt')
      save()
    }else if(oldPlace!==place)save()
    return true
  }
  // A recalled ship stays bound to its original hold. Home keeps simulating
  // while the pilot waits. Only the final local pickup needs a landing site.
  function recallMoon(){
    if(s.sky.shipPlace!==MOON||place===MOON||s.ride==='ship')return false
    if(s.lunarRecall){notify('Ship already returning from the Moon');return true}
    if(place||s.sky.dispatch||s.sky.route||s.rescue||s.sky.shipBay||s.sky.piloting){
      notify('Recall the ship from open ground on Home');return true
    }
    s.lunarRecall=beginLunar(MOON,ship,0);s.flight='hover';s.dock=-1;s.velocity=0
    sound.play('lunarRecall','interface',.5);notify('Returning from the Moon • 60 s');save()
    return true
  }
  function returnStep(dt:number){
    const r=s.lunarRecall
    if(!r)return
    // The unattended hull uses the same route as the pilot, including the
    // far-side climb. Allow time for a final local descent after the belt.
    const cross=r.leg==='cross'
    const next=lunarStep(r,cross?0:MOON,ship,dt*(cross?1.24:4),lunarGround,undefined)
    ship.set(next.x,next.y,next.z);s.yaw=next.yaw
    if(!next.done)return
    s.lunarRecall=null;s.sky.shipPlace=0
    const safe=!place&&!s.ride&&s.sea.pilot<0&&!s.sky.piloting&&p.y<ORBIT&&
      !Number.isFinite(world.caves.roof(p.x,p.y,p.z))&&p.y>=h(p.x,p.z)-1
    if(safe){
      recall=site(p,25)
      if(recall){ship.x=recall.x;ship.z=recall.z}
    }
    notify(recall?'Returned • pickup on approach':'Returned • hovering at the outer belt')
    sound.play('lunarArrive','interface',.56);save()
  }
  function step(dt: number, keys: Set<string>,holding=false,excavating=false) {
    checkBerth()
    age += dt;if(!menu&&!holding){falling(dt);returnStep(dt)}
    if(s.lunar&&!s.lunar.paused)breakaway=Math.max(0,breakaway-dt*.09)
    if(s.reserve&&s.reserve.dock>=0&&(s.flight!=='park'||s.dock>=0||s.sky.shipBay))s.reserve.dock=-1;
    if(jumping>=0){
     jumpTime-=dt
     if(jumpTime>0)return
     const to=jumping;jumping=-1;travel(to,true)
     if(place===to){sound.play('shield','interface',.43);if(landAfter)key('KeyV')}
     landAfter=false
    }
    const autoShip=ark.step(menu?0:dt,keys)
    if(!menu)flightSpeed=0
    if(ark.here()&&s.dock>=0){
      const pad=fortress.pad(s.dock)
      s.yaw=pad.yaw
      if(recall)recall.copy(pad.point)
      else if(landing)landing.copy(pad.point)
      else if(s.flight==='park'){
        s.sea.afloat=false
        ship.copy(pad.point)
        m.ship.rotation.set(0,pad.yaw,0,'YXZ')
        m.lift.rotation.set(0,0,0)
      }
    }
    // If a parked ship loses the shelf under its feet, settle onto a
    // clear pool or lift clear of the remaining edge and colliding floes.
    if(ship.y<fieldAltitude&&ark.local()&&s.flight==='park'&&!s.sea.afloat&&!lift&&s.dock<0&&!s.sky.shipBay&&
       (place===2||place===0&&Math.abs(ship.z)>=1.28*radii[0])&&world.water(ship.x,ship.z)>h(ship.x,ship.z)+1){
      s.sea.afloat=!!waterPad(ship.x,ship.z)
      if(!s.sea.afloat){s.flight='hover';ship.y=Math.max(ship.y,12)}
    }
    const slope = Math.asin(clamp((ship.y + 0.72 - support(port(0, 10).x, port(0, 10).z)) / 5.4, -0.4, 0.55));
    const open = s.flight === 'park' && !lift&&!s.sea.afloat;
    m.ramp.rotation.x += clamp((open ? slope : -Math.PI / 2) - m.ramp.rotation.x, -dt * 4, dt * 4);
    beamAge -= dt;
    line.visible = beamAge > 0;
    const down = (k: string) => Number(keys.has(k) && !menu),
      forward = down('KeyW') - down('KeyS'),
      right = down('KeyD') - down('KeyA');
    if (!place) {
      const r = s.rail,
        riding = s.ride === 'train',
        oldHeading = m.train.rotation.y;
      motion(r, dt, riding ? forward : 0, riding && !!down('Space'), notify, world.water);
      syncTrain();
      for (const w of m.wheels) w.rotation.x -= r.speed * dt;
      if (riding) {
        s.view += m.train.rotation.y - oldHeading;
        p.copy(train);
        m.turret.rotation.y = s.view - m.train.rotation.y;
      }
    }
    if(holding||autoShip){s.sky.afterburner=0;if(s.ride==='ship')p.copy(ship);m.ship.rotation.y=s.yaw
      m.lift.rotation.x=0
      m.legs.forEach(o=>o.visible=s.flight==='park')
      m.jets.forEach(o=>o.visible=false)
      return}
    if(s.rescue){if(s.ride)p.copy(ship);return}
    if(orbitalPickup&&!menu){
      const route=orbitalPickup
      asteroidElapsed=Math.min(route.seconds,asteroidElapsed+dt)
      const next=sampleAsteroidLanding(route,asteroidElapsed)
      if(pickupBlocked(next)||pickupBlocked(route.to)||
         !route.hover&&landingDeck(place,route.to,s.sky.asteroids)!==route.to.y||
         hullBlocked(place,ship,next,s.yaw,next.yaw,s.sky.asteroids)){
        clearLanding();notify('Pickup blocked • ship hovering')
      }else{
        ship.copy(next);s.yaw=next.yaw
        if(asteroidElapsed>=route.seconds){
          clearLanding()
          s.flight=route.hover?'hover':'park'
          if(!route.hover)sound.play('landing','vehicles',.7,1,ship,220)
          notify(boardingRange()?'Ship ready • E Board':'Ship ready • approach to board')
          save()
        }
      }
    }
    if (recall) {
      const d = Math.hypot(ship.x - recall.x, ship.z - recall.z);
      if (d > 1) {
        const y = Math.max(115, h(ship.x, ship.z) + 30, recall.y + 25);
        ship.y = Math.min(Math.max(y, ship.y), ship.y + dt * 200);
        if (ship.y >= y - 1) {
          const f = Math.min(1, dt * (Math.min(2,900/d) + 30 / d));
          ship.x += (recall.x - ship.x) * f;
          ship.z += (recall.z - ship.z) * f;
          ship.y = Math.max(ship.y, h(ship.x, ship.z) + 60);
        }
      } else {
        if(s.dock>=0&&(padBusy(recall)||p.distanceTo(recall)<10)){
          ship.y=Math.max(ship.y,recall.y+22)
          recall=choosePad(p,true)
          if(!recall){if(s.sky.dispatch)cancelDispatch();else s.dock=-1;notify('Deck blocked • clear the pad')}
          return
        }
        // A ship waiting at the belt needs the whole descent, including
        // atmospheric braking. Keep the normal pickup speed near the pilot.
        const gap=ship.y-recall.y
        ship.y-=dt*(gap>220?Math.min(7200,65+(gap-220)*1.2):65)
        if (ship.y <= recall.y) {
          const wetPad=s.dock<0&&world.water(recall.x,recall.z)-h(recall.x,recall.z)>1&&Math.abs(recall.y-world.water(recall.x,recall.z))<1
            if(wetPad&&!waterPad(recall.x,recall.z)){recall=meetDiver();ship.y+=20;notify(recall?'Moving pickup':'Pickup blocked • Y Rescue');return}
            if (s.dock<0&&!wetPad&&(
            !clear(recall.x, recall.z) ||
            p.distanceTo(recall) < 16 ||
            Math.abs(h(recall.x, recall.z) - recall.y) > 0.8
          )) {
            ship.y += 45;
            recall = site(p, 32);
            notify(recall ? 'Finding clear ground' : 'No safe landing • Y for rescue');
            return;
          }
          ship.copy(recall);s.sea.afloat=wetPad;
          recall = null;s.sky.dispatch=null;
          s.flight = 'park';
          unload();
          sound.play('landing','vehicles',.7,1,ship,220);notify('Ship ready • ' + bearing(ship));
          save();
        }
      }
    }
    let bank=0;
    if(s.ride!=='ship'||s.flight!=='cruise'||s.sky.route||menu)s.sky.afterburner=0
    if (s.ride === 'ship' && !menu) {
      if (s.flight === 'park' && down('Space') && !lift&&!ark.inhibited) {
        if (api.obstructed()) {
          notify('ATV '+api.blocker()+' blocks the ramp • E to exit, then reverse it clear');
          return;
        }
        if (!s.carrier.stowed&&s.carrier.slot>=0){s.sea.atvs[s.carrier.slot]=place;s.carrier.slot=-1}
        sound.play('lift','vehicles',.74);lift = 0.58;
      }
      if (lift > 0) {
        lift = Math.max(0, lift - dt);
        if (!lift) {
          s.lunarPad=null
          s.dock=-1;s.sky.shipBay=false;s.flight = 'hover';
          ship.y += 3;
        }
      }

      const cruise = s.flight === 'cruise',
        boost = down('ShiftLeft') || down('ShiftRight');
      if(guide(dt,!!(right||forward<0||down('Space')||down('KeyQ')||down('ControlLeft')),excavating||!!api.mining())){
        bank=0
      }else if(landing&&padRoute){
        const plan=padRoute,site=outpostFlight(plan.beacon)
        const elapsed=Math.min(plan.seconds,asteroidElapsed+dt),next=padPose(plan,elapsed)
        if(!samePad(site,plan.pad,plan.to)){
          clearLanding();sound.play('postAlert','interface',.48);notify('Beacon or pad unavailable • hovering')
        }else if(blockedPad(plan.to,plan.pad)||blockedPad(next,plan.pad)||
          world.prospect.blocksHull('Kestrel',next.x,next.y,next.z,next.yaw,ship)){
          clearLanding();sound.play('postAlert','interface',.48);notify('Approach obstructed • hovering')
        }else{
          if(dt)flightSpeed=Math.hypot(padRange(ship,next),ship.y-next.y)/dt
          ship.copy(next);s.view=s.yaw=next.yaw
          asteroidElapsed=elapsed
          if(elapsed>=plan.seconds){
            s.flight='park';s.sea.afloat=false;s.velocity=flightSpeed=0
            s.lunarPad=plan.pad
            clearLanding();p.copy(ship)
            sound.play('padTouch','vehicles',.58);notify('On the pad • E to explore')
            save()
          }
        }
      }else if(landing&&asteroidRoute){
        const route=asteroidRoute,elapsed=Math.min(route.seconds,asteroidElapsed+dt)
        const next=sampleAsteroidLanding(route,elapsed)
        if(landingDeck(place,landing,s.sky.asteroids)!==landing.y||shelfBusy(landing)||shelfBusy(next)||
          hullBlocked(place,ship,next,s.yaw,next.yaw,s.sky.asteroids)){
          clearLanding()
          notify('Asteroid approach blocked • hovering')
        }else{
          if(dt)flightSpeed=ship.distanceTo(next)/dt
          ship.copy(next)
          s.yaw=next.yaw
          const flare=route.legs.at(-2)?.end
          if(asteroidElapsed<flare&&elapsed>=flare)sound.play('skyflare','vehicles',.46,1)
          asteroidElapsed=elapsed
          if(elapsed>=route.seconds){
            s.flight='park';s.sea.afloat=false;s.velocity=flightSpeed=0
            clearLanding()
            sound.play('landing','vehicles',.74);notify('Landed • E to explore')
            p.copy(ship)
            save()
          }
        }
      }else if (landing) {
        const before=ship.clone()
        const climb=s.dock>=0&&Math.hypot(landing.x-ship.x,landing.z-ship.z)>16&&ship.y<landing.y+39
        if(climb)ship.y=Math.min(landing.y+40,ship.y+dt*70)
        else {
          ship.x += (landing.x - ship.x) * Math.min(1, dt * 4);
          ship.z += (landing.z - ship.z) * Math.min(1, dt * 4);
        }
        const d = Math.hypot(ship.x - landing.x, ship.z - landing.z);
        if(!climb){
          // A planetary approach must stop at any intervening rock.
          const surface=s.dock>=0?support(ship.x,ship.z):h(ship.x,ship.z)
          const clearance=s.dock>=0&&d>14?landing.y+40:d>.4?Math.max(landing.y,surface)+10:landing.y
          ship.y=Math.max(clearance,landing.y+descentHeight(before.y-landing.y,dt))
        }
        if(ark.aboveHull(ship)||hullBlocked(place,before,ship,s.yaw,s.yaw,s.sky.asteroids)||
           place===MOON&&lunarObstruction(world.baseworks.save(),ship)||
           world.prospect.blocksHull('Kestrel',ship.x,ship.y,ship.z,s.yaw,before)){
          ship.copy(before)
          s.dock=-1
          landing=null
          notify('Approach blocked • climb and try again')
        }else if(before.y-landing.y>brakingHeight&&ship.y-landing.y<=brakingHeight){
          sound.play('skyflare','vehicles',.46,1)
        }else if (d < 0.4 && ship.y <= landing.y) {
          const afloat=s.dock<0&&!!waterPad(landing.x,landing.z)&&Math.abs(world.water(landing.x,landing.z)-landing.y)<1
          if (afloat||(s.dock>=0?!padBusy(landing):clear(landing.x, landing.z) && Math.abs(h(landing.x, landing.z) - landing.y) < 0.8)) {
            s.sea.afloat=afloat
            ship.copy(landing);
            s.flight = 'park';
            s.velocity = 0;
            sound.play('landing','vehicles',.74);notify('Landed • E to explore');
            unload();
          } else {s.dock=-1;ship.y+=10;notify('Landing site blocked');}
          landing = null;
          p.copy(ship);
          save();
        }
        if(dt)flightSpeed=ship.distanceTo(before)/dt
        if(followHorizon)s.pitch=T.MathUtils.damp(s.pitch,Math.min(-.23,arrivalPitch(radii[place],Math.max(0,ship.y))),4,dt)
      } else if (s.flight !== 'park') {
        const before=ship.clone(),heading=s.yaw
        const closeBay=s.sky.meridian===place&&Math.abs(ship.y-FLOOR)<500&&ship.distanceTo(ark.entry)<1200
        const orbitalGain=closeBay?(cruise?.45:.29):1
        const speed = cruise ? orbitalGain*(boost ? 390 : 185) * (1 + forward * 0.8) : (boost ? 147 : 64) * forward;
        s.velocity += (speed - s.velocity) * Math.min(1, dt * (cruise ? 2 : 7));
        if (cruise) s.view -= right * dt * 1.22;
        const turn=s.view-s.yaw;
        const rate=Math.atan2(Math.sin(turn),Math.cos(turn))/Math.max(dt,1/120);
        bank=clamp(rate*.3-(cruise?0:right*.16),-.41,.41);
        s.yaw = s.view;
        s.velocity=clamp(s.velocity,-world.cutSpeed,world.cutSpeed)
        const side = cruise ? 0 : right * Math.min(world.cutSpeed,60);
        const vertical=down('Space')-Math.max(down('ControlLeft'),down('KeyQ'))
        const travel=cruise&&!vertical?
          transit(place,ship,dt,s.velocity,s.pitch,s.sky.afterburner,FLOOR,boost,forward<0):
          {speed:s.velocity,amount:0}
        s.sky.afterburner=travel.amount
        const pitch=flightPitch(s.pitch,cruise,excavating)
        const speedAlongSurface=travel.speed*Math.cos(pitch)
        const east = side*Math.cos(s.yaw)-speedAlongSurface*Math.sin(s.yaw)
        const south = -side*Math.sin(s.yaw)-speedAlongSurface*Math.cos(s.yaw)
        const cross=drift(world.seed(),radii[place],ship.x,ship.z,world.weatherTime(),closeBay?0:1,
          ship.y-Math.max(h(ship.x,ship.z),world.water(ship.x,ship.z)),ship.y)
        const climb=travel.speed*Math.sin(pitch)+vertical*(boost?260:112)*orbitalGain
        const scale=cruise&&!vertical?1:manualScale(place,ship,Math.hypot(east,south,climb))
        const dx=(east*scale+cross.x)*dt,dz=(south*scale+cross.z)*dt
        const at=ship.y>=fieldAltitude?
          {...canonical(ship.x+dx,ship.z+dz,radii[place]),turn:Math.abs(ship.z+dz)>radii[place]*Math.PI/2?Math.PI-2*s.view:0}:
          flightStep(ship.x,ship.z,dx,dz,radii[place],ship.y,s.view,settlement)
        ship.x=at.x;ship.z=at.z
        s.view+=at.turn;s.yaw=s.view
        const room=world.caves.roof(ship.x,ship.y,ship.z)
        const floor=world.caves.floor(ship.x,ship.z,ship.y)
        const buried=Number.isFinite(room)||Number.isFinite(world.caves.roof(before.x,before.y,before.z))||
          before.y<h(before.x,before.z)-.1
        const bed=Math.max(world.caves.level(ship.x,ship.y,ship.z)+5,floor+5,
          overFort(ship,12)&&(!s.sky.fortBay||before.y>=FLOOR)?fortress.root.position.y+fortress.deck+5:-Infinity,
          !buried&&!place && track(ship.x, ship.z).d < 60 ? 67 : -Infinity)
        ship.y=clamp(ship.y+dt*clamp(climb*scale,-world.cutSpeed,world.cutSpeed),bed,Math.min(CEILING,room-9))
        if(buried){
          // A proposed centre outside the gallery sees the mountaintop as
          // its floor. Resolve at the current height, never lift through it.
          if(room<bed+9||floor>before.y+3)ship.y=before.y
          const response=steerGallery(world.rock,{x:before.x,y:before.y,z:before.z,yaw:heading},
            {x:ship.x,y:ship.y,z:ship.z,yaw:s.yaw})
          bank=0
          if(response){
            const {pose,hit}=response
            if(age-lastBump>.35)wingBump={...hit,id:++wingSerial}
            lastBump=age
            if(ship.x!==pose.x||ship.z!==pose.z)
              s.velocity=-((pose.x-before.x)*Math.sin(heading)+(pose.z-before.z)*Math.cos(heading))/Math.max(dt,.001)
            ship.set(pose.x,pose.y,pose.z)
            s.yaw=pose.yaw
          }
        }
        if(hullBlocked(place,before,ship,heading,s.yaw,s.sky.asteroids)||
           place===MOON&&ship.y<2000&&lunarObstruction(world.baseworks.save(),ship)&&
           !lunarObstruction(world.baseworks.save(),before)||
           world.prospect.blocksHull('Kestrel',ship.x,ship.y,ship.z,s.yaw,
          {x:before.x,y:before.y,z:before.z,yaw:heading})){
          ship.copy(before)
          s.velocity=s.sky.afterburner=0
          s.view=s.yaw=heading
        }
        ark.shipMove(before,!!down('KeyQ')||!!down('ControlLeft'))
        if(dt&&ship.y>=ORBIT&&!ship.equals(before)){
          flightSpeed=Math.hypot(dx,dz,ship.y-before.y)/dt
        }
      }
      p.copy(ship);
      if (place) {
        const cell = Math.floor((p.x + 9216) / 1152) + 16 * Math.floor((p.z + 8448) / 1056);
        if (Math.abs(p.x)<9216&&Math.abs(p.z)<8448&&!s.visited.includes(cell)) s.visited.push(cell);
        const { d } = near();
        if (d < 600 && s.cargo.length < 3 && age > scanTime) {
          sound.play('scan','interface',.19,1.25);
          scanTime = age + 0.22 + d / 380;
        }
      }
    }
    // Bank the visible aircraft around the wing roots. Docking stays in the level frame.
    const covered=s.ride==='ship'&&Number.isFinite(world.caves.roof(ship.x,ship.y,ship.z))
    const airborne=s.ride==='ship'&&s.flight!=='park'&&!landing&&!covered
    m.ship.rotation.set(0,s.yaw,0,'YXZ');
    m.lift.rotation.x=airborne?flightPitch(s.pitch,s.flight==='cruise',excavating):0
    if(covered)m.lift.rotation.z=0
    if(!menu) m.lift.rotation.z=s.flight==='park'?0:T.MathUtils.damp(m.lift.rotation.z,bank,6.8,dt);
    m.jets.forEach(o=>o.visible=false);
    m.legs.forEach((o) => (o.visible = s.flight === 'park' || !!landing || !!orbitalPickup&&!orbitalPickup.hover));
  }
  function look(x: number, y: number) {
    if (menu) return;
    if(s.lunar&&!s.lunar.paused){
      breakaway+=Math.hypot(x,y)
      if(breakaway<.12)return
      stopLunar()
    }
    if(y)followHorizon=false
    s.view -= x;
    s.pitch = clamp(s.pitch - y, -1.553, 1.553);
  }
  function view(active: boolean,dt=0,reduce=false,steady=reduce) {
    reduced=reduce
    if (!place) rails(p, world.seed());
    m.pads.forEach((g, i) => {
      if (g.visible)
        g.children.at(-1)!.scale.x = s.pads.length === 2 ? 2.6 + 0.14 * Math.sin(age * 4 + i) : 0.82;
    });
    scenery();
    const high=orbitMix(p.y)
    space.view(dt)
    moon.visible=!!place&&place!==MOON&&high<.5
    moon.position.copy(p).add(new V(-310, 153, -680));
    moon.rotation.z = 0.27 + place * 0.24;
    orb.material.color.set(tint[(place + 2) % 6]);
    const sky = world.sky.children[0] as T.Mesh<T.SphereGeometry, T.MeshBasicMaterial>;
    sky.scale.setScalar(Math.max(1,p.y/8500));sky.material.color
      .set(place ? tint[place] : 0xffffff)
      .lerp(new T.Color(0xffffff), 0.42)
      .multiplyScalar(1 - high);
    stars(p,place===MOON?1:high)
    world.sky.position.y = Math.max(p.y-200,0)
    scene.background = new T.Color(tint[place]).lerp(new T.Color(0x030719),high);
    sky.material.color.lerp(new T.Color(0x04091a),high);
    if(scene.fog instanceof T.FogExp2){
     if(place)scene.fog.color.set(tint[place])
     const altitude=clamp((p.y-120)/960,0,1)
     scene.fog.density=place===MOON?.000012:world.haze()*(1-altitude)+altitude*.000205-high*.000192
     scene.fog.color.lerp(new T.Color(0x427fb9),altitude*.7).lerp(new T.Color(0x030719),high)
    }
    if (s.ride && active) {
      const riding = s.ride === 'train',
        inside =
          riding &&
          (s.railCab || track(p.x, p.z).y < 2 ||
            (Math.abs(p.x + 160) < 9 && p.z < -445 && p.z > -840) ||
            h(p.x + 29, p.z) > 27 ||
            h(p.x, p.z + 29) > 27);
      const dir = new V(0, 0, -1).applyEuler(new T.Euler(s.pitch, s.view, 0, 'YXZ'));
      const target = p.clone();
      target.y += riding ? 7 : 6;
      const hover=!riding&&s.flight==='hover'&&!landing&&!s.sky.route
      camera.position.copy(target).addScaledVector(dir, inside ? 10 : riding ? -32 : -46);
      camera.position.y += inside ? 2 : 4;
      if (inside) camera.position.y = p.y + 8.65;
      if (!riding&&!hover)
        camera.position.y = Math.max(camera.position.y, h(camera.position.x, camera.position.z) + 3);
      target.y += inside ? 1 : 7;
      const reveal=!riding&&!s.sky.route&&!ark.inHall()?high*T.MathUtils.smoothstep(p.distanceTo(ark.entry),500,1230):0
      if(hover){
        hoverChase(camera.position,ship,dir,s.view,s.pitch,world.caves,reveal,place===MOON)
      }else if(reveal){
        camera.position.addScaledVector(dir,-20*reveal)
        camera.position.y+=reveal*11
        target.y+=reveal*22
      }
      if(riding)camera.lookAt(inside ? camera.position.clone().add(dir) : target.addScaledVector(dir, 18))
      else {
        const pivot=ship.clone().add(new V(0,5,0))
        if(ship.y>=fieldAltitude){
          const hit=asteroidHit(place,pivot,camera.position,.5,s.sky.asteroids)
          if(hit)camera.position.lerpVectors(pivot,camera.position,Math.max(0,hit.t-.02))
        }
        if(hover)camera.rotation.set(s.pitch,s.view,0,'YXZ')
        else camera.lookAt(pivot.addScaledVector(dir,26000))
      }
      if(!riding&&s.sky.route==='ship'&&!steady){
        const pull=T.MathUtils.smoothstep(ship.z,-1425,-1180)
        camera.position.x+=pull*28;camera.position.z+=pull*36
        camera.position.y+=pull*8
        camera.lookAt(ship.x,ship.y+6,ship.z-29)
      }
      if(!riding&&!steady&&!hover) camera.rotateZ(m.lift.rotation.z*.19);
      camera.updateMatrixWorld();
    }
    ark.view(camera,dt)
    m.tool.visible = active && !s.ride && s.laser;
    if (m.tool.visible) {
      m.tool.position.set(0.31, -0.24, -0.67).applyQuaternion(camera.quaternion).add(camera.position);
      m.tool.quaternion.copy(camera.quaternion);
    }
    el('routes').hidden = !menu || !active;
    if (!active) el('guide-pin').hidden = true;
  }
  let chartSeed=NaN
  const chart=document.createElement('canvas');chart.width=160;chart.height=148
  const impact=document.createElement('span')
  impact.id='impact-pin';impact.hidden=true
  el('guide-pin').parentElement?.appendChild(impact)
  function tracking(){
    impact.hidden=true
    if(s.lunar||menu||s.ride!=='ship'||s.sky.shipBay||ark.inHall())return
    const drop=s.charges.find(c=>c.place===place)
    const x=drop?.x??ship.x,z=drop?.z??ship.z
    if(!drop&&(!canDrop()||s.pitch>-.6))return
    const deep=drop?.deep??s.deep
    const bed=world.bedAt(x,z),lake=world.water(x,z)
    const y=deep?bed:Math.max(bed,lake,world.ice.top(x,z))
    const v=new V(x,y,z).project(camera)
    const visible=v.z<1&&v.z>0&&Math.abs(v.x)<.93&&Math.abs(v.y)<.82
    if(!visible&&!drop)return
    const speed=drop?.speed??28,h=Math.max(0,(drop?.y??ship.y-2.3)-y)
    const boost=Math.min((690-speed)/102,(Math.sqrt(speed*speed+204*h)-speed)/102)
    const eta=boost+Math.max(0,h-boost*(speed+51*boost))/690
    impact.hidden=false
    impact.style.left=visible?50+v.x*50+'%':'50%'
    impact.style.top=visible?50-v.y*50+'%':'79%'
    impact.textContent=(visible?'⊕ ':'↓ ')+(drop?'Impact '+(drop.id??''):'Drop')+' · '+(lake<=bed?'Ground':deep?'Seabed':'Surface')+' · '+eta.toFixed(1)+' s'
  }
  function hud(ctx: CanvasRenderingContext2D, dot: (x: number, z: number, c: string, r: number) => void) {
    tracking()
    if (place) {
      ctx.fillStyle = '#0b1929';
      ctx.fillRect(0, 0, 160, 148);
      ctx.fillStyle = place===MOON?'#566583':tint[place];
      for (const n of s.visited) ctx.fillRect((n % 16) * 10, Math.floor(n / 16) * 9.25, 9, 8);
      el('region').textContent = worlds[place] + ' • ' + s.visited.length + '/256';
    } else {
      ctx.strokeStyle = '#365154';
      ctx.lineWidth = 0.6;
      for (let i = 1; i < 16; i++) {
        ctx.beginPath();
        ctx.moveTo(10 * i, 0);
        ctx.lineTo(10 * i, 148);
        ctx.moveTo(0, i * 9.25);
        ctx.lineTo(160, i * 9.25);
        ctx.stroke();
      }
      ctx.fillStyle = '#fdc969';
      for (const [x, z] of nodes) {
        ctx.fillRect(80 + (x / 9216) * 78, 6, 1, 136);
        ctx.fillRect(6, 74 + (z / 8448) * 72, 148, 1);
      }
      dot(train.x, train.z, '#ff8745', 3);
    }
    if(!place){
      ctx.fillStyle='#258395';ctx.fillRect(4,111,152,34);ctx.fillRect(81,40,10,16);ctx.fillRect(85,3,2,110)
      dot(625,-2048,'#ffe681',3)
    }
    for(const v of s.sea.craft)if(v.place===place)dot(v.x,v.z,'#fbac51',2.8)
    for (const [x, , z] of s.pads) dot(x, z, '#70ffbd', 3);
    if(ark.local())dot(ship.x, ship.z, '#40ccff', 4);
    if(ark.here())dot(fortress.root.position.x,fortress.root.position.z,'#ffcc77',3)
    dot(p.x, p.z, 'white', 2);
    el('seed-readout').textContent = place ? 'Visit ' + Math.abs(s.visit!.seed) : 'Seed ' + world.seed();
    if(!homeRegion(p.x,p.z)||p.y>=ORBIT){
      const r=radii[place],half=r*Math.PI
      if(chartSeed!==world.seed()){
      chartSeed=world.seed()
      const ctx=chart.getContext('2d')!
      ctx.fillStyle='#0c2633';ctx.fillRect(0,0,160,148)
      for(let i=0;i<80;i++)for(let j=0;j<50;j++){
        const u=(i-39.5)*half/40,v=(j-24.5)*half/50
        const y=h(u,v)
        const land=place===MOON?'#8997ae':place?tint[place]:y>125?'#aea686':'#6c986d'
          const shade=clamp(.55+y/420,.5,1.14)
          const color=parseInt(land.slice(1),16)
          ctx.fillStyle=place!==MOON&&y<.6?'#13617a':'rgb('+[16,8,0].map(k=>Math.min(255,Math.round(((color>>k)&255)*shade))).join(',')+')'
        ctx.fillRect(i*2,24+j*2,2,2)
      }
      }
      ctx.drawImage(chart,0,0)
      const mark=(x:number,z:number,c:string)=>{const at=canonical(x,z,r);ctx.fillStyle=c;ctx.beginPath();ctx.arc(80+80*at.x/half,74+100*at.z/half,3,0,Math.PI*2);ctx.fill()}
      if(!place)mark(42,62,'#ffcf72')
      if(ark.local())mark(ship.x,ship.z,'#40ccff')
      if(ark.here())mark(fortress.root.position.x,fortress.root.position.z,'#ffbc54')
      if(s.reserve?.place===place)mark(s.reserve.hull.position[0],s.reserve.hull.position[2],'#d5a7ff')
      if(s.sky.meridian===place)mark(CX,CZ,'#72ffe5')
      for(const c of s.charges)if(c.place===place)mark(c.x,c.z,'#ff794b')
      mark(p.x,p.z,'#fff')
      ctx.font='bold 10px sans-serif';ctx.fillText(worlds[place].toUpperCase(),7,16)
      const geo=canonical(p.x,p.z,r)
      ctx.fillText(Math.abs(geo.z*180/half).toFixed(2)+'° '+(geo.z<0?'N':'S')+'    '+Math.abs(geo.x*180/half).toFixed(2)+'° '+(geo.x<0?'W':'E'),6,140)
    }
    if(!homeRegion(p.x,p.z))el('region').textContent=worlds[place]+' • '+province(place,p.x,p.z)
    if(p.y>=ORBIT)el('region').textContent = s.lunar?.leg==='cross'?'Home – Moon transit':
      place===MOON&&ship.y<3000?'Moon • Crater basin':worlds[place]+' orbit'
    if(ark.inHall()){
      ark.deckMap(ctx)
      el('region').textContent = 'Meridian • '+worlds[place]
      el('seed-readout').textContent = '01 Fortress   /   02 Ship'
    }
    const r = s.rail,
      { best, d } = near();
    const target = s.lunar?null:p.y>=fieldAltitude&&!s.ride&&!s.sky.piloting&&ark.local()?ship:
      ark.inHall()?null:p.y>=ORBIT||s.sky.piloting&&s.sky.flying&&p.y>1050?
        (s.sky.meridian===place&&!s.sky.follow&&!landing?ark.entry:null):recall ??
      (place && best >= 0 && s.cargo.length < 3
        ? finds[best].position
        : !place && s.ride === 'ship'
          ? new V(42, 0, 62)
          : !s.ride&&ark.local()
            ? ship
            : null);
    const pin = el('guide-pin');
    pin.hidden = !target || !!menu || p.distanceTo(target) < 10 || !!s.sky.route||s.sky.piloting&&p.y<=1050||!ark.local()&&target===ship;
    if (!pin.hidden && target) {
      const dir = camera.getWorldDirection(new V());
      const route=p.y>=fieldAltitude?{bearing:Math.atan2(target.x-p.x,p.z-target.z),
        range:Math.hypot(target.x-p.x,target.z-p.z)}:rangeBearing(p.x,p.z,target.x,target.z,radii[place])
      const theta = route.bearing - Math.atan2(dir.x, -dir.z);
      const angle = Math.atan2(Math.sin(theta), Math.cos(theta));
      pin.style.left = 'clamp(82px, '+(50 + clamp(angle * 53, -43, 43))+'%, max(54%, 100% - 294px))';
      pin.textContent =
        (angle < -0.3 ? '◀ ' : angle > 0.3 ? '▶ ' : '◆ ') +
        (target===ark.entry?'Hangar':recall ? 'Pickup' : target === ship ? 'Ship' : place ? 'Treasure' : 'Base') +
        ' ' +
        Math.round(Math.hypot(route.range,target.y-p.y)) +
        ' m';
    }
    if (s.ride === 'train' && r.goal) dot(r.goal[0], r.goal[1], '#80ff98', 5);
    const scan = place===MOON?'4 Extract  •  Lunar minerals':
      place && s.cargo.length === 3
        ? 'Full • go home ↑'
        : place && best >= 0
          ? 'Find • ' + bearing(finds[best].position)
          : place
            ? 'All found!'
            : 'Base • ' + bearing(new V(42, 0, 62));
    const railDistance = !place && p.y<ORBIT && s.ride !== 'ship' ? track(p.x, p.z).d : Infinity;
    el('travel-status').textContent =
      s.ride === 'ship'
        ? scan
        : 'Ship ' +
          bearing(ship) +
          (place ? ' • ' + scan : Number.isFinite(railDistance) ? ' • Rail ' + Math.round(railDistance) + ' m' : '');
    el('mode-title').textContent =
      s.lunar?.leg==='cross'?'Transit  /  '+(s.lunar.paused?'Hover':s.lunar.to?'To the Moon':'To Home')+'  •  '+Math.round(flightSpeed)+' m/s':
      s.ride==='ship'&&landing
        ? asteroidRoute?'Asteroid landing • '+Math.ceil(asteroidRoute.seconds-asteroidElapsed)+' s • V Cancel':
          worlds[place]+' / Landing • '+Math.round(ship.y)+' m • V Cancel'
        : s.ride==='ship'&&ship.y>=ORBIT
        ? worlds[place]+' / '+(s.sky.afterburner>.09?'Boost':s.flight)+
          ' • '+Math.round(ship.y)+' m • '+Math.round(flightSpeed)+' m/s'
        : s.ride === 'ship'
        ? worlds[place] +
          ' / ' +
          s.flight +
          ' • ' +
          Math.round(ship.y) +
          ' m • ' + counts(s) + ' • B '+(s.deep?'Seabed':'Surface')+' • Falling '+s.charges.length
        : s.ride
          ? ['Pulse', 'Nova', 'Twin plasma'][s.weapon] +
            ' • ' +
            Math.round(r.speed * 3.6) +
            ' km/h • ' +
            (r.goal
              ? 'Auto → ' + names[nodes.findIndex((a) => a[0] === r.goal![0] && a[1] === r.goal![1])]
              : r.turn < 0
                ? 'Left'
                : r.turn
                  ? 'Right'
                  : 'Straight')
          : (s.laser ? 'Laser' : 'Explore') +
            ' • Pads ' +
            (2 - s.pads.length) +
            ' • Gallery ' +
            s.gallery.length +
            '/18';
    el('key-guide').textContent =
      s.ride === 'ship'
        ? asteroidRoute?'Asteroid landing   V Cancel':landing?'Soft landing   V Cancel':'WASD Fly   F Cruise / Hover   Space ↑   Q ↓   Shift Boost   V Soft landing   Left Fire   Right Drop   B Mode   T Warp (1,500 m+)'
        : s.ride
          ? 'W / S Drive   A / D Turn   M Auto   K View   L Lights   Space Brake   H Horn   R Tool   Hold left to fire   E Exit'
          : inPickupZone()?'WASD Walk   J Jetpack   '+(p.y>=fieldAltitude?'4 Drill   ':'')+(orbitalPickup?'X Cancel pickup':boardingRange()?'E Board':'C Call ship')+'   Y Rescue'
          : 'WASD Walk   Shift Run   E Use   1 Laser   2 Pad   X Pack   C Call ship   Y Rescue' +
            (place ? '' : '   B Build');
    if (menu) {
      const list = menu === 'space' ? worlds.slice(0,7) : menu === 'rail' ? names : relicNames;
      const panel=el('routes')
      panel.classList.toggle('system',menu==='space')
      const markup =
        '<small>' +
        (menu === 'space'
          ? 'STAR MAP  /  '+(s.sky.level===2?'Carrier jump':together?'F • With Meridian':'F • Solo')+'   /   Meridian at '+worlds[s.sky.meridian]+(s.sky.level===2?'':s.sky.meridian!==place?'   M Summon':'   M Relocate here')
          : menu === 'rail'
            ? 'AUTOPILOT  /  Choose a stop'
            : 'DISCOVERY GALLERY • ' + s.gallery.length + '/18') +
        '</small><section>' +
        list
          .map(
            (v, i) =>
              '<div class="' +
              (selection === i && menu !== 'gallery' ? 'pick' : '') +
              '">' +
              (menu==='space'?'<b style="--tint:'+space.hues[i]+'" id="planet'+i+'"></b>':'')+
              (menu === 'gallery' ? (s.gallery.includes(i) ? '★ ' + v : '?') : i + 1 + ' · ' + v+(menu==='space'&&i===place?' • Here':menu==='space'&&i&&anchored(s.sea,i)?' • Parked':'')) +
              '</div>',
          )
          .join('') +
        '</section>' +
        (menu==='space'?(resetting?'Securing backup…':resetPreview>0?
          'Regenerate '+worlds[resetPreview]+'? Lose '+s.sea.worlds[resetPreview].ground.count+' edits, '+(s.sea.worlds[resetPreview].ground.modules?.length??0)+' modules, caves, pads and surveyed terrain. Empty any crates first. B Evacuate fleet and regenerate • Esc Cancel':
          'Arrows + Enter • R Regenerate selected planet • Esc Close') :menu === 'gallery'?'E to close':'Arrows + Enter or number keys • M close');
      if(panel.dataset.screen!==markup){panel.dataset.screen=markup;panel.innerHTML=markup;if(menu==='space')space.icons()}
    }
  }
  restore();
  const api = {
    get wingBump(){return wingBump},
    parkedRelics(check:(index:number)=>boolean){storedRelic=check},
    outpostFlight(resolve:typeof outpostFlight){outpostFlight=resolve},
    get landingPad(){return padRoute?.pad},
    get lunarLock(){return lunarLock},mining:()=>false,
    construction:(_x:number,_z:number,_r:number)=>false,
    groundVehicles:(_check:(x:number,z:number)=>void,_place?:number)=>{},
    regenerate:async(_id:number)=>false,transferCrew:()=>{},groundAt,ark,travel,canDrop,drop,clock:(_n?:number)=>0,get planet(){return place},board,refresh,cancel(){s.sky.dispatch=null;clearLanding();recall=null;lift=0;s.summon=null;s.dock=-1},
    preparePlanet:space.prepare,wild,model:m.ship,coach:m.coachBody,door:m.ramp,hull:m.hull,get bank(){return m.lift.rotation.z},autobank(value:number){m.lift.rotation.z=value},
    get warping(){return jumping>=0},
    requestDeck,
    rescue(slot:number){s.dock=-1;recall=null;clearLanding();s.rescue={slot,stage:0};s.flight='hover';s.velocity=0},
    encounters(dt: number, atv: boolean, reduced: boolean) {
      if (!menu&&place!==MOON) wild.step(dt, world.seed(), p, ship, ark.local()&&s.flight === 'park'&&!s.sky.shipBay&&p.y<ORBIT, p.y>=ORBIT||s.sky.piloting||!!s.ride||s.sea.pilot!==-1, atv, finds, reduced, s.damage);
    },
    local,
    port,
    deck,
    obstructed: () => false,blocker:()=>0,
    get descending(){return !!landing},
    get asteroidRoute(){return asteroidRoute},
    get orbitalPad(){return asteroidRoute?.to??(!orbitalPickup?.hover?orbitalPickup?.to:undefined)},
    hail,inPickupZone,boardingRange,get orbitalPickup(){return orbitalPickup},
    get asteroidElapsed(){return asteroidElapsed},
    get closing() {
      return lift > 0;
    },
    get pickup() {
      return recall;
    },
    call(yaw: number, speed: number) {
      if(recallMoon())return true
      if (!ark.local()||s.sky.shipBay){notify('Use C on the fortress deck • Y Rescue');return}
      if (recall) return;
      const lead = Math.max(76, Math.abs(speed) * 5.4);
      const old = s.yaw;
      s.yaw = yaw + Math.PI;
      const dir = new V(Math.sin(yaw), 0, Math.cos(yaw));
      let target = site(p.clone().addScaledVector(dir, lead));
      if (target && target.clone().sub(p).dot(dir) < 35)
        target = site(p.clone().addScaledVector(dir, lead + 120));
      if (target) {
        const a = Math.atan2(p.x - target.x, p.z - target.z);
        s.yaw = a;
        if (!clear(target.x, target.z)) s.yaw = yaw + Math.PI;
      } else s.yaw = old;
      if (!target) {
        notify('No safe landing • Y rescue');
        return;
      }
      s.dock=-1;recall = target;
      s.flight = 'hover';
      clearLanding()
      notify('Pickup ahead • follow the beacon');
      return true
    },
    key,
    step,
    view,
    look,
    hud,
    fire,
    restore,
    snapshot,
    interaction,
    get state() {
      return s;
    },
    get away() {
      return !!place;
    },
    get menu() {
      return menu;
    },
    finds,
    ship,
  };
  // The stored crew can be on a third planet. Test its hull, unstowed
  // vehicles and arrival pads even while that scene has no active meshes.
  function reservedGround(x:number,z:number,r:number,id:number){
    const nearby=(u:number,v:number,size:number)=>Math.hypot(u-x,v-z)<size+r
    if(!id&&api.construction(x,z,r))return true
    const other=s.reserve
    if(other){
      const [a,,b]=other.hull.position
      if(other.place===id&&nearby(a,b,76))return true
      if(other.atvs.some(v=>v.place===id&&!v.attached&&nearby(v.position[0],v.position[2],5)))return true
      if(other.machines.some(v=>v.place===id&&nearby(v.x,v.z,14)))return true
    }
    const pads=id===place?s.pads:id?s.sea.worlds[id]?.pads:s.homePads
    if(pads?.some(([u,,v])=>nearby(u,v,6)))return true
    if(id!==place&&s.sky.fortPlace===id&&nearby(fortress.root.position.x,fortress.root.position.z,76))return true
    return parkedGround(x,z,id,r)
  }
  world.protect((x,z,y,top,r=0)=>Math.hypot(ship.x-x,ship.z-z)<17+r&&ship.y>=y-7&&ship.y<top+10||
    ark.here()&&fortress.overHull(x,z,3+r)||s.sea.craft.some(c=>c.place===place&&Math.hypot(c.x-x,c.z-z)<10+r&&c.y>=y-6&&c.y<top+5)||
    reservedGround(x,z,r,place))
  function parkedGround(x:number,z:number,planet=place,r=0){
    let occupied=false
    api.groundVehicles((a,b)=>{if(Math.hypot(a-x,b-z)<5+r)occupied=true},planet)
    return occupied
  }
  return api;
}
