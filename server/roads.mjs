import {wheelRocks} from '../src/wheel-rocks.ts'
import {lunarCover} from '../src/field-tile.ts'
import {caveSkin} from '../src/cave-skin.ts'
import {isRoad,createDrive,profiles,stepDrives,trackStep} from '../src/driving.ts'
import {isGarage} from '../src/garage.ts'
import {moduleBlocked} from '../src/modules.ts'
import {fronts} from '../src/fronts.js'
import {cell} from '../src/planet-fluids.js'
import {radii,canonical} from '../src/globe.ts'
import {hangar,local,relative,fort} from './fleet-pose.mjs'
import {fordRun} from './stations.mjs'

const values=Object.values
const sameHeight=(a,b,h)=>a.planet===b.planet&&Math.abs(a.y-b.y)<h
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const wrap=yaw=>Math.atan2(Math.sin(yaw),Math.cos(yaw))

// Build no geometry until the first wheel or cutter ray needs it. Hydrology
// mirrors never need the baked stone meshes or a contact sampler.
export function attachStones(g,w){
  const data=()=>w.terrain
  const {exterior}=caveSkin(data,w.cells,w.ramps,(i,j)=>w.support.cuts(i,j))
  w.rockRise=wheelRocks(data,()=>w.cleared,(x,z)=>w.water(x,z),w.opened,exterior,()=>g.s.tick/20,
    w.prospect.stoneGone,w.prospect,w.p.id===7?lunarCover(()=>w.p.modules):undefined)
  w.prospect.bindStones(w.rockRise)
}

// Resolve the changing support under each tyre, sharing the ordinary floor
// rules. Cache platform candidates and ramp fits for this tick only.
export function roadField(g,planet){
  const w=g.world(planet),fleet=values(g.s.fleet).filter(v=>v.planet===planet&&!v.carrier)
  const platforms=fleet.filter(v=>fort(v.kind)),ships=fleet.filter(v=>v.kind==='Kestrel')
  const context={platforms,ships,ramps:new Map()}
  const people=values(g.s.players).filter(p=>p.planet===planet&&!p.seat&&g.active.has(p.id))
  const bands=new Map()
  function rain(x,z){
    if(planet===1||planet===2||planet===4||planet===7)return 0
    const a=Math.floor(x/64)*64+32,b=Math.floor(z/64)*64+32,key=cell(a,b)
    if(!bands.has(key))bands.set(key,fronts(w.p.seed,radii[planet],a,b,g.s.tick/20,w.p.sky?.wind).wetness)
    return bands.get(key)
  }
  function sample(x,y,z){
    const room=w.passage(x,y+.7,z)
    const bed=room?.bottom??w.floor(x,z)
    const floor=g.ground({x,y,z,planet},true,context,bed)
    const deck=floor>bed+.02
    const ice=!deck&&!room&&floor<=w.ice(x,z)
    const water=w.roomWater(x,y,z,room?.water??w.water(x,z))
    const pack=!deck&&w.local.lookup(x,z)
    const unstable=ice&&w.p.ice.floes.some(f=>(x-f[0])**2+(z-f[1])**2<f[2]**2)
    const lava=planet===4&&!deck&&floor<16&&w.local.rock.floor(x,z,y)<floor-.01&&
      (w.terrain.raw(x,z)<16||w.local.rock.columns.get(cell(x,z))?.some(l=>
        l.low<=floor+.1&&l.high>floor&&l.depth>.05))
    const damp=pack&&Math.abs(pack.bed-floor)<1?pack.wet:0
    const wet=deck?0:Math.max(damp,water>floor?.95:0,Number.isFinite(room?.top)?0:rain(x,z))
    return {floor,deck,roof:room?.top,ice,water,unstable,lava,wet,grip:deck?1:w.local.grip(x,floor,z)}
  }
  const trees=(x,z,r)=>w.prospect.roadTrees(x,z,r,g.s.tick/20)
  function flatten(tree,angle){
    if(!w.prospect.flattenTree(tree,angle,g.s.tick/20))return false
    w.saveProspect()
    return true
  }
  return {sample,ships,platforms,people,w,trees,flatten}
}

