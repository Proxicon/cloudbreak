import {isRoad,profiles,drivePose} from '../src/driving.ts'
import {recallWater,fleetGuard,tankerBlocked} from './oasis-fleet.mjs'
import {initOasis,oasisAction,irrigationStep,oasisStep,oasisFrame} from './oasis.mjs'
import {createImpactStore} from '../src/fire-impacts.ts'
import {isGarage,garageKinds,heavyBays} from '../src/garage.ts'
import {garageId,groundSchema} from './ground-save.mjs'
import {roadStep,roadExit,bayBlocked,syncRoad,tracks,attachStones} from './roads.mjs'
import {roadLamps} from './road-lamps.mjs'
import {callGround,cancelGround,finishCalls,garageList,reserved} from './garage.mjs'
import {sweep} from '../src/swell.ts'
import {dryLedge} from '../src/bubble.ts'
import {flightMotion,flare} from './flight.mjs'
import {MOON,MOON_SEED} from '../src/lunar.js'
import {lunarObstruction} from '../src/lunar-pad.ts'
import {lunarSchema} from './lunar-save.mjs'
import {engageLunar,guidedFlight,pauseLunar,recallLunar,flightSite} from './lunar-flight.mjs'
import {asteroidFloor,asteroidRoof} from '../src/asteroids.js'
import {recoverFamilyAsteroids} from '../src/asteroid-recovery.js'
import {bootStep,releaseBoot} from '../src/asteroid-boots.js'
import {canBoardInOrbit,orbitalPickupAltitude} from '../src/asteroid-landing.js'
import {meridianCeiling,meridianRoof,onMeridianRoof} from '../src/meridian-roof.js'
import {orbitCeiling,fieldAltitude,hullBlocked,walkerBlocked,manualScale} from '../src/orbital-flight.js'
import {arrivalAltitude,descentDuration} from '../src/orbit-approach.ts'
import {exhaustColour,flameNames} from '../src/ignition.js'
import {drift} from '../src/fronts.js'
import {adjustSky,morning} from '../src/sky-clock.js'
import {clearPath,divePath,landingFloor} from './clearance.mjs'
import {steerGallery} from '../src/wing-clearance.ts'
import {behind,rampHeight,rollOut,canRide,ride,shuttleStep} from './transit.mjs'
import {migrate} from './bases.mjs'
import {checkReactors,repel,machinery,aegisSchema} from './aegis.mjs'
import {industrySchema} from './industry-save.mjs'
import {advanceOutposts,industryAction,industryFrame,cutResource,intercept,recoverLooseLights} from './industry.mjs'
import {moduleFloor,moduleBlocked} from '../src/modules.ts'
import {stationAction,deckAt,moveDeck,damAccess,rampOccupied,rampStation,lockStep,railStep} from './stations.mjs'
import {freshRail} from '../src/tracks.ts'
import {biome,track} from '../src/terrain-data.ts'
import {bootSurface,packStride,stride} from '../src/gait.ts'
import {dives} from '../src/tides.ts'
import {voidKey} from '../src/excavation.ts'
import {volley} from './weapons.mjs'
import {initOrbit,orbitCut,orbitFrame,stepOrbit,strike} from './orbital-mining.mjs'
import {advance,approach,approachBeacon,lunarBusy,approachShelf,cancel,dock,hangar,heavy,landingBusy,local,mech,openPad,pickup,recallInOrbit,relative,retrieve,startBeam,transport} from './operations.mjs'
import {patrol,hitGuard,guarded} from './patrol.mjs'
import {randomUUID,randomInt} from 'node:crypto'
import {Land,planet} from './land.mjs'
import {worlds} from '../src/orbital.ts'
import {canonical,radii} from '../src/globe.ts'
import {deckFloor,rampFit} from '../src/deck.ts'
import {findBerth} from '../src/deck-berths.js'

const publicSelf=({stock,roots,packL,oasisPin,oasisLeader,oasisGoals,pondCheck,...pilot})=>pilot
const values=Object.values
const distance=(a,b)=>a.planet===b.planet?Math.hypot(a.x-b.x,a.z-b.z):Infinity
const pos=({x,y,z,planet,yaw})=>({x,y,z,planet,yaw})
const point=(x,z,planet=0,y=0)=>({x,z,planet,y,yaw:0})
const maxSeats={Kestrel:5,Bubble:5,Sol:2,ATV:2,Meridian:5,Alpha:5,Bravo:5,Rail:5,Delta:5,Base:1,Anchor:5,Nova:2}
import {cutterPose,head} from '../src/cutter.ts'
import {stations,fitsGallery} from '../src/bore-stations.js'
import {followHarvest,harvestTicks,miningTicks} from '../src/harvest.ts'
import {miningModifiers} from '../src/shipyard.ts'
import {displacement} from '../src/drive.js'
for(const kind of garageKinds)maxSeats[kind]=profiles[kind].seats
const aircraft=v=>v.kind==='Kestrel'||v.kind==='Meridian'
const fortress=v=>['Alpha','Bravo','Delta'].includes(v.kind)
const craft=(id,kind,location,owner=null)=>({id,kind,...location,owner,driver:null,claimAt:0,carrier:null,items:[],mode:'surface',epoch:0})
const offset=(p,n,angle=0)=>({...pos(p),x:p.x-n*Math.sin(p.yaw+angle),z:p.z-n*Math.cos(p.yaw+angle)})
const check=(ok,msg)=>{if(!ok)throw new Error(msg)}
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const neutral={move:0,strafe:0,lift:0,boost:false}
function hover(v){
  if(v&&fortress(v))v.trackSpeed=0
  if(v?.kind==='Kestrel')pauseLunar(v)
  if(v?.kind==='Kestrel')Object.assign(v,{cruise:false,velocity:0,side:0,vertical:0,orbit:0,spool:0,lifting:false,boost:false,pitch:0,bank:0,rollStart:null})
}
export function firstWorld(){
  return {schema:1,id:randomUUID(),tick:0,planets:{0:planet(0,2841)},players:{},gallery:[],
    nextId:1,bombs:[],fleet:{
      alpha:craft('alpha','Alpha',point(165,10)),bravo:craft('bravo','Bravo',point(-180,-180)),
      meridian:craft('meridian','Meridian',point(42,-1780,0,17980)),
      anchor:craft('anchor','Anchor',point(0,4100,0,.6)),nova:craft('nova','Nova',point(64,8))
    }}
}

