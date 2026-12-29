import {validLunar,MOON_SEED,MOON,BELT} from './lunar.js'
import {validFluids} from './planet-fluids.js'
import {validGarage,type GarageSave} from './ground-save'
import {heavyBays} from './garage'
import {soloCellLimit,validGrades} from './cutter'
import {journal} from './checkpoints'
import {validStreams} from './headwaters'
import {validateSky} from './orbital'
import {findRock,present,distance} from './asteroids.js'
import {fieldAltitude} from './orbital-flight.js'
import {validSupplies,validPlacement,validStock,maxHP,materials,type Supplies} from './industry'
import {validYard} from './shipyard'
import {validGeology} from './geology.js'
import {validProspect} from './prospect-save'
import {validOutposts} from './outpost'
export type Playground = {
  version: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
  industry?: Supplies;
  garage?: GarageSave;
  expedition?: import('./expedition').State;
  savedAt: number;
  weatherTime?: number;
  seed: number;
  hour: number;
  world: unknown;
  fortress: unknown;
  vehicles: unknown;
  building: unknown;
  player: number[];
  look?: [number,number];
};
let issue=''
function rejectField(field:string){issue=field;return false}
export function checkpointIssue(s:unknown){
  issue=''
  return valid(s)?'':issue||'vehicle position'
}
export function valid(s: unknown): s is Playground {
  if (!s || typeof s !== 'object') return rejectField('value');
  const a = s as Playground;
  const point = (v: unknown) =>
    Array.isArray(v) &&
    v.length === 3 &&
    v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < (a.version>=6 || a.version===2 ? 300000 : 10000));
  if (
    !Number.isInteger(a.version)||a.version<2||a.version>11 ||
    (a.version>=10&&!validSupplies(a.industry)) ||
    (a.version===11)!==(a.industry?.outposts!==undefined) ||
    (a.industry?.yard!==undefined&&(a.version<10||!validYard(a.industry.yard,validStock))) ||
    !Number.isInteger(a.seed) ||
    (a.weatherTime!==undefined&&(!Number.isFinite(a.weatherTime)||a.weatherTime<0||a.weatherTime>1e10)) ||
    !Number.isFinite(a.hour) ||
    !point(a.player) ||
    a.look!==undefined&&(!Array.isArray(a.look)||a.look.length!==2||!a.look.every(Number.isFinite)||Math.abs(a.look[1])>Math.PI/2) ||
    !a.world ||
    !a.fortress ||
    !Array.isArray(a.vehicles) ||
    a.vehicles.length !== 6 ||
    !Array.isArray(a.building) ||
    a.building.length > 60
  )
    return rejectField('header, player or fleet');
  if (a.version >= 3) {
    const e = a.expedition;
    if (
      !e ||
      (e.summon != null && !point(e.summon)) ||
      !point(e.ship) ||
      !['', 'train', 'ship'].includes(e.ride) ||
      !['park', 'hover', 'cruise'].includes(e.flight)
    )
      return rejectField('ship position or ride');
    if(e.reserve!=null){
      const r=e.reserve
      const location=(n:number)=>Number.isInteger(n)&&n>=0&&n<=6
      if(r.stowed!=null&&(![3,4,5].includes(r.stowed)||e.carrier?.stowed||r.atvs?.[r.stowed-3]?.attached))return rejectField('reserve ATV')
    if(![-1,0,1].includes(r.dock??-1)||typeof e.bravo!=='boolean'||!r.hull||!point(r.hull.position)||!Number.isFinite(r.hull.yaw)||typeof r.hull.ramp!=='boolean'||!location(r.place)||typeof r.bay!=='boolean'||typeof r.wet!=='boolean'||
        !Array.isArray(r.atvs)||r.atvs.length!==3||!r.atvs.every(v=>v&&point(v.position)&&location(v.place)&&Number.isFinite(v.yaw)&&typeof v.attached==='boolean')||
        !Array.isArray(r.machines)||r.machines.length!==2||!r.machines.every(v=>v&&point([v.x,v.y,v.z])&&Number.isFinite(v.yaw)&&(location(v.place)||v.place===-2||v.place===-1)))return rejectField('reserve fleet')
    }
    if(e.dropId!==undefined&&(!Number.isSafeInteger(e.dropId)||e.dropId<0))return rejectField('impact sequence')
    if(e.charges!==undefined&&(!Array.isArray(e.charges)||e.charges.length>256||typeof e.deep!=='boolean'||!Number.isFinite(e.cooldown)||e.cooldown<0||e.cooldown>1||e.charges.some(c=>!c||
      c.id!==undefined&&(!Number.isSafeInteger(c.id)||c.id<1)||
      c.seed!==undefined&&!Number.isSafeInteger(c.seed)||
      c.age!==undefined&&(!Number.isFinite(c.age)||c.age<0)||
      c.entered!==undefined&&typeof c.entered!=='boolean'||
      !Number.isInteger(c.place)||c.place<0||c.place>7||typeof c.deep!=='boolean'||![c.x,c.y,c.z,c.water,c.speed].every(Number.isFinite)||Math.max(Math.abs(c.x),Math.abs(c.y),Math.abs(c.z))>300000||c.speed<0||c.speed>690)))return rejectField('falling ordnance')
    if (![e.yaw, e.pitch, e.view, e.velocity].every(Number.isFinite) || typeof e.laser !== 'boolean')
      return rejectField('flight orientation');
    if (![e.pads, e.homePads].every((ps) => Array.isArray(ps) && ps.length <= 2 && ps.every(point)))
      return rejectField('landing pads');
    if (!Array.isArray(e.cargo) || e.cargo.length > 3 || !Array.isArray(e.gallery) || e.gallery.length > 18)
      return rejectField('cargo capacity');
    if (e.damage !== undefined && (!e.damage || typeof e.damage !== 'object' || Array.isArray(e.damage) ||
        Object.entries(e.damage).some(([key, hits]) =>
          !/^(?:guard\d{1,2}|-?\d{1,2}\/-?\d{1,2}):[012]$/.test(key) || (hits !== 1 && hits !== 2)))) return rejectField('damage map');
    const items = [...e.cargo, ...e.gallery,...a.industry?.yard?.ships.flatMap(h=>h.relics??[])??[]];
    if (!items.every((i) => Number.isInteger(i) && i >= 0 && i < 18) || new Set(items).size !== items.length)
      return rejectField('duplicate treasure');
    if (!Array.isArray(e.sites) || e.sites.length !== (e.visit && e.visit.seed!==MOON_SEED ? 3 : 0) || !e.sites.every(point))
      return rejectField('treasure sites');
    if (
      !Array.isArray(e.visited) ||
      e.visited.length > 256 ||
      !e.visited.every((i) => Number.isInteger(i) && i >= 0 && i < 256)
    )
      return rejectField('survey grid');
    if (a.version >= 4) {
      const c = e.carrier;
      const j=e.rescue
      if(j!=null&&(!j||e.visit||![0,1,2,3,4,5].includes(j.slot)||![0,1,2,3].includes(j.stage)||(j.drop&&!point(j.drop))||(c?.stowed&&c.slot===j.slot)||c?.rider===j.slot))return rejectField('rescue')
      if (
        !c ||
        ![-1, 0, 1, 2, 3, 4, 5].includes(c.slot) ||
        ![-1, 0, 1, 2, 3, 4, 5].includes(c.rider) ||
        typeof c.stowed !== 'boolean'
      )
        return rejectField('ATV slot');
      if (
        (c.stowed && c.slot < 0) ||
        (c.rider >= 0 && (e.ride || (c.stowed && c.rider === c.slot) || (e.visit && c.rider !== c.slot && (a.version<5||e.sea?.atvs?.[c.rider]!==-e.visit.seed%10))))
      )
        return rejectField('ATV rider');
    }
    if(a.version>=5){
      const m=e.sea,d=m?.hydro,l=d?.lock
      const range=(n:number,min:number,max:number)=>Number.isFinite(n)&&n>=min&&n<=max
      const idx=(n:number,min:number,max:number)=>Number.isInteger(n)&&range(n,min,max)
      const place=e.visit?-e.visit.seed%10:0
      const route=e.lunar
      if(route!=null&&(!validLunar(route)||e.ride!=='ship'||e.flight==='park'||e.dock>=0||
         e.sky?.route||e.sky?.shipBay||e.summon||e.orbit||
         place!==(route.leg==='cross'||route.leg==='climb'&&route.to===MOON?0:MOON)||
         route.leg==='cross'&&(e.ship[0]!==route.x||e.ship[2]!==route.z||Math.abs(e.ship[1]-BELT-route.meters)>.1)||
         (route.paused&&(route.leg!=='cross'||e.flight!=='hover'||route.speed!==0))||(!route.paused&&e.flight!=='cruise')))return rejectField('lunar crossing')
      if(e.lunarRecall!=null&&(!validLunar(e.lunarRecall)||e.lunarRecall.to!==0||e.lunarRecall.paused||
        e.sky?.shipPlace!==MOON||e.ride==='ship'||e.summon||e.sky?.dispatch))return rejectField('lunar recall')
      if(a.version>=6&&!validateSky(e.sky,place,e.dock,e.ride,point))return rejectField('orbital state')
      if(m?.bootSurface!==undefined){
        const n=m.bootSurface,[x,y,z]=a.player
        if(!n||typeof n.id!=='string'||n.id.length>64||!point([n.x,n.y,n.z])||
           Math.abs(Math.hypot(n.x,n.y,n.z)-1)>.001||m.pilot!==-1||e.ride||e.carrier.rider>=0||
           y<fieldAltitude||e.sky?.piloting)return rejectField('asteroid footing')
        const rock=findRock(place,n.id,e.sky?.asteroids)
        if(!rock||!present(rock,e.sky?.asteroids)||distance({x,y,z},rock)>rock.r*1.5+2||
           n.spin!==undefined&&!Number.isFinite(n.spin)||
           n.up!==undefined&&typeof n.up!=='boolean'||n.centre!==undefined&&(!n.centre||
           !point([n.centre.x,n.centre.y,n.centre.z])||distance(n.centre,rock)>rock.r+1))return rejectField('asteroid footing')
      }
      if(!m||m.version!==1||m.generator!==6||m.water!==2||!idx(m.pilot,-1,4)||!idx(m.mode,0,2)||
         typeof m.afloat!=='boolean'||typeof m.cockpit!=='boolean'||(m.views!==undefined&&!idx(m.views,0,15))||m.afloat&&(e.flight!=='park'||e.dock!==-1)||
         m.pilot>=0&&(e.ride||e.carrier.rider>=0)||!Array.isArray(m.craft)||m.craft.length!==4||
         m.craft.some((v,i)=>!v||!idx(v.place,-2,7)||v.place===-2&&i===1||!point([v.x,v.y,v.z])||!Number.isFinite(v.yaw)||i===m.pilot&&v.place!==place)||
         m.craft.filter(v=>v.place===-1).length+(e.reserve?.machines.filter(v=>v.place===-1).length??0)>heavyBays||m.craft.slice(2).filter(v=>v.place===-2).length>1||!Array.isArray(m.atvs)||m.atvs.length!==6||!m.atvs.every(v=>idx(v,0,7))||
         !Array.isArray(m.journal)||!m.journal.every(i=>idx(i,0,3))||new Set(m.journal).size!==m.journal.length||
         !m.worlds||typeof m.worlds!=='object'||Array.isArray(m.worlds)||!Array.isArray(m.burns)||m.burns.length>50||
         m.burns.some(b=>!b||!point([b.x,0,b.z])||!idx(b.place,0,7)||!range(b.t,0,161)||!Array.isArray(b.origin)||b.origin.length!==2||!b.origin.every(Number.isFinite)))return rejectField('fleet or transport')
      if(!d||d.spill!==undefined&&(!Number.isFinite(d.spill)||d.spill<0)||d.streams!==undefined&&!validStreams(d.streams)||!l||!idx(d.gate,0,3)||!idx(d.pump,-1,49)||!idx(d.ticks,0,Number.MAX_SAFE_INTEGER)||!range(d.acc,-.001,.101)||
         (d.breachWidth!==undefined&&!range(d.breachWidth,0,210))||!range(d.repair,0,52)||!range(d.stored,0,18000001)||!range(d.gateTime,-1,31)||![d.entered,d.exited].every(Number.isFinite)||
         !Array.isArray(d.wave)||d.wave.length!==50||!d.wave.every(v=>range(v,0,18e6))||!idx(l.phase,0,5)||!idx(l.pilot,-1,1)||
         (l.phase>0)!==(l.pilot>=0)||l.pilot>=0&&m.craft[l.pilot].place!==0||![-1,1].includes(l.sign)||![l.height,l.elapsed,l.fromX,l.fromZ].every(Number.isFinite))return rejectField('river and lock state')
      for(const [k,v] of Object.entries(m.worlds)){
        if(!/^[1-7]$/.test(k)||(+k===MOON&&v?.ground?.seed!==MOON_SEED)||+k===place||!v?.ground||-v.ground.seed%10!==+k||!Number.isFinite(v.hour)||
           !Array.isArray(v.pads)||v.pads.length>2||!v.pads.every(point)||!Array.isArray(v.sites)||v.sites.length!==(Number(k)===MOON?0:3)||!v.sites.every(point)||
           !Array.isArray(v.visited)||!v.visited.every(n=>idx(n,0,255))||!v.damage||typeof v.damage!=='object'||
           !valid({...a,version:2,industry:undefined,world:v.ground,seed:v.ground.seed}))return rejectField('away terrain')
      }
      if(a.version<11&&e.lunarPad!=null)return rejectField('unversioned lunar landing')
      if(a.version>=10){
        const crates=new Set<string>()
        let moon:import('./modules').Module[]=[]
        const places: [number,unknown][]=[[0,a.world],[place,e.visit],...Object.entries(m.worlds).map(([id,v]):[number,unknown]=>[+id,v.ground])]
        for(const [id,g] of places){
          const parts=(g as {modules?:import('./modules').Module[]}|null)?.modules
          if(parts==null)continue
          if(!Array.isArray(parts))return rejectField('stored buildings')
          if(id===MOON){
            if(a.version<11&&parts.length)return rejectField('unversioned Moon workshop')
            const seen=new Set<string>()
            for(const part of parts){
              if(!part?.uid||seen.has(part.uid))return rejectField('missing or duplicate lunar part ID')
              seen.add(part.uid)
            }
            moon=parts
          }
          for(const part of parts)if(part?.k===12){
            const key='crate-'+id+'-'+part.uid
            if(crates.has(key))return rejectField('duplicate storage crate')
            crates.add(key)
          }
        }
        for(const id of Object.keys(a.industry!.stores))
          if(id.startsWith('crate-')&&!crates.has(id))return rejectField('missing storage crate')
        if(a.version===11){
          const fleet=a.industry!.yard?.ships
          if(!fleet||!validOutposts(a.industry!.outposts!,moon,id=>id==='solo',
            id=>id==='Kestrel'||/^Miner-[1-9]\d*$/.test(id)&&Number(id.slice(6))<fleet.length))
            return rejectField('lunar outposts')
          if(e.lunarPad!=null){
            const pad=moon.find(q=>q.uid===e.lunarPad&&q.k===14&&q.hp)
            if(!pad||e.sky.shipPlace!==MOON||e.flight!=='park'||e.dock>=0||e.summon||e.lunarRecall||e.sky.dispatch||
              e.ship[0]!==pad.x||e.ship[2]!==pad.z||Math.abs(e.ship[1]-pad.y-.18)>.001)
              return rejectField('lunar landing pad')
          }
        }
        if(a.industry!.lights?.some(l=>l.planet!==0&&l.planet!==place&&!m.worlds[l.planet]))
          return rejectField('floodlight on unvisited planet')
      }
      if(a.version>=6){
        const sky=e.sky
        if(sky.piloting&&(m.pilot>=0||e.carrier.rider>=0)||sky.dispatch&&!e.summon||
          sky.shipBay&&(m.afloat||e.flight!=='park')||sky.level&&(m.pilot>=0||e.ride||sky.piloting))return rejectField('dock or pilot')
        const locations=[e.reserve?.place,...(e.reserve?.machines??[]).map(v=>v.place),...(e.reserve?.atvs??[]).map(v=>v.place),sky.fortPlace,sky.shipPlace,sky.dispatch?.planet,sky.savedFort?sky.source:0]
        for(const k of locations)if(k&&k>0&&k!==place&&!m.worlds[k])return rejectField('carrier planet')
      }
      for(const k of [...m.craft.map(v=>v.place),...m.atvs.filter((_,i)=>i!==e.carrier.slot)])if(k>0&&k!==place&&!m.worlds[k])return rejectField('vehicle planet')
      if((a.version===9||a.version>=10&&a.garage!==undefined)&&!validGarage(a.garage,e,place,a.vehicles))return rejectField('ground fleet')
    }
    const r = e.rail;
    const onTrack = (x: number, z: number) =>
      Number.isFinite(x) &&
      Number.isFinite(z) &&
      Math.abs(x) <= 8704 &&
      Math.abs(z) <= 7936 &&
      ([-8704, -160, 8704].includes(x) || [-7936, 148, 7936].includes(z));
    if (
      !r ||
      !onTrack(r.x, r.z) ||
      Math.abs(r.dx) + Math.abs(r.dz) !== 1 ||
      !Number.isFinite(r.speed) ||
      Math.abs(r.speed) > 2800 ||
      ![-1, 0, 1].includes(r.turn)
    )
      return rejectField('rail position');
    if (r.goal !== null && (!Array.isArray(r.goal) || !onTrack(r.goal[0], r.goal[1]))) return rejectField('rail goal');
    if (
      e.visit &&
      (e.ride === 'train' ||
        (e.visit.seed!==MOON_SEED&&![-1, -2, -3, -4, -5, -6].includes(e.visit.seed % 10)) ||
        !valid({ ...a, version: 2, industry:undefined, world: e.visit, seed: e.visit.seed }))
    )
      return rejectField('visit');
  }
  if (
    !a.building.every(
      (p) =>
        p &&
        ['ramp', 'lookout', 'lamp'].includes(p.piece) &&
        point([p.x, p.y, p.z]) &&
        Number.isInteger(p.quarter) &&
        p.quarter >= 0 &&
        p.quarter <= 3,
    )
  )
    return rejectField('structure');
  const world = a.world as {
      seed: number;
      count: number;
      geology?:unknown;
      prospect?:import("./prospect-save").ProspectState;
      modules?:import("./habitat").Module[];
      ice?:import('./pack').IceState;
      gradeVersion?:number;ramps?:import("./cutter").Grade[];
      caves?:import('./caverns').VoidCell[];
      fluids?:unknown;
      flood?:import("./flow").Flood;
      edits: Record<string, Float32Array>;
      cleared?: unknown;
    },
    fort = a.fortress as { position: number[]; yaw: number; ramp: boolean };
  if(world.geology!==undefined&&!validGeology(world.geology))return rejectField('geology')
  if(world.fluids!==undefined&&!validFluids(world.fluids))return rejectField('planetary fluids')
  if (
    world.flood !== undefined && (!world.flood || world.flood.version!==1 || !Number.isSafeInteger(world.flood.ticks) || world.flood.ticks<0 ||
    !Array.isArray(world.flood.sources)||!Array.isArray(world.flood.cells)||world.flood.cells.length%2||
    !world.flood.sources.every(i=>Number.isInteger(i)&&i>=0&&i<67108864)||
    [world.flood.inflow,world.flood.outflow].some(v=>v!==undefined&&(!Number.isFinite(v)||v<0))||
    !world.flood.cells.every((n,i)=>i%2?Number.isFinite(n)&&n>=0&&n<=8192:Number.isInteger(n)&&n>=0&&n<67108864))
  )return rejectField('water depth or key');
  if (
    world.cleared !== undefined &&
    (!Array.isArray(world.cleared) ||
      world.cleared.length > 200000 ||
      !world.cleared.every((k) => typeof k === 'string' && /^-?\d+,-?\d+$/.test(k)))
  )
    return rejectField('cleared vegetation');
  if (
    (world.ice!==undefined&&(!world.ice||world.ice.version!==1||
      [world.ice.cuts,world.ice.floes,world.ice.waves].some((list,i)=>!Array.isArray(list)||list.length>100000||
        list.some(a=>!Array.isArray(a)||a.length!==(i===1?5:3)||!a.every(n=>Number.isFinite(n)&&Math.abs(n)<1e8)||a[2]<=0||a[2]>2048))))||
    (world.prospect!==undefined&&(!validProspect(world.prospect)||world.prospect.seed!==world.seed))||
    (world.modules!==undefined&&(!Array.isArray(world.modules)||world.modules.length>4096||world.modules.some(m=>!m||m.leaf!==undefined&&![-1,0,1].includes(m.leaf)||m.cycle!==undefined&&(!Number.isSafeInteger(m.cycle)||Math.abs(m.cycle)>6)||m.fill!==undefined&&(!Number.isFinite(m.fill)||m.fill<0||m.fill>6)||!validPlacement(m)||![m.k,m.r,m.hp].every(Number.isSafeInteger)||Math.max(Math.abs(m.x),Math.abs(m.y),Math.abs(m.z))>300000||m.k<0||m.k>(world.seed===MOON_SEED?14:12)||m.r<0||m.r>3||typeof m.open!=='boolean'||
      (world.seed===MOON_SEED?m.lunar!==true:m.lunar!==undefined&&m.lunar!==false)||
      m.material!==undefined&&(typeof m.material!=='string'||!Object.hasOwn(materials,m.material))||
      (m.k>=11||m.uid!==undefined)&&(!m.uid||typeof m.uid!=='string'||!/^[0-9a-f-]{36}$/.test(m.uid))||
      m.hp<0||m.hp>maxHP(m.material))))||
    (world.gradeVersion!==undefined&&world.gradeVersion!==1)||(world.ramps!==undefined&&!validGrades(world.ramps))||
    (world.caves!==undefined&&(!Array.isArray(world.caves)||world.caves.length>soloCellLimit||world.caves.some(c=>!Array.isArray(c)||c.length!==4||!c.slice(0,3).every(n=>Number.isInteger(n)&&Math.abs(n)<80000)||!Number.isFinite(c[3]))))||
    world.seed !== a.seed ||
    !Number.isFinite(world.count) ||
    !world.edits ||
    Object.keys(world.edits).length > 5000 ||
    !point(fort.position) ||
    !Number.isFinite(fort.yaw) ||
    typeof fort.ramp !== 'boolean'
  )
    return rejectField('terrain index or fortress');
  if (
    !Object.entries(world.edits).every(
      ([key, v]) =>
        /^-?\d+,-?\d+$/.test(key) &&
        key.split(',').every((n) => Math.abs(Number(n)) <= 2048) &&
        v instanceof Float32Array &&
        v.length === 1024 &&
        v.every((n) => Number.isNaN(n) || (Number.isFinite(n) && n >= -8192 && n < 4096)),
    )
  )
    return rejectField('terrain tile');
  return a.vehicles.every(
    (v) => v && point(v.position) && Number.isFinite(v.yaw) && typeof v.attached === 'boolean',
  );
}
export async function createSaves(status: (text: string) => void,practice=false) {
  let writable = false,
    release: () => void = () => {};
  if (navigator.locks)
    await new Promise<void>((resolve) => {
      void navigator.locks.request(practice?'gelatin-practice':'cloudbreak-globes-writer-v1', { ifAvailable: true }, async (lock) => {
        writable = !!lock;
        resolve();
        if (lock)
          await new Promise<void>((r) => {
            release = r;
          });
      });
    });
  if (!writable)
    throw new Error(
      'This playground is already open in another tab. Close that game tab, then reload this one.',
    );
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(practice?'gelatin-practice-frontier':'cloudbreak-frontier-v1', 2);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains('checkpoints')) r.result.createObjectStore('checkpoints');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const records=journal(db,valid)
  const read = (key: string) => records.serialize(()=>
    new Promise<unknown>((resolve, reject) => {
      const r = db.transaction('checkpoints').objectStore('checkpoints').get(key);
      r.onsuccess = () => resolve(records.expand(r.result,key==='sky-current'));
      r.onerror = () => reject(r.error);
    }));

  // Only an empty destination may import. Abort accidental database creation on older browsers.
  async function upgradeCopy(){
    const keys=['sky-current','sky-backup','sea-current','sea-backup','current','backup','original-52']
    if(await read('copied')|| (await Promise.all(keys.map(read))).some(v=>v!==undefined))return
    const databases=await indexedDB.databases?.()
    const name=databases?.some(db=>db.name==='cloudbreak-globes-v1')?'cloudbreak-globes-v1':databases?.some(db=>db.name==='gelatin-playgrounds-v1')?'gelatin-playgrounds-v1':'cloudbreak-playgrounds'
    if(indexedDB.databases&&!(await indexedDB.databases()).some(x=>x.name===name))return
    const legacy=await new Promise<IDBDatabase|null>((resolve,reject)=>{
      const r=indexedDB.open(name)
      r.onupgradeneeded=()=>{r.transaction?.abort();resolve(null)}
      r.onerror=()=>reject(r.error)
      r.onsuccess=()=>resolve(r.result)
    })
    if(!legacy)return
    try{
      const store=legacy.transaction('checkpoints','readonly').objectStore('checkpoints')
      const rows=await Promise.all(keys.map(key=>new Promise<unknown>((resolve,reject)=>{
        const r=store.get(key)
        r.onsuccess=()=>resolve(r.result)
        r.onerror=()=>reject(r.error)
      })))
      if(rows.every(v=>v===undefined))return
      const first=rows.slice(0,6).findIndex(v=>v!==undefined)
      if(first>=0&&!rows.slice(first,first+2-first%2).some(valid))throw Error('No valid current checkpoint or backup. The original is untouched.')
      await new Promise<void>((resolve,reject)=>{
        const tx=db.transaction('checkpoints','readwrite'),dest=tx.objectStore('checkpoints')
        tx.oncomplete=()=>resolve()
        tx.onabort=()=>reject(tx.error??Error('Copy verification failed. Original retained.'))
        rows.forEach((v,i)=>{
          if(!valid(v))return
          dest.add(v,keys[i])
          const check=dest.get(keys[i])
          check.onsuccess=()=>{if(!valid(check.result)||check.result.savedAt!==v.savedAt)tx.abort()}
        })
        dest.add(true,'copied')
      })
      status('Playground copied • original retained')
    }finally{legacy.close()}
  }
  if(!practice)await upgradeCopy()
  const writeOnce=async(name:string,source:Playground)=>{
    const value=structuredClone(source);
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction('checkpoints','readwrite'),st=tx.objectStore('checkpoints'),get=st.get(name)
      get.onsuccess=()=>{try{if(get.result===undefined)st.add(value,name)}catch(e){try{tx.abort()}catch{}reject(e)}}
      tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error)
    })
    const stored=await read(name)
    if(!valid(stored)||(name==='original-52'&&stored.version>4))throw Error('Original save could not be verified. Upgrade stopped.')
    return stored
  }
  const checkpoint=async()=>{
    for(const k of ['sky-current','sky-backup','sea-current','sea-backup','current','backup']){
      const v=await read(k)
      if(valid(v))return v
    }
  }
  return {
    async beforeWater(value:Playground){
      if(value.version<11)await writeOnce('before-moon-bases',value)
      if(!value.industry?.yard)await writeOnce('before-asteroid-mining',value)
      if(!(value.world as {geology?:unknown}).geology)await writeOnce('before-geology',value)
      if(value.version<10)await writeOnce('before-mining',value)
      if(value.version<9)await writeOnce('before-ground-fleet',value)
      if(value.version<=7&&!(value.world as {fluids?:unknown}).fluids)await writeOnce('before-planet-fluids',value)
      if(!(value.world as {waterVersion?:number}).waterVersion)await writeOnce('frontier-before-water',value)
    },
    async classic(){
      const v=await read('original-52')
      if(valid(v)&&v.version<=4)return v
      return null
    },
    async load() {
      const sky=await read('sky-current')
      if(valid(sky))return sky
      const rescue=await read('sky-backup')
      if(valid(rescue)){status('Recovered fleet backup');return rescue}
      if(sky!==undefined||rescue!==undefined)throw Error('Fleet save damaged. The older playground is still protected.')
      const primary=await read('sea-current'),previous=await read('sea-backup')
      if(valid(primary))return primary
      if(valid(previous)){status('Recovered Waterworld backup');return previous}
      if(primary!==undefined||previous!==undefined)throw Error('Waterworld save damaged. Restore the exported copy before continuing.')

      const current = await read('current');
      if (valid(current)) {await writeOnce('original-52',current);return current}
      const backup = await read('backup');
      if (valid(backup)) {
        await writeOnce('original-52',backup)
        status('Recovered previous save');
        return backup;
      }
      if (current !== undefined)
        throw new Error(
          'The saved playground could not be read. Export or restore a backup before starting fresh.',
        );
      return null;
    },
    async save(value: Playground) {
      issue = ''
      if (!valid(value)) {
        status('Invalid checkpoint • '+(issue||'vehicle position')+' • previous save retained');
        return false;
      }
      status('Saving…');
      try {
        if(value.version>=6)await records.save(value)
        else await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('checkpoints', 'readwrite'),
            store = tx.objectStore('checkpoints');
          const prefix=value.version>=6?'sky-':'sea-'
          // IDB serializes the candidate synchronously here. The caller is free
          // to change planets or mutate the fleet as soon as save() returns.
          const prior = store.get(prefix+'current');
          store.put(value,prefix+'candidate')
          const verify=store.get(prefix+'candidate')
          verify.onsuccess=()=>{
            try {
              if(!valid(verify.result)){tx.abort();return}
              if(valid(prior.result))store.put(prior.result,prefix+'backup')
              store.put(verify.result,prefix+'current')
              store.delete(prefix+'candidate')
            } catch(error) {
              try { tx.abort() } catch { /* transaction already ended */ }
              reject(error)
            }
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        });
        status('Saved');
        return true;
      } catch (error) {
        console.error('Save failed', error);
        status('Save failed · Export a backup');
        return false;
      }
    },
    async preserve(destination="previous-playground") {
      const current = await checkpoint();
      if (valid(current))
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('checkpoints', 'readwrite');
          tx.objectStore('checkpoints').put(current, destination);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
    },
    async previous() {
      const value = await read('previous-playground');
      return valid(value) ? value : null;
    },
    export(value: Playground) {
      const blob = new Blob(
        [
          JSON.stringify(value, (_key, v) =>
            v instanceof Float32Array
              ? { float32: Array.from(v, (number) => (Number.isFinite(number) ? number : null)) }
              : v,
          ),
        ],
        { type: 'application/json' },
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = value.expedition?.sea?.hydro.streams?'Cloudbreak-Gelatin-playground.json':'Cloudbreak-playground.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    async import(file: File) {
      if (file.size > 128 * 1024 * 1024) throw new Error('This backup is too large.');
      const value = JSON.parse(await file.text(), (_key, v) =>
        v && Array.isArray(v.float32)
          ? Float32Array.from(v.float32, (n: number | null) => (n === null ? NaN : n))
          : v,
      );
      if (!valid(value)) throw new Error('This is not a supported Cloudbreak playground.');
      if(value.version<5)await writeOnce('original-52',value)
      return value;
    },
    close() {
      release();
      db.close();
    },
  };
}