function overlaps(q,o,pad){
  if(!sameHeight(o,q,profiles[o.kind].height))return false
  const at=local(o,q),cfg=profiles[o.kind]
  return Math.abs(at.x)<cfg.halfWidth+pad&&Math.abs(at.z)<cfg.halfLength+pad
}
export function roadExit(g,v,chair){
  const w=g.world(v.planet),cfg=profiles[v.kind],side=chair%2?1:-1
  for(const [x,z] of [[side*(cfg.halfWidth+1.1),0],[-side*(cfg.halfWidth+1.1),0],[0,cfg.halfLength+1.1],[0,-cfg.halfLength-1.1]]){
    const q=relative(v,x,0,z),floor=g.ground(q,true)
    if(Math.abs(floor-v.y)>2||w.solid(q.x,floor+1.72,q.z))continue
    q.y=floor
    if(w.p.modules?.length&&moduleBlocked(w.p.modules,q.x,q.y,q.z,.42,1.78))continue
    if(values(g.s.fleet).some(o=>o!==v&&!o.carrier&&isRoad(o.kind)&&overlaps(q,o,.5)))continue
    if(values(g.s.players).some(p=>!p.seat&&sameHeight(p,q,2)&&distance(p,q)<1))continue
    return q
  }
}

// Protect the actual swept opening, not only the centre of a parked buggy.
export function bayBlocked(g,ship,atv){
  return values(g.s.fleet).some(o=>{
    if(!isRoad(o.kind)||o.carrier||o===atv||!sameHeight(ship,o,4))return false
    const q=local(ship,o),cfg=profiles[o.kind],r=Math.hypot(cfg.halfLength,cfg.halfWidth)
    return Math.abs(q.x)<2+r&&q.z> -1-r&&q.z<12+r
  })
}

function driverFor(g,v,field,body){
  const {sample,w,people,ships,platforms}=field
  const a=g.active.get(v.driver),t=g.s.tick,planet=v.planet,cfg=profiles[v.kind]
  const control=a&&!a.held&&a.until>=t&&a.input?.seat===v.id&&a.input.planet===planet&&a.input.epoch===v.epoch?a.input:null
  if(control?.seq!==undefined)a.applied={seq:control.seq,tick:t}
  const feed=g.excavate(v,a)
  const ark=g.s.fleet.meridian,aboard=hangar(ark,v)
  const onRamp=ships.some(s=>sameHeight(v,s,4)&&distance(s,v)<15)||
    platforms.some(f=>sameHeight(v,f,23)&&distance(v,f)<100)
  const prior={x:v.x,y:v.y,z:v.z,planet,driver:v.driver}
  // A centre probe misses both overhangs of a long chassis. Keep the
  // same fore and aft mineral checks as solo, including while reversing.
  function hitsDeposit(x,y,z,yaw){
    if(w.prospect.obstructs(x,y,z,cfg.halfWidth,cfg.height))return true
    if(v.kind==='ATV')return false
    const dx=Math.sin(yaw)*cfg.halfLength*.74,dz=Math.cos(yaw)*cfg.halfLength*.74
    return w.prospect.depositObstructs(x+dx,y,z+dz,cfg.halfWidth,cfg.height)||
      w.prospect.depositObstructs(x-dx,y,z-dz,cfg.halfWidth,cfg.height)
  }
  const entry={
    body,sample,rockRise:w.rockRise,formations:w.prospect,trees:field.trees,flatten:field.flatten,
    throttle:control?.move??0,steer:control?.strafe??0,brake:!control||control.brake,
    parked:!control&&body.grounded,boost:control?.boost,limit:feed,protected:onRamp||aboard||!control,
    clear(x,y,z,yaw){
      const q={x,y,z,yaw,planet}
      if(aboard&&!hangar(ark,q))return false
      if(hitsDeposit(x,y,z,yaw)&&!hitsDeposit(body.x,body.y,body.z,body.yaw))return false
      if(w.p.modules?.length&&moduleBlocked(w.p.modules,x,y,z,cfg.halfWidth,cfg.height))return false
      for(const p of people){
        if(!sameHeight(q,p,cfg.height)||distance(q,p)>cfg.halfLength+1)continue
        // A dismount or an old save can start inside the expanded footprint.
        const at=local(q,p)
        if(Math.abs(at.x)<cfg.halfWidth+.35&&Math.abs(at.z)<cfg.halfLength+.35&&
           distance(q,p)<distance(body,p))return false
      }
      for(const s of ships){
        if(s.air||!sameHeight(q,s,4)||distance(q,s)>15)continue
        const at=local(s,q)
        const overlap=p=>Math.min(cfg.halfWidth+2.8-Math.abs(p.x),cfg.halfLength+8-Math.abs(p.z-2))
        const depth=overlap(at)
        if(depth>0){
          // A rollout or a legacy position can start inside. Permit escape
          // without allowing an approach through the nose or a side wall.
          const old=local(s,body)
          if(overlap(old)>0&&at.x**2+(at.z-2)**2>=old.x**2+(old.z-2)**2)continue
          if(v.kind!=='ATV'||Math.abs(at.x)>1.8||at.z< -3||s.task||s.lock||
            values(g.s.fleet).some(o=>o.kind==='ATV'&&o.carrier===s.id))return false
        }
      }
      // Only a cut can have a ceiling inside the terrain. A distant drill
      // must not turn the uphill ground under a pitched bonnet into a roof.
      // Keep the entire footprint inside the opening on tunnel transitions.
      if(w.cells.size){
        for(const side of [-1,1])for(const end of [-1,1]){
          const p=relative(q,side*cfg.halfWidth,0,end*cfg.halfLength)
          const top=y+cfg.height
          if(!w.solid(p.x,top,p.z))continue
          if(w.terrain.height(x,z)>y+.02||w.terrain.height(p.x,p.z)<top||
             w.passage(p.x,y+.7,p.z)||w.local.rock.solid(p.x,top,p.z)||w.prospect.solid(p.x,top,p.z))return false
        }
      }
      return true
    }
  }
  if(v.kind==='ATV'&&control?.move>0)entry.moved=(x,y,z)=>{
    fordRun(g,prior,{x,y,z})
  }
  return {v,entry,prior}
}