export class Game {
  constructor(state){
    aegisSchema(state)
    groundSchema(state)
    industrySchema(state)
    const lunar=lunarSchema(state)
    migrate(state)
    this.s=state
    initOasis(this)
    initOrbit(this)
    this.active=new Map()
    this.roadLamps=roadLamps(this)
    this.gaitEpoch=0
    this.land=new Map()
    this.events=[]
    this.industryEvents=[]
    this.guards=[]
    for(const p of values(state.planets)){
      p.sky??={...morning,tick:state.tick}
      this.addLand(p)
    }
    state.schema=Math.max(state.schema,6,lunar,industrySchema(state))
    // Build 25 rendered and flew "rail" as a fortress. Preserve it in place.
    if(state.fleet.rail?.kind==='Rail')state.fleet.rail.kind='Delta'
    state.fleet.train??={...craft('train','Rail',point(-108,148,0,track(-108,148).y)),route:freshRail()}
    state.fleet.base??=craft('base','Base',point(0,0))
    for(const v of values(state.fleet)) {
      check(Object.hasOwn(maxSeats,v.kind)&&this.land.has(v.planet),'Invalid fleet')
      hover(v)
      if(v.kind==='Kestrel')delete v.pipe
      // Old builds raised a field on every parked ship. Only explicitly
      // switched fields survive a reload.
      if(v.kind==='Kestrel'&&!v.manualShield)v.shield=false
      if(v.kind==='Kestrel'&&v.owner&&!v.miner)this.equipBoat(v)
      if(v.kind==='Kestrel'&&v.docked==='meridian'&&!v.dockPilot)v.dockPilot=v.driver??v.owner
      if(v.driver){v.driver=null;v.claimAt=state.tick+300;v.epoch++}
    }
    for(const p of values(state.players)){
      const v=state.fleet[p.seat]
      if(v&&isGarage(v.kind))p.seatUntil??=state.tick+300
    }
    recoverFamilyAsteroids(this)
  }
  snapshot(){
    for(const w of this.land.values())w.snapshot()
    return this.s
  }
  addLand(p){
    const w=new Land(p,{game:this})
    attachStones(this,w)
    // Keep visual state out of p, the save, and the hydrology worker.
    w.fires=createImpactStore({
      terrain:()=>w.terrain,cleared:()=>w.cleared,opened:w.opened,wind:()=>w.p.sky.wind,
      ice:(x,z)=>w.ice(x,z),rock:(x,z)=>w.local.rock.floor(x,z),water:(x,z)=>w.water(x,z)
    },this.s.tick/20)
    this.land.set(p.id,w)
  }
  world(id){
    if(!this.land.has(id)){
      check(Number.isInteger(id)&&id>0&&id<worlds.length,'Unknown planet')
      const p=planet(id,id===MOON?MOON_SEED:-randomInt(1,10000001)*10-id)
      if(id===MOON)this.s.schema=Math.max(7,this.s.schema)
      this.s.planets[id]=p
      p.sky={...morning,tick:this.s.tick}
      this.addLand(p)
    }
    return this.land.get(id)
  }
  occupants(v){return values(this.s.players).filter(p=>p.seat===v.id&&this.active.has(p.id))}
  parked(v){return !v.lunar&&!v.task&&!v.lock&&!v.carrier&&!this.occupants(v).length&&!v.driver}
  pilots(){return values(this.s.players).map(({id,name,color,suit,mark})=>({id,name,color,suit,mark}))}
  home(p){
    const a=this.s.fleet.alpha
    const spot=offset(a,-34-2*Math.floor(p.slot/3))
    const side=1.48*.84+[0,-1.35,1.35][p.slot%3]
    spot.x+=Math.cos(a.yaw)*side
    spot.z-=Math.sin(a.yaw)*side
    spot.y=a.y+16
    if(a.planet===0&&distance(a,point(165,10))<2)return spot
    const base=point(15+p.slot*2,33)
    base.y=this.ground(base)
    return base
  }
  freePort(id){
    const w=this.world(id)
    for(let n=0;n<100;n++){
      const q=point(8+32*(n%4),77+35*Math.floor(n/4),id)
      q.y=Math.max(w.floor(q.x,q.z),w.water(q.x,q.z),0)+(id?145:0)
      if(!values(this.s.fleet).some(v=>!v.carrier&&distance(q,v)<28))return q
    }
    throw Error('No clear landing area')
  }
  equipBoat(ship){
    const id=ship.owner+'-Anchor'
    const cargo=values(this.s.fleet).filter(o=>o.carrier===ship.id)
    if(this.s.fleet[id]||cargo.some(o=>o.kind==='Anchor')||cargo.filter(o=>heavy(o.kind)).length>=heavyBays)return
    this.s.fleet[id]={...craft(id,'Anchor',pos(ship),ship.owner),carrier:ship.id}
  }
  create(name,color,suit){
    const slot=values(this.s.players).length
    check(slot<16,'Pilot roster full')
    check(!values(this.s.players).some(p=>p.name.toLowerCase()===name.toLowerCase()),'Call sign taken')
    const id=randomUUID(),p={id,name,color,suit,slot,mark:slot+1,seat:null,beacon:null,visits:[0],cooldown:0,discoveries:[],stock:{}}
    Object.assign(p,this.home(p))
    const ship=craft(id+'-Kestrel','Kestrel',this.freePort(0),id)
    this.s.fleet[ship.id]=ship
    for(const kind of ['Bubble','Sol','ATV']){
      const v=craft(id+'-'+kind,kind,pos(ship),id)
      v.carrier=ship.id;this.s.fleet[v.id]=v
    }
    this.equipBoat(ship)
    this.s.players[id]=p
    return p
  }
  safe(q,p){
    if(!q||!this.land.has(q.planet))return false
    const w=this.world(q.planet),floor=this.ground(q)
    return Math.abs(floor-q.y)<2&&floor>=w.water(q.x,q.z)-.05&&!values(this.s.players).some(b=>b!==p&&this.active.has(b.id)&&distance(b,q)<1)
  }
  ground(q,ramps=false,context,bed){
    const ark=this.s.fleet.meridian
    const aboard=hangar(ark,q)
    const support=context?.support
    if(support)support.deck=aboard
    const exterior=support||q.seat===null?meridianRoof(ark,context?.from??q,q):-Infinity
    if(aboard){
      const {x,z}=local(ark,q)
      const deck=q.y-ark.y
      if(x>70&&x<165&&z>185&&deck>=86)return ark.y+(deck>=114?116:88)
    }
    // The carrier floor still supports people beside a docked fortress.
    const land=this.world(q.planet)
    let y=aboard?ark.y+20:bed??land.passage(q.x,q.y,q.z)?.bottom??land.floor(q.x,q.z)
    const terrain=y
    for(const v of context?.platforms??values(this.s.fleet)){
      if(!fortress(v)||distance(v,q)>94||!v.ramp&&v.y>q.y+4)continue
      y=Math.max(y,v.y+deckAt(v,q,land,context?.ramps))
    }
    if(!q.planet)y=Math.max(y,deckFloor(q.x,q.z,q.y+16)-16)
    for(const b of this.s.planets[q.planet].buildings)if(b.hp&&Math.abs(b.x-q.x)<2&&Math.abs(b.z-q.z)<2)y=Math.max(y,b.y+.6)
    if(ramps)y=Math.max(y,rampHeight(this,q,context?.ships))
    const natural=q.y>=fieldAltitude?asteroidFloor(q.planet,q.x,q.y+.65,q.z,this.s.asteroids):
      aboard?-Infinity:land.prospect.floor(q.x,q.z,q.y)
    const base=land.p.modules?.length?moduleFloor(land.p.modules,q.x,q.z,q.y):-Infinity
    if(support){
      support.deck=aboard||Math.max(y,base,exterior)>Math.max(terrain,natural)
      support.rock=natural>=terrain
    }
    return Math.max(y,natural,base,exterior)
  }
  bayBlocked(ship,atv){return bayBlocked(this,ship,atv)}
  riders(v){
    return isGarage(v.kind)?values(this.s.players).filter(p=>p.seat===v.id):this.occupants(v)
  }
  rescue(p){
    const active=this.active.get(p.id)
    if(active)active.boots=undefined
    delete p.chair;delete p.seatUntil
    p.seat=null;p.flare=0;p.jet=false;p.swim=false;p.vy=0
    delete p.bootSurface
    Object.assign(p,p.planet!==MOON&&p.beacon?.planet!==MOON&&this.safe(p.beacon,p)?pos(p.beacon):this.home(p))
  }
  connect(id){
    const p=this.s.players[id]
    check(p&&!this.active.has(id),'Pilot already active')
    const v=this.s.fleet[p.seat]
    delete p.seatUntil
    if(v&&!v.carrier&&this.occupants(v).length<maxSeats[v.kind]){
      Object.assign(p,pos(v))
      if(!v.driver&&v.last===id){v.driver=id;v.epoch++;v.claimAt=0}
    }else{
      p.seat=null;delete p.chair
      // Resume swimming, jet flight or a high-altitude exit locally.
      const floor=this.ground(p)
      if(!p.bootSurface&&p.y<floor&&!(p.swim&&this.world(p.planet).terrain.height(p.x,p.z)<p.y))p.y=floor
    }
    this.active.set(id,{seq:0,until:0,held:true,input:neutral})
    return p
  }
  disconnect(id){
    const p=this.s.players[id],v=this.s.fleet[p?.seat]
    if(!this.active.delete(id))return
    this.extractors.cancel(id)
    if(v&&isGarage(v.kind))p.seatUntil=this.s.tick+300
    if(v?.driver===id){
      hover(v)
      v.last=id;v.driver=null;v.claimAt=this.s.tick+300;v.epoch++
      return true
    }
    return !!v&&isGarage(v.kind)
  }
  take(p,v){
    check(!v.driver&&this.s.tick>=v.claimAt,'Pilot seat reserved')
    if(isGarage(v.kind)){
      check(!this.riders(v).some(q=>q!==p&&q.chair===0),'Pilot seat reserved')
      p.chair=0
    }
    v.driver=p.id;v.last=p.id;v.epoch++;v.claimAt=0
  }
  inReach(p,v){
    if(p.seat||!v||v.carrier||v.planet!==p.planet)return false
    if(v.task||v.lock||v.lunar||reserved(this,v))return false
    if(p.y>=orbitalPickupAltitude&&v.kind==='Kestrel'&&!hangar(this.s.fleet.meridian,p))
      return canBoardInOrbit(p.planet,p,v,this.s.asteroids)
    if(v.kind==='Base')return Math.hypot(p.x-26.4,p.z+6.15,p.y-10)<6
    if(v.kind==='Meridian')return hangar(v,p)
    if(fortress(v)){
      const {x,z}=local(v,p)
      return Math.abs(x)<45&&z>-36&&z<56&&Math.abs(deckFloor(x/.84,z,p.y-v.y)-(p.y-v.y))<2
    }
    return distance(p,v)<(aircraft(v)?27:12)&&Math.abs(p.y-v.y)<(aircraft(v)?9:10)
  }
  boarding(p){
    const rank=v=>fortress(v)||v.kind==='Meridian'?3:v.owner===p.id?0:1
    return values(this.s.fleet).filter(v=>this.inReach(p,v)&&this.riders(v).length<maxSeats[v.kind]&&
      (v.driver||this.occupants(v).length||(!v.owner||v.owner===p.id)&&
        (!v.claimAt||v.last===p.id||this.s.tick>=v.claimAt)))
      .sort((a,b)=>rank(a)-rank(b)||distance(p,a)-distance(p,b)).map(v=>v.id)
  }
  board(p,v){
    check(this.inReach(p,v),'Move closer to board')
    const riders=this.riders(v)
    check(riders.length<maxSeats[v.kind],'Full')
    if(!v.driver&&(!v.owner||v.owner===p.id)&&(!v.claimAt||v.last===p.id||this.s.tick>=v.claimAt)){
      if(v.last===p.id)v.claimAt=0
      this.take(p,v)
    }else{
      check(v.driver||this.occupants(v).length,'Wait for the owner')
      if(isGarage(v.kind)){
        const chair=[1,2,3].find(i=>i<maxSeats[v.kind]&&!riders.some(q=>q.chair===i))
        check(chair!==undefined,'Full')
        p.chair=chair
      }
    }
    if(fortress(v)||v.kind==='Meridian'||v.kind==='Base'){
      const {x,z}=local(v,p)
      p.entry={x,z,y:p.y-v.y}
    }
    p.flare=0;p.jet=false;p.swim=false;p.vy=0
    delete p.bootSurface
    p.seat=v.id;Object.assign(p,pos(v))
    const active=this.active.get(p.id)
    if(active){active.boots=undefined;active.torch=false;active.pitch=0}
  }
  exit(p,v,rescue=false){
    const landing=isRoad(v.kind)&&roadExit(this,v,p.chair??0)
    if(isGarage(v.kind)&&!rescue)check(landing,'No room to step out. Park on clear ground or use Return.')
    delete p.chair;delete p.seatUntil
    const rest=this.riders(v).filter(q=>q!==p)
    if(v.driver===p.id){
      hover(v)
      v.driver=null;v.last=null;v.claimAt=0;v.epoch++
    }
    p.seat=null
    const deck=fortress(v)||v.kind==='Meridian'||v.kind==='Base'
    let entry=p.entry||{x:0,y:16,z:34}
    if(fortress(v)){
      const level=deckFloor(entry.x/.84,entry.z,entry.y)
      if(!Number.isFinite(level)||level<15||Math.abs(level-entry.y)>1)
        entry={x:1.25,y:16,z:34}
      else entry={...entry,y:level}
    }
    const q=deck?relative(v,entry.x,entry.y,entry.z):landing||offset(v,aircraft(v)?-12:-6)
    const w=this.world(q.planet)
    if(v.kind==='Bubble'&&w.passage(v.x,v.y,v.z)){
      const ledge=dryLedge(v,v.yaw,(x,z,y)=>this.ground({x,y,z,planet:v.planet},true),
        (x,y,z)=>w.roomWater(x,y,z,w.passage(x,y,z)?.water??w.water(x,z)),
        (x,y,z,r,h)=>w.solid(x,y,z)||w.solid(x,y+h,z)||
          !!w.p.modules?.length&&moduleBlocked(w.p.modules,x,y,z,r,h))
      // Inside a narrow passage exit by the hatch itself, never on the
      // far side of a wall or the terrain above the excavated chamber.
      Object.assign(q,ledge??pos(v))
    }else if(v.kind==='Kestrel'&&w.passage(v.x,v.y,v.z)){
      // The ramp can face a ledge. Choose the nearest clear place to
      // stand in this gallery before considering an airborne dismount.
      const exits=[q,offset(v,-9),offset(v,-6),offset(v,9),pos(v)]
      const safe=exits.find(o=>{
        const y=this.ground(o,true)
        if(Math.abs(y-v.y)>4||w.solid(o.x,y+1.85,o.z))return false
        for(let i=1;i<8;i++)if(w.solid(v.x+(o.x-v.x)*i/8,v.y+1.8+(y-v.y)*i/8,v.z+(o.z-v.z)*i/8))return false
        return true
      })
      Object.assign(q,safe??pos(v))
    }else if(w.cells.size&&this.ground(q)>v.y+5&&w.passage(v.x,v.y,v.z))Object.assign(q,pos(v))
    const room=w.passage(q.x,q.y,q.z)
    const water=w.roomWater(q.x,q.y,q.z,room?.water??w.water(q.x,q.z))
    const diving=v.kind==='Bubble'&&v.y<water-2
    const floor=diving?(room?.bottom??w.terrain.height(q.x,q.z)):this.ground(q,true)
    const swimming=water>floor+1&&q.y<=water+4
    const base=swimming?water-1.2:floor
    // Step onto a nearby surface. A high exit starts a fall until J is pressed.
    // Never use the rescue action as an exit.
    q.y=diving?Math.max(floor,v.y):Math.abs(base-q.y)<6?base:Math.max(floor,q.y)
    Object.assign(p,q,{vy:0,jet:false,flare:0,swim:swimming})
    delete p.entry
    if(!rest.length)v.claimAt=0
  }
  carry(v){
    if(isRoad(v.kind))syncRoad(v)
    for(const p of values(this.s.players))if(p.seat===v.id){
      Object.assign(p,pos(v))
      if(!p.visits.includes(v.planet))p.visits.push(v.planet)
    }
    if(isRoad(v.kind))return
    for(const c of values(this.s.fleet))if(c.carrier===v.id){
      delete c.road;Object.assign(c,pos(v))
      if(v.kind==='Meridian'&&c.kind==='Kestrel')this.carry(c)
    }
  }
  recall(p,ship,w){
    recallWater(this,ship,p.planet)
    if(ship.lunar||ship.planet===MOON&&p.planet!==MOON)return recallLunar(this,p,ship)
    check(p.planet!==MOON||ship.planet===MOON,'Fly the ship to the Moon before a local pickup')
    // A disconnected passenger still has a seat and can rejoin mid-approach.
    const stowed=ship.carrier===this.s.fleet.meridian.id
    check((!ship.carrier||stowed)&&!ship.task&&!ship.lock&&!ship.inLock&&!ship.driver&&
      (!ship.claimAt||ship.last===p.id||ship.claimAt<=this.s.tick)&&
      !values(this.s.players).some(q=>q.seat===ship.id),'Ship occupied or reserved')
    // Try the marked aft pad first, then open ground around the caller.
    const ark=this.s.fleet.meridian,aboard=hangar(ark,p)
    if(!aboard&&p.y>=orbitalPickupAltitude)return recallInOrbit(this,p,ship)
    const candidates=[]
    for(const fort of values(this.s.fleet)){
      if(!fortress(fort)||distance(p,fort)>55||Math.abs(p.y-fort.y-16)>11)continue
      const pad=offset(fort,-34)
      pad.x+=22.68*Math.cos(fort.yaw);pad.z-=22.68*Math.sin(fort.yaw);pad.y+=16
      if(distance(p,pad)>13&&distance(p,pad)<27)candidates.push({q:pad,fort})
      const second=relative(fort,-15,16,38)
      if(distance(p,second)>13&&distance(p,second)<27)candidates.push({q:second,fort})
    }
    for(const r of [21,25,32,40,55,72,96,120])for(let i=0;i<16;i++){
      candidates.push({q:offset(p,r,(i%2?-1:1)*Math.ceil(i/2)*Math.PI/8)})
    }
    for(const {q,fort} of candidates){
      let rise=1000
      if(aboard){
        const {x,z}=local(ark,q)
        if(ark.task||Math.abs(x)>415||z<95||z>430||!openPad(this,ship,q))continue
        if(!fort)q.y=ark.y+20
        rise=38
      }else if(!fort){
        const space=w.passage(q.x,p.y,q.z)
        const level=r=>{
          const room=w.passage(r.x,p.y,r.z)
          if(!room)return Math.max(w.floor(r.x,r.z),w.water(r.x,r.z))
          // A jetpack pilot can call from a dry band above the pool.
          // Check the bottom of the same open column for float support.
          const surface=room.top===Infinity&&room.water<=room.bottom?
            w.passage(r.x,room.bottom+.1,r.z)?.water??room.water:room.water
          return Math.max(room.bottom,surface)
        }
        q.y=level(q)
        if(Math.abs(q.y-p.y)>=120||[0,1,2,3].some(i=>Math.abs(level(offset(q,10,i*Math.PI/2))-q.y)>3))continue
        if(space){
          q.y=landingFloor(w,q,q.y)
          if(Math.abs(q.y-p.y)>=120)continue
          rise=Math.min(rise,space.top-q.y-10)
          if(rise<2||!clearPath(w,{...q,y:q.y+Math.min(40,rise)},q,0,0))continue
        }
      }
      // A flat centre can still place a wing inside a pier. Reserve a
      // clear descent before scheduling a recall or its departure rift.
      if(q.planet===MOON&&lunarBusy(this,ship,q))continue
      if(w.prospect.blocksHull(ship.kind,q.x,q.y,q.z,q.yaw,{...q,y:q.y+Math.min(40,rise)}))continue
      if(values(this.s.fleet).some(v=>{
        if(v===ship||v===fort||v===ark||v.carrier)return false
        const at=v.task?.to||v
        return Math.abs(at.y-q.y)<40&&distance(at,q)<(fortress(v)?68:aircraft(v)?32:18)
      }))continue
      if([...this.active.keys()].some(id=>distance(this.s.players[id],q)<14))continue
      const extra=aboard?{dock:ark.id}:{}
      const jump=aboard||ship.docked||ship.planet!==p.planet||distance(ship,q)>1600||Math.abs(ship.y-q.y)>500||
        rise<1000||w.passage(ship.x,ship.y,ship.z)?.top<Infinity
      ship.last=null;ship.claimAt=0
      if(jump){
        extra.jump={...q,y:q.y+rise}
        extra.crossAt=this.s.tick+14
        this.events.push({...pos(ship),type:'recallRift',entering:false,ship:ship.id,id:this.s.nextId++,tick:this.s.tick})
      }
      if(stowed)ship.carrier=null
      approach(this,ship,q,'recall',jump?(rise<100?4:8):4+Math.min(6,distance(ship,q)/190),extra)
      this.carry(ship)
      return
    }
    throw Error('No room to land here. Move into the open.')
  }
  collect(p){
    const item=this.items(p.planet).find(t=>distance(t,p)<5&&Math.abs(t.y-p.y)<5)
    if(!item)return undefined
    if(guarded(this,item))return 'Defeat the relic guards first'
    const ship=this.s.fleet[p.id+'-Kestrel']
    if(ship.planet!==p.planet)return 'Hold C to bring your Kestrel here'
    if(ship.items.length>=3)return 'Cargo full · Land near Home to unload'
    ship.items.push(item.id);p.discoveries.push(item.id)
    return null
  }
  fire(p,v,m){
    check(!v||v.driver===p.id,'Driver only')
    check(this.s.tick>=p.cooldown,'Weapon cooling')
    const t=v||p,yaw=m.yaw??t.yaw,pitch=m.pitch??0
    check(Number.isFinite(yaw)&&Number.isFinite(pitch)&&Math.abs(pitch)<=(!v&&p.bootSurface?Math.PI/2:1.5),'Invalid aim')
    const a=this.active.get(p.id)
    const held=a.charge?.epoch===v?.epoch&&a.charge?clamp((this.s.tick-a.charge.tick)/40,0,1):0
    a.charge=null
    const start=this.s.bombs.length
    volley(this.s,p,v,yaw,pitch,held,m.focus)
    if(!v?.miner)this.extractors.cancel(p.id)
    if(v?.miner)this.events.push({...pos(v),id:this.s.nextId++,planet:v.planet,type:'fractureCannon',tick:this.s.tick})
    for(let i=start;i<this.s.bombs.length;i++){
      const b=this.s.bombs[i]
      b.shooter=p.id;b.input=m.seq
      if(v?.miner)b.heavy=true
    }
  }
  action(id,m){
    const a=this.active.get(id),p=this.s.players[id],s=this.s
    check(a&&Number.isSafeInteger(m.seq)&&m.seq>a.seq,'Old message')
    a.seq=m.seq
    const v=s.fleet[p.seat],w=this.world(p.planet)
    const at=typeof m.target==='string'&&Object.hasOwn(s.fleet,m.target)?s.fleet[m.target]:null
    const sameSeat=(m.seat??null)===p.seat&&(!v||m.epoch===v.epoch)
    // A few samples can already be in flight while a seat change is saving.
    // Discard them without moving the new vehicle or interrupting the HUD.
    if(!sameSeat&&m.op==='input')return false
    check(sameSeat,'Seat changed')
    if(v?.lunar&&!['input','flight','take','hold','resume','rescue','appearance'].includes(m.op))
      throw Error('Disengage guidance before using local controls')
    if(fleetGuard(this,p,m)===false)return false
    if(m.op==='oasis')return oasisAction(this,p,a,m)
    if(m.op==='orbitCut')return orbitCut(this,p,m)
    if(m.op==='roadLights')return this.roadLamps.toggle(a,v,m.planet)
    if(m.op==='input'){
      check([m.move,m.strafe,m.lift,m.yaw,m.pitch??0].every(Number.isFinite),'Invalid controls')
      check(m.torch===undefined||typeof m.torch==='boolean','Invalid torch')
      if(a.held||v&&v.driver!==id||m.planet!==undefined&&m.planet!==p.planet)return false
      if(m.drillAim!==undefined){
        const ray=m.drillAim
        check(ray&&Number.isFinite(ray.yaw)&&Number.isFinite(ray.pitch)&&Math.abs(ray.pitch)<=Math.PI/2,'Invalid drill direction')
        if(!v&&!p.transit&&m.planet===p.planet&&p.y>=fieldAltitude&&a.until>=s.tick)
          this.extractors.aimDrill(id,ray.yaw,ray.pitch)
        else this.extractors.stopDrilling(id)
      }else if(this.extractors.drilling(id))this.extractors.stopDrilling(id)
      const cut=m.cut===true&&!!head(v?.kind||'Pilot')&&!p.transit&&!v?.task&&!v?.carrier&&!v?.docked&&!v?.lock&&!v?.inLock
      if(m.station!==undefined)check(v&&fortress(v)&&Number.isInteger(m.station)&&m.station>=0&&m.station<stations.length,'Invalid excavator station')
      // An older client can only use the bow. Neither client supplies an
      // origin or a reach, and a station change never resets nextCut.
      const station=v&&fortress(v)?m.station??(cut?0:undefined):undefined
      if((cut||!v)&&m.cutYaw!==undefined)check(Number.isFinite(m.cutYaw)&&Number.isFinite(m.cutPitch),'Invalid beam direction')
      // The steering lease also stops a held terrain cutter. A click on a
      // resource is a finite order, independent of subsequent steering.
      const expired=a.until<s.tick
      if(expired&&!a.lockInput)a.contact=undefined
      if(a.lockInput&&(m.cancelHarvest===true||p.transit||v?.task||v?.carrier||v?.docked||v?.lock||v?.inLock)){
        a.lockInput=a.press=a.lastCutter=a.contact=a.harvest=undefined
      }
      const pressed=cut&&(!a.input?.cut||(expired&&a.miningPress!==a.input.press)||a.input.seat!==p.seat||
        a.input.epoch!==v?.epoch||a.input.planet!==p.planet||a.input.station!==station)
      a.until=s.tick+7
      a.cruiseUntil=s.tick+25
      if(cut||station!==undefined)a.charge=null
      a.input={seq:m.seq,press:cut?(pressed?m.seq:a.input.press):undefined,cut,brake:m.brake===true||m.lift>0,seat:p.seat,epoch:v?.epoch,planet:p.planet,move:clamp(m.move,-1,1),strafe:clamp(m.strafe,-1,1),lift:clamp(m.lift,-1,1),yaw:m.yaw%(Math.PI*2),pitch:clamp(m.pitch??0,-1.5,1.5),boost:m.boost===true}
      if(v?.kind==='Kestrel'&&m.breakLunar===true)a.input.breakLunar=true
      // A pole crossing reverses the north axis. Inputs already in
      // flight still use the previous chart until the new pose arrives.
      if(v?.kind==='Kestrel'&&v.y>=fieldAltitude&&typeof m.pole==='boolean'&&m.pole!==!!v.pole){
        a.input.yaw=Math.PI-a.input.yaw
      }
      if(!v&&!p.transit){
        a.torch=m.torch===true
        a.pitch=Math.round(a.input.pitch*10000)/10000
      }
      // Camera parallax can change the firing angle without turning the hull.
      if(station!==undefined){
        a.input.station=station
        if(m.station===undefined){
          const delta=(m.cutYaw??m.yaw)-v.yaw
          a.input.yaw=Math.atan2(Math.sin(delta),Math.cos(delta))
          if(m.cutYaw!==undefined)a.input.pitch=clamp(m.cutPitch,-1.5,1.5)
        }
      }else if((cut||!v)&&m.cutYaw!==undefined){
        a.input.cutYaw=m.cutYaw%(2*Math.PI)
        a.input.cutPitch=clamp(m.cutPitch,-Math.PI/2,Math.PI/2)
      }
      // A sighted resource might already be gone when the server steps.
      // The client can inhibit a terrain cut, never nominate a hit.
      if(cut&&m.harvestOnly===true)a.miningPress=a.input.press
      // The ID only vetoes a stale sight. Verify the original ray on the
      // next tick and retain it separately from subsequent steering input.
      if(pressed&&m.harvestOnly===true&&typeof m.lockHarvest==='string'&&m.lockHarvest.length<=128){
        a.input.expected={id:m.lockHarvest,kind:m.lockKind}
        a.lockInput=a.input
        a.contact=a.harvest=undefined
      }else if(pressed)a.lockInput=undefined
      // A full click can arrive between consecutive 20 Hz steps. Keep
      // exactly its leading edge for the next step, never a queued hold.
      if(pressed)a.press={input:a.input,tick:s.tick+1}
      return false
    }
    if(m.op==='hold'||m.op==='flight')delete a.lunarGap
    if(m.op==='flight'&&v?.kind==='Kestrel'&&v.driver===id&&!v.cruise&&!v.task&&!v.lock){
      check(m.planet===undefined||m.planet===v.planet,'Planet changed')
      if(engageLunar(this,v,a,m)){
        a.cruiseUntil=s.tick+25
        a.input=neutral;a.until=0
        return true
      }
    }
    if(!['fire','drop','arm','roll','tool'].includes(m.op)){a.input=neutral;a.until=0;a.press=undefined;a.applied=undefined;a.lastCutter=undefined;a.lockInput=undefined}
    if(m.op==='tool')a.lockInput=undefined
    if(m.op==='hold'||m.op==='resume'){
      a.charge=null
      a.held=m.op==='hold'
      if(a.held)this.extractors.cancel(id)
      if(a.held&&v?.driver===id)hover(v)
      return false
    }
    if(m.op==='appearance'){
      check(typeof m.color==='string'&&/^#[0-9a-f]{6}$/i.test(m.color),'Invalid suit colour')
      check(m.flame==='auto'||flameNames.includes(m.flame),'Invalid engine colour')
      p.color=m.color
      p.flame=m.flame
      return true
    }
    if(m.op==='sky'){
      check(m.planet===p.planet,'Planet changed')
      check(!a.skyUntil||s.tick>=a.skyUntil,'Wait a moment')
      w.p.sky=adjustSky(w.p.sky,s.tick,m.key,m.value)
      a.skyUntil=s.tick+3
      return true
    }
    if(m.op==='cancel'&&v?.driver===id){
      if(v.kind==='Kestrel'&&v.task?.kind==='land'&&!v.task.dock){
        delete v.task
        hover(v)
        v.air=true
        return true
      }
      const ship=v.lock?s.fleet[v.lock]:v
      check(ship?.task?.cargo,'No transfer in progress')
      cancel(this,ship)
      return true
    }
    if(p.transit)throw Error('Wait for the pod to stop')
    if(m.op==='groundCall'){callGround(this,p,m);return true}
    if(m.op==='groundCancel'){cancelGround(this,p);return true}
    if(m.op==='shuttle'){ride(this,p,m.index);return true}
    if(m.op==='unloadATV'&&!v){
      const quad=behind(this,p,s.fleet[id+'-Kestrel'])
      check(quad,'Walk up your rear ramp')
      rollOut(this,p,quad);return true
    }
    if(v?.lock)throw Error('Tractor engaged · X cancels')
    if(v?.task&&!['exit','rescue'].includes(m.op))throw Error('Manoeuvre in progress')
    if(v?.inLock&&!['exit','rescue'].includes(m.op))throw Error('Lock transit in progress')
    if(stationAction(this,p,v,m,w,a)||industryAction(this,w,p,m,a))return true
    if(m.op==='charge'){
      check(v&&v.driver===id&&(fortress(v)||v.kind==='Base')&&v.tool!==2,'Cannon only')
      a.charge??={tick:s.tick,epoch:v.epoch}
      return false
    }
    if(m.op==='removePoint'&&!v){
      const slot=p.points?.findIndex(q=>q&&distance(p,q)<4&&Math.abs(q.y-p.y)<4)??-1
      check(slot>=0,'Stand by a portal first')
      p.points[slot]=null
    }else if(m.op==='lift'&&!v){
      const ark=s.fleet.meridian,{x,z}=local(ark,p)
      check(hangar(ark,p)&&Math.hypot(x-116,z-233)<12,'Move to the Meridian lift')
      const deck=p.y-ark.y
      p.y=ark.y+(deck<85?88:deck<113?116:20)
      a.boots=undefined
      p.flare=0;p.jet=false;p.vy=0
    }else if(m.op==='jet'&&!v){
      check(!p.swim,'Surface before using the jetpack')
      p.flare=0;p.jet=!p.jet;p.vy=0
      if(p.bootSurface)Object.assign(p,releaseBoot(p,p.bootSurface))
      else if(p.jet)p.y+=.45
    }else if(m.op==='portal'&&!v){
      const slot=p.points?.findIndex(q=>q&&distance(q,p)<4&&Math.abs(p.y-q.y)<4)??-1
      const to=p.points?.[1-slot]
      check(slot>=0&&to?.planet===p.planet&&this.safe(to,p),'Stand beside a linked portal')
      Object.assign(p,pos(to),{jet:false,flare:0,swim:false,vy:0})
      delete p.bootSurface
      a.boots=undefined
    }else if(m.op==='savePoint'&&!v){
      check([0,1].includes(m.slot)&&this.safe(p,p),'Choose a safe warp point')
      p.points??=[null,null];p.points[m.slot]=pos(p)
    }else if(m.op==='returnPoint'&&!v){
      const q=p.points?.[m.slot]
      check([0,1].includes(m.slot)&&q?.planet===p.planet&&this.safe(q,p),'Warp point unavailable')
      Object.assign(p,q,{vy:0,jet:false,flare:0,swim:false})
      delete p.bootSurface
      a.boots=undefined
    }else if(m.op==='fire'){if(!a.input?.cut||a.until<s.tick)this.fire(p,v,m)}
    else if(m.op==='board')this.board(p,at)
    else if(m.op==='exit'&&v){
      check(!v.task||v.driver!==id,'Wait for the manoeuvre to finish')
      this.exit(p,v)
    }
    else if(m.op==='take'&&v)this.take(p,v)
    else if(m.op==='rescue'){
      if(v)this.exit(p,v,true)
      this.rescue(p)
    }else if(m.op==='recall'&&!v){
      check(m.planet===undefined||m.planet===p.planet,'Planet changed')
      check(m.target===undefined||at?.miner&&at.owner===id,'Select your own miner')
      this.recall(p,at??s.fleet[id+'-Kestrel'],w)
    }else if(m.op==='beacon'&&!v){
      check(this.safe(p,p),'Choose dry ground')
      p.beacon=p.beacon&&distance(p,p.beacon)<3?null:pos(p)
    }else if(m.op==='collect'&&!v){
      const reason=this.collect(p)
      check(reason===null,reason||'Move within 5 m of a relic')
    }else if(m.op==='dig'&&!v){
      check(s.tick>=p.cooldown,'Tool charging')
      const q=offset(p,11)
      check(p.planet||distance(q,point(15,33))>24,'Home landing area')
      if(!w.cut(q.x,q.z,13))check(w.dig(q.x,q.z,9,6),'Base protected')
      p.cooldown=s.tick+7
    }else{
      check(v&&v.driver===id,'Driver only')
      if(m.op==='tool'&&(mech(v.kind)||fortress(v)||v.kind==='Base'||v.kind==='Rail')){
        check([0,1,2].includes(m.tool),'Invalid tool')
        a.charge=null;v.tool=m.tool
      }else if(m.op==='shield'&&v.kind==='Kestrel'){
        check(!v.air&&!v.spool&&!v.task&&!v.docked,'Land before switching the shield')
        check(!(v.fieldUntil>s.tick),'Emitter cycling')
        v.shield=!v.shield;v.manualShield=true;v.fieldUntil=s.tick+12
      }else if(m.op==='flight'&&v.kind==='Kestrel'){
        check(m.planet===undefined||m.planet===v.planet,'Planet changed')
        const assisted=!!v.lunar
        if(v.cruise)hover(v)
        else{v.cruise=true;a.cruiseUntil=s.tick+25}
        return assisted
      }else if(m.op==='roll'&&v.kind==='Kestrel'){
        check(m.direction===1||m.direction===-1,'Invalid roll')
        check(v.y>Math.max(w.floor(v.x,v.z),w.water(v.x,v.z))+18,'Climb above 18 m to roll')
        check(v.rollStart==null||s.tick-v.rollStart>=22,'Already rolling')
        v.rollStart=s.tick;v.rollDirection=m.direction
        return false
      }else if(m.op==='retrieve'&&(heavy(v.kind)||isRoad(v.kind)))retrieve(this,p,v)
      else if(m.op==='dock'&&(v.kind==='Kestrel'||fortress(v)))dock(this,v)
      else if(m.op==='summon'&&(v.kind==='Kestrel'||fortress(v))){
        check(v.planet!==MOON,'Meridian stays outside lunar space')
        const ark=s.fleet.meridian
        check(v.y>=1500&&ark.planet!==v.planet,'Climb to orbit first')
        check(this.parked(ark)&&!values(s.fleet).some(o=>o.docked===ark.id||o.task?.dock===ark.id)&&
          !values(s.players).some(q=>!q.seat&&(hangar(ark,q)||onMeridianRoof(ark,q))),'Meridian in use')
        recallWater(this,ark,v.planet)
        Object.assign(ark,point(42,-1780,v.planet,17980))
        this.carry(ark)
      }else if(m.op==='warp'){
        check((aircraft(v)||v.docked)&&v.y>=1500&&p.planet!==m.planet,'Climb to 1,500 m and select another world')
        check(Number.isInteger(m.planet)&&m.planet>=0&&m.planet<MOON,'Unknown planet')
        check(p.planet!==MOON,'Fly to Home before chart travel')
        const carrier=v.docked?s.fleet[v.docked]:v
        if(carrier.kind==='Meridian'){
          check(!carrier.driver||carrier.driver===id,'Meridian pilot controls travel')
          check(!values(s.fleet).some(o=>o.task?.dock===carrier.id||o.task?.kind==='depart'),'Wait for docking traffic')
          this.world(m.planet)
          const before=pos(carrier)
          carrier.planet=m.planet
          transport(this,carrier,before)
        }else{
          const q=this.freePort(m.planet)
          // Reserve the usual clear arrival column, but leave the pilot
          // in orbit. Everyone aboard and all stored craft follow below.
          hover(v)
          Object.assign(v,q,{y:arrivalAltitude,air:true,afloat:false,shield:false,pole:false})
        }
        carrier.transfer=s.nextId++;carrier.epoch++;this.carry(carrier)
      }else if(m.op==='land'&&(v.kind==='Kestrel'||mech(v.kind)||fortress(v))){
        check(!v.docked,'Already in the hangar')
        const q=pos(v),ship=v.kind==='Kestrel',belt=ship&&v.y>=fieldAltitude
        // A client can nominate a shelf, never a pad, flight path or duration.
        // Unqualified commands from older pilots still prefer local shelves.
        if(m.asteroid!==undefined)check(belt&&typeof m.asteroid==='string'&&
          (m.planet===undefined||m.planet===v.planet),'Selected landing shelf unavailable')
        if(v.planet===MOON&&ship){
          check(m.planet===undefined||m.planet===MOON,'Planet changed')
          check(!a.held&&v.air,'Lift clear before landing')
          if(approachBeacon(this,v,hover))return true
        }
        if(belt&&approachShelf(this,v,m.asteroid))return true
        const room=w.passage(v.x,v.y,v.z)
        q.y=Math.max(room?.water??w.water(v.x,v.z),
          ship||mech(v.kind)?this.ground(belt?{...q,y:fieldAltitude-1}:v):w.floor(v.x,v.z))
        if(belt)check(!hullBlocked(v.planet,v,q,v.yaw,v.yaw,s.asteroids),'Clear the approach before landing')
        if(ship&&q.y<fieldAltitude&&room){
          q.y=landingFloor(w,v,q.y)
          check(q.y<=v.y+.1&&clearPath(w,v,q,0,0),'Clear both wings before landing')
        }
        check(!w.prospect.blocksHull(v.kind,q.x,q.y,q.z,q.yaw,v),'Clear the rock formation before landing')
        if(ship&&v.planet===MOON)check(!lunarBusy(this,v,q),'Choose a clear pad or open ground')
        check(!landingBusy(this,v,q),'Landing area occupied')
        check(!mech(v.kind)||this.ground(q)>=q.y-1,'Land on solid ground')
        if(ship){
          check(q.y<=v.y+.1,'Clear the approach before landing')
          approach(this,v,q,'land',Math.max(.05,descentDuration(v.y-q.y)),{soft:true})
        }else approach(this,v,q,'land',1.6+Math.min(6,Math.abs(v.y-q.y)/85))
      }else if((m.op==='load'||m.op==='deploy')&&v.kind==='Kestrel'&&!v.miner){
        // A never-used personal vehicle has a dedicated slot but no world
        // entity. Materialise it only if the first drop can actually start.
        const kind=!at&&m.op==='deploy'&&v.owner===id&&garageKinds.find(k=>m.target===garageId(id,k))
        const cargo=kind?{...craft(m.target,kind,pos(v),id),carrier:v.id}:at
        startBeam(this,p,v,cargo,m.op==='load',m.enter===true)
        if(kind)s.fleet[cargo.id]=cargo
      }else if(m.op==='arm'&&['surface','seabed'].includes(m.mode))v.mode=m.mode
      else if(m.op==='drop'){
        check(s.tick>=p.cooldown,'Weapon cooling')
        check(v.kind==='Kestrel','Kestrel only')
        const q=pos(v),power=70
        check(p.planet||distance(q,point(15,33))>power+15,'Home landing area')
        p.cooldown=s.tick+16
        s.bombs.push({...q,id:s.nextId++,y:v.y+3,mode:v.mode,power,sub:false,velocity:28,shooter:p.id,input:m.seq})
      }else throw Error('Action unavailable')
    }
    return true
  }

  items(id){
    if(id===MOON)return []
    const w=this.world(id),taken=new Set([...this.s.gallery,...values(this.s.fleet).flatMap(v=>v.items)])
    return (id===6?dives:[[-124,96],[205,-163],[424,314]]).map(([x,z],i)=>({
      ...point(x,z,id,(id===6?w.terrain.height(x,z):Math.max(w.floor(x,z),w.water(x,z)))+1),id:id+'-'+i,index:i
    })).filter(q=>!taken.has(q.id))
  }
  recover(id){
    const v=this.s.fleet[id],parent=this.s.fleet[v?.carrier]
    check(v&&!v.owner&&parent&&this.parked(parent)&&!this.active.has(parent.owner),'Shared vehicle in use')
    const q=v.kind==='Anchor'?point(0,4100,0,.6):this.freePort(0)
    check(!values(this.s.fleet).some(o=>!o.carrier&&distance(q,o)<12),'Berth blocked')
    Object.assign(v,q,{carrier:null})
    this.s.recovery={vehicle:v.id,from:parent.id,tick:this.s.tick}
  }
  moveDeck(before,after,carried){moveDeck(this,before,after,carried)}
  excavate(t,a){
    if(!a)return
    const tap=a.press?.tick===this.s.tick?a.press.input:undefined
    a.press=undefined
    const lock=a.lockInput
    const input=lock??(a.input?.cut?a.input:tap)
    if(!input?.cut||a.held||(!lock&&a.until<this.s.tick)||t.planet!==input.planet||
      (t.kind?(input.seat!==t.id||t.epoch!==input.epoch):input.seat!==null)){
      a.lockInput=undefined
      return
    }
    if(input.expected&&!lock)return
    const kind=t.kind||'Pilot',w=this.world(t.planet)
    const pose=cutterPose(kind,t,input.cutYaw??input.yaw,input.cutPitch??input.pitch,input.station,t.yaw)
    const actor=this.s.players[t.kind?t.driver:t.id]
    const kit=miningModifiers(kind==='Pilot'?actor.handGear:kind==='Kestrel'?t.gear:undefined)
    if(lock)pose.reach*=kit.reach
    // The first eligible step cuts immediately. Tapping, releasing or
    // switching seats cannot bypass the tool's repeat interval.
    if(tap){a.contact=undefined;a.harvest=undefined}
    const tracking=lock&&a.harvest?followHarvest(pose,a.harvest,this.s.tick/20):'ready'
    if(lock&&(tracking==='lost'||a.harvest?.finished&&this.s.tick>=a.lastCut+harvestTicks)){
      a.lockInput=a.lastCutter=a.contact=a.harvest=undefined
      return
    }
    if((!a.harvest?.finished||!lock)&&tracking==='ready'&&this.s.tick>=(a.nextCut??0)){
      const interval=miningTicks(kit.speed)
      const expected=lock&&(a.harvest?.next??a.harvest??lock.expected)
      const result=cutResource(this,w,actor,pose,a,input.press,expected,interval/20)
      a.harvest=pose.harvest
      a.nextCut=this.s.tick+(a.harvest?interval:3)
      if(result==='cut'){a.lastCut=this.s.tick;a.strike=pose.strike;a.strikeRevision=w.p.revision}
      a.contact=result
    }
    const ready=a.contact!==undefined
    const blocked=a.contact&&a.contact!=='cut'?a.contact:undefined
    const cutter={...pose,id:t.id,epoch:t.epoch,planet:t.planet,ready,press:input.press,
      contact:a.contact==='cut',strike:a.contact==='cut'?a.strike:undefined,
      harvest:a.contact==='cut'?a.harvest:undefined,blocked}
    if(cutter.contact){
      cutter.hitTick=a.lastCut;cutter.revision=a.strikeRevision
      if(a.lastCut===this.s.tick)a.lastCutter=cutter
    }
    this.cutters.push(cutter)
    if(blocked){
      if(lock){a.lockInput=a.lastCutter=undefined;return}
      return 0
    }
    const ahead=w.terrain.height(pose.x+pose.dx*pose.reach,pose.z+pose.dz*pose.reach)
    if(ahead>t.y-pose.below||this.s.tick-a.lastCut<8||w.passage(t.x,t.y,t.z))return ready?pose.speed:0
  }
  motion(p,v,a){
    const t=v||p,w=this.world(t.planet),drive=a&&!a.held&&a.until>=this.s.tick?a.input:neutral
    const air=v&&aircraft(v),boat=['Anchor','Bubble'].includes(v?.kind)
    if(!v&&p.stun>this.s.tick)return
    if(drive!==neutral&&drive.seq!==undefined){
      if(drive.seat!==(v?.id??null)||drive.epoch!==v?.epoch||drive.planet!==t.planet)return
      a.applied={seq:drive.seq,tick:this.s.tick}
    }
    if(v?.kind==='Base'){v.aim=drive.yaw??v.aim;v.elevation=drive.pitch??v.elevation;return}
    if(v?.kind==='Kestrel'&&guidedFlight(this,v,a,drive,hover))return
    // A landed ship rides moveDeck, including during a descent over water.
    // Leave the ordinary spool and flight solver in charge of takeoff.
    if(v?.kind==='Kestrel'&&!v.air&&!v.cruise&&!drive.move&&!drive.strafe&&drive.lift<=0){
      if(v.pad){
        hover(v)
        this.excavate(t,a)
        this.carry(v)
        return
      }
      const pad=findBerth(values(this.s.fleet),v)
      if(pad){
        hover(v)
        v.y=this.s.fleet[pad.deck].y+pad.y
        v.afloat=false
        this.excavate(t,a)
        this.carry(v)
        return
      }
    }
    const steering=v&&fortress(v)
    const tracked=steering&&!v.air&&drive.lift<=0&&w.water(t.x,t.z)-w.floor(t.x,t.z)<=1.35
    if(steering&&(!tracked||drive===neutral||v.ramp||v.rampUntil>this.s.tick))v.trackSpeed=0
    const track=tracked&&drive!==neutral?tracks(v,w,drive,.05):null
    if(steering&&(drive.move||drive.strafe||drive.lift)){
      if(v.rampUntil>this.s.tick)return
      if(v.ramp){
        if(rampOccupied(this,v))return
        v.ramp=false;v.rampUntil=this.s.tick+16;return
      }
      v.movingUntil=this.s.tick+4
    }
    // Road vehicles run their own solver. Tracked fortresses use surface grip.
    const dt=.05
    let {yaw,c,sn,dx,dz,climb}=displacement(t,drive,steering,track)
    if(steering)v.trackSpeed=0 // Failed clearance leaves the brakes applied.
    if(v?.kind==='Kestrel'){
      // F is a mode switch, independent of the 350 ms steering lease.
      // Brief gaps fly level without boost. Park on a longer stall, then
      // resume automatically on fresh input. Explicit holds still cancel F.
      if(!a||a.held)hover(v)
      const cruise=v.cruise&&this.s.tick<=a.cruiseUntil
      const turn=Math.atan2(Math.sin(yaw-v.yaw),Math.cos(yaw-v.yaw))/dt
      v.bank=clamp(turn*.3-(cruise?0:drive.strafe*.16),-.41,.41)
      if(drive===neutral){
        // An expired input lease is a safety stop, not a pilot easing off.
        v.vertical=v.side=0
        if(!cruise)v.velocity=0
      }
      const ark=this.s.fleet.meridian
      const cutting=v.pipe?.open||v.pipe?.length>0||drive.cut||a?.lockInput||a?.press?.tick===this.s.tick||this.extractors.pulling(v.driver)
      const flight=flightMotion(v,drive,cruise,ark.planet===v.planet?ark.y+20:18000,cutting)
      climb=flight.climb
      const side=v.side,forward=flight.forward
      dx=dt*(c*side-sn*forward);dz=-dt*(sn*side+c*forward)
      if(!cruise||drive.lift){
        const scale=manualScale(v.planet,v,Math.hypot(dx,dz,climb)/dt)
        dx*=scale;dz*=scale;climb*=scale
      }
      // Hold station over a narrow pond while the intake is deployed.
      if(!v.pipe&&v.planet!==MOON&&v.air&&a&&!a.held&&!v.task&&a.until>=this.s.tick){
        const cross=drift(w.terrain.seed,radii[t.planet],t.x,t.z,this.s.tick*.05,w.p.sky.wind,
          t.y-Math.max(w.terrain.height(t.x,t.z),w.water(t.x,t.z)),t.y)
        dx+=dt*cross.x;dz+=dt*cross.z
      }
    }
    // Retain momentum on snow only while there is a live steering lease.
    const grip=t.planet===2&&!air&&!boat&&!track&&!t.swim?w.local.grip(t.x,t.y,t.z):1
    if(a&&drive!==neutral&&grip<1){
      const k=1-Math.exp(-dt*12*grip)
      const last=a.snow?.actor===t?a.snow:{dx:0,dz:0}
      dx=last.dx+(dx-last.dx)*k;dz=last.dz+(dz-last.dz)*k
      a.snow={actor:t,dx,dz}
    }else if(a)a.snow=undefined
    const feed=this.excavate(t,a)
    if(feed!==undefined){
      const f=Math.min(1,feed*dt/Math.max(.001,Math.hypot(dx,dz,climb)))
      dx*=f;dz*=f;climb*=f
      if(v?.kind==='Kestrel'){v.velocity*=f;v.side*=f;v.vertical*=f}
    }
    const q={...pos(t),...canonical(t.x+dx,t.z+dz,radii[t.planet]),yaw}
    if(v?.kind==='Kestrel'&&t.y>=fieldAltitude&&Math.abs(t.z+dz)>radii[t.planet]*Math.PI/2){
      q.yaw=Math.PI-yaw
      q.pole=!v.pole
    }
    if(!v&&p.y>=fieldAltitude){
      // Test the intended step against the actual mesh before the ordinary
      // vertical floor and ceiling can clamp it to the hull approximation.
      const speed=p.vy||0
      const vy=p.jet?climb/dt:
        Math.max(-191,speed-dt*(speed< -7?21*(1-(speed/191)**2):18))
      const to={...q,y:Math.min(orbitCeiling,p.y+dt*vy)}
      const boots=bootStep(t.planet,this.s.asteroids,p,to,p.bootSurface,{...drive,yaw,vy,jet:p.jet},dt)
      if(boots){
        const same=a.boots&&a.bootPlanet===p.planet
        const material=boots.bootSurface?'step':boots.jet?'jet':'air'
        const walking=p.bootSurface&&boots.bootSurface
        const foot=stride(same?a.stride:undefined,material,walking?dx:0,walking?dz:0,yaw,dt)
        if(!same)a.bootEpoch=++this.gaitEpoch
        a.boots=packStride(a.bootEpoch,foot)
        a.bootPlanet=p.planet;a.bootFloor=undefined;a.bootDrop=0;a.stride=foot
        Object.assign(p,boots,{yaw,swim:false,flare:0})
        return
      }
    }
    const tunnel=w.passage(q.x,q.y,q.z)
    const support=v?undefined:{}
    const floor=!v||mech(v.kind)?this.ground(q,true,{support,from:t},tunnel?.bottom):tunnel?.bottom??w.floor(q.x,q.z),water=w.roomWater(q.x,q.y,q.z,tunnel?.water??w.water(q.x,q.z))
    // A low arch above open ground blocks the hull. Treating its underside
    // as a tunnel ceiling would push a tall vehicle below the terrain.
    const roof=tunnel?.top??(v?Infinity:q.y>=fieldAltitude?
      asteroidRoof(q.planet,q.x,q.y+.65,q.z,this.s.asteroids):
      Math.min(meridianCeiling(this.s.fleet.meridian,t,q),w.prospect.roof(q.x,q.y,q.z)))
    if(!v&&roof<floor+2)return
    const underground=tunnel||t.y<w.terrain.height(t.x,t.z)||w.passage(t.x,t.y,t.z)||
      (v?.kind==='Kestrel'&&t.y<w.terrain.height(q.x,q.z)-5)
    if(underground&&floor>t.y+4)return
    if(v?.kind==='Meridian'){
      if(values(this.s.fleet).some(o=>o.task?.dock===v.id||o.task?.kind==='depart'))return
      q.y=clamp(t.y+climb,16000,21000)
      if(dx||dz||climb)transport(this,{...q,id:v.id},v)
    }else if(air){
      let base=Math.max(water,v.kind==='Kestrel'?this.ground(q):floor)
      const clearance=v.spool===1&&(v.cruise||drive.move||drive.strafe||drive.lift>0)?
        Math.min(4,Math.max(0,t.y-base)+dt*Math.min(4,Math.abs(v.velocity)+Math.abs(v.side)+Math.abs(v.vertical))):0
      if(underground){
        if(v.kind==='Kestrel'&&!v.air&&!clearance&&climb===0){
          const support=landingFloor(w,v,base)
          if(support<=t.y+.1)base=support
        }
        if(roof<base+clearance+9||base>t.y+3)return
        if(climb<0&&v.kind==='Kestrel'){
          base=landingFloor(w,{...q,y:t.y},base)
          if(base>t.y+.1||roof<base+clearance+9)return
        }
      }
      q.y=clamp(t.y+climb,base+clearance,Math.min(orbitCeiling,roof-9))
      if(t.y>=fieldAltitude&&t.air&&base>=fieldAltitude)q.y=Math.max(q.y,base+3)
      if(t.y<=base+.3&&!clearance&&drive.lift<=0)q.y=base
      if(underground){
        v.bank=0
        if(dx||dz||q.y!==t.y||yaw!==t.yaw){
          const collision=steerGallery(w.solid.bind(w),v,q)
          if(collision){
            const {pose,hit}=collision
            if(a){
              if(this.s.tick-(a.wallTick??-Infinity)>7)
                this.events.push({...hit,type:'wingBump',planet:v.planet,ship:v.id,id:this.s.nextId++,tick:this.s.tick})
              a.wallTick=this.s.tick
            }
            // Cancel only the rejected momentum. The pilot can back off
            // immediately or continue parallel to the wall while cutting.
            if(q.x!==pose.x||q.z!==pose.z){
              const x=(pose.x-v.x)/dt,z=(pose.z-v.z)/dt
              v.side=c*x-sn*z
              v.velocity=-(sn*x+c*z)
            }
            if(q.y!==pose.y)v.vertical=0
            Object.assign(q,pose)
            if(q.x!==t.x+dx||q.z!==t.z+dz){
              const room=w.passage(q.x,q.y,q.z)
              base=Math.max(this.ground(q),w.roomWater(q.x,q.y,q.z,room?.water??w.water(q.x,q.z)))
              if(q.y<base-.01)return
            }
          }
        }
      }
      // Commit flight state together with the pose, after collision tests.
      q.air=q.y>base+.35
      if(!q.air&&!clearance&&drive.lift<=0&&!drive.move&&!drive.strafe&&!v.cruise){
        v.vertical=v.spool=v.velocity=v.side=0
        v.boost=false
      }
      q.afloat=!q.air&&q.y<fieldAltitude&&water>floor+.35
    }else if(v?.kind==='Bubble'){
      v.lightPitch=drive.pitch??v.lightPitch
      // Test the hull after applying the surface current below.
    }else if(boat){
      const bottom=tunnel?.bottom??w.terrain.height(q.x,q.z)
      // A new open channel fills from below. Sample the keel column
      // even while the bow is in a still-dry cell above its waterline.
      const channel=tunnel&&roof===Infinity
      const level=channel?w.passage(q.x,bottom+.1,q.z)?.water??water:water
      if(level-bottom<1.5)return
      const top=channel?level:floor>bottom?Math.min(water,floor-5):w.surface(q.x,q.z,this.s.tick)
      if(top-bottom<1.5)return
      if(v.kind==='Anchor'&&floor>bottom)return
      q.y=top
    }else if(v&&(fortress(v)||mech(v.kind))){
      const base=Math.max(floor,water)
      const powered=drive.lift!==0||v.air
      if(!powered&&floor>t.y+4)return
      if(!powered&&water-floor>1&&mech(v.kind))return
      q.y=powered?clamp(t.y+drive.lift*dt*(fortress(v)?48:22),base,20000):base
      q.air=q.y>base+.08
      v.lifting=drive.lift>0
      if(drive.station===undefined){v.aim=drive.yaw??v.aim;v.elevation=drive.pitch??v.elevation}
    }else if(!v){
      const bed=tunnel?.bottom??w.terrain.height(q.x,q.z)
      const under=p.swim&&water-bed>1&&t.y<water-2&&floor>bed
      const swim=water>bed+1.1&&(floor<water||under)&&t.y<=water+.15
      p.swim=swim
      if(swim){
        p.flare=0;p.jet=false;p.vy=0
        const rise=drive.lift*6+(drive.pitch||0)*drive.move*3
        q.y=clamp(t.y+rise*dt,bed,under?water-2.5:water-.85)
        if(drive.lift>0&&!under&&q.y>=water-.86){q.y=water+.4;p.jet=true;p.swim=false}
      }else if(flare(p,q,drive,floor,water,climb/dt)){
        // The pack owns the vertical axis through the short hover and drop.
      }else if(p.jet){
        q.y=clamp(t.y+climb,floor,orbitCeiling)
        if(q.y<=floor+.01&&climb<=0)p.jet=false
      }else{
        if(floor>t.y+1.6)return
        const jump=t.y<=floor+.01&&drive.lift>0
        // Game-scale drag. Thin air permits a fast dive, then denser
        // air near terrain eases the descent. Keep ordinary jumps unchanged.
        const h=t.y-Math.max(floor,water)
        const terminal=clamp(72+h*.01,72,191)
        const vy=p.vy||0
        p.vy=jump?6:vy-dt*(vy< -7?21*(1-(vy/terminal)**2):18)
        q.y=Math.max(floor,t.y+dt*p.vy)
        if(water>floor+1.1&&q.y<=water+.15){
          q.y=Math.max(q.y,water-1.15);p.swim=true;p.vy=0
        }else if(q.y<=floor+.01)p.vy=0
      }
    }

    if(!air&&!tunnel&&(boat||!v&&water>floor+1)&&(!v||a&&!a.held)){
      const current=(x,z)=>{const h=w.water(x,z);return h<=-1000?water:h}
      const drift=w.local.owns(q.x,q.z)?w.local.current(q.x,q.z):null
      const x=q.x+dt*(drift?.u??clamp((current(q.x-4,q.z)-current(q.x+4,q.z))*2,-2,2))
      const z=q.z+dt*(drift?.v??clamp((current(q.x,q.z-4)-current(q.x,q.z+4))*2,-2,2))
      if(w.water(x,z)>w.floor(x,z)){q.x=x;q.z=z}

    }
    if(v?.kind==='Bubble'){
      if(!divePath(w,v,q,climb,this.s.tick)){
        // A bank ahead must not disable a vertical escape or a dive in place.
        Object.assign(q,pos(v))
        if(!climb||!divePath(w,v,q,climb,this.s.tick))return
      }
    }else if(steering&&underground){
      // Keep the antenna and bridge inside the excavated void. Never
      // lower an old parked vehicle to make it fit a legacy ceiling.
      q.y=Math.min(q.y,Math.max(t.y,roof-38))
      if((dx||dz||q.y!==t.y||q.yaw!==t.yaw)&&!fitsGallery(t,t.yaw,q,q.yaw,(x,y,z)=>w.rock(x,y,z)))return
    }else if(Number.isFinite(roof)&&!air){
      q.y=Math.min(q.y,roof-(v?9:2))
    }
    if(!v&&underground){
      if(q.y<floor-.01||roof-floor<2)return
      if(q.y>=roof-2)p.vy=Math.min(0,p.vy||0)
      const n=Math.ceil(Math.hypot(dx,dz,q.y-t.y))
      for(let i=1;i<=n;i++){
        const f=i/n,x=t.x+dx*f,z=t.z+dz*f
        if(w.solid(x,t.y+(q.y-t.y)*f+1.7,z))return
      }
    }
    if(w.prospect.obstructs(q.x,q.y,q.z,v?2:.4,v?4:1.7)&&
      !w.prospect.obstructs(t.x,t.y,t.z,v?2:.4,v?4:1.7))return
    if(machinery(w.p,{...q,y:q.y+1},v?2:.4)&&!machinery(w.p,{...t,y:t.y+1},v?2:.4))return
    if(w.p.modules?.length&&moduleBlocked(w.p.modules,q.x,q.y,q.z,v?2:.4,v?4:1.7))return
    if(v?.kind==='Anchor'&&!tunnel){
      if(!sweep(0,t,t.yaw,q.x,q.z,q.yaw,(x,z)=>w.water(x,z)-w.floor(x,z)>=.77))return
      q.y=w.surface(q.x,q.z,this.s.tick)
    }
    if(!v&&walkerBlocked(q.planet,q.x,q.y,q.z,.4,1.75,this.s.asteroids))return
    if(v?.kind==='Kestrel'&&(tankerBlocked(this,v,q)||hullBlocked(t.planet,t,q,t.yaw,q.yaw,this.s.asteroids))||
        w.prospect.blocksHull(v?.kind??'Pilot',q.x,q.y,q.z,q.yaw,t)){
      if(v?.kind==='Kestrel')v.velocity=v.side=v.vertical=v.orbit=0
      return
    }
    if(boat&&!tunnel&&t.y>=water-3&&(dx||dz)){
      const distance=Math.hypot(dx,dz)
      if(w.solver)w.solver.wake(t.x,t.z,t.yaw,distance*.04)
      else if(w.local.owns(t.x,t.z))w.local.disturb(t.x,t.z,distance)
      else w.flow?.push(t.x,t.z,t.yaw,distance*.04)
    }
    if(track){
      v.trackSpeed=-(dx*sn+dz*c)/dt
      if(Math.abs(v.trackSpeed)>.1)v.movingUntil=this.s.tick+4
    }
    if(v&&fortress(v))this.moveDeck(v,q)
    // Deck transport already ran. Only a successful move can advance the
    // boots, never a rejected collision, world wrap or passive water drift.
    if(!v&&a){
      const same=a.boots&&a.bootPlanet===p.planet
      // Gravity can trail a ramp for a few ticks. Reach down only from an
      // existing stance on a continuous slope, never from a jump or ledge.
      const gap=q.y-floor
      const reachable=same&&gap>0&&gap<=.6&&p.vy<0&&a.bootFloor!==undefined&&
        a.bootFloor-floor<=Math.hypot(dx,dz)*.8+.01
      const material=p.jet?'jet':p.swim?'swim':gap>.01&&!reachable?'air':
        bootSurface(support.deck,water>q.y+.08,p.planet===2&&grip<1,!!tunnel||support.rock,
          p.planet===0?biome(q.x,q.z):p.planet===5?'Woodland':'')
      const foot=stride(same?a.stride:undefined,material,dx,dz,yaw,dt,q.y-t.y)
      if(!same)a.bootEpoch=++this.gaitEpoch
      a.bootFloor=material==='air'||p.swim||p.jet?undefined:floor
      const drop=reachable?gap:0
      if(a.stride!==foot||a.bootDrop!==drop)a.boots=packStride(a.bootEpoch,foot,drop)
      a.bootDrop=drop
      a.stride=foot
      a.bootPlanet=p.planet
    }
    if(v?.kind==='Kestrel'&&v.planet===MOON){
      // Keep manual descents and unassisted pickups off reserved decks.
      // The parked pilot can always lift away, including after revocation.
      if(lunarObstruction(w.p.modules,q,v.pad)&&!lunarObstruction(w.p.modules,v,v.pad)){
        v.velocity=v.side=v.vertical=0
        return
      }
      // The first centimetres of lift precede the air threshold. Release
      // the berth before this tick's checkpoint as soon as the hull moves.
      if(v.pad&&(q.air||q.x!==v.x||q.y!==v.y||q.z!==v.z))delete v.pad
    }
    if(v&&repel(this,v,q))return
    if(q.pole!==undefined&&drive!==neutral)drive.yaw=q.yaw
    Object.assign(t,q)
    if(v)this.carry(v)
  }
  impact(b){
    const w=this.world(b.planet)
    if(b.launch>this.s.tick)return false
    if(b.mode==='plasma'&&b.remaining!=null){
      // Sweep in short segments so a fast shot cannot tunnel through a ridge.
      const length=Math.min(b.remaining,b.velocity*.05),n=Math.ceil(length/2)
      for(let i=0;i<n;i++){
        const r=length/n,previous=voidKey(b.x,b.y,b.z),from={x:b.x,y:b.y,z:b.z}
        b.x-=r*Math.cos(b.pitch)*Math.sin(b.yaw);b.z-=r*Math.cos(b.pitch)*Math.cos(b.yaw)
        b.y+=r*Math.sin(b.pitch);b.remaining-=r
        if(b.y>21700&&b.source==='Kestrel'&&strike(this,b,from))return true
        if(intercept(this,w,b,from,b))return true
        if(hitGuard(this,b,2.55)){
          this.events.push({...b,type:'impact',tick:this.s.tick})
          return true
        }
        const tunnel=w.passage(b.x,b.y,b.z)
        const rock=w.solid(b.x,b.y,b.z)
        const h=tunnel?.water??w.water(b.x,b.z)
        const ice=w.ice(b.x,b.z)>w.terrain.height(b.x,b.z)
        const submerged=b.source==='Bubble'&&b.origin.y<w.water(b.origin.x,b.origin.z)
        if(rock||!submerged&&b.y<=h||ice&&b.y<=w.floor(b.x,b.z)){
          const protectedArea=!b.planet&&distance(b,point(15,33))<=b.power+15
          const wet=!rock&&b.y<=h&&!ice
          const bore=rock&&(w.cells.has(previous)||b.y<w.terrain.height(b.x,b.z)-3||
            b.pitch>-.85&&(b.origin?.y<w.terrain.height(b.x,b.z)-6||
              w.terrain.height(b.x-5*Math.sin(b.yaw),b.z-5*Math.cos(b.yaw))>b.y+4))
          const y=wet?h:bore?b.y:w.floor(b.x,b.z)
          this.events.push({...b,y,ice:ice&&!bore,type:wet?'steam':'impact',tick:this.s.tick})
          if(!wet&&!protectedArea&&!w.prospect.solid(b.x,b.y,b.z))this.contacts.push(()=>{
            const surface={x:b.x,z:b.z,y:w.floor(b.x,b.z)}
            if(ice&&!bore)w.fires.ice(b.x,y,b.z)
            if(b.arc){
              // Preserve the existing gameplay lockout and recovery timer.
              // A repeated pulse can refresh the visual without digging again.
              const burns=w.p.burns??=[]
              if(burns.some(o=>o.until>this.s.tick&&Math.hypot(o.x-b.x,o.z-b.z)<3)){
                if(!ice&&!bore)w.fires.arc(b.x,surface.y,b.z)
                return
              }
              burns.push({x:b.x,y,z:b.z,until:this.s.tick+180})
              if(burns.length>48)burns.shift()
            }
            if(bore)w.drill(b)
            // Contacts are resolved after the volley has been swept. If the
            // first barrel already opened the shelf, the second still hit
            // ice. It cannot reach the seabed through that new opening.
            else if(!w.cut(b.x,b.z,b.power)&&!ice){
              // Both impacts are visible. As in solo, overlapping pulses
              // in a volley share a single surface crater.
              if(!this.scars.has(b.salvo??b.id))w.dig(b.x,b.z,b.power,b.depth??b.power*.62,
                ice?undefined:w.fires.prepare(surface,b.power,b.arc))
              this.scars.add(b.salvo??b.id)
            }
          })
          return true
        }
        if(i===n-1)return b.remaining<.001||b.y>orbitCeiling+500
      }
      if(!b.planet&&distance(b,point(15,33))<=b.power+15)return true
    }else{
      const start=b.y
      b.velocity=b.sub?23:Math.min(265,b.velocity+2.4)
      const drop=b.velocity*.05
      if(intercept(this,w,b,b,{x:b.x,y:b.y-drop,z:b.z}))return true
      if(w.passage(b.x,start,b.z)){
        for(let d=0;d<=Math.ceil(drop);d++){
          b.y=start-Math.min(d,drop)
          if(!w.solid(b.x,b.y,b.z))continue
          this.contacts.push(()=>w.drill({...b,yaw:0,pitch:-Math.PI/2}))
          this.events.push({...b,type:'impact',tick:this.s.tick})
          return true
        }
        return false
      }
      b.y-=drop
    }
    const ground=w.terrain.height(b.x,b.z),floor=w.floor(b.x,b.z),water=w.water(b.x,b.z)
    const deep=b.mode==='seabed'&&water>ground+.5
    if(b.y>Math.max(ground,water,floor))return false
    if(deep&&!b.sub){
      if(w.ice(b.x,b.z)>ground)w.cut(b.x,b.z,14)
      b.sub=true;b.y=water-.25
    }
    if(deep&&b.y>ground+.6)return false
    if(b.mode!=='plasma')hitGuard(this,b,b.power*.6)
    const steam=b.mode==='plasma'&&water>floor
    if(!deep&&!steam&&w.ice(b.x,b.z)>ground)w.fires.ice(b.x,floor,b.z)
    if(deep||(!steam&&!w.cut(b.x,b.z,b.power)&&ground>=water))w.dig(b.x,b.z,b.power,b.power*.62,
      deep?undefined:w.fires.prepare({x:b.x,y:floor,z:b.z},b.power))
    this.events.push({...b,y:deep?ground:Math.max(floor,water),ice:!deep&&w.ice(b.x,b.z)>ground,type:steam?'steam':deep?'depth':'impact',tick:this.s.tick})
    return true
  }
  cutters=[]
  step(){
    this.cutters=[]
    this.s.tick++
    // Allocate the previous solve's available litres before submitting
    // the next 10 Hz job. A just-submitted worker is necessarily busy.
    this.oasisDirty=irrigationStep(this)
    let collected=false
    const actors=this.s.tick%2?[]:[...values(this.s.players),...values(this.s.fleet)]
    for(const w of this.land.values()){
      w.prospect.gravity(this.s.tick/20)
      if(this.s.tick%2===0)w.step(this.s.tick,actors)
      else w.cavesStep()
      checkReactors(this,w)
      w.fires.step(this.s.tick/20)
    }
    lockStep(this)
    // Hold an offline seat briefly, then leave the pilot safely on the
    // source world. A later recall must never transport an offline rider.
    for(const p of values(this.s.players)){
      if(p.seatUntil===undefined||this.s.tick<p.seatUntil||this.active.has(p.id))continue
      const v=this.s.fleet[p.seat]
      if(v&&isGarage(v.kind)){
        if(roadExit(this,v,p.chair))this.exit(p,v)
        else this.rescue(p)
        collected=true
      }
    }
    for(const v of values(this.s.fleet)){
      if(v.carrier||v.lock||v.inLock||v.docked&&!v.task)continue
      if(v.task?.kind==='delivery')continue // finishCalls advances the fetch and approach together with the bay.
      if(v.kind==='Rail'){this.excavate(v,this.active.get(v.driver));railStep(this,v,this.active.get(v.driver));continue}
      if(v.task){
        const before=pos(v)
        if(advance(this,v))collected=true
        if(fortress(v))this.moveDeck(before,v)
        continue
      }
      if(!isRoad(v.kind)&&(v.driver||aircraft(v)||v.kind==='Anchor'))this.motion(null,v,this.active.get(v.driver))
    }
    roadStep(this)
    this.roadLamps.step()
    for(const [id,a] of this.active){
      const p=this.s.players[id]
      if(p.seat||p.transit){a.boots=undefined;a.torch=false;a.pitch=0}
      if(p.transit){shuttleStep(this,p);continue}
      if(!p.seat){
        this.motion(p,null,a)
        if(!a.held&&this.s.tick%2===0){
          const reason=this.collect(p)
          a.pickup=reason
          if(reason===null)collected=true
        }
      }else a.pickup=null
    }
    patrol(this)
    this.events=this.events.filter(e=>this.s.tick-e.tick<20)
    this.contacts=[]
    this.scars??=new Set()
    this.s.bombs=this.s.bombs.filter(b=>!this.impact(b))
    for(const contact of this.contacts)contact()
    stepOrbit(this)
    // Pump, valve and irrigation transfers are continuous like movement.
    // A checkpoint captures water and stores together. Independent rewards
    // still commit synchronously against the latest matching pool revision.
    if(oasisStep(this))this.oasisDirty=true
    for(const w of this.land.values())if(w.falls.length){
      const falls=w.falls.splice(0)
      const stride=Math.max(1,Math.ceil(falls.length/48))
      const blocks=falls.filter((_,i)=>i%stride===0)
      this.events.push({type:'collapse',planet:w.p.id,id:this.s.nextId++,tick:this.s.tick,blocks})
    }
    for(const id of this.scars)if(!this.s.bombs.some(b=>b.salvo===id))this.scars.delete(id)
    advanceOutposts(this)
    recoverLooseLights(this)
    const industry=this.industryDirty
    if(industry)this.industryTick=this.s.tick
    this.industryDirty=false
    const flight=this.flightDirty
    this.flightDirty=false
    return finishCalls(this,craft)||industry||collected||flight||this.events.some(e=>e.tick===this.s.tick&&['hit','defeat'].includes(e.type))
  }
  zone(q){
    const ship=this.s.fleet[q.seat??q.carrier]??q
    return ship.lunar?.leg==='cross'?'cross':q.planet
  }
  frame(id,sharedFleet){
    const p=this.s.players[id],zone=this.zone(p),here=q=>q.planet===p.planet&&this.zone(q)===zone
    // Fleet frames are shared by zone, while each viewer has independent
    // Visit grants. Only resolve the name of this viewer's actual flight.
    const own=this.s.fleet[p.seat]
    const beaconName=own?.lunar?.beacon?flightSite(this,own,own.lunar.beacon,id)?.name:undefined
    const lunarRecall=values(this.s.fleet).filter(v=>v.owner===id&&v.lunarRecall)
      .map(v=>({id:v.id,leg:v.lunar.leg,meters:v.lunar.meters}))
    const a=this.active.get(id),hit=a.lastCutter
    const confirmed=hit&&this.s.tick-hit.hitTick<=5&&hit.planet===p.planet&&hit.id===(p.seat??p.id)&&
      hit.epoch===this.s.fleet[p.seat]?.epoch?hit:undefined
    return {tick:this.s.tick,applied:a.applied,confirmed,planet:p.planet,sky:this.world(p.planet).p.sky??morning,excavationFull:this.world(p.planet).full,ack:a.seq,
      garage:garageList(this,id),industry:industryFrame(this,p,a),oasis:oasisFrame(this,p),
      beaconName,lunarRecall:lunarRecall.length?lunarRecall:undefined,
      ...orbitFrame(this,p,a),
      pilots:[...this.active.keys()].map(k=>this.s.players[k]).filter(here).map(q=>{
        const pilot=q===p?publicSelf(q):{...pos(q),id:q.id,name:q.name,color:q.color,flame:q.flame,suit:q.suit,mark:q.mark,seat:q.seat,chair:q.chair,transit:!!q.transit,flare:q.flare,jet:q.jet,swim:q.swim,vy:q.vy}
        if(!q.seat&&!q.transit){
          const active=this.active.get(q.id)
          if(q.bootSurface)pilot.bootSurface=q.bootSurface
          pilot.pitch=active.pitch??0
          pilot.torch=!!active.torch
          // A wall can reject translation and the new body yaw together.
          // The wearer can still aim the helmet while pressed against it.
          if(pilot.torch&&active.until>=this.s.tick&&active.input.planet===q.planet&&
            active.input.seat===null&&active.input.yaw!==q.yaw)pilot.lookYaw=active.input.yaw
          if(active.bootPlanet===q.planet)pilot.boots=active.boots
        }
        return pilot
      }),
      guards:this.guards.filter(q=>here(q)&&q.hits<2),
      pickups:p.seat&&this.s.fleet[p.seat]?.kind==='Kestrel'&&!this.s.fleet[p.seat].miner?values(this.s.fleet).filter(o=>pickup(this,this.s.fleet[p.seat],o,id)).map(o=>o.id):[],
      meridian:this.s.fleet.meridian.planet,
      pickup:this.active.get(id).pickup,boardable:p.seat?[]:this.boarding(p),fleet:sharedFleet??values(this.s.fleet).filter(here).map(v=>{
        const pilot=this.s.players[v.driver]??this.s.players[v.owner]
        const {road,...publicVehicle}=v
        // This packet can be shared by all pilots in the zone. Only the
        // authorised industry manifest carries the destination identity.
        if(v.lunar?.beacon)publicVehicle.lunar={...v.lunar,beacon:true}
        if(v.task?.beacon)publicVehicle.task={...v.task,beacon:true,pad:!!v.task.pad}
        if(v.pad)publicVehicle.pad=true
        if(road)publicVehicle.drive=drivePose(road)
        const signals=this.roadLamps.read(v)
        if(signals)publicVehicle.signals=signals
        if(pilot)publicVehicle.accent=exhaustColour(pilot.color,pilot.flame)
        return publicVehicle
      }),items:zone==='cross'?[]:this.items(p.planet),gallery:this.s.gallery,
      shuttle:canRide(this.s.fleet.meridian,p),quad:!!behind(this,p,this.s.fleet[id+'-Kestrel']),
      dam:damAccess(p,this.s.fleet[p.seat],this.world(p.planet)),ramp:rampStation(this,p),
      burns:this.s.planets[p.planet].burns?.filter(r=>r.until>this.s.tick),
      fires:this.world(p.planet).fires.records,
      charges:values(this.s.fleet).filter(here).flatMap(v=>{
        const start=this.active.get(v.driver)?.charge
        return start&&start.epoch===v.epoch?[{id:v.id,start:start.tick}]:[]
      }),
      cutters:this.cutters.filter(here),events:this.events.filter(here),bombs:this.s.bombs.filter(q=>here(q)&&!(q.launch>this.s.tick))}
  }
}
