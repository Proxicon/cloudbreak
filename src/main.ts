import {lunarView} from './lunar-view'
import {warmLunarFlight} from './lunar-warmup'
import {warmCompatFlight} from './lunar-compat'
import {lunarHud} from './lunar-hud.js'
import {cutAim} from './cutter-sight'
import {metrics} from './metrics.js'
import {command} from './development'
import {developmentConsole} from './development-view'
import {harvestView} from './harvest-view'
import {followHarvest,miningTicks,pulseSeconds} from './harvest'
import {miningModifiers,yardCommands} from './shipyard'
import {soloRoads} from './solo-roads'
import {deliveryCamera} from './delivery-camera'
import {poseGround,seatEye} from './ground-models'
import {profiles,rollingSpeed,type Drive} from './driving'
import {createRoadLights} from './road-lights'
import {autoLights,headlights,signals,roadMotion,trainStops} from './road-signals'
import {railCovered} from './tracks'
import {isGarage,type GarageKind} from './garage'
import {fleetChoices} from './hail-panel'
import {toolBar,cycle,beams} from './tool-view.js'
import {cutterPose,head,eyes,type Pose} from './cutter'
import {fleet as deckMachines} from './fleet'
import {evacuate} from './regenerate'
import {compatibilityFlight} from './projection'
import {listenToWorld} from './scene-audio'
import {mountMixer} from './mixer'
import {sound} from './audio'
import {weather} from './weather'
import {explorer} from './explorer'
import {packLights} from './jet-light'
import {asteroidFloor,asteroidRoof} from './asteroids.js'
import {fieldAltitude,walkerBlocked} from './orbital-flight.js'
import {thrusterLights} from './vehicle-light'
import {groundFireView} from './ground-fire-view'
import {bootSurface,createGait,sampleGait,stride,type Stride} from './gait'
import {soloLamps} from './dive.js'
import {surfaceView,surfaceCamera,frameWrist} from './surface-view.js'
import {hailView} from './wrist-call'
import {thrust} from './thrust'
import {recovery} from './rescue'
import { expedition } from './expedition';
import {createFordRun} from './ford-run';
import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { createWorld } from './world';
import {ORBIT,FLOOR,CX,CZ} from './orbital'
import { createFortress } from './fortress';
import { checkpointIssue,createSaves, type Playground } from './saves';
import { biome, LIMITS, track } from './terrain-data';
import { createComplex } from './complex';
import { createEffects } from './effects';
import {wingSparks} from './wing-sparks'
import { createBuilding } from './building';
import { createVolume } from './volume';
import { addOverlook, arrival, createNavigation } from './navigation';
import {soloIndustry} from './solo-industry'
import {localOrbit} from './orbit-play.js'
import {hitsTrunk} from './modules'
import {industryUI} from './industry-ui'
import {industryWarm,harvestSound,stationSound} from './industry-audio'
import {gallery,stations,nextStation,limitPan} from './bore-stations.js'
import './style.css';
import {plasma} from './plasma'
import {migrate} from './migrate'
import {atvFull} from './transport'
import {moduleBlocked} from './habitat'
import {waterworld} from './waterworld'
import {frameBudget, renderScales, type Preset as Quality} from './pacing'

type Mode = 'explore' | 'atv' | 'rover' | 'cannon' | 'build' | 'fortress';
type Renderer = THREE.WebGLRenderer | WebGPURenderer;
type Settings = { weatherQuality:string; fog:number; quality: Quality; sensitivity: number; volume: number; drag: boolean; reducedFlash: boolean; reducedMotion: boolean };

function element<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const prefs: Settings = {
  weatherQuality:'medium',fog:65, quality: 'balanced', sensitivity: 1, volume: .4, drag: false,
  reducedFlash: matchMedia('(prefers-reduced-motion: reduce)').matches,
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches
};
try {
  const prior=localStorage.getItem('cloudbreak-preferences-v1')
  if(prior&&!localStorage.getItem('gelatin-preferences-v1'))localStorage.setItem('gelatin-preferences-v1',prior)
  const saved = JSON.parse(localStorage.getItem('gelatin-preferences-v1') || '{}') as Partial<Settings>;
  if (saved.weatherQuality && ['low','medium','high'].includes(saved.weatherQuality)) prefs.weatherQuality=saved.weatherQuality;
  if (['low', 'balanced', 'high','ultra'].includes(saved.quality || '')) prefs.quality = saved.quality!;
  if (typeof saved.volume === 'number') prefs.volume = THREE.MathUtils.clamp(saved.volume, 0, 1);
  if(Number.isFinite(saved.fog))prefs.fog=THREE.MathUtils.clamp(saved.fog!,0,100);
  if (typeof saved.sensitivity === 'number') prefs.sensitivity = THREE.MathUtils.clamp(saved.sensitivity, 0.4, 2);
  if (typeof saved.drag === 'boolean') prefs.drag = saved.drag;
  if (typeof saved.reducedFlash === 'boolean') prefs.reducedFlash = saved.reducedFlash;
  if (typeof saved.reducedMotion === 'boolean') prefs.reducedMotion = saved.reducedMotion;
} catch { /* Preferences are optional in a private browser. */ }

const query = new URLSearchParams(location.search);
const practice=query.has('falls')
const openingSeed = 2841;
const idleYaw = 1.37;
const baseYaw = 0.13;
const basePitch = 0.18;
import {attachDetails,details} from './forge'
const start = element('start');
const play = element<HTMLButtonElement>('play');
const introSettings = element<HTMLButtonElement>('intro-settings');
const settings = element<HTMLDialogElement>('menu');
const confirmBox = element('confirm-reset');
const clock = element<HTMLInputElement>('time');
const heading = element('heading');
const notice = element('notice');
const aim = element('reticle');
const headingWords = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const pressed = new Set<string>();
const modeTitles: Record<Mode, string> = { explore: 'Explore', atv: 'ATV', rover:'Ground fleet', cannon: 'Terrain cannon', build: 'Build yard', fortress:'Mobile fortress' };
const modesHelp: Record<Mode, string> = {
  fortress:'<span><kbd>WASD</kbd> Drive</span><span><kbd>G</kbd> Ramp</span><span><kbd>C</kbd> Deck pickup</span><span><kbd>Mouse</kbd> Aim</span><span><kbd>Hold left</kbd> Fire</span><span><kbd>4</kbd> Cycle pods</span><span><kbd>L</kbd> Lights</span><span><kbd>Space</kbd> Brake</span><span><kbd>E</kbd> Park & exit</span>',
  explore: '<span><kbd>WASD</kbd> Walk</span><span><kbd>Space</kbd> Hop</span><span><kbd>Shift</kbd> Run</span><span><kbd>E</kbd> Interact</span><span><kbd>B</kbd> Build</span><span><kbd>Esc</kbd> Settings</span>',
  atv: '<span><kbd>WASD</kbd> Drive</span><span><kbd>L</kbd> Lights</span><span><kbd>Space</kbd> Brake</span><span><kbd>K</kbd> View</span><span><kbd>E</kbd> Exit</span><span><kbd>R</kbd> Recover</span>',
  rover: '<span><kbd>WASD</kbd> Drive</span><span><kbd>L</kbd> Lights</span><span><kbd>Space</kbd> Brake</span><span><kbd>C</kbd> Pickup</span><span><kbd>K</kbd> View</span><span><kbd>E</kbd> Park & exit</span>',
  cannon: '<span><kbd>Mouse / arrows</kbd> Aim</span><span><kbd>Click / Space</kbd> Launch pulse</span><span><kbd>F</kbd> Center on valley</span><span><kbd>E</kbd> Exit</span>',
  build: '<span><kbd>WASD</kbd> Move</span><span><kbd>Click</kbd> Place</span><span><kbd>B</kbd> Exit</span><span><kbd>Esc</kbd> Settings</span>'
};

async function getRenderer(): Promise<Renderer> {
  const requested = query.get('renderer');
  if (requested !== 'webgl' && requested !== 'compat') {
    try {const {createCinema}=await import('./gelatin.js');return await createCinema() as unknown as Renderer;}
    catch(error){console.warn('Gelatin WebGPU unavailable, using compatibility graphics',error)}
  }
  if (requested !== 'webgl') {
    const modern = new WebGPURenderer({ antialias: true, forceWebGL: true, alpha: false, powerPreference:'high-performance' });
    try {
      await modern.init();
      return modern;
    } catch (error) {
      await modern.dispose().catch(() => undefined);
      console.warn('Modern graphics could not start. Switching to WebGL 2.', error);
    }
  }
  return new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
}

async function startGame() {
  const renderer = await getRenderer();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, 1, 0.18, 400000);
  const canvas = renderer.domElement;
  const reusableEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  canvas.setAttribute('aria-label', 'Interactive valley. Use WASD to move and mouse or arrow keys to look.');
  canvas.tabIndex = 0;
  element('canvas-host').append(canvas);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const gel = 'engine' in renderer ? renderer as unknown as {engine:{device:GPUDevice},world:number,time:number,submerged:boolean,depth:number,detail:number,adapterInfo:GPUAdapterInfo,info:{render:{river?:{vertices:number}}},render(scene:THREE.Scene, camera:THREE.Camera):boolean} : null;
  const nativeWebGPU = !!gel;
  const adapterInfo=gel?.adapterInfo;
  const adapterLabel = () => {
    if (nativeWebGPU) {
      const {description, vendor, architecture} = adapterInfo ?? {}
      return description || [vendor?.toUpperCase(), architecture?.replace(/^./, c=>c.toUpperCase())].filter(Boolean).join(' ') || 'Device name unavailable'
    }
    const gl = renderer instanceof THREE.WebGLRenderer ? renderer.getContext()
      : (renderer.backend as unknown as {gl?:WebGL2RenderingContext})?.gl
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'Device name unavailable'
  }
  const graphics = (nativeWebGPU ? 'Gelatin WebGPU' : 'WebGL 2') + ' · ' + adapterLabel()
  const measure=metrics(element('graphics-status').parentElement!,false)
  let simulationSteps=0
  element('graphics-device').textContent = graphics
  // Same adapter request as play, with no writer, world, or save loaded.
  if (query.has('graphics-check')) {
    const title = element('game-title'), result = document.createElement('p')
    title.textContent = 'Graphics check'
    result.textContent = graphics
    start.replaceChildren(title, result)
    element('world').replaceChildren(start)
    return
  }
  scene.userData.nativeOcean=!!gel;
  const valley = createWorld(scene, openingSeed,renderer instanceof WebGPURenderer);
  if(!nativeWebGPU)compatibilityFlight(scene)
  const volume = nativeWebGPU ? createVolume(scene) : null;
  const clouds=weather(scene,renderer instanceof WebGPURenderer)
  const homeStart=scene.children.length;
  const complex = createComplex(scene);
  const fortress = createFortress(scene,valley);
  const fordRun=createFordRun(scene,valley.heightAt);
  const vehicles = [...complex.vehicles,...fortress.complex.vehicles];
  const vehicleParents=vehicles.map(v=>v.root.parent!);
  const deckParent=vehicleParents[3];
  const overlook = addOverlook(scene);
  const builder = createBuilding(scene, valley.heightAt);
  const homeObjects=scene.children.slice(homeStart);
  const roadLights=createRoadLights(scene,nativeWebGPU)
  let manualLights:{root:THREE.Object3D,on:boolean}|undefined
  let railStops=trainStops(),roadTime=0
  const helmetLights=soloLamps(scene,nativeWebGPU)
  const boots=surfaceView()
  const hail=hailView(scene,sound)
  const deliveryShot=deliveryCamera()
  const callDelay=450
  let callTimer:number|undefined,callStart=0
  let shipLights=false
  const lampDirection=new THREE.Vector3()
  const jetLamps=packLights(scene)
  const engines=thrusterLights(scene)
  const fires=groundFireView(scene,valley,renderer instanceof WebGPURenderer)
  const navigation = createNavigation(
    (x,z,y)=>Math.max(valley.caves.floor(x,z,y),valley.baseworks.floor(x,z,y),valley.ice.top(x,z),
      y>=fieldAltitude?asteroidFloor(trip.planet,x,y+.65,z,trip.state.sky.asteroids):-Infinity), (x,z,y)=>{
      const rail=track(x,z)
      const station=x>=-128&&x<=-88&&z>=124&&z<=144
      const deck=station?Math.min(3,(z-124)*.3):rail.d<6&&Math.abs(x)<8705&&Math.abs(z)<7937?rail.y:-Infinity
      return Math.max(deck,builder.floorAt(x,z,y),fleetFloor(x,y,z))
    },
    [...complex.floors, ...overlook.floors],
    [...complex.solids, ...overlook.solids], fleetSolid
  );
  const player = navigation.player;
  let seed = openingSeed;
  let started = false;
  let mode: Mode = 'explore';
  const wheeled=()=>mode==='atv'||mode==='rover'
  let cab=false,pan=0,elevation=0
  let hour = 16.17;
  let paused = false;
  let showRoute = true;
  let waitingForLock = false;
  let releasingForBook = false;
  let dropTap=false,dragDistance=0
  let dragActive = false;
  let dragMoved = false;
  let ignoreClickUntil = 0;
  let launchTime = -1;
  let softFlash = 0;
  let shake = 0;
  let lastImpact: { x: number; z: number; before: number; after: number } | null = null;
  let hudTimer = 0;
  let toastTime = 0;
  let walkYaw = -0.4;
  const habitat=valley.baseworks
  const waterAt=(x:number,y:number,z:number)=>habitat.waterLevel(x,y,z,valley.sampleWater(x,y,z).height)
  // Wheeled vehicles sample the individual ridge rocks, independent of the
  // loaded render chunks. Keep the mined faces solid for all travellers.
  navigation.setModular((x,y,z,w,h,road)=>y>=fieldAltitude?
    walkerBlocked(trip.planet,x,y,z,w,h,trip.state.sky.asteroids):
    valley.ice.solid(x,y+h-.02,z)&&y<valley.ice.top(x,z)-.02||
    habitat.blocked(x,y,z,w,h)||(road?valley.prospect.obstructs(x,y,z,w,h):valley.ridge(x,y,z,w,h)))
  function roof(x:number,y:number,z:number):number{
    if(y>=FLOOR-2&&y<fieldAltitude)return ark.ceiling(x,y,z)
    return y>=fieldAltitude?asteroidRoof(trip.planet,x,y+.65,z,trip.state.sky.asteroids):valley.caves.roof(x,y,z)
  }
  navigation.setCeiling(roof)
  let drilling=false,cutHeld=false,cutTime=0,cutSeat='',nextCut=0,contact='',coasting=0
  let toolYaw=0,toolPitch=0,toolCamera=''
  let podIndex=-1
  const stationRay=()=>cutterPose('Alpha',fortress.root.position,toolYaw,toolPitch,podIndex,fortress.root.rotation.y)
  function stationSight(pod:Pose){
    const hit=valley.prospect.target(pod)
    return {cutYaw:toolYaw,cutPitch:toolPitch,hit,harvestOnly:!!hit}
  }
  let strike:Pose['strike']
  let harvest:Pose['harvest']
  let pressedSight:ReturnType<typeof cutAim>|undefined
  const extraction=harvestView(scene,camera,document.body)
  const equipment=toolBar(document.body),beamView=beams(scene,sound,valley.caves,camera,extraction)
  const pullAudio=harvestSound()
  let emitter:(Pose&{id:string,contact:boolean,ready:boolean,blocked:string})|undefined
  function rig(){
    const s=trip.state
    if(wheeled())return 'ATV'
    if(mode==='fortress')return 'Alpha'
    if(mode==='explore'&&s.sky.piloting)return s.sky.route||s.sky.fortBay||s.sky.ignition?'':'Alpha'
    if(mode!=='explore'||habitat.enabled)return ''
    if(s.ride)return s.ride==='ship'?'Kestrel':'Rail'
    return ['Anchor','Bubble','Sol','Nova','Pilot'][s.sea.pilot]||'Pilot'
  }
  function loadout(k:string){
    return k==='Kestrel'&&industry.miner?['Fracture cannon']:k==='Alpha'?trip.state.sky.piloting?['Bridge']:weaponNames:k==='Rail'?['Pulse','Nova','Twin plasma']:
      k==='Sol'||k==='Nova'?['Twin pulse','Terrain cannon','Flame arc']:k==='Pilot'?['Laser']:['Plasma']
  }
  function currentTool(k:string){
    return drilling?3:k==='Alpha'?trip.state.sky.piloting?0:weapon:k==='Rail'?trip.state.weapon:k==='Sol'||k==='Nova'?trip.state.sea.mode:k==='Pilot'&&!trip.state.laser?-1:0
  }
  function equip(i:number){
    valley.helios.arm(false)
    const k=rig()
    if(!k||trip.menu||ocean.open||i!==3&&i>=loadout(k).length)return
    cancelFire()
    const wasCutting=drilling
    drilling=i===3
    toolCamera=''
    if(drilling&&k==='Alpha'){
      podIndex=nextStation(podIndex)
      toolYaw=toolPitch=0
      stationSound(sound)
    }else podIndex=-1
    if(drilling)industryWarm()
    if(drilling)sound.warm(['cuton','cutbeam','cutload','cutstone','cutfall','cutoff'])
    else if(k==='Alpha'&&!trip.state.sky.piloting)weapon=i
    else if(k==='Rail')trip.state.weapon=i
    else if(k==='Sol'||k==='Nova')trip.state.sea.mode=i
    else if(k==='Pilot')trip.state.laser=wasCutting||!trip.state.laser
    if(podIndex<0)sound.play('servo','interface',.32)
  }
  const groundKit=(k:string)=>miningModifiers(k==='Pilot'?industry.handGear:k==='Kestrel'?industry.gear:undefined)
  const cutOrigin=(k:string)=>k==='Alpha'?fortress.root.position:k==='ATV'?roads.root()!.position:player
  function stopCutter(){
    cutSeat='';cutHeld=false;harvest=pressedSight=undefined;coasting=0
  }
  function updateTool(dt:number){
    const k=rig()
    if(k!=='Alpha'&&podIndex>=0||k==='Alpha'&&podIndex<0&&drilling){
      drilling=false;podIndex=-1;cutSeat=''
    }
    valley.cutSpeed=Infinity
    emitter=undefined
    if(!started||paused||!k||hail.active()||trip.menu||ocean.holding||trip.warping||trip.wild.held||valley.helios.active){
      stopCutter()
      extraction.clear()
      equipment([],0,false,'')
      return
    }
    const at=cutOrigin(k),kit=groundKit(k)
    const pod=podIndex>=0?stationRay():undefined
    const sight=pressedSight??(pod?stationSight(pod):
      drilling&&head(k)?cutAim(camera,valley,k,at,kit.reach):undefined)
    pressedSight=undefined
    extraction.aim(sight?.hit)
    if(cutSeat&&cutSeat===seat()&&sight){
      cutTime+=dt
      const {cutYaw,cutPitch}=sight
      const pose:Pose=pod??cutterPose(k,at,cutYaw,cutPitch)
      const expected=harvest?.next??harvest??(nextCut===0?sight.hit:undefined)
      if(expected)pose.reach*=kit.reach
      const track=harvest?followHarvest(pose,harvest,valley.weatherTime()):'ready'
      if(track==='lost'||harvest?.finished&&cutTime>=nextCut){
        stopCutter()
        return
      }
      if(cutTime>=nextCut&&track==='ready'){
        const interval=miningTicks(kit.speed)/20
        contact=industry.cut(pose,nextCut===0,sight.harvestOnly,expected,interval)
        harvest=pose.harvest
        nextCut=cutTime+(harvest?.finished?pulseSeconds:harvest?interval:.15)
        strike=pose.strike
        if(contact==='cut')coasting=cutTime+.5
      }
      const blocked=contact==='cut'?'':contact
      if(blocked||cutTime<coasting||valley.bedAt(pose.x+pose.dx*pose.reach,pose.z+pose.dz*pose.reach)>pose.y-pose.below)
        valley.cutSpeed=blocked?0:pose.speed
      emitter={...pose,strike,harvest,id:'local',contact:contact==='cut',ready:true,blocked}
      if(expected&&blocked){notify(blocked);stopCutter()}
      else if(!cutHeld&&!harvest)cutSeat=''
    }else if(cutSeat)stopCutter()
    const cutting=emitter?.contact||coasting>0&&cutTime<coasting+(k==='Pilot' ? .22 : 0)
    const status=emitter?.blocked||(emitter?.ready?cutting?'Cutting':'Seeking rock':cutSeat?'Charging':'Click to lock · Hold to dig')
    equipment(loadout(k),currentTool(k),true,pod?stations[podIndex].name+' · 4 Next · '+status:drilling&&player.y>=22000?k==='Pilot'?'Click to cut · Hold to drill':'Click to lock':drilling?status:currentTool(k)<0?'Hands free':'Scroll · Tools')
  }