// Integrate a vehicle relative to the moving deck. moveDeck/transport already
// moved the reference pose, so rotate relative velocity once and add no drift.
export function syncRoad(v){
  const d=v.road
  if(!d)return
  if(v.carrier||v.lock||v.task){delete v.road;return}
  const yaw=wrap(v.yaw+Math.PI),delta=yaw-d.yaw
  if(Math.abs(delta)>1e-9){
    const c=Math.cos(delta),s=Math.sin(delta)
    ;[d.vx,d.vz]=[d.vx*c+d.vz*s,d.vz*c-d.vx*s]
  }
  Object.assign(d,{x:v.x,y:v.y,z:v.z,yaw})
}
const sleep=new WeakMap()
export function roadStep(g){
  const planets=new Map()
  for(const v of values(g.s.fleet)){
    if(!isRoad(v.kind))continue
    if(v.carrier||v.lock||v.task||v.docked){delete v.road;continue}
    let group=planets.get(v.planet)
    if(!group)planets.set(v.planet,group={field:roadField(g,v.planet),moving:[],rest:[]})
    const {field,moving,rest}=group
    const d=v.road??=createDrive(v.kind,v.x,v.y,v.z,v.yaw+Math.PI)
    syncRoad(v)
    const idle=sleep.get(v)
    if(!v.driver&&idle&&idle.until>g.s.tick&&idle.rev===field.w.p.revision&&
        idle.rock===field.w.local.rock.revision&&idle.y===v.y&&idle.x===v.x&&idle.z===v.z){
      rest.push(v)
    }else moving.push(driverFor(g,v,field,d))
  }
  for(const [planet,{field,moving,rest}] of planets){
    if(!moving.length)continue
    // Sleeping obstacles still participate in nearby contact.
    for(const v of rest)if(moving.some(o=>o.v.driver&&distance(o.v,v)<12))moving.push(driverFor(g,v,field,v.road))
    const entries=moving.map(m=>m.entry)
    for(let i=0;i<3;i++){
      for(const {entry:{body},prior} of moving){prior.x=body.x;prior.z=body.z;prior.y=body.y}
      stepDrives(entries,planet)
    }
    for(const {v,entry:{body:d}} of moving){
      if(Math.abs(d.x)>Math.PI*radii[planet]||Math.abs(d.z)>Math.PI*.5*radii[planet])
        Object.assign(d,canonical(d.x,d.z,radii[planet]))
      Object.assign(v,{x:d.x,y:d.y,z:d.z,yaw:wrap(d.yaw-Math.PI)})
      if(!v.driver&&d.grounded&&Math.hypot(d.vx,d.vy,d.vz,d.pitchRate,d.rollRate)<.01)
        sleep.set(v,{x:v.x,y:v.y,z:v.z,until:g.s.tick+10,rev:field.w.p.revision,rock:field.w.local.rock.revision})
      else sleep.delete(v)
      g.carry(v)
    }
  }
}

export function tracks(v,w,drive,dt){
  let grip=0,grade=0,low=Infinity,high=-Infinity
  // Same fore/aft contact span and lateral scale as the fortress bogies.
  for(const side of [-55*.84,48*.84])for(const end of [-27,48]){
    const q=relative(v,side,0,end)
    const h=w.passage(q.x,v.y,q.z)?.bottom??w.floor(q.x,q.z)
    low=Math.min(low,h);high=Math.max(high,h)
    grade-=Math.sign(end)*h/150
    grip+=w.local.grip(q.x,h,q.z)*.25
  }
  const speed=drive.boost?14.85:9
  const next=trackStep(v.trackSpeed||0,drive.move,v.trackSpeed*drive.move<0,grade,grip,dt,speed,6)
  return {speed:high-low>25&&Math.sign(next)*grade>0?0:next,grip}
}