let walkPitch = 0.039;
  let gunYaw = baseYaw;
  let gunPitch = basePitch;
  let vehicleSlot = -1;
  let speed = 0;
  let resetChoice: 'same' | 'new' | null = null;
  let pointerNote = false;
  let interact: { label: string; act: () => void } | null = null;
  const pulseFrom = new THREE.Vector3();
  const pulseDirection = new THREE.Vector3();
  const pulseRotation = new THREE.Quaternion();
  const farPoint = new THREE.Vector3();
  const lookPoint = new THREE.Vector3();
  const focus = new THREE.Vector3();
  const followPosition = new THREE.Vector3();
  const projected = new THREE.Vector3();
  const frameTimes: number[] = [];
  let aimingAtRidge = false;
  let debugView:number[]|null=null;
  let inspection:string|null=null
  let previousLens:number|null=null
  let cameraInitialized = false;
  let lastFrame = performance.now();
  const budget = frameBudget(gel?.info.render.river)
  let preset: Quality | undefined
  const lightEffects = () => budget.level >= 1 || prefs.quality === 'low'
  let shadowRefreshes=0
  let weapon=0,heldFire=false,repeating='',saveClock=0,renderCount=0;
  let impactRadius=52,impactDepth=65,dirtyFrame=true;
  const weaponNames=['Charged cannon','Mini-nuke','Twin plasma'];
  const saves=await createSaves(text=>{element('save-status').textContent=text;},practice);

  const effects = createEffects(scene, point => {
    sound.impact(point,valley.water(point.x,point.z)>point.y,impactRadius)
    lastImpact = { x: point.x, z: point.z, ...valley.deform(point,impactRadius,impactDepth,false,true) };

    shake = prefs.reducedMotion ? 0 : 0.48;
    notify('The ridgeline has changed.');
    syncWorldStatus();
  },valley.heightAt);

  const orbs=plasma(scene,valley,camera,effects.burst,(point,radius,depth)=>{
    lastImpact={x:point.x,z:point.z,...valley.deform(point,radius,depth,false,true)}

    if(!prefs.reducedMotion&&point.distanceTo(camera.position)<160)shake=Math.max(shake,.14)
    syncWorldStatus()
  })
  const trip=expedition(scene,camera,valley,player,homeObjects,navigation.moveTo,notify,()=>void saveGame(),p=>effects.burst(p,.45),v=>navigation.blocked(v.x,v.y,v.z,2,3),fortress,
    at=>ocean.pad(at)||roads.close(at.x,at.y,at.z,12)||vehicles.some(v=>v.root.visible&&v.root.getWorldPosition(new THREE.Vector3()).distanceTo(at)<12),orbs,(q):boolean=>roads.close(q.x,q.y,q.z,10)||!trip.away&&Math.max(valley.heightAt(q.x,q.z),builder.floorAt(q.x,q.z,q.y+30))>q.y+.4||
     vehicles.some((v,i)=>v.root.parent===scene&&v.root.visible&&!(trip.state.carrier.stowed&&trip.state.carrier.slot===i)&&v.root.position.distanceToSquared(q)<93));
  const ocean=waterworld(scene,camera,valley,trip,player,fortress,navigation.moveTo,notify,()=>void saveGame(),effects.burst,navigation.blocked,orbs)
  navigation.setSpaceWalk((x,z,vy,yaw,move,strafe,boost,dt,jump)=>
    ocean.spaceWalk(x,z,vy,yaw,move,strafe,boost,dt,jump||pressed.has('Space')))
  const ark=trip.ark
  const scrapes=wingSparks(scene,sound)
  let lastScrape=trip.wingBump?.id
  // Only the crewed deck uses active vehicle controllers. The second deck
  // keeps its own cargo manifest and hull pose while parked or unloaded.
  type Reserve=import('./expedition').Reserve
  let parked:ReturnType<typeof createFortress>|undefined
  let shown:Reserve|null=null
  let secondary:ReturnType<typeof deckMachines>|undefined
  const roads:ReturnType<typeof soloRoads>=soloRoads({
    scene,world:valley,trip,nav:navigation,fort:fortress,reserve:()=>parked,quads:vehicles,
    trees:(x,z,r)=>industry.roadTrees(x,z,r),flatten:(t,angle)=>industry.flatten(t,angle),
    onFoot:()=>mode==='explore'&&!trip.state.ride&&trip.state.sea.pilot<0&&!trip.menu&&!trip.state.sky.piloting&&
      !trip.warping&&!trip.state.rescue&&!trip.state.sky.route&&!trip.state.sky.dispatch&&!ocean.transfer&&!trip.wild.held,
    notify,save:()=>void saveGame(),heading:()=>walkYaw+Math.PI,reduced:()=>prefs.reducedFlash,
    dispatch:prepare=>{void industry.recall('Kestrel',prepare)},
    commit:async garage=>practice||saves.save({...snapshot(),version:industry.snapshot()?10:9,garage})
  })
  let kit:ReturnType<typeof industryUI>
  const atForge=()=>mode==='fortress'||trip.state.sky.piloting||ark.inHall()||ark.here()&&fortress.aboard(player)
  function loadHull(cargo:number[]){
    trip.state.cargo=cargo;trip.refresh()
  }
  const industry=soloIndustry(valley,player,{
    planet:()=>trip.planet,notice:notify,save:()=>void saveGame(),selected:()=>kit?.selected??'',station:atForge,
    yardAccess(){
      const s=trip.state,a=s.sky,seated=s.ride==='ship'
      const ready=a.meridian===trip.planet&&!trip.warping&&!trip.closing&&!a.portal&&!a.route&&!a.dispatch&&!s.rescue
      const parked=a.shipPlace===trip.planet&&a.shipBay&&s.flight==='park'
      const present=ready&&(seated?parked:a.piloting||ark.inHall())
      const docked=present&&parked
      return {present,docked,seated,board:docked&&mode==='explore'&&!a.piloting&&s.sea.pilot===-1&&!trip.obstructed()}
    },
    relics:()=>trip.state.cargo,loadHull,
    board(cargo){
      loadHull(cargo)
      kit?.reset();trip.board()
    },
    async commit(supplies,cargo){
      if(practice)return true
      const candidate=snapshot()
      candidate.expedition={...candidate.expedition!,cargo}
      return saves.save({...candidate,version:10,industry:supplies})
    },
    vehicle:()=>trip.state.ride==='ship'?'Kestrel':trip.state.sky.piloting||ark.inHall()?'Meridian':atForge()?'Alpha':
      wheeled()?roads.state().rider||'ATV-'+vehicleSlot:trip.state.ride?'Rail':['Anchor','Bubble','Sol','Nova'][trip.state.sea.pilot]??''
  })
  trip.parkedRelics(industry.storedRelic)
  trip.shipName=()=>industry.miner?'Miner':'Kestrel'
  const lunar=lunarView(scene,camera),rangeHud=lunarHud(camera,valley)
  const orbit=localOrbit(scene,camera,trip,industry,player,rig,()=>drilling,notify,fortress)
  trip.mining=()=>!!cutSeat||orbit.collecting
  orbs.space(orbit)
  const canLight=()=>mode==='explore'&&!trip.menu&&!trip.state.ride&&!trip.state.sky.piloting&&!trip.warping&&
    !trip.state.rescue&&!trip.wild.held&&!ocean.transfer&&[-1,4].includes(trip.state.sea.pilot)
  function equipLight(){
    if(!canLight())return
    if(habitat.enabled)habitat.key('Digit5')
    cancelFire();orbit.cancel();drilling=false;trip.state.laser=false;industryWarm()
    valley.helios.arm(true)
  }
  kit=industryUI({editor:habitat,position:()=>player,planet:()=>trip.planet,read:industry.read,canLight,equipLight,
    command(op,d){
      if(yardCommands.has(op))void industry.order(op,d).then(message=>kit?.receipt(message))
      else kit?.receipt(industry.execute(op,d))
    },
    canBuild:()=>trip.planet!==7&&mode==='explore'&&!trip.state.ride&&!trip.state.sky.piloting&&[-1,1].includes(trip.state.sea.pilot)&&!trip.warping,
    enter(){cancelCall();pressed.clear();cancelFire();dragActive=dropTap=false;if(document.pointerLockElement===canvas)document.exitPointerLock()},
    leave(){if(!started||paused)return;canvas.focus({preventScroll:true});ignoreClickUntil=performance.now()+160;capture()}
  })
  function openPack(){
    if(started&&!paused&&!trip.menu&&!ocean.open&&!trip.warping&&!roads.writing&&!roads.state().pending)kit?.open()
  }
  element('inventory').addEventListener('click',openPack)
  ocean.setGroundFleet(roads,kind=>{
    if(kind){
      trip.state.ride=''
      mountRover(kind)
    }else{
      speed=0
      showMode('explore')
      trip.board()
    }
  })
  function reserve(){
    const s=trip.state
    if(!s.reserve)s.reserve={
      dock:-1,hull:{position:[CX+300,FLOOR,CZ+174],yaw:0,ramp:true,deck:fortress.deck},
      place:s.sky.meridian,bay:true,wet:false,
      atvs:vehicles.slice(3).map(v=>({position:v.start.toArray(),yaw:0,place:s.sky.meridian,attached:true})),
      machines:[0,3].map(()=>({place:-2,x:65,z:58,y:0,yaw:0}))
    }
    return s.reserve
  }
  function standBy(){
    const a=reserve(),v=a.hull.position
    const near=a.place===trip.planet&&!(a.bay&&trip.state.sky.follow)&&Math.hypot(player.x-v[0],player.y-v[1],player.z-v[2])<2350
    if(!secondary&&(near||a.machines.some(q=>q.place===trip.planet)))secondary=deckMachines(scene,[0,3])
    if(!near&&parked)parked.root.visible=false
    if(secondary)for(const [i,machine] of secondary.entries()){
      const q=a.machines[i],deck=q.place===-2
      machine.root.visible=deck?near:q.place===trip.planet&&Math.hypot(q.x-player.x,q.y-player.y,q.z-player.z)<1800
      if(machine.root.visible&&!deck){
        machine.root.position.set(q.x,q.y,q.z)
        machine.root.rotation.y=q.yaw
        machine.update(player.distanceTo(machine.root.position),0,0,false,0,false)
      }
    }
    const loose=a.atvs.some((v,i)=>!v.attached&&(a.stowed===i+3?ark.local()&&trip.state.flight==='park':
      v.place===trip.planet&&Math.hypot(player.x-v.position[0],player.y-v.position[1],player.z-v.position[2])<1800))
    if(!parked){
      if(!near&&!loose)return
      parked=createFortress(scene,valley)
      parked.root.name='Reserve fortress'
    }
    if(shown!==a){
      parked.orbit(a.bay);parked.restore(a.hull)
      shown=a
    }
    parked.root.visible=near
    // Detached vehicles retain world coordinates even when their crew or
    // deck has left. Reuse the parked deck's models, including the shared hold.
    const upper=parked.complex.yaw.parent!
    for(const [i,v] of parked.complex.vehicles.entries()){
      const q=a.atvs[i],loaded=a.stowed===i+3
      const parent=q.attached?upper:scene
      if(v.root.parent!==parent)parent.add(v.root)
      v.root.name='Reserve ATV '+(i+4)
      v.root.visible=loaded?ark.local()&&trip.state.flight==='park'&&!trip.state.sea.afloat:
        q.attached?near:q.place===trip.planet&&Math.hypot(player.x-q.position[0],player.y-q.position[1],player.z-q.position[2])<1800
      if(!v.root.visible)continue
      if(loaded){
        v.root.position.copy(trip.port(0,1));v.root.position.y+=.8
        v.root.rotation.y=trip.state.yaw+Math.PI
      }else{
        v.root.position.fromArray(q.position);v.root.rotation.y=q.yaw
      }
    }
    if(!near)return
    for(const [i,machine] of secondary!.entries()){
      if(a.machines[i].place!==-2)continue
      machine.root.position.copy(parked.toWorld(i?-39:-41,parked.deck+.88,i?-18:31))
      machine.root.rotation.y=parked.root.rotation.y
      machine.update(player.distanceTo(machine.root.position),0,0,false,0,false)
    }
  }
  trip.construction=builder.intersects
  trip.groundVehicles=(check,place=trip.planet)=>{
    const s=trip.state
    vehicles.forEach((v,i)=>{
      if(v.root.parent===scene&&s.sea.atvs[i]===place&&!(s.carrier.stowed&&s.carrier.slot===i))
        check(v.root.position.x,v.root.position.z)
    })
    for(const v of roads.fleet())if(v.place===place&&v.body&&!v.deck)check(v.body.x,v.body.z)
  }
  trip.transferCrew=()=>{
    const s=trip.state,a=s.sky,next=reserve()
    if(mode!=='explore'||ocean.holding||s.ride||s.sea.pilot!==-1||a.route||a.piloting||a.flying||a.follow||a.reserveETA||a.portal||a.ignition||a.dispatch||s.summon||s.rescue||trip.warping||Math.abs(fortress.speed())>.2){
      notify('Stop, step out and finish transfers before changing crew');return
    }
    const c=s.carrier
  const destination=new THREE.Vector3().fromArray(next.hull.position)
  const consoleOffset=fortress.root.worldToLocal(fortress.console())
  const spawn=destination.clone().add(consoleOffset.applyAxisAngle(new THREE.Vector3(0,1,0),next.hull.yaw))
  const ground=trip.groundAt(next.place)
    const blocked=!ground||roads.close(spawn.x,spawn.y,spawn.z,.8,undefined,next.place)||moduleBlocked(ground.modules??[],spawn.x,spawn.y,spawn.z,.8,2)
    ||next.atvs.some((v,i)=>next.stowed!==i+3&&(v.attached||v.place===next.place)&&
      (v.attached?new THREE.Vector3().fromArray(v.position).add(deckParent.position).applyAxisAngle(new THREE.Vector3(0,1,0),next.hull.yaw).add(destination):
        new THREE.Vector3().fromArray(v.position)).distanceTo(spawn)<3)
    ||[...next.machines,...s.sea.craft].some(v=>v.place===next.place&&Math.hypot(v.x-spawn.x,v.y-spawn.y,v.z-spawn.z)<6)
    ||vehicles.some((v,i)=>v.root.parent===scene&&s.sea.atvs[i]===next.place&&!(c.stowed&&c.slot===i)&&v.root.position.distanceTo(spawn)<3)
    ||a.shipPlace===next.place&&trip.ship.distanceTo(spawn)<8
  if(blocked){notify('Destination console obstructed • crew stayed aboard');return}
  const old:Reserve={stowed:c.stowed&&c.slot>=3?c.slot:undefined,dock:s.dock,hull:fortress.snapshot(),place:a.fortPlace,bay:a.fortBay,wet:a.floating,
      atvs:vehicles.slice(3).map((v,i)=>({position:v.root.position.toArray(),attached:v.root.parent===deckParent,yaw:v.root.rotation.y,place:s.sea.atvs[i+3]})),
      machines:[s.sea.craft[0],s.sea.craft[3]]}
    if(next.place!==trip.planet)trip.travel(next.place,false,true)
    if(next.place!==trip.planet)return
    if(c.slot>=3){c.slot=-1;c.stowed=false}
  if(next.stowed!=null){c.slot=next.stowed;c.stowed=true}
  s.bravo=!s.bravo;s.reserve=old;s.dock=next.dock??-1
    a.fortPlace=next.place;a.fortBay=next.bay;a.floating=next.wet;a.level=0
    fortress.orbit(next.bay);fortress.restore(next.hull)
    next.atvs.forEach((v,j)=>{
      const o=vehicles[j+3].root
      ;(v.attached?deckParent:scene).add(o);o.position.fromArray(v.position);o.rotation.y=v.yaw;s.sea.atvs[j+3]=v.place
    })
    ;[s.sea.craft[0],s.sea.craft[3]]=next.machines
    navigation.moveTo(fortress.console());navigation.setAway(trip.away);ark.reset();ocean.reset();syncBay();standBy()
    notify('Crew transferred • Fortress '+(s.bravo?'Bravo':'Alpha'));sound.play('steel','vehicles',.52);void saveGame()
  }
  ark.face=(yaw,pitch)=>{walkYaw=yaw;walkPitch=pitch}
  function fleetFloor(x:number,y:number,z:number):number{
   return Math.max(ark.floor(x,y,z),parked?.root.visible?parked.floorAt(x,z,y):-Infinity,ark.here()?fortress.floorAt(x,z,y):-Infinity)
  }
  function fleetSolid(x:number,y:number,z:number,width:number,height:number):boolean{
    if(width<=.4&&mode==='explore'&&roads.close(x,y,z,width))return true
   if(parked&&trip.state.reserve?.atvs.some((v,i)=>!v.attached&&v.place===trip.planet&&trip.state.reserve?.stowed!==i+3&&
      y<v.position[1]+1.7&&y+height>v.position[1]&&Math.hypot(x-v.position[0],z-v.position[2])<width+1.1))return true
    if(parked?.root.visible){
     if(parked.blocked(x,y,z,width,height))return true
     const hull=parked.root.position
     if(y<hull.y+3&&y+height>hull.y&&parked.overHull(x,z)&&trip.state.reserve?.bay&&
       !(x>hull.x-26&&x<hull.x-16&&z>hull.z+46))return true
   }
   return ark.blocked(x,y,z)||ark.here()&&fortress.blocked(x,y,z,width,height)
  }
  navigation.roaming(fleetFloor,fleetSolid)
  ark.occupants=rampOccupants
  ark.blocker=()=>{
   const loose=vehicles.findIndex((v,i)=>{
    if(v.root.parent!==scene||!v.root.visible||trip.state.carrier.stowed&&trip.state.carrier.slot===i)return false
    const at=v.root.position
    return fortress.aboard(at)||fortress.ramp()&&at.distanceTo(fortress.rampTip())<15
   })
   return loose>=0?'Clear ATV '+(loose+1)+' from the ramp or park it on deck':roads.rampBlocker()
  }
  ark.busy=(pt,r=18)=>{
    const s=trip.state,other=s.reserve
    if(roads.close(pt.x,pt.y,pt.z,r))return true
    if(vehicles.some((v,i)=>v.root.parent===scene&&s.sea.atvs[i]===trip.planet&&!(s.carrier.stowed&&s.carrier.slot===i)&&v.root.position.distanceTo(pt)<r))return true
    if(other?.atvs.some((v,i)=>!v.attached&&other.stowed!==i+3&&v.place===trip.planet&&Math.hypot(v.position[0]-pt.x,v.position[1]-pt.y,v.position[2]-pt.z)<r))return true
    // The cutter cradle (8 m) checks the other active machines itself.
    const obstructs=(v:typeof s.sea.craft[number])=>v.place===trip.planet&&Math.hypot(v.x-pt.x,v.y-pt.y,v.z-pt.z)<r
    return !!other?.machines.some(obstructs)||r>=18&&s.sea.craft.some(obstructs)
  }
  habitat.setClearance(m=>{
    const x=m.x,z=m.z,y=m.y+3
    if(roads.close(x,y,z,m.k>=11?2:7)||vehicles.some(v=>v.root.visible&&v.root.parent===scene&&Math.abs(v.root.position.y-y)<6&&Math.hypot(x-v.root.position.x,z-v.root.position.z)<(m.k>=11?3:8)))return false
    if(valley.protectedSite(x,z)||valley.ridge(x,m.y,z,m.k>=11?1.8:8,m.k>=11?2.5:6)||ark.busy(new THREE.Vector3(x,y,z),m.k>=11?2:9))return false
    if(m.k>=11&&hitsTrunk(m,industry.roadTrees(x,z,2)))return false
    if(ark.local()&&Math.abs(trip.ship.y-y)<9&&Math.hypot(x-trip.ship.x,z-trip.ship.z)<23)return false
    if(ark.here()&&fortress.overHull(x,z)&&Math.abs(fortress.root.position.y-y)<32)return false
    if(parked?.root.visible&&parked.overHull(x,z)&&Math.abs(parked.root.position.y-y)<32)return false
    const floor=valley.caves.floor(x,z,m.y+.5)
    if(floor>m.y+.8||Math.abs(floor-m.y)>2&&!habitat.save().some(q=>q.hp&&Math.abs(q.x-x)<=6&&Math.abs(q.z-z)<=6&&Math.abs(q.y-m.y)<=6))return false
    // Sample the wall footprint. Floors may clip slightly into the ground.
    const wall=[1,4,5,6,10].includes(m.k)
    const a=[0,-1,0,1][m.r],b=[-1,0,1,0][m.r]
    for(const u of m.k>=11?[-1.6,0,1.6]:[-5,0,5])for(const v of wall?[6]:m.k>=11?[-.88,0,.88]:[-5,0,5])
      if(valley.caves.solid(x+a*v+b*u,m.y+(m.k===0?.6:m.k===2?6:m.k>=11?1.7:3),z+b*v-a*u))return false
    return true
  })
  trip.clock=(v?:number)=>{if(v!==undefined)setTime(v);return hour}
  const scout=explorer(scene),wash=thrust(scene,trip.model,valley,trip.hull)
  let gait=createGait(),lastStride:Stride|undefined,bootPlanet=-1
  const lastBootPosition=new THREE.Vector3()
  const rescue=recovery(scene,valley,trip.ship,v=>roads.close(v.x,v.y,v.z,1.9)||navigation.blocked(v.x,v.y,v.z,1.5,3)||vehicles.some((o,i)=>trip.state.rescue?.slot!==i&&o.root.visible&&o.root.getWorldPosition(focus).distanceTo(v)<4),notify)
  const submerged=(i:number)=>{const v=vehicles[i].root.getWorldPosition(focus);return valley.water(v.x,v.z)-v.y>1.5}
  const listen=listenToWorld(camera,valley,trip,fortress,ocean,navigation)
  function syncBay(){
   const c=trip.state.carrier
   vehicles.forEach((v,i)=>{
    const loaded=c.slot===i&&c.stowed
    const onDeck=v.root.parent===deckParent
    if(onDeck)trip.state.sea.atvs[i]=trip.state.sky.fortPlace
    v.root.visible=loaded?ark.local()&&trip.state.flight==='park'&&!trip.state.sea.afloat:
     onDeck?fortress.root.visible:trip.state.sea.atvs[i]===trip.planet||c.slot===i
    if(loaded){
      if(v.root.parent!==scene)scene.add(v.root)
      if(v.root.visible)poseGround(v,'ATV',null,player.distanceTo(trip.ship),0,1,0)
     v.root.position.copy(trip.port(0,1));v.root.position.y+=.8;v.root.rotation.y=trip.state.yaw+Math.PI
    }
   })
  }
  function rampBlocker(){
   const c=trip.state.carrier
   return vehicles.findIndex((v,i)=>{
    if(c.stowed&&i===c.slot||!v.root.visible)return false
    const q=trip.local(v.root.getWorldPosition(new THREE.Vector3()))
    return Math.abs(q.x)<4&&q.z> -5&&q.z<11&&Math.abs(q.y)<4
   })
  }
  trip.obstructed=()=>rampBlocker()>=0
  trip.blocker=()=>rampBlocker()+1
  function parkOutside(){
   const c=trip.state.carrier
   if(c.slot>=0&&!c.stowed){c.slot=-1}
  }
  function driveOut(){
   const c=trip.state.carrier
   if(!c.stowed)return
   const i=c.slot
   vehicles[i].root.rotation.y=trip.state.yaw
   trip.state.sea.atvs[i]=trip.planet
    c.stowed=false;parkOutside();mount(i);player.copy(vehicles[i].root.position)
  }
  function secure(i:number){
   if(atvFull(trip.state)||trip.state.sea.atvs[i]!==trip.planet&&trip.state.carrier.slot!==i){notify('ATV unavailable');return}
   const assigned=trip.state.carrier.slot
   if(assigned>=0&&assigned!==i)trip.state.sea.atvs[assigned]=trip.planet
   trip.state.sea.atvs[i]=0
   Object.assign(trip.state.carrier,{slot:i,stowed:true,rider:-1})
   sound.play('click','vehicles',.8,.74);syncBay();notify('ATV '+(i+1)+' secured • ATV 1/1 • E to fly');void saveGame()
  }
  function bayAction(){
   if(!ark.local()||trip.state.sky.piloting||trip.state.ride||trip.menu||trip.state.sea.afloat||trip.state.sea.pilot>=0)return null
   const c=trip.state.carrier,q=trip.local(player)
   if(trip.state.flight==='park'&&Math.abs(q.y)<5){
    const i=rampBlocker()
    if(i>=0&&vehicles[i].root.getWorldPosition(focus).distanceTo(player)<6)
     return {label:'Drive ATV '+(i+1)+' clear',act:()=>mount(i)}
    if(c.stowed&&q.z>1&&q.z<14&&Math.abs(q.x)<4)return {label:'Drive ATV out',act:driveOut}
   }
   return null
  }
  function notify(message: string) {
    notice.textContent = message;
    toastTime = 3.3;
  }

  function syncWorldStatus() {
    element('region').textContent = seed === openingSeed ? 'Juniper Basin' : 'Cloudbreak Valley';
    element('seed-readout').textContent = `Seed ${seed}`;
    const edits = valley.stats().edits;
    element('impact-readout').textContent = edits > 0 ? ` · ${edits} terrain ${edits === 1 ? 'change' : 'changes'}` : '';
  }

  const quality=()=>prefs.quality==='ultra'?'high' as const:prefs.quality
  function showGraphics() {
    const rate = budget.fps ? budget.fps + ' FPS last played' : 'Waiting for play'
    element('graphics-status').textContent = rate + ' · ' + canvas.width + ' × ' + canvas.height
    element('graphics-detail').textContent = budget.level >= 2 ? 'Shorter detail range, fewer effects and reduced resolution' :
      budget.level ? 'Shorter detail range and fewer effects' : 'Full preset detail'
  }

  function syncQuality() {
    if (preset !== prefs.quality) {
      preset = prefs.quality
      const area = innerWidth * innerHeight
      budget.reset(preset === 'ultra' && area > 4700000 ? 2 : preset === 'balanced' && area >= 1800000 ? 1 : 0)
      renderer.shadowMap.enabled = preset !== 'low'
    }
    effects.setOptions({volume:prefs.volume, reducedFlash:prefs.reducedFlash, quality:lightEffects()?'low':quality()})

    applyResolution()
    showGraphics()
  }

  function applyResolution() {
    const ceiling = prefs.quality === 'low' ? (innerWidth*innerHeight >= 1800000 ? .62 : .78)
      : prefs.quality === 'high' ? 1.55 : prefs.quality === 'ultra' && gel ? Math.min(1.65,Math.max(1,Math.sqrt(3100000/(innerWidth*innerHeight)))) : 1
    // Preserve thin foliage and foam at intermediate Ultra quality levels.
    const scale = prefs.quality==='ultra' && gel ? [1,1,.92,.78,.52][budget.level] : renderScales[budget.level]
    const ratio = query.has('qa')&&query.has('nativePixels') ? 1 : Math.min(devicePixelRatio || 1, ceiling) * scale
    if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio)
  }

  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / Math.max(1, innerHeight);
    camera.fov = camera.aspect < 1.55 ? 70 : 64;
    camera.updateProjectionMatrix();
  }

  function formatHour(value: number) {
    const minutes = Math.floor(value * 60);
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }

  function setTime(time: number) {
    dirtyFrame=true;
    hour = ((time % 24) + 24) % 24;
    const formatted = formatHour(hour);
    element('clock').textContent = formatted;
    element('time-output').textContent = formatted;
    clock.value = String(hour);
  }

  function showMode(next: Mode) {
    cancelCall()
    cancelFire();
    fordRun.reset();
    mode = next;
    cab=false;pan=elevation=0
    cameraInitialized = false;
    pressed.clear();
    element('mode-title').textContent = modeTitles[mode];
    element('mode-block').classList.toggle('driving',wheeled())
    element('key-guide').innerHTML = modesHelp[mode];
    element('build-panel').hidden = next !== 'build';
    element('interaction').hidden = true;
    interact = null;
    aim.classList.toggle('large', mode === 'cannon'||mode==='fortress');
    aim.hidden = !started || paused || wheeled();
    manualLights=undefined
    if (mode !== 'build') builder.update(camera, false, player);
    if (mode === 'build') refreshPieces();
    if (mode !== 'cannon') {
      launchTime = -1;
      complex.setCharge(0);
      effects.charge(0);
    }
  }

  function openMenu() {
    cancelCall()
    if (settings.open) return;
    ocean.closeBook();
    paused = true;
    orbit.cancel()
    showGraphics()
    cancelFire(); fortress.park(); valley.pause(true); effects.audioSuspend(); void saveGame();
    pressed.clear();
    dragActive = false;
    aim.hidden = true;
    element('build-panel').hidden = true;
    element('waypoint').hidden = true;
    element('interaction').hidden = true;
    effects.charge(0);
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    element('menu-inventory').hidden=!started||!!trip.menu||!!trip.warping||roads.writing||!!roads.state().pending
    settings.showModal();
    element('resume').textContent = started ? 'Resume' : 'Explore';
  }

  function pointerFallback() {
    waitingForLock = false;
    prefs.drag = true;
    element<HTMLInputElement>('drag-look').checked = true;
    if (!pointerNote) {
      notify('Drag with the right button to look. Hold left to fire. Arrow keys also work.');
      pointerNote = true;
    }
  }

  function capture() {
    if (prefs.drag || document.pointerLockElement === canvas) return;
    if (!canvas.requestPointerLock) {
      pointerFallback();
      return;
    }
    waitingForLock = true;
    try {
      canvas.requestPointerLock()?.catch(pointerFallback);
    } catch {
      pointerFallback();
    }
  }

  function resume(){continuePlay(true)}
  function continuePlay(lock:boolean) {
    if (settings.open) settings.close();
    confirmBox.hidden = true;
    resetChoice = null;
    paused = false;
    budget.reset()
    lastFrame=performance.now(); valley.pause(false);
    started = true;
    start.hidden = true;
    element('mode-block').hidden = false;
    element('build-panel').hidden = mode !== 'build';
    canvas.focus({ preventScroll: true });
    ignoreClickUntil = performance.now() + 170;
    aim.hidden = wheeled();
    effects.audioStart();
    if(lock)capture();
  }

  function closeMenu() {
    if (started) {
      resume();
    } else {
      settings.close();
      confirmBox.hidden = true;
      resetChoice = null;
      paused = false;
      play.focus();
    }
  }

  function reset(nextSeed: number) {
    deliveryShot.clear()
    kit?.reset();industry.restore()
    roads.restore()
    railStops=trainStops()
    orbs.clear();cancelFire()
    effects.clear();
    scrapes.clear()
    valley.reset(nextSeed);trip.restore();ocean.reset();syncBay();
    valley.refreshShadows();
    builder.clear();
    fortress.recover();
    lastImpact = null;
    seed = nextSeed;
    showRoute = true;
    speed = 0;
    vehicleSlot = -1;
    vehicles.forEach((vehicle,index) => {
      vehicleParents[index].add(vehicle.root);
      vehicle.root.position.copy(vehicle.start);
      vehicle.root.rotation.set(0, vehicle.heading, 0);
      poseGround(vehicle,'ATV',null,0,0,1,0)
      vehicle.wheels.forEach(wheel => { wheel.rotation.x = 0; });
    });
    gunYaw = baseYaw;
    gunPitch = basePitch;
    walkYaw = -0.4;
    walkPitch = 0.039;
    complex.yaw.rotation.y = idleYaw;
    complex.pitch.rotation.x = 0.025;
    navigation.moveTo(arrival);
    launchTime = -1;
    softFlash = 0;
    shake = 0;
    showMode('explore');
    syncWorldStatus();
    notify('Back at the overlook.');
  }

  function enterCannon() {
    showMode('cannon');
    ignoreClickUntil = performance.now() + 220;
    showRoute = false;
    aimCannon();
  }

  function centerOnValley() {
    const lastYaw = gunYaw;
    gunPitch = basePitch;
    gunYaw = baseYaw + Math.round((lastYaw - baseYaw) / (Math.PI * 2)) * Math.PI * 2;
    aimCannon();
    if (valley.rayHit(pulseFrom, pulseDirection)) return;
    const center = gunYaw;
    for (const offset of [-0.17, 0.17, -0.32, 0.32]) {
      gunYaw = center + offset;
      aimCannon();
      if (valley.rayHit(pulseFrom, pulseDirection)) return;
    }
    gunYaw = center;
  }

  function exitCannon() {
    walkYaw = Math.atan2(player.x - 10, player.z - 12);
    walkPitch = -0.04;
    showMode('explore');
  }

  function attachUpright(parent:THREE.Object3D,root:THREE.Object3D){
    const direction=root.getWorldDirection(new THREE.Vector3());
    direction.applyQuaternion(parent.getWorldQuaternion(new THREE.Quaternion()).invert());
    parent.attach(root);
    root.rotation.set(0,Math.atan2(direction.x,direction.z),0);
  }

  function mount(index:number,saved?:Drive|null) {
    attachUpright(scene,vehicles[index].root)
    vehicleSlot=index
    roads.setQuad(index,saved)
    player.copy(vehicles[index].root.position)
    speed=saved?.speed??0
    showRoute=false
    showMode('atv')
  }

  function mountRover(kind:GarageKind) {
    if(!roads.mount(kind))return false
    // The rift or parking prompt can still be visible after a quick re-entry.
    notice.textContent=''
    toastTime=0
    vehicleSlot=-1
    speed=0
    showRoute=false
    showMode('rover')
    return true
  }

  function dismount() {
    const b=roads.active()
    if(!b)return false
    const exit=roads.exit(b,b.kind)
    if(!exit){notify('Move to open ground to step out');return false}
    roads.park()
    if(vehicleSlot>=0){
      const {root}=vehicles[vehicleSlot]
      if(ark.here()&&fortress.aboard(root.position))attachUpright(deckParent,root)
    }
    navigation.moveTo(exit)
    walkYaw=b.yaw+Math.PI
    walkPitch=0
    vehicleSlot=-1
    speed=0
    showMode('explore')
    return true
  }

  function recover() {
    fordRun.reset();
    if (vehicleSlot < 0) return;
    const vehicle = vehicles[vehicleSlot];
    const safePoint=vehicleParents[vehicleSlot].localToWorld(vehicle.start.clone())
    if(valley.water(safePoint.x,safePoint.z)>safePoint.y){
     const patch=rescue.nearest(safePoint)
     if(patch){scene.add(vehicle.root);vehicle.root.position.copy(patch);player.copy(patch);roads.setQuad(vehicleSlot);speed=0;notify('Garage flooded • ATV moved to dry ground');return}
     if(dismount())trip.key('KeyY')
     return
    }
    vehicleParents[vehicleSlot].add(vehicle.root);
    vehicle.root.position.copy(vehicle.start);
    vehicle.root.rotation.y = vehicle.heading;
    attachUpright(scene,vehicle.root);
    roads.setQuad(vehicleSlot)
    player.copy(vehicle.root.position)
    speed = 0;
    cameraInitialized = false;
    notify('ATV returned to its bay.');
  }

  function moduleAction(){
    const use=industry.nearby(walkYaw)
    if(use)return {label:use.label,act:()=>{
      if(use.part.k===11)kit?.open('craft')
      else if(use.part.k===12)kit?.open('pack',use.store)
      else if(habitat.use(player,notify,use.part))void saveGame()
    }}
  }
  function updateInteraction() {
    interact = null;
    if (!started || paused || hail.active() || roads.state().pending) {
      element('interaction').hidden = true;
      return;
    }
    if(trip.wild.held||trip.state.rescue){element('interaction').hidden=true;return}
    if (mode === 'atv') interact = { label: submerged(vehicleSlot)?'Stalled • C to lift ATV • E to swim':'Step off ATV', act: dismount };
    if (mode === 'rover') interact = { label: 'Park '+roads.state().rider+' and exit', act: dismount };
    if (mode === 'cannon') interact = { label: 'Leave console', act: exitCannon };
    if (mode === 'fortress') interact = {label:'Park and leave controls',act:()=>{fortress.park();navigation.moveTo(fortress.console());showMode('explore');}};
    if (mode === 'explore'&&!trip.state.ride) {
      if(ark.here()&&player.distanceTo(fortress.console())<5&&!trip.state.sky.fortBay){interact={label:'Drive mobile fortress',act:()=>{showMode('fortress');gunYaw=fortress.root.rotation.y;gunPitch=.12;showRoute=false;}};}
      else if(ark.here()&&(player.distanceTo(fortress.rampTip())<9||player.distanceTo(fortress.entry())<6)){interact={label:fortress.ramp()?'Raise rear ramp':'Lower rear ramp',act:operateRamp};}
      else if (!trip.away&&player.distanceTo(complex.consolePoint) < 4.2) {
        interact = { label: 'Use terrain cannon', act: enterCannon };
      } else {
        let closest = 4.2;
        vehicles.forEach((vehicle, index) => {
          const distance = player.distanceTo(vehicle.root.getWorldPosition(focus));
          if (vehicle.root.visible && !(trip.state.carrier.stowed&&trip.state.carrier.slot===index) && distance < closest) {
            closest = distance;
            interact = { label: `Drive ATV ${index + 1}`, act: () => mount(index) };
          }
        });
      }
    }
    if(mode==='explore')interact=(bayAction()??trip.interaction())??interact;
    if(mode==='explore'&&!trip.state.ride&&trip.state.sea.pilot<0&&!trip.state.sky.piloting&&!trip.menu){
      const kind=roads.nearest()
      if(kind)interact={label:'Drive '+kind,act:()=>mountRover(kind)}
    }
    if(mode==='explore'&&parked?.root.visible&&player.distanceTo(parked.console())<5&&!trip.state.ride&&trip.state.sea.pilot===-1)
      interact={label:'Transfer to Fortress '+(trip.state.bravo?'Alpha':'Bravo'),act:trip.transferCrew}
    if(mode==='explore'&&!trip.menu&&!ocean.open&&!trip.state.ride&&!trip.state.sky.piloting&&trip.state.sea.pilot===-1)
      interact=moduleAction()??interact??(atForge()?{label:'Use forge',act:()=>kit?.open('craft')}:null)
    if(trip.state.sky.piloting&&(trip.state.sky.flying||trip.state.sky.ignition))interact=null
    element('interaction').hidden = !interact;
    if (interact) element('interact-button').textContent = interact.label;
  }

  const rampUsers=[player,...vehicles.map(()=>new THREE.Vector3())];
  function rampOccupants(){
    vehicles.forEach((v,i)=>v.root.getWorldPosition(rampUsers[i+1]));
    rampUsers.length=vehicles.length+1
    return roads.rampUsers(rampUsers)
  }
  let rampBlocked=false,shortRamp=false;
  function operateRamp(){if(!ark.here()||trip.state.sky.flying)return;const moved=fortress.toggleRamp(rampOccupants());if(!moved)sound.play('menu','interface',.4,.64);notify(moved?'Rear ramp moving':Math.abs(fortress.speed())>.2?'Park before lowering the ramp':'Step clear of the ramp to raise it');}

  function aimCannon() {
    const gun=mode==='fortress'?fortress.complex:complex;
    gun.yaw.rotation.y = gunYaw-(mode==='fortress'?fortress.root.rotation.y:0);
    gun.pitch.rotation.x = gunPitch;
    gun.muzzle.getWorldPosition(pulseFrom);
    gun.muzzle.getWorldQuaternion(pulseRotation);
    pulseDirection.set(0, 0, -1).applyQuaternion(pulseRotation).normalize();
  }

  function startCharge() {
    if (launchTime >= 0 || effects.active()) return;
    launchTime = 0;
    heldFire=true;
    notify('Charging terrain pulse…');
  }

  function launchPulse() {
    const power=THREE.MathUtils.clamp(launchTime/2,0,1);
    impactRadius=(mode==='fortress'&&weapon===1?145:52)*(.65+.35*power);
    impactDepth=mode==='fortress'&&weapon===1?30+power*130:30+power*50;
    heldFire=false;launchTime=-1;effects.charge(0);complex.setCharge(0);fortress.complex.setCharge(0);
    aimCannon();
    const point = valley.rayHit(pulseFrom, pulseDirection);
    const destination = point ?? farPoint.copy(pulseFrom).addScaledVector(pulseDirection, 340);
    orbs.charge(pulseFrom,0)
    if(mode==='fortress'){
      orbs.resetHold()
      orbs.send({family:'fortorb',origins:[pulseFrom.clone()],target:destination,speed:205+power*230,size:1.7+power*1.8,
        radius:impactRadius,depth:impactDepth,power},.36)
    }else{
      sound.shot('base',power)
      effects.launch(pulseFrom,destination,point!==null,140+power*180,Math.min(1.65,.85+impactRadius/180))
    }
    softFlash = prefs.reducedFlash ? 0 : 0.105;
    shake = prefs.reducedMotion ? 0 : 0.3;
    if(mode!=='fortress')notify(point ? 'Pulse crossing the valley' : 'Pulse missed. Aim at a distant ridge.');
  }

  function cancelFire(){
    orbit.release()
    stopCutter()
    dropTap=false
    repeating='';heldFire=false;launchTime=-1;effects.charge(0);complex.setCharge(0)
    fortress.complex.setCharge(0);orbs.charge(pulseFrom,0)
  }
  function seat(){return [mode,trip.state.ride,trip.state.sky.piloting,trip.state.sea.pilot,trip.state.sea.mode,trip.state.weapon,weapon,podIndex].join('/')}
  function regular(){
    if(repeating!==seat()||trip.menu||trip.warping||ocean.holding||trip.wild.held){cancelFire();return}
    if(!orbs.ready())return
    if(mode==='fortress'){
      aimCannon()
      const side=new THREE.Vector3(1,0,0).applyQuaternion(pulseRotation)
      const origins=[-1,1].map(k=>pulseFrom.clone().addScaledVector(side,k*1.54))
      orbs.send({family:'fortorb',origins,target:pulseFrom.clone().addScaledVector(pulseDirection,26000),
       speed:460,size:1.42,radius:9,depth:4},.82)
    }else if(trip.state.sea.pilot>=0)ocean.fire()
    else trip.fire()
  }

  function snapshot():Playground {reserve();syncBay();trip.state.carrier.rider=mode==="atv"&&vehicleSlot>=0?vehicleSlot:-1;const state=trip.snapshot()
    const graded=state.world.ramps?.length||state.expedition.visit?.ramps?.length||
      Object.values(state.expedition.sea.worlds).some(w=>w.ground?.ramps?.length)
    const fluids=state.world.fluids||state.expedition.visit?.fluids||Object.values(state.expedition.sea.worlds).some(w=>w.ground?.fluids)
    const garage=roads.snapshot()
    const supplies=industry.snapshot()
    return {version:supplies?10:garage?9:fluids?8:graded?7:6,industry:supplies,garage,savedAt:Date.now(),weatherTime:valley.weatherTime(),seed,hour,...state,fortress:fortress.snapshot(),vehicles:vehicles.map(v=>({position:v.root.position.toArray(),yaw:v.root.rotation.y,attached:v.root.parent!==scene,deck:v.root.parent===deckParent})),building:builder.snapshot(),player:player.toArray(),look:[walkYaw,walkPitch]};}
  let savingReset=false
  trip.regenerate=async(id:number)=>{
    if(savingReset||practice||id===0||trip.planet===id)return false
    savingReset=true
    try{
      const original=structuredClone(snapshot())
      const candidate=evacuate(original,id,valley.homeData())
      if(!await saves.save(original))throw Error('Cannot back up the current fleet')
      await saves.preserve()
      if(!await saves.save(candidate))throw Error('Fleet retained • evacuation not committed')
      try{restoreGame(candidate)}catch(error){restoreGame(original);await saves.save(original);throw error}
      notify('Fleet evacuated • new terrain on next visit')
      return true
    }catch(error){notify(String(error));return false}
    finally{savingReset=false}
  }
  let saveFailed=false
  async function saveGame(){
    if(savingReset||roads.writing||industry.writing)return false
    if(practice){element('save-status').textContent='Free flight · Saving off';return true}
    let ok=false
    try{ok=await saves.save(snapshot())}catch(error){console.error(error)}
    if(!ok&&!saveFailed)sound.play('menu','interface',.48,.54)
    saveFailed=!ok
    return ok
  }
  function restoreGame(source:Playground){
    bootPlanet=-1
    const {game:s,report}=migrate(source,valley.homeData())
    reset(s.seed);industry.restore(s.version===10?s.industry:undefined);valley.restore(s.world as ReturnType<typeof valley.snapshot>);fortress.restore(s.fortress as ReturnType<typeof fortress.snapshot>);builder.restore(s.building as ReturnType<typeof builder.snapshot>);
    const legacy=!(s.fortress as {deck?:number}).deck;
    (s.vehicles as {position:number[];yaw:number;attached:boolean;deck?:boolean}[]).slice(0,vehicles.length).forEach((v,i)=>{(v.attached?(v.deck?deckParent:vehicleParents[i]):scene).add(vehicles[i].root);vehicles[i].root.position.fromArray(v.position);
      if(legacy&&i>=3){
        const pos=vehicles[i].root.position;
        if(v.attached){
          pos.x*=fortress.scaleX;
          if(pos.z>20&&pos.x>-31*fortress.scaleX&&pos.x< -19*fortress.scaleX)
            pos.y+=Math.max(3,16-(pos.z-20)*.5)-Math.max(3,10-(pos.z-20)*.35)-6;
        }else fortress.migratePoint(pos);
      }
      vehicles[i].root.rotation.set(0,v.yaw,0);});
    const restored=new THREE.Vector3().fromArray(s.player);
    if(legacy)fortress.migratePoint(restored);
    if(s.look){walkYaw=s.look[0];walkPitch=s.look[1]}
    valley.weatherTime(s.weatherTime??0);navigation.moveTo(restored);trip.restore(s.version>=3?s.expedition:undefined);parkOutside();ocean.reset();syncBay();navigation.setAway(trip.away)
    const garage=s.version>=9?s.garage:undefined
    roads.restore(garage)
    const driver=roads.active()
    if(driver)player.set(driver.x,driver.y,driver.z)
    roads.draw(0,1)
    if(trip.state.carrier.rider>=0)mount(trip.state.carrier.rider,garage?.atv)
    else if(garage?.rider){speed=roads.active()!.speed;showMode('rover')}
    setTime(s.hour);if(player.y<7500||trip.state.lunar?.leg==='approach')valley.tick(player.x,player.z);syncWorldStatus();notify(report||'Saved playground restored.');if(report)toastTime=11;
  }

  function look(dx: number, dy: number) {
    if (paused || !started) return;
    const gain = 0.0024 * prefs.sensitivity;
    if(ocean.busy||ocean.holding&&trip.state.ride==='ship')return
    if(podIndex>=0){
      toolYaw=limitPan(toolYaw-dx*gain)
      toolPitch=THREE.MathUtils.clamp(toolPitch-dy*gain,-1.5,1.5)
      return
    }
    if(trip.state.sea.pilot>=0){ocean.look(dx*gain,dy*gain);return}
    if(trip.state.sky.piloting){ark.look(dx*gain,dy*gain);return}
    if(trip.state.ride){trip.look(dx*gain,dy*gain);return}
    if(drilling&&wheeled()){
      toolYaw-=dx*gain
      toolPitch=THREE.MathUtils.clamp(toolPitch-dy*gain,-1.55,1.55)
      return
    }
    if (mode === 'cannon'||mode==='fortress') {
      gunYaw -= dx * gain;
      gunPitch = THREE.MathUtils.clamp(gunPitch - dy * gain, -0.45, 0.75);
    } else if(wheeled()){
      pan-=dx*gain
      elevation=THREE.MathUtils.clamp(elevation-dy*gain,-.95,.9)
    } else {
      walkYaw -= dx * gain;
      walkPitch = THREE.MathUtils.clamp(walkPitch - dy * gain, -1.36, 1.36);
    }
  }

  function refreshPieces() {
    document.querySelectorAll<HTMLButtonElement>('[data-piece]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.piece === builder.selected()));
    });
  }

  function place() {
    if (industry.yard(()=>builder.place())) {sound.play('click','environment',.73,.75)
      valley.refreshShadows();
      notify('Piece placed.');
    }else sound.play('menu','interface',.39,.6)
  }

  function undoBuild() {
    if (!builder.undo()) return;
    sound.play('servo','environment',.48,1.24)
    valley.refreshShadows();
    notify('Last build change undone.');
  }

  function removeBuild() {
    if (!builder.remove()) return;
    sound.play('servo','environment',.48,1.24)
    valley.refreshShadows();
    notify('Piece removed.');
  }

  function toggleBuild() {
    if(trip.planet===7)return
    if (mode === 'explore' || mode === 'build') {
      sound.play('click');showMode(mode === 'build' ? 'explore' : 'build');
      showRoute = false;
    }
  }

  const refreshMixer=mountMixer(element<HTMLInputElement>('volume'))
  let audible=prefs.volume||sound.previous;
  function toggleAudio(){
    if(prefs.volume>0)audible=prefs.volume;
    prefs.volume=prefs.volume>0?0:audible;
    element<HTMLInputElement>('volume').value=String(prefs.volume);refreshMixer()
    effects.audioStart();
    effects.setOptions({volume:prefs.volume,quality:lightEffects()?'low':quality(),reducedFlash:prefs.reducedFlash});
    try{localStorage.setItem('gelatin-preferences-v1',JSON.stringify(prefs));}catch{}
    notify(prefs.volume?'Sound on':'Sound muted');
  }
  function updateSettings() {
    const weatherQuality=element<HTMLSelectElement>('weatherQuality').value
    if(weatherQuality!==prefs.weatherQuality)sound.play('skyselect','interface',.56)
    prefs.weatherQuality=weatherQuality
    prefs.quality = element<HTMLSelectElement>('quality').value as Quality;
    prefs.fog=element<HTMLInputElement>('fog').valueAsNumber;
    element('fog-level').textContent=prefs.fog+'%';dirtyFrame=true;
    prefs.sensitivity = element<HTMLInputElement>('sensitivity').valueAsNumber;
    prefs.volume = element<HTMLInputElement>('volume').valueAsNumber;
    prefs.drag = element<HTMLInputElement>('drag-look').checked;
    prefs.reducedFlash = element<HTMLInputElement>('reduce-flash').checked;
    prefs.reducedMotion = element<HTMLInputElement>('reduce-motion').checked;
    try { localStorage.setItem('gelatin-preferences-v1', JSON.stringify(prefs)); } catch { /* Optional storage. */ }
    sound.unlock();refreshMixer();
    syncQuality();
  }

  function askReset(choice: 'same' | 'new') {
    resetChoice = choice;
    confirmBox.hidden = false;
    element('confirm-text').textContent = choice === 'same'
      ? 'Restore this valley and clear its terrain changes and placed pieces?'
      : 'Generate a new landscape and clear this valley’s edits?';
    element('cancel-reset').focus();
  }

  const fogControl=element<HTMLInputElement>('fog')
  fogControl.value=String(prefs.fog);element('fog-level').textContent=prefs.fog+'%'
  fogControl.addEventListener('input',updateSettings)
  element<HTMLSelectElement>('weatherQuality').value=prefs.weatherQuality
  const controlIds = ['weatherQuality','quality', 'sensitivity', 'volume', 'drag-look', 'reduce-flash', 'reduce-motion'];
  element<HTMLSelectElement>('quality').value = prefs.quality;
  element<HTMLInputElement>('sensitivity').value = String(prefs.sensitivity);
  element<HTMLInputElement>('volume').value = String(prefs.volume);
  element<HTMLInputElement>('drag-look').checked = prefs.drag;
  element<HTMLInputElement>('reduce-flash').checked = prefs.reducedFlash;
  element<HTMLInputElement>('reduce-motion').checked = prefs.reducedMotion;
  refreshMixer()
  element('volume').addEventListener('input',updateSettings)
  for (const id of controlIds) element(id).addEventListener('change', updateSettings);
  for (const id of ['settings-button', 'time-button', 'intro-settings']) element(id).addEventListener('click', openMenu);
  if(import.meta.env?.VITE_CLOUDBREAK_DEBUG==='1')developmentConsole({
    after:element('time-button'),
    enter(){
      if(!started||paused||ocean.open||kit?.isOpen||trip.menu||trip.warping||roads.writing||industry.writing||roads.state().pending)return false
      cancelCall()
      paused=true
      cancelFire();pressed.clear();dragActive=dropTap=false
      valley.pause(true);effects.audioSuspend()
      if(document.pointerLockElement===canvas)document.exitPointerLock()
      return true
    },
    leave:resume,
    async run(line){
      const current=await fetch('./index.html',{cache:'no-store'})
      if(!current.ok||!(await current.text()).includes('name="cloudbreak-development"'))
        throw Error('Development commands disabled · reload to update')
      const s=trip.state,ship=s.ride==='ship'
      const result=command(line,{
        stock:industry.stock,planet:trip.planet,position:ship?trip.ship:player,yaw:ship?s.yaw:walkYaw,
        prospect:valley.prospect,belt:s.sky.asteroids,miner:industry.spawnMiner,
        obstructed:(q,r)=>!ship&&trip.ship.distanceTo(new THREE.Vector3(q.x,q.y,q.z))<r+60,
        kestrel:()=>{
          if(s.ride||s.sky.piloting||industry.miner||!trip.call(walkYaw+Math.PI,0))throw Error('Use open ground with your Kestrel active')
        },
        garage:kind=>{if(!roads.call(kind))throw Error('Vehicle busy · stand on open ground')}
      })
      industry.markChanged()
      const saved=await saveGame()
      return result+(practice?' · free flight, saving off':saved?' · saved':' · checkpoint pending')
    }
  })
  element('resume').addEventListener('click',resume)
  element('menu-inventory').addEventListener('click',()=>{continuePlay(false);openPack()})
  play.addEventListener('click',()=>{if(practice)location.search='';else resume()})
  if(practice){
    for(const id of ['reset','regenerate','import-save','restore-save','export-classic','load-classic'])element(id).hidden=true
    const back=document.createElement('button')
    back.textContent='Return to playground'
    back.onclick=()=>{location.search=''}
    element('export-save').before(back)
    element('save-status').textContent='Free flight · Saving off'
  }
  element('menu-close').addEventListener('click', closeMenu);
  settings.addEventListener('cancel', event => {
    event.preventDefault();
    if (!started) closeMenu();
    else element('resume').focus();
  });
  clock.addEventListener('input', () => {setTime(clock.valueAsNumber);sound.play('click','interface',.16,1.43,undefined,100,.22)});
  document.querySelectorAll<HTMLButtonElement>('[data-hour]').forEach(button => {
    button.addEventListener('click', () => setTime(Number(button.dataset.hour)));
  });
  element('reset').addEventListener('click', () => askReset('same'));
  element('regenerate').addEventListener('click', () => askReset('new'));
  element('cancel-reset').addEventListener('click', () => { confirmBox.hidden = true; resetChoice = null; });
  element('apply-reset').addEventListener('click', async () => {
    if (!resetChoice) return;
    await saveGame();
    await saves.preserve();
    reset(resetChoice === 'same' ? seed : (seed + 1009 + Math.floor(Math.random() * 809000)) % 999983);
    resume();sound.play('shield','interface',.45);
  });
  element('export-classic').addEventListener('click',async()=>{const v=await saves.classic();if(v)saves.export(v);else notify('No original save yet')})
  element('load-classic').addEventListener('click',async()=>{
    if(!await saves.classic()){notify('No original save yet');return}
    if(!started||await saveGame())location.assign('/classic/index.html')
  })
  element('export-save').addEventListener('click',()=>{saves.export(snapshot());sound.play('shield','interface',.33,1.3)});
  element('import-save').addEventListener('click',()=>element<HTMLInputElement>('save-file').click());
  element('restore-save').addEventListener('click',async()=>{const previous=await saves.previous();if(previous){restoreGame(previous);if(await saveGame())sound.play('shield','interface',.45);}else notify('No previous playground has been saved yet.');});
  element<HTMLInputElement>('save-file').addEventListener('change',async event=>{const file=(event.target as HTMLInputElement).files?.[0];if(!file)return;try{const s=await saves.import(file);await saves.preserve();restoreGame(s);if(await saveGame())sound.play('shield','interface',.45);}catch(error){sound.play('menu','interface',.44,.57);notify(String(error));}});
  element('recover-fortress').addEventListener('click',()=>{if(!ark.here()||trip.away||trip.state.sky.flying||trip.state.sky.fortBay||trip.state.sky.piloting||trip.state.sky.portal){notify('Use the bridge to recall the fortress');return}fortress.recover();notify('Fortress recovered to its home parking area.');void saveGame();});
  element('interact-button').addEventListener('click', () => interact?.act());
  element('rotate-button').addEventListener('click', () => builder.rotate());
  element('undo-button').addEventListener('click', undoBuild);
  element('remove-button').addEventListener('click', removeBuild);
  document.querySelectorAll<HTMLButtonElement>('[data-piece]').forEach(button => {
    button.addEventListener('click', () => {
      builder.select(button.dataset.piece as ReturnType<typeof builder.selected>);
      refreshPieces();
    });
  });

  // A captured mouse lets the browser consume Escape before the game sees it.
  // Release it when opening either book so Escape and the Close button both work.
  function releaseBookPointer() {
    if (document.pointerLockElement !== canvas || releasingForBook) return;
    waitingForLock = false;
    releasingForBook = true;
    document.exitPointerLock();
  }
  function canHail(){
    const s=trip.state
    return started&&!paused&&!document.hidden&&!roads.state().pending&&!roads.writing&&!industry.writing&&!kit?.isOpen&&
      mode==='explore'&&!s.ride&&!s.sky.piloting&&!trip.menu&&!trip.warping&&!ocean.holding&&!s.rescue&&
      (s.sea.pilot===-1||s.sea.pilot===4&&trip.inPickupZone())
  }
  function cancelCall(){
    clearTimeout(callTimer);callTimer=undefined
    hail.cancel()
  }
  function openFleet(){
    clearTimeout(callTimer);callTimer=undefined
    if(!canHail())return
    pressed.clear();cancelFire();orbit.cancel();habitat.cancel();dragActive=false
    const garage=roads.fleet().map(v=>({kind:v.kind,status:v.place===-1?'Aboard':'Parked'}))
    hail.open(fleetChoices(industry.fleet(),garage),id=>{
      if(!canHail())return
      if(isGarage(id)){roads.call(id);return}
      const yaw=trip.state.sea.pilot===4?ocean.aim.yaw:walkYaw
      void industry.recall(id,reserve=>trip.dispatchHull(yaw,reserve))
    })
    releaseBookPointer()
  }
  function oceanInput(code:string){
    if(!ocean.action(code,mode,walkYaw,walkPitch))return false
    if(ocean.open){
      pressed.clear();dragActive=false;cancelFire();releaseBookPointer()
    }
    return true
  }
  // A tap preserves the contextual tow and rescue shortcuts. An explicit
  // wrist selection always requests that ship, even beside a submerged ATV.
  function callShip(){
    if(oceanInput('KeyC'))return
    if(trip.state.rescue){notify('Tractor beam active');return}
    if(ark.here()&&!trip.state.ride&&(mode==='fortress'||((mode==='explore'||mode==='atv')&&fortress.aboard(player)))){
      if(mode==='fortress'){fortress.park();navigation.moveTo(fortress.console());showMode('explore')}
      trip.requestDeck();return
    }
    if(ark.local()&&!trip.state.sky.shipBay&&!trip.away&&!trip.state.ride&&(mode==='atv'||mode==='explore')){
      const i=mode==='atv'?vehicleSlot:vehicles.map((v,j)=>({j,d:v.root.getWorldPosition(focus).distanceTo(player)})).filter(({j,d})=>vehicles[j].root.visible&&d<64&&submerged(j)).sort((a,b)=>a.d-b.d)[0]?.j
      if(i>=0&&submerged(i)&&(mode==='atv'||valley.water(player.x,player.z)<player.y+.8)){
       if(mode==='atv'&&!dismount())return
       attachUpright(scene,vehicles[i].root)
       trip.rescue(i);notify('Tractor beam incoming • Y to board');return
      }
    }
    if(mode==='atv'&&vehicleSlot>=0){
      if(atvFull(trip.state)){sound.play('menu','interface',.43,.59);notify('Bay occupied');return}
      trip.call(vehicles[vehicleSlot].root.rotation.y,speed);return
    }
    if(mode==='explore')trip.key('KeyC',true)
  }
  function bookInput(code: string) {
    ocean.action(code,mode,walkYaw,walkPitch);
    if (ocean.open) return;
    canvas.focus({preventScroll:true});
    if (!releasingForBook) capture();
  }
  element('book-content').addEventListener('click',event=>{
    const target=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-command]')
    if(ocean.open&&!paused&&target&&!target.disabled)bookInput(target.dataset.command!)
  })
  element('book-close').addEventListener('click', () => {
    if (ocean.open && !paused) bookInput('Escape');
  });
  document.addEventListener('pointerlockchange', () => {
    dropTap=false
    pressed.clear();
    if (document.pointerLockElement === canvas) {
      waitingForLock = false;
      if (paused) document.exitPointerLock();
      else if (ocean.open||hail.active()) releaseBookPointer();
      return;
    }
    // Edge can deliver both events from a fast lock/unlock while the next
    // request is still pending. A duplicate unlock is not a new Escape.
    habitat.cancel()
    if (waitingForLock||kit?.isOpen) return;
    cancelFire();dragActive=false
    const bookRelease = releasingForBook;
    releasingForBook = false;
    if (!started || paused || prefs.drag || ocean.open || hail.active()) return;
    // A fast Tab + number can finish before the browser delivers the unlock.
    if (bookRelease) capture();
    else openMenu();
  });
  document.addEventListener('pointerlockerror', () => { if (waitingForLock) pointerFallback(); });
  document.addEventListener('mousemove', event => {
    if(hail.active()||kit?.isOpen||habitat.drag(event.movementX,event.movementY))return
    if(dropTap&&(dragDistance+=Math.abs(event.movementX)+Math.abs(event.movementY))>5)dropTap=false
    if (document.pointerLockElement === canvas) {
      look(event.movementX, event.movementY);
    } else if (dragActive && (event.buttons & 2)) {
      if (Math.abs(event.movementX) + Math.abs(event.movementY) > 1) dragMoved = true;
      look(event.movementX, event.movementY);
    }
  });
  for(const event of ['pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>{dropTap=false})
  canvas.addEventListener('contextmenu',event=>{
    if(started&&!paused&&!ocean.open&&!trip.menu)event.preventDefault()
  })
  canvas.addEventListener('mousedown',event=>{
    if(!started||paused||hail.active()||ocean.open||trip.menu||trip.warping||roads.writing||industry.writing)return
    if(event.button===2){
      dragDistance=0;dropTap=mode==='explore'&&!ocean.holding&&!roads.state().pending&&trip.canDrop();event.preventDefault()
    }
    if(event.button===2&&document.pointerLockElement!==canvas){
      dragActive=true;dragMoved=false;event.preventDefault();return
    }
    if(event.button!==0||performance.now()<ignoreClickUntil||ocean.holding||trip.wild.held||roads.state().pending)return
    dragMoved=false
    if(valley.helios.active){
      const target=valley.helios.command
      if(target&&canLight())industry.light(target)
      return
    }
  if(habitat.enabled&&mode==='explore'){habitat.begin();return}
  if(drilling&&rig()){
    if(orbit.click())return
    if(cutSeat&&(pressedSight?.hit||harvest&&!harvest.finished)){stopCutter();return}
    const kind=rig()
    pressedSight=podIndex>=0?stationSight(stationRay()):cutAim(camera,valley,kind,cutOrigin(kind),groundKit(kind).reach)
    harvest=undefined
    cutSeat=seat();cutHeld=true;cutTime=coasting=nextCut=0;contact=''
    return
  }
  if(wheeled()){
    orbs.send({family:'wingorb',origins:[player.clone().add(new THREE.Vector3(0,2,0))],target:orbs.aim(),speed:420,size:.64,radius:18,depth:11},.6)
    return
  }
  if(mode==='cannon'||mode==='fortress'&&weapon!==2){startCharge();return}
    if(mode==='explore'&&!trip.state.ride&&trip.state.sea.pilot<0){trip.fire();return}
    if(mode==='fortress'||mode==='explore'){repeating=seat();regular()}
  })
  window.addEventListener('mouseup',event=>{
    if(event.button===2){
      if(dropTap&&!paused&&!ocean.holding&&!ocean.open&&mode==='explore')trip.drop()
      dropTap=false;dragActive=false;dragMoved=false;return
    }
    if(event.button!==0)return
    orbit.release()
    if(habitat.dragging){
      if(started&&!paused&&mode==='explore'&&!kit?.isOpen){habitat.place(player,notify);void saveGame()}
      else habitat.cancel()
      return
    }
    // Keep a quick click until its first simulation frame.
    cutHeld=false
    if(nextCut>0&&!harvest&&!pressedSight)cutSeat=''
    repeating=''
    if(heldFire&&(mode==='cannon'||mode==='fortress')&&launchTime>=0)launchPulse()
  })
  canvas.addEventListener('wheel',event=>{
    if(!started||paused||hail.active()||ocean.open||trip.menu||!rig()||!event.deltaY)return
    event.preventDefault()
    equip(cycle(loadout(rig()).length,currentTool(rig()),true,event.deltaY))
  },{passive:false})
  canvas.addEventListener('click', () => {
    if (!started || paused || hail.active() || roads.state().pending || industry.writing || ocean.open || dragMoved || performance.now() < ignoreClickUntil) return;
    if(habitat.enabled||drilling||kit?.isOpen||valley.helios.active)return
    if (mode === 'build') place();
    else if (mode === 'explore' && !trip.state.laser&&!trip.state.ride&&trip.state.sea.pilot<0&&!ocean.busy&& interact) interact.act();
  });
  window.addEventListener('blur', () => {
    pressed.clear();
    dragActive = false;habitat.cancel()
    if (started && !paused&&!kit?.isOpen) openMenu();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {pressed.clear();cancelFire();effects.audioSuspend();valley.pause(true);if(started&&!paused)openMenu();void saveGame();}
  });
  window.addEventListener('keydown', event => {
    const code = event.code;
    if (paused || !started || roads.writing || industry.writing || (event.ctrlKey&&code!=='ControlLeft') || event.metaKey || event.altKey) return;
    if(callTimer!==undefined&&event.timeStamp-callStart>=callDelay)openFleet()
    if(hail.active()){
      event.preventDefault()
      if(!event.repeat)hail.key(code)
      if(!hail.active()&&!releasingForBook)capture()
      return
    }
    // The Kestrel and cargo are reserved. Allow walking, looking, pausing
    // and explicit cancellation without accepting a second seat or flight.
    if(roads.state().pending&&!/^(Escape|Key[WASD]|Arrow(Left|Right|Up|Down)|Space|Shift(Left|Right))$/.test(code)){
      event.preventDefault()
      if(code==='KeyX'&&!event.repeat)roads.cancel()
      return
    }
    if(code==='KeyI'){if(!event.repeat)openPack();return}
    if(code==='Escape'&&habitat.dragging){habitat.cancel();event.preventDefault();return}
    if(code==='Tab')event.preventDefault()
    if (code === 'Escape' && event.repeat) return;
    if (ocean.open) {
      if (code === 'Escape') event.preventDefault();
      if (!event.repeat) bookInput(code);
      return;
    }
    if(trip.warping){trip.key(code,true);return}
    if(code==='KeyU'&&trip.planet!==7&&!trip.state.lunar&&!trip.menu&&(rig()==='Kestrel'||player.y>=22000)){
      if(!event.repeat)orbit.scan()
      return
    }
    if(trip.state.rescue&&code==='KeyY'){trip.key(code);return}
    if(code==='Escape'&&trip.menu){trip.key(code);return}
    if (code === 'Escape') {
      event.preventDefault();
      openMenu();
      return;
    }
    if (/^(ControlLeft|Key[QWASDEBRFZX]|Arrow(Left|Right|Up|Down)|Space|Digit[123]|Shift(Left|Right))$/.test(code)) {
      event.preventDefault();
      pressed.add(code);
    }
    if (event.repeat) return;
    if(code==='KeyL'&&event.shiftKey&&mode==='explore'&&!trip.menu&&trip.state.ride==='ship'&&trip.ship.y>=fieldAltitude){
      shipLights=!shipLights
      sound.play('lampswitch','interface',.68,shipLights?1.12:.85)
      notify(shipLights?'Searchlights on':'Searchlights off')
      return
    }
    if(code==='KeyL'&&!trip.menu&&toggleRoadLights())return
    if(code==='Digit6'&&canLight())return valley.helios.active?valley.helios.arm(false):equipLight()
    if(code==='KeyK'&&wheeled()&&!drilling){cab=!cab;pan=elevation=0;cameraInitialized=false;return}
    if(['KeyE','KeyY','KeyC','KeyP','KeyJ','KeyM','KeyT','KeyL','KeyV','KeyR','KeyH','Digit1','Digit2','Digit3'].includes(code)&&mode==='explore')cancelFire()
    if(mode==='explore'&&!trip.menu&&!ocean.open&&!trip.state.ride&&!trip.state.sky.piloting&&[-1,1].includes(trip.state.sea.pilot)){
    if(trip.planet!==7&&habitat.key(code)){event.preventDefault();return}
    if(habitat.enabled&&code==='KeyX'){habitat.place(player,notify,true);void saveGame();return}
    if(code==='KeyE'&&trip.state.sea.pilot===-1&&!trip.wild.held&&!trip.state.rescue){
      const use=moduleAction()
      if(use){use.act();return}
    }
  }
  if(/^Digit[1-4]$/.test(code)&&rig()&&!trip.menu&&!ocean.open){
    equip(Number(code.slice(-1))-1);return
  }
  if(trip.wild.held&&!['KeyC','KeyY'].includes(code))return;
    if(wheeled()&&code==='KeyP'&&!ocean.holding){
      const slot=vehicleSlot,kind=roads.active()!.kind
      if(!dismount())return
      const a=trip.state.carrier
      if(slot>=0){
        trip.state.sea.atvs[slot]=trip.planet
        if(a.slot===slot){a.slot=-1;a.stowed=false}
      }
      notify(kind+' parked here • E to ride again');void saveGame();return
    }
    if(mode==='explore'&&trip.state.sea.pilot<0&&!trip.state.ride&&!trip.menu&&code==='KeyE'){
      const kind=!trip.state.sky.piloting&&!trip.state.rescue&&roads.nearest()
      if(kind&&mountRover(kind))return
      const i=vehicles.findIndex((v,i)=>v.root.visible&&!(trip.state.carrier.stowed&&trip.state.carrier.slot===i)&&v.root.position.distanceTo(player)<4.2&&trip.away)
      if(i>=0){mount(i);return}
    }
    // Reserve M for an open chart, the rail selector and the orbital map.
    if(code==='KeyM'&&!trip.menu&&trip.state.ride!=='train'&&!(trip.state.ride==='ship'&&trip.ship.y>=ORBIT)){
      toggleAudio();return
    }
    if(mode==='explore'&&!trip.menu&&trip.state.sky.piloting){trip.key(code,true);return}
    if(code==='KeyC'){
      if(!canHail())return callShip()
      if(callTimer===undefined){
        callStart=event.timeStamp
        callTimer=window.setTimeout(openFleet,callDelay)
      }
      return
    }
    if(oceanInput(code))return
    if(mode==='explore'&&ark.local()&&!trip.state.sea.afloat&&code==='KeyV'&&trip.state.carrier.stowed&&!trip.state.ride&&trip.state.flight==='park'&&trip.ship.distanceTo(player)<15){driveOut();return}
    if(wheeled()&&(code==='KeyY'||trip.away&&code==='KeyR')){if(dismount())trip.key('KeyY');return}
    if(trip.state.rescue&&code==='KeyE'&&mode==='explore')return;
    if(mode==='explore'&&code==='KeyE'){const a=bayAction();if(a){a.act();return}}
    if(mode==='explore'&&trip.key(code,true))return;
    if (code === 'KeyE') { updateInteraction(); interact?.act(); }
    if (code === 'KeyB') toggleBuild();
    if (code === 'Space' && mode === 'explore') navigation.jump(ark.here()&&fortress.aboard(player));
    if (code === 'Space' && mode === 'cannon') startCharge();
    if (code === 'KeyF' && mode === 'cannon') centerOnValley();
    if (code === 'KeyR' && mode === 'atv'&&!trip.away) recover();
    if(code==='KeyR'&&mode==='fortress'&&!trip.away){fortress.recover();notify('Fortress returned to home parking.');}
    if(code==='KeyG'&&(mode==='explore'||mode==='fortress'))operateRamp();
    if (mode === 'build') {
      if (code === 'KeyR') {builder.rotate();sound.play('click','interface',.3,1.5)}
      if (code === 'KeyZ') undoBuild();
      if (code === 'KeyX') removeBuild();
      const piece = { Digit1: 'ramp', Digit2: 'lookout', Digit3: 'lamp' }[code] as ReturnType<typeof builder.selected> | undefined;
      if (piece) { builder.select(piece);sound.play('menu','interface',.3); refreshPieces(); }
    }
  });
  window.addEventListener('keyup',event=>{
    pressed.delete(event.code)
    if(event.code==='KeyC'&&callTimer!==undefined){
      clearTimeout(callTimer);callTimer=undefined
      if(event.timeStamp-callStart>=callDelay)openFleet()
      else if(canHail()){hail.begin(industry.miner);callShip()}
    }
    if(event.code==='Space'&&mode==='cannon'&&heldFire)launchPulse()
  })
  window.addEventListener('resize', () => { applyResolution(); resize(); showGraphics(); });

  function axis(positive: string, negative: string) {
    return Number(pressed.has(positive)) - Number(pressed.has(negative));
  }

  function drive(dt:number,forward:number,steer:number,run=false) {
    const loaded=roads.advance(dt,forward,steer,pressed.has('Space'),run&&!trip.away&&vehicleSlot>=0?
      (x0,z0,x,z)=>fordRun.driven(x0,z0,x,z,notify):undefined)
    speed=roads.active()?.speed??0
    if(loaded&&vehicleSlot>=0){
      const i=vehicleSlot
      roads.park()
      vehicleSlot=-1
      speed=0
      showMode('explore')
      const side=trip.port(5,7)
      side.y=navigation.surface(side.x,side.z,trip.ship.y)
      navigation.moveTo(side)
      secure(i)
    }
  }

  function updateCamera(dt: number) {
    // Give the cutter an independent orbit, with no body roll in the lens.
    if(drilling&&wheeled()){
      const root=roads.root()!
      if(toolCamera!==seat()){
        toolCamera=seat()
        toolYaw=root.rotation.y+Math.PI
        toolPitch=-.28
      }
      const ray=new THREE.Vector3(0,0,-1).applyEuler(new THREE.Euler(toolPitch,toolYaw,0,'YXZ'))
      focus.copy(root.position)
      focus.y+=eyes.ATV
      camera.position.copy(focus).addScaledVector(ray,-7)
      camera.position.y+=2
      camera.lookAt(focus.addScaledVector(ray,8))
    }else if(wheeled()&&cab){
      toolCamera=''
      const root=roads.root()!,b=roads.active()!
      root.localToWorld(camera.position.fromArray(seatEye(b.kind)))
      camera.rotation.set(elevation+b.pitch*(prefs.reducedMotion?.4:.8),b.yaw+Math.PI+pan,0,'YXZ')
    }else if(wheeled()){
      toolCamera=''
      const root=roads.root()!,p=profiles[roads.active()!.kind]
      const angle=root.rotation.y+pan,reach=3.8+1.7*p.halfLength
      focus.copy(root.position);focus.y+=.58*p.height
      followPosition.set(-Math.sin(angle)*reach,reach*(.43-elevation),-Math.cos(angle)*reach).add(focus)
      if(trip.state.flight==='park'&&Number.isFinite(trip.deck(root.position))){
       followPosition.copy(trip.port(0,16));followPosition.y+=4.5
      }
      followPosition.y=Math.max(followPosition.y,valley.caves.floor(followPosition.x,followPosition.z,focus.y)+1.1)
      if (navigation.blocked(followPosition.x, followPosition.y, followPosition.z, .18, .3)) {
        followPosition.lerp(focus, 0.65);
      }
      if(trip.wild.held){followPosition.y+=4.5;followPosition.x+=4}
      camera.position.lerp(followPosition, cameraInitialized ? 1 - Math.exp(-10 * dt) : 1);
      camera.lookAt(focus);
    } else if(mode==='fortress'){
      const pivot=fortress.complex.yaw.getWorldPosition(focus);
      followPosition.set(Math.sin(gunYaw)*120,55,Math.cos(gunYaw)*120).add(pivot);
      camera.position.lerp(followPosition,cameraInitialized?1-Math.exp(-5*dt):1);
      lookPoint.copy(pulseFrom).addScaledVector(pulseDirection,100);camera.lookAt(lookPoint);
    } else if (mode === 'cannon') {
      const pivot = complex.yaw.position;
      followPosition.set(-9, 6.3, 11.8).applyAxisAngle(THREE.Object3D.DEFAULT_UP, gunYaw).add(pivot);
      followPosition.y = Math.max(18.6, followPosition.y);
      camera.position.lerp(followPosition, cameraInitialized ? 1 - Math.exp(-8 * dt) : 1);
      lookPoint.copy(pulseFrom).addScaledVector(pulseDirection, 240);
      camera.lookAt(lookPoint);
    } else {
      camera.position.set(player.x, player.y + 1.72, player.z);
      reusableEuler.set(walkPitch, walkYaw, 0);
      camera.quaternion.setFromEuler(reusableEuler);
    }
    cameraInitialized = true;
    if (shake > 0 && !prefs.reducedMotion && (mode === 'cannon'||mode==='fortress')) {
      camera.position.y += Math.cos(performance.now() * 0.043) * shake * 0.13;
      camera.position.x += Math.sin(performance.now() * 0.061) * shake * 0.18;
    }
    camera.updateMatrixWorld();
  }

  function camHeading(){
    camera.getWorldDirection(focus);
    const angle = (Math.atan2(focus.x, -focus.z) * 180 / Math.PI + 360) % 360;
    heading.textContent = `${headingWords[Math.round(angle / 45) % 8]} ${String(Math.round(angle) % 360).padStart(3, '0')}°`;
  }
  function updateHud(){updateInteraction();camHeading()
    element('region').textContent=biome(player.x,player.z);
    element('travel-status').textContent=`Home ${Math.round(Math.hypot(player.x,player.z))} m · Fortress ${Math.round(player.distanceTo(fortress.root.position))} m`;
    const map=element<HTMLCanvasElement>('minimap'),ctx=map.getContext('2d')!;ctx.clearRect(0,0,160,148);ctx.fillStyle='#173239';ctx.fillRect(0,0,160,148);ctx.strokeStyle='#456468';
    for(let i=0;i<=4;i++){ctx.beginPath();ctx.moveTo(i*40,0);ctx.lineTo(i*40,148);ctx.moveTo(0,i*37);ctx.lineTo(160,i*37);ctx.stroke();}
    const dot=(x:number,z:number,color:string,r:number)=>{ctx.fillStyle=color;ctx.beginPath();ctx.arc(80+x/LIMITS.x*78,74+z/LIMITS.z*72,r,0,Math.PI*2);ctx.fill();};dot(0,0,'#f3cc81',4);if(ark.here())dot(fortress.root.position.x,fortress.root.position.z,'#75e3dc',4);dot(player.x,player.z,'#ffffff',2.5);
    if(mode==='fortress'){
      const activeTool=podIndex>=0?gallery.depth+' m cut':weaponNames[weapon]
      element('mode-title').textContent=`Fortress · ${Math.round(Math.abs(fortress.speed())*3.6)} km/h · ${activeTool}${launchTime>=0?' · '+Math.round(Math.min(1,launchTime/2)*100)+'%':''}`;
    } else if (mode === 'cannon') {
      aimingAtRidge = !!valley.rayHit(pulseFrom, pulseDirection);
      const ready = launchTime < 0 && !effects.active();
      element('mode-title').textContent = launchTime >= 0 ? 'Terrain cannon · Charging' : ready
        ? `Terrain cannon · ${aimingAtRidge ? 'Ridge in view' : 'Ready'}` : 'Terrain cannon · Pulse in flight';
      aim.classList.toggle('aiming', aimingAtRidge && ready);
    } else if (mode === 'rover') {
      const b=roads.active()!
      element('mode-title').textContent=b.kind+' · '+Math.round(Math.abs(b.speed)*3.6)+' km/h'
      element('travel-status').textContent=ocean.holding?trip.shipName()+' pickup · X Cancel':!b.grounded?'Airborne':b.slip>.65?'Wheel slip':b.wet>.8?'Wet ground':'P Park · Y Rescue'
    } else if (mode === 'atv') {
      const [gx,gz]=fordRun.goal();
      dot(gx,gz,'#67ffda',2.5);
      element('travel-status').textContent=trip.away?'C Pickup • Y Rescue':fordRun.status(player);
      element('mode-title').textContent = `ATV ${vehicleSlot + 1} · ${Math.round(Math.abs(speed) * 3.6)} km/h`;
    } else {
      aim.classList.remove('aiming');
    }
  }

  function updateWaypoint() {
    const marker = element('waypoint');
    if (!started || paused || mode !== 'explore' || trip.away||!!trip.state.ride||trip.state.sky.piloting||player.y>1050|| !showRoute || player.z < 16) {
      marker.hidden = true;
      return;
    }
    projected.set(-26.8, 4.8, 13).project(camera);
    marker.hidden = projected.z > 1 || Math.abs(projected.x) > 0.9 || Math.abs(projected.y) > 0.8;
    if (!marker.hidden) {
      marker.style.left = `${(projected.x * 0.5 + 0.5) * 100}%`;
      marker.style.top = `${(0.5 - projected.y * 0.5) * 100}%`;
      element('waypoint-label').textContent = `Garage · ${Math.round(Math.hypot(player.x + 26.8, player.z - 13))} m`;
    }
  }

  function drivingRoot(){
    const a=trip.state.sky
    if(trip.state.rescue||a.piloting)return
    if(wheeled())return roads.root()
    if(trip.state.ride==='train')return trip.coach
    if(mode==='fortress'&&ark.here()&&!a.fortBay&&!a.flying&&!a.floating&&!a.portal)return fortress.root
  }
  function automaticLights(root:THREE.Object3D){
    if(root===trip.coach)return autoLights(hour,railCovered(trip.state.rail,valley.heightAt))
    const {x,y,z}=root===fortress.root?root.position:roads.active()!
    return autoLights(hour,Number.isFinite(valley.caves.roof(x,y+.7,z)))
  }
  function toggleRoadLights(){
    const root=drivingRoot()
    if(!root)return false
    const on=!(manualLights?.root===root?manualLights.on:automaticLights(root))
    manualLights={root,on}
    sound.play('roadlight','interface',.68,on?1.08:.94)
    notify(on?'Headlights on':'Headlights off')
    return true
  }
  function updateRoadLights(dt:number){
    roadLights.start()
    roadTime+=dt
    const root=drivingRoot(),r=trip.state.rail,riding=root===trip.coach
    if(manualLights?.root!==root)manualLights=undefined
    const railMotion=railStops(roadTime,r.speed,!!(r.goal||r.calling),riding)
    if(root){
      const speed=riding?r.speed:root===fortress.root?fortress.speed():rollingSpeed(roads.active()!)
      const motion=roadMotion(speed,axis('KeyW','KeyS'),pressed.has('Space'))||(riding?railMotion:0)
      roadLights.add(root,signals(automaticLights(root),manualLights?.on,motion),true,0)
    }
    if(!riding&&!trip.away&&(r.calling||railMotion)){
      const distance=Math.hypot(r.x-player.x,r.z-player.z)
      roadLights.add(trip.coach,railMotion|(automaticLights(trip.coach)?headlights:0),false,distance)
    }
    roadLights.finish()
  }

  let submitted=true
  function adjustResolution(elapsed: number) {
    if (started && !paused && !trip.menu && budget.sample(elapsed, prefs.quality,submitted)) syncQuality()
  }

  // The cached light matrix is valid only while nearby caster poses stay fixed.
  // Sample after the deck, ship, passengers and boarding ramps have moved.
  const casters=[fortress.root,fortress.door,trip.model,trip.hull.parent!,trip.door,complex.yaw,complex.pitch,
    fortress.complex.yaw,fortress.complex.pitch,...fortress.pivots,...vehicles.map(v=>v.root),...scout.casters]
  const lastPose=casters.map(()=>new THREE.Matrix4()),lastFocus=new THREE.Vector3(Infinity,0,0)
  function updateShadows(){
    if(prefs.quality==='low')return
    let changed=lastFocus.distanceToSquared(player)>.000025
    if(changed)lastFocus.copy(player)
    for(let i=0;i<casters.length;i++){
      const o=casters[i]
      o.updateMatrix()
      // Ignore settling noise under 5 mm or 0.006 degrees. Compare with the
      // last rendered pose so sub-pixel increments can still accumulate.
      const e=o.matrix.elements,prev=lastPose[i].elements
      let moved=false
      for(let j=0;j<15;j++)if(Math.abs(e[j]-prev[j])>(j>=12?.005:.0001)){moved=true;break}
      if(moved){
        changed=true
        lastPose[i].copy(o.matrix)
      }
    }
    if(changed||trip.state.sea.pilot>=0||ocean.transfer||ocean.delivery||roads.fleet().some(v=>v.place===trip.planet&&
      v.body&&(!v.body.grounded||Math.abs(v.body.vy)+Math.abs(v.body.pitchRate)+Math.abs(v.body.rollRate)>.025))){
      valley.refreshShadows()
      shadowRefreshes++
    }
  }

  // QA cameras follow the simulation pose. Leaving a camera restores the
  // gameplay lens, including when switching between fixed and moving views.
  function inspect(name:string|null,view:number[]|null=null){
    if(name&&!['wheel','underside','chase','seat','ramp','deck'].includes(name))return false
    if(name&&name!=='deck'&&name!=='ramp'&&!roads.active())return false
    if(view&&(view.length<6||view.length>7||!view.every(Number.isFinite)||
      Math.hypot(view[0]-view[3],view[1]-view[4],view[2]-view[5])<1e-6||
      view.length===7&&(view[6]<=0||view[6]>=180)))return false
    if(previousLens===null)previousLens=camera.fov
    debugView=view
    inspection=name
    camera.fov=view?.[6]??(name==='wheel'?45:name==='seat'?78:previousLens)
    camera.updateProjectionMatrix()
    if(!view&&!name)previousLens=null
    if(view)valley.prepare(view[0],view[2])
    cameraInitialized=false
    dirtyFrame=true
    return true
  }
  function inspectionCamera(){
    const root=roads.root(),b=roads.active()
    if(inspection==='ramp'){
      const tip=fortress.rampTip()
      followPosition.set(14,5,12).applyQuaternion(fortress.root.quaternion)
      camera.position.copy(tip).add(followPosition)
      camera.lookAt(tip.lerp(fortress.entry(),.35))
    }else if(inspection==='deck'){
      camera.position.copy(fortress.toWorld(-10,fortress.deck+9,54))
      camera.lookAt(fortress.toWorld(-24,fortress.deck,12))
    }else if(root&&b){
      const p=profiles[b.kind],axis=p.axles[p.axles.length-1]
      if(inspection==='seat'){
        root.localToWorld(camera.position.fromArray(seatEye(b.kind)))
        camera.rotation.set(b.pitch*.8,b.yaw+Math.PI,0,'YXZ')
      }else{
        if(inspection==='wheel'){
          camera.position.set(p.halfWidth+2.6,p.radius+.56,axis+1.61)
          focus.set(p.track,p.radius,axis)
        }else if(inspection==='underside'){
          camera.position.set(1,-p.halfLength*2.2,p.halfLength*.46)
          focus.set(0,.6,0)
        }else{
          camera.position.set(0,p.height*2,-p.halfLength*2-3)
          focus.set(0,p.height*.52,0)
        }
        root.localToWorld(camera.position)
        camera.lookAt(root.localToWorld(focus))
      }
    }else inspect(null)
    camera.updateMatrixWorld()
  }

  function frame(now: number) {
    if(document.hidden||roads.writing||industry.writing){lastFrame=now;return;}
    if(!started&&!dirtyFrame&&valley.settled()){lastFrame=now;return;}
    if(paused&&!dirtyFrame){lastFrame=now;return;}
    dirtyFrame=false;
    const elapsed = Math.max(0, now - lastFrame);
    const dt = Math.min(0.045, elapsed / 1000);
    let stepX=0,stepZ=0,stepY=0
    lastFrame = now;
    updateTool(dt)
    if(player.y<7500||trip.state.lunar?.leg==='approach')valley.tick(player.x,player.z);
    const previousLevel=budget.level
    adjustResolution(elapsed);
    // A further downgrade while grass is still easing must also shed work.
    const urgentDetail=budget.level>previousLevel&&budget.level>=2
    if (query.has('qa') && elapsed > 0) {
      frameTimes.push(elapsed);
      if (frameTimes.length > 12000) frameTimes.shift();
    }
    if (element<HTMLInputElement>('run-clock').checked) setTime(hour + dt * (hour<5||hour>20?.083:.043));
    const waterDt=started&&!paused&&!trip.menu&&!ocean.open?Math.min(.25,elapsed/1000):0
    if(waterDt)simulationSteps++
    industry.step(waterDt);if(waterDt)orbit.step(waterDt);kit?.step()
    valley.update(dt,hour,quality(),prefs.fog/100,waterDt,lightEffects(),1,undefined,player,prefs.reducedFlash);
    volume?.update(hour, quality() === 'high' && !lightEffects(),prefs.fog/100);
    const night = 1 - THREE.MathUtils.smoothstep(Math.cos((hour - 12) * Math.PI / 12), -0.14, 0.3);
    complex.setNight(night);
    if(!paused&&started&&ark.here()){
      const driving=mode==='fortress';
      const throttle=driving?axis('KeyW','KeyS'):0;
      const steer=driving?axis('KeyA','KeyD'):0;
      const raising=fortress.ramp()&&!!(throttle||steer)&&!pressed.has('Space');
      // Carry a standing pilot through heave before the next floor or beam clearance check.
      const oldHeight=fortress.root.position.y,crew=trip.state.sea
      const ridingDeck=mode==='explore'&&!trip.state.ride&&!trip.state.sky.piloting&&
        (crew.pilot<0||crew.pilot===2||crew.pilot===3)&&fortress.aboard(player)&&
        Math.abs(player.y-fortress.floorAt(player.x,player.z,player.y))<1.05
      const blocked=fortress.step(dt,throttle,steer,!driving||pressed.has('Space'),night,fortress.ramp()?rampOccupants():undefined,trip.state.sky.flying,trip.away);
      const a=trip.state.sky,b=fortress.root.position
      if(ridingDeck&&b.y!==oldHeight){
        player.y+=b.y-oldHeight
        if(crew.pilot>=0)crew.craft[crew.pilot].y=player.y
      }
      if(!a.flying&&!a.fortBay)a.floating=valley.water(b.x,b.z)-valley.heightAt(b.x,b.z)>(a.floating?1.3:2.1)&&b.y<valley.water(b.x,b.z)+.2
      if(blocked&&!rampBlocked){sound.play('menu','interface',.45,.61);notify('Clear the rear ramp before driving.');}
      if(raising&&!blocked)notify('Raising rear ramp…');
      rampBlocked=blocked;
      const limited=fortress.ramp()&&fortress.rampLimited()
      if(limited&&!shortRamp)notify('Ramp stopped • move clear to extend')
      shortRamp=limited
    }
    if (started && !paused) {
      look(axis('ArrowRight', 'ArrowLeft') * 540 * dt, axis('ArrowDown', 'ArrowUp') * 365 * dt);
      const forward = axis('KeyW', 'KeyS');
      const right = axis('KeyD', 'KeyA');
      navigation.setAway(trip.away);
      const job=trip.state.rescue
      rescue.step(trip.state,dt,job?vehicles[job.slot].root:undefined)
      standBy();trip.step(dt,pressed,ocean.holding,!!cutSeat||orbit.collecting);syncBay();ocean.step(dt,pressed,waterDt)
      if(!wheeled()&&waterDt>0)roads.advance(waterDt,0,0,true)
      if(trip.wild.held){speed=0}
      else if(trip.state.sky.piloting||trip.state.ride||trip.menu||trip.state.sea.pilot>=0||ocean.busy){
        // The expedition controller owns movement while aboard or choosing a route.
      }else if (mode === 'explore' || mode === 'build') {
        // The carrier and the ship have already moved. Count only the
        // distance that navigation actually accepts, after collisions.
        const fromX=player.x,fromY=player.y,fromZ=player.z
        const waterY=waterAt(player.x,player.y,player.z)
      const fast=pressed.has('ShiftLeft')||pressed.has('ShiftRight')
      if(player.y<waterY-.85&&waterY-valley.caves.floor(player.x,player.z,player.y)>1.08){
        const pitch=mode==='build'||habitat.enabled?0:walkPitch
        const vertical=axis('Space','KeyQ')+forward*Math.sin(pitch)
        const distance=dt*(fast?11:5)/Math.max(1,Math.hypot(forward,right,vertical))
        const across=forward*Math.cos(pitch)
        const drift=valley.motion.current(player.x,player.y,player.z)
        const x=player.x+drift.u*dt+distance*(right*Math.cos(walkYaw)-across*Math.sin(walkYaw))
        const z=player.z+drift.v*dt-distance*(right*Math.sin(walkYaw)+across*Math.cos(walkYaw))
        const floor=navigation.surface(x,z,player.y)
        const surface=waterAt(x,player.y,z)
        const y=Math.max(floor,Math.min(Math.max(surface-1.22,player.y-distance),player.y+distance*vertical+(vertical>0?Math.min(12*dt,Math.max(0,surface-player.y-1.22)):0)))
        if(y<player.y+1.5&&!navigation.blocked(x,y,z,.36,1.7)){
          navigation.moveTo(followPosition.set(x,y,z))
          stepX=x-fromX-drift.u*dt;stepZ=z-fromZ-drift.v*dt;stepY=y-fromY
        }
      }else{
        navigation.walk(dt,walkYaw,forward,right,fast,valley.grip(player.x,player.y,player.z))
        stepX=player.x-fromX;stepZ=player.z-fromZ
        if(trip.state.sea.bootSurface)stepY=player.y-fromY
      }
      } else if (wheeled()) {
        drive(waterDt,forward,right,true)
      } else if (mode === 'cannon'||mode==='fortress') {
        if(mode==='fortress')player.copy(fortress.console());
        aimCannon();
        if (launchTime >= 0&&heldFire) {
          launchTime += dt;
          const power = Math.min(1, launchTime / 2);
          (mode==='fortress'?fortress.complex:complex).setCharge(power);
          effects.charge(power);
          if(mode==='fortress')orbs.charge(pulseFrom,power)
        }
      }
    }
    if (!paused&&started){if(repeating)regular();orbs.step(dt,lightEffects(),prefs.reducedFlash);trip.encounters(dt,wheeled(),prefs.reducedMotion||prefs.reducedFlash);effects.step(dt)}
    if(waterDt>0)roads.deliver(waterDt)
    const inside=inspection==='seat'||!inspection&&cab&&!drilling
    roads.draw(waterDt,prefs.quality==='low'?.55:1-budget.level*.12,inside)
    const message=element('encounter')
    if(trip.wild.held)element("interaction").hidden=true
    message.classList.toggle('caught',trip.wild.held)
    message.textContent=trip.wild.status
    message.hidden=!started||paused||!trip.wild.status
    if(!paused){saveClock+=dt;if(saveClock>12){saveClock=0;void saveGame();}}
    updateRoadLights(waterDt)
    if (toastTime > 0) {
      toastTime -= dt;
      if (toastTime <= 0) notice.textContent = '';
    }
    if (softFlash > 0) {
      element('flash').style.opacity = String(softFlash);
      softFlash = Math.max(0, softFlash - dt * 0.68);
    } else if (element('flash').style.opacity !== '0') {
      element('flash').style.opacity = '0';
    }
    shake = Math.max(0, shake - dt);
    const near=podIndex<0&&player.y>1050&&!ark.inHall()&&!trip.state.sea.cockpit&&
      (trip.state.ride==='ship'||trip.state.sky.piloting)?2.5:.18
    if(camera.near!==near){camera.near=near;camera.updateProjectionMatrix()}
    updateCamera(dt);
    trip.view(started&&!paused&&mode==='explore'&&trip.state.sea.pilot<0,paused?0:dt,prefs.reducedFlash,prefs.reducedMotion);
    const pod=podIndex>=0&&rig()==='Alpha'?stationRay():undefined
    if(pod){
      camera.position.set(pod.x,pod.y+pod.eye,pod.z)
      camera.lookAt(pod.x+pod.dx*pod.flat,pod.y+pod.eye+pod.dy,pod.z+pod.dz*pod.flat)
      camera.updateMatrixWorld()
    }
    if(fortress.root.visible)fortress.pointPod(camera,pod,true)
    if(parked?.root.visible)parked.pointPod(camera)
    const activeRescue=trip.state.rescue
    if(activeRescue&&!prefs.reducedMotion&&activeRescue.stage>0&&player.distanceTo(trip.ship)<110){
     const target=vehicles[activeRescue.slot].root.position
     camera.position.copy(trip.ship).add(new THREE.Vector3(21,4,29))
     camera.position.y=Math.max(camera.position.y,valley.heightAt(camera.position.x,camera.position.z)+4)
     camera.lookAt(target.x,trip.ship.y-3,target.z)
    }
    if (mode === 'build' && !paused) element('placement').textContent = builder.update(camera, true, player);
    updateWaypoint();
    hudTimer += dt;
    if (hudTimer >= 0.1) {
      hudTimer = 0;
      if(ark.here()&&!trip.state.sky.flying&&!trip.state.sky.fortBay)valley.crush(fortress.root.position,fortress.root.rotation.y);
      updateHud();
      if(started&&!paused&&(mode==='explore'||mode==='atv'&&(trip.away||trip.pickup)))trip.hud(element<HTMLCanvasElement>('minimap').getContext('2d')!, (x,z,c,r)=>{const ctx=element<HTMLCanvasElement>('minimap').getContext('2d')!;ctx.fillStyle=c;ctx.beginPath();ctx.arc(80+x/LIMITS.x*78,74+z/LIMITS.z*72,r,0,Math.PI*2);ctx.fill()})
    }
    if(mode==='atv'&&(trip.away||trip.pickup)){
      element('mode-title').textContent='Expedition ATV • '+Math.round(Math.abs(speed)*3.6)+' km/h'
      element('key-guide').textContent='WASD Drive   Space Brake   K View   L Lights   E Exit   C Ship   P Park   Y Rescue'
    }
    const riding=mode==='atv'&&!inside?vehicles[vehicleSlot]?.root:undefined
    const water=waterAt(player.x,player.y,player.z)
    const jet=trip.state.sea.pilot===4
    const walking=(mode==='explore'||mode==='build')&&!trip.state.sky.piloting&&!trip.state.ride&&trip.state.sea.pilot<0
    const floor=walking?valley.caves.floor(player.x,player.z,player.y):-Infinity
    const covered=(walking||jet)&&Number.isFinite(roof(player.x,player.y,player.z))
    const swim=walking&&water-player.y>.85&&water-floor>1.08
    if(started&&!paused&&(mode==='explore'||mode==='build')&&(walking||jet)){
      if(bootPlanet!==trip.planet||lastBootPosition.distanceToSquared(player)>9){
        gait=createGait();lastStride=undefined
      }
      const {x,y,z}=player
      const support=jet?'jet':swim?'swim':!navigation.touching?'air':
        bootSurface(y>Math.max(floor,valley.ice.top(x,z))+.02,water>y+.08,
          trip.planet===2&&valley.grip(x,y,z)<1,covered,
          trip.planet===0?biome(x,z):trip.planet===5?'Woodland':'')
      const vertical=jet&&dt>0&&lastStride?(y-lastBootPosition.y)/dt:navigation.verticalSpeed
      lastStride=stride(lastStride,support,stepX,stepZ,walkYaw,dt,stepY)
      sampleGait(gait,dt,lastStride,vertical)
      lastBootPosition.copy(player);bootPlanet=trip.planet
    }else if(!paused&&bootPlanet!==-1){
      gait=createGait();lastStride=undefined;bootPlanet=-1
    }
    const helmetAim=jet?ocean.aim:undefined
    const helmetPitch=helmetAim?.pitch??walkPitch
    const helmetOn=mode==='explore'&&(walking||jet)&&(water>player.y+1.5||covered)
    const heavy=mode==='fortress'
    wash(dt,ark.local()&&(trip.state.flight!=='park'||trip.closing),pressed.has('ShiftLeft')||pressed.has('ShiftRight'),trip.state.velocity,trip.closing,heavy?fortress.root:undefined,Math.abs(heavy?fortress.speed():speed),heavy,prefs.quality==='low'?.3:1-budget.level*.16,undefined,1,trip.state.sky.afterburner)
    if(activeRescue)element('key-guide').textContent='ATV recovery • Y to board ship';else if(swim&&mode==='explore'&&!trip.state.ride)element('key-guide').textContent='WASD Swim   Q Dive   Space Rise   C Pickup   Y Rescue'
    ocean.render(dt,started&&!paused,lightEffects(),prefs.reducedFlash,prefs.reducedMotion,mode==='explore',
      inside&&wheeled()?roads.active()??undefined:undefined)
    const contact=boots(walking&&trip.state.sea.bootSurface,now,dt,prefs.reducedMotion)
    if(contact){
      surfaceCamera(camera,contact,player,trip.planet,trip.state.sky.asteroids,walkYaw,walkPitch,true)
      if(contact.touch)sound.play('starboots','vehicles',.84,1)
    }
    const watchingDelivery=deliveryShot.draw(camera,player,valley.caves,roads.shot(),now,prefs.reducedMotion)
    fires.update(valley.fires.records,valley.fires.now,camera,prefs.quality==='low'||lightEffects(),prefs.reducedFlash)
    if(started&&!paused){
      if(mode==='explore'&&!trip.menu&&!ocean.open){
       ark.hud(trip.descending)
       const construction=habitat.update(player,camera.getWorldDirection(pulseDirection),valley.caves.floor)
       const guide=element('key-guide')
       const delivery=roads.state().pending
       if(delivery){
        const status=delivery.stage==='fetch'?'Fetching':delivery.stage==='deploy'?'Lowering':'Delivering'
        guide.textContent='Kestrel · '+status+' '+delivery.kind+'   X Cancel'
       }else if(construction)guide.textContent=construction
       else{
        if(canHail()&&!guide.textContent?.includes('Hold C'))guide.textContent+='   Hold C Fleet'
        if(!trip.state.ride&&[-1,1,2,3].includes(trip.state.sea.pilot)&&!guide.textContent?.includes('5 Modules'))guide.textContent+='   4 Excavator   5 Modules'
       }
       if(trip.state.sky.piloting||player.y>=ORBIT){
        element('voyage').hidden=true;element('encounter').hidden=true
       }
      }
      if(effects.inFlight())sound.flight(effects.inFlight())
      listen(dt,hour,mode,speed,pressed,false,()=>{
        valley.geologySound()
        orbit.draw(prefs.reducedFlash)
        fires.audio()
        const contact=trip.wingBump
        if(trip.warping||trip.state.ride!=='ship'||trip.state.flight==='park'){
          if(scrapes.stats.active)scrapes.clear()
        }else{
          if(contact&&contact.id!==lastScrape)scrapes.hit(contact,true,prefs.reducedFlash)
          scrapes.step(dt,prefs.reducedFlash)
        }
        lastScrape=contact?.id
        const active=emitter?[emitter]:[]
        beamView(active,'local',prefs.reducedFlash,lightEffects(),undefined,valley.weatherTime(),pod,()=>trip.hull)
        pullAudio(active,'local')
      },
        roads.active(),roads.state().rider?'solo-'+roads.state().rider:vehicleSlot>=0?'atv-'+vehicleSlot:undefined,inside,gait)
    }
    if(trip.state.sea.pilot>=0){
      camHeading()
    }
    if(debugView){camera.position.fromArray(debugView.slice(0,3));camera.lookAt(debugView[3],debugView[4],debugView[5]);camera.updateMatrixWorld()}
    if(inspection)inspectionCamera()
    if(valley.helios.active){
      if(!canLight()||habitat.enabled)valley.helios.arm(false)
      else valley.helios.aim(camera,valley,player,trip.planet,industry.lightCount)
    }
    // Use the eye actually rendering this frame, including the jetpack chase view.
    const call=hail.draw(camera,now,mode==='explore'&&(walking||jet),walking)
    if(watchingDelivery){
      element('guide-pin').hidden=true
      element('voyage').hidden=true
    }
    aim.classList.toggle('hailing',!!call||watchingDelivery)
    if(call&&jet&&!prefs.reducedMotion)frameWrist(camera,player,contact,ocean.aim.yaw,call.lift,trip.planet,trip.state.sky.asteroids,valley.caves)
    scene.userData.swimmer=scout(dt,player,riding,helmetAim?.yaw??walkYaw,mode==='explore'&&(walking||jet),
      jet?THREE.MathUtils.clamp(ocean.speed/30,-1,1):gait.weight,axis('KeyA','KeyD'),water,swim,
      camera.position,lightEffects(),jet,false,undefined,'flame',valley.air().flow.gust,0,nativeWebGPU,helmetOn,helmetPitch,gait,contact,jet?call:undefined,
      watchingDelivery&&camera.position.distanceToSquared(player)>6)
    jetLamps.start()
    if(jet)jetLamps.add(scout.exhaust,0)
    if(shipLights&&mode==='explore'&&trip.state.ride==='ship'&&trip.ship.y>=fieldAltitude){
      const {view,pitch}=trip.state
      helmetLights.searchlight(trip.ship,lampDirection.set(-Math.sin(view)*Math.cos(pitch),Math.sin(pitch),-Math.cos(view)*Math.cos(pitch)))
    }else if(contact&&helmetOn){
      const dir=camera.getWorldDirection(lampDirection)
      helmetLights(scout.lamps,Math.atan2(-dir.x,-dir.z),Math.asin(THREE.MathUtils.clamp(dir.y,-1,1)))
    }else helmetLights(helmetOn?scout.lamps:null,helmetAim?.yaw??walkYaw,helmetPitch)
    const cameraDepth=Math.max(0,waterAt(camera.position.x,camera.position.y,camera.position.z)-camera.position.y)
    clouds(camera,dt,hour,prefs.weatherQuality,cameraDepth>0||trip.planet===7)
    const onFoot=mode==='explore'&&walking&&!swim
    valley.landscapes(camera,waterDt,prefs.quality==='low',lightEffects(),onFoot||jet?[{id:'pilot',x:player.x,y:player.y,z:player.z,jet}]:[],ark.here()?[fortress]:[],ark.inHall()||trip.state.ride==='ship'&&trip.state.sea.cockpit,false,urgentDetail)
    valley.lightFocus(debugView?camera.position:player)
    const route=trip.state.lunar
    lunar.draw({planet:trip.planet,at:player,route,dt:paused?0:dt,reduced:prefs.reducedFlash,boost:trip.state.sky.afterburner})
    rangeHud({active:started&&!paused&&!trip.menu&&!ocean.open,planet:trip.planet,at:player,route,lock:trip.lunarLock,
      recall:trip.state.lunarRecall?trip.state.lunarRecall.meters/2523+11:null,ship:trip.state.ride==='ship'&&trip.state.flight!=='park',
      cruise:trip.state.flight==='cruise',belt:trip.state.sky.asteroids})
    details(scene,camera,budget.level)
    updateShadows()
    if(gel){
      gel.world=trip.planet
      gel.time=ocean.clock
      gel.detail=prefs.quality==='ultra'?3:prefs.quality==='high'?2:prefs.quality==='balanced'?1:0
      gel.depth=cameraDepth
      gel.submerged=gel.depth>0
    }
    engines(camera.position)
    if(gel)submitted=gel.render(scene,camera)
    else renderer.render(scene,camera)
    if(submitted)renderCount++
    else dirtyFrame=true // Retry even when the sky clock is stopped in the menu.
    if(started&&!paused)measure(elapsed,simulationSteps,renderer,submitted)
  }

  resize()
  attachDetails(scene)
  syncQuality();
  const saved=practice?null:await saves.load();if(saved&&saved.version<4)await saves.preserve();if(saved&&saved.version===4&&!(saved.world as {flood?:unknown}).flood)await saves.preserve("phase4-backup");if(saved){await saves.beforeWater(saved);restoreGame(saved)}
  element('save-status').textContent=saved?'Saved playground loaded':'New playground · saves automatically';
  syncWorldStatus();
  setTime(hour);
  if(vehicleSlot<0&&!roads.state().rider)showMode('explore');
  complex.yaw.rotation.y = idleYaw;
  complex.pitch.rotation.x = 0.025;
  updateCamera(0);
  valley.update(0, hour, quality(),prefs.fog/100);
  volume?.update(hour, quality() === 'high' && !lightEffects(),prefs.fog/100);
  let nextPlanet=0
  while(player.y<7500&&!valley.settled()) {
    if(nextPlanet<7)trip.preparePlanet(nextPlanet++)
    if(player.y<7500||trip.state.lunar?.leg==='approach')valley.tick(player.x,player.z);
    play.textContent=`Preparing landscape · ${valley.stats().tiles} chunks`;
    await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
  }
  if(renderer instanceof THREE.WebGLRenderer)await warmLunarFlight(renderer,scene,camera,trip.model,homeObjects)
  else if(renderer instanceof WebGPURenderer)await warmCompatFlight(renderer,scene,camera,trip.model,homeObjects)
  // Prepare every weapon variant before play so its first use does not compile new pipelines.
  orbs.prepare();
  try { await effects.prepare(async () => { await renderer.compileAsync(scene, camera); renderer.render(scene,camera); }); }
  finally { orbs.clear(); }
  syncQuality()
  lastFrame = performance.now();
  renderer.render(scene, camera);
  play.textContent = saved?'Continue playground':'Explore';
  play.disabled = false;
  const fallsButton=element<HTMLButtonElement>('fly-falls')
  fallsButton.hidden=false
  if(saved)fallsButton.textContent='Visit falls · No autosave'
  if(practice){play.textContent='Return to playground';fallsButton.textContent='Fly to the falls · No autosave'}
  fallsButton.addEventListener('click',()=>{
    if(started)return
    if(saved){const url=new URL(location.href);url.searchParams.set('falls','');location.href=url.href;return}
    valley.prepare(1457,-3276);trip.ship.set(1457,106,-3276)
    trip.state.flight='hover';trip.state.yaw=-Math.PI/2
    trip.board();trip.state.pitch=-.23;setTime(11.6);resume()
  })
  introSettings.disabled = false;
  renderer.setAnimationLoop(frame);
  function graphicsLost(){if(!element('render-error').hidden)return;paused=true;if(document.pointerLockElement===canvas)document.exitPointerLock();cancelFire();effects.audioSuspend();valley.pause(true);void saveGame();renderer.setAnimationLoop(null);const panel=element('render-error');panel.hidden=false;panel.textContent='Graphics paused after a device reset. Your latest checkpoint is retained. ';const reload=document.createElement('button');reload.textContent='Reopen in compatibility mode';reload.onclick=()=>{location.search='?renderer=webgl';};panel.append(reload);}
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();graphicsLost();});
  if(gel)void gel.engine.device.lost.then(graphicsLost);else if(renderer instanceof WebGPURenderer)renderer.onDeviceLost=graphicsLost;
  window.addEventListener('pagehide',()=>{if(started)void saveGame();cancelFire();effects.audioSuspend();valley.pause(true);renderer.setAnimationLoop(null);});
  window.addEventListener('pageshow',event=>{if(event.persisted){lastFrame=performance.now();paused=true;renderer.setAnimationLoop(frame);if(started)openMenu();}});

  if (query.has('qa')) {
    const dev = {helios:valley.helios,fires:valley.fires,industry,forestNear:valley.forestNear,fluids:valley.fluids,weatherTime:valley.weatherTime,waterSample:valley.sampleWater,ice:valley.ice,bedAt:valley.bedAt,frameView:(v:number[]|null)=>inspect(null,v),streamStats:valley.streamStats,orbs,chargeState:()=>launchTime,rampBlocker,driveOut,atvs:vehicles,carrierDeck:fortress,ocean,tideWater:valley.water,bed:valley.heightAt,checkpointIssue,excavate:valley.drill,caves:valley.caves,habitat,audioLayers:effects.audioLayers,audioReport:sound.report,sound,trip,saves,syncBay, scene,
      camera,roads:{active:roads.active,state:roads.state,root:roads.root,fleet:roads.fleet,call:roads.call,sample:roads.sample,
        cancel:roads.cancel,mount:mountRover,move:roads.move,view:inspect},
      state: () => ({
        seed, mode, hour, paused, started, renderCount, adapter:adapterInfo?{description:adapterInfo.description,vendor:adapterInfo.vendor,architecture:adapterInfo.architecture}:null, fortress:fortress.snapshot(),world:valley.stats(), pointerLocked: document.pointerLockElement === canvas,
        vehicleSlot, speed, yaw: mode === 'cannon' ? gunYaw : walkYaw, pitch: mode === 'cannon' ? gunPitch : walkPitch,
        at: player.toArray(), camera: camera.position.toArray(), built: builder.count(), lastImpact,
        fires:fires.stats,impacts:valley.fires.records,fireTime:valley.fires.now,
        effect: effects.stats(), wingContact:scrapes.stats, fortressEffects:fortress.effectsStats(), terrain: valley.stats(), quality: prefs.quality,
        backend: nativeWebGPU ? 'WebGPUBackend' : renderer instanceof WebGPURenderer ? 'WebGLBackend' : 'WebGLRenderer',
        pacing:{graphics,shadowRefreshes,level:budget.level,fps:budget.fps,light:lightEffects()},
        volumetric: !!volume && quality() === 'high' && !lightEffects(), render: { ...renderer.info.render }, memory: { ...renderer.info.memory },
        pixelRatio: renderer.getPixelRatio()
      }),
      jumpTo: (x: number, y: number, z: number, yaw = 0, pitch = 0) => {
        roads.park()
        valley.prepare(x,z);
        navigation.moveTo(new THREE.Vector3(x, y, z));
        vehicleSlot = -1;
        walkYaw = yaw;
        walkPitch = pitch;
        showMode('explore');
        updateInteraction();
      },
      reset, setTime,
      relocateFortress:(x:number,z:number,yaw=0)=>{fortress.park();fortress.root.position.set(x,valley.heightAt(x,z),z);fortress.root.rotation.y=yaw;player.copy(fortress.console());if(player.y<7500)valley.tick(player.x,player.z);showMode('fortress');gunYaw=yaw;gunPitch=.1;},
      damage:(x:number,z:number,radius=52,depth=65)=>valley.deform(new THREE.Vector3(x,valley.heightAt(x,z),z),radius,depth),
      sprayTest:(x:number,z:number)=>{
        const point=new THREE.Vector3(x,Math.max(valley.water(x,z),valley.heightAt(x,z)),z)
        effects.burst(point)
        effects.burst(point,2)
      },
      floor:(x:number,z:number,y:number)=>navigation.surface(x,z,y),
      ramp:()=>fortress.toggleRamp(),mount,
      deckPoint:fortress.toWorld,rampTip:fortress.rampTip,
      muzzle:()=>({from:pulseFrom.toArray(),direction:pulseDirection.toArray()}),
      aim:(yaw:number,pitch:number)=>{gunYaw=yaw;gunPitch=pitch;},
      save:saveGame, snapshot, restore:restoreGame,
      fortress:()=>{roads.park();vehicleSlot=-1;showMode('fortress');started=true;paused=false;start.hidden=true;gunYaw=0;gunPitch=.1;},
      park:()=>{fortress.park();showMode('explore');navigation.moveTo(fortress.console());},
      sample: (x: number, z: number) => valley.heightAt(x, z),
      collision: (x: number, z: number) => {
        const ray = new THREE.Raycaster(new THREE.Vector3(x, 180, z), new THREE.Vector3(0, -1, 0), 0, 350);
        return ray.intersectObject(valley.ground, true)[0]?.point.y ?? null;
      },
      frames: (clear = false) => { const sample = frameTimes.slice(); if (clear) frameTimes.length = 0; return sample; }
    };
    Object.assign(window, { cloudbreakQA: dev });
  }
}

startGame().catch((error: unknown) => {
  console.error(error);
  const message = element('render-error');
  message.textContent = error instanceof Error ? error.message : 'Cloudbreak could not start. Try the compatibility link ?renderer=webgl.';
  message.hidden = false;
  play.textContent = 'Graphics unavailable';
});
