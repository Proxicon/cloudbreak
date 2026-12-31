import {defenceAction,defenceView} from './aegis.mjs'
import {MAX_STACK,addStock,craft,hitModule,transfer,forgeRecipe,missing,stockText,manufactured,placeLight} from '../src/industry.ts'
import {lightTarget,lens,supported} from '../src/helios.ts'
import {miningModifiers,yardCommands,yardSound} from '../src/shipyard.ts'
import {yardAction,yardView,spawnMiner,oreHold} from './shipyard.mjs'
import {command} from '../src/development.ts'
import {callGround} from './garage.mjs'
import {gate,parts} from '../src/modules.ts'
import {buildAction,useModule,visibleControl} from './building.mjs'
import {bounds,distance,online,canBuild,shield,trace} from './bases.mjs'
import {deckAt} from './stations.mjs'
import {hangar,local} from './fleet-pose.mjs'
import {validCommand} from './industry-save.mjs'
import {continueDeposit,harvestPulse,lunarBeams} from '../src/harvest.ts'
import {postView,postCommand,tickOutposts} from '../src/outpost.ts'
import {postContext,savePosts,lunarRight,lunarControl,supply,checkShip} from './outposts.mjs'
import {harvestGrove} from './oasis-grove.mjs'

const check=(ok,msg)=>{if(!ok)throw Error(msg)}
// The compiler eliminates the grant path from production. A development
// host may also disable it on restart without replacing the web client.
const development=typeof __CLOUDBREAK_DEBUG__!=='undefined'&&__CLOUDBREAK_DEBUG__&&process.env.CLOUDBREAK_DEBUG!=='0'
const large=kind=>['Alpha','Bravo','Delta','Meridian'].includes(kind)
const commands=new Set([...yardCommands,'aegis','placeModule','removeModule','undoModule','build','undo','craft','transferStock','shareBase','shareStore','mountLight','recoverLight','outpost'])

function aboard(w,v,p){
  if(p.seat)return p.planet===v.planet&&p.seat===v.id
  if(!large(v.kind)||p.jet||p.swim)return false
  if(v.kind!=='Meridian')return Math.abs(deckAt(v,p,w)-(p.y-v.y))<=.85
  if(!hangar(v,p))return false
  const {x,z}=local(v,p),dy=p.y-v.y
  return Math.abs(dy-20)<.85||x>70&&x<165&&z>185&&(Math.abs(dy-88)<.85||Math.abs(dy-116)<.85)
}
function reachable(w,p,q){
  const from={x:p.x,y:p.y+1.5,z:p.z},to={x:q.x,y:q.y+1.4,z:q.z}
  if(Math.hypot(from.x-to.x,from.y-to.y,from.z-to.z)>9)return false
  for(let i=1;i<12;i++){
    const t=i/12
    if(w.solid(from.x+(to.x-from.x)*t,from.y+(to.y-from.y)*t,from.z+(to.z-from.z)*t))return false
  }
  const hit=trace(w.p,from,to)
  return !hit||hit.part===q
}
function access(g,w,p){
  const {stores,bases}=g.s.industry
  const out=[]
  let stationId,base,best=22,use
  if(p.transit)return {stores:out}
  for(const v of Object.values(g.s.fleet)){
    if(v.planet!==p.planet||v.carrier||v.task||v.lock||v.inLock||v.kind==='Base'||p.seat&&v.id!==p.seat)continue
    const on=aboard(w,v,p)
    if(on&&large(v.kind))stationId='vehicle-'+v.id
    if(!on&&(p.seat||large(v.kind)||!reachable(w,p,v)))continue
    const id='vehicle-'+v.id,store=stores[id],shared=!v.owner||!!store?.shared
    const canShare=v.owner===p.id
    if(canShare||shared&&(!v.owner||g.active.has(v.owner)))out.push({id,name:v.kind+' locker',stock:store?.stock??{},canShare,shared})
  }
  if(!p.seat)for(const list of [w.p.modules,w.p.buildings])if(list)for(const part of list){
    if(Math.abs(part.x-p.x)>35||Math.abs(part.z-p.z)>35)continue
    const d=distance(bounds(part),p),b=bases[part.base]
    if(!b)continue
    if(p.planet!==7&&d<best){best=d;base={...b,canShare:b.owner===p.id}}
    if(!part.hp)continue
    const point=visibleControl(w,p,part)
    const station=part.k===11||part.k===12
    const allowed=p.planet===7?(part.k===12?lunarRight(g,part,p,'withdraw'):
      part.k===13?lunarRight(g,part,p,'manage'):lunarControl(g,part,p)):
      station?online(g,b)&&(b.owner===p.id||b.shared||part.k===11&&b.build):canBuild(g,b,p.id)
    if(point&&(!use||point.score<use.score))use={target:part.uid,k:part.k,locked:!allowed,score:point.score,
      label:allowed?point.label:(part.k===13?'Beacon':part.lunar&&part.k===11?'Refinery':parts[part.k])+' locked'}
    if(!station||!allowed||!point&&!reachable(w,p,part))continue
    if(part.k===11)stationId=part.uid
    if(part.k===12)out.push({id:part.uid,name:'Crate '+part.uid.slice(5),
      stock:stores[part.uid]?.stock??{},canShare:false,shared:b.shared})
  }
  if(use?.k===11&&!use.locked)stationId=use.target
  return {stationId,station:!!stationId,base,stores:out,use}
}

function sound(g,planet,actor,action,at,item,amount,completion){
  const {x,y,z}=at
  const events=g.industryEvents
  events.push({id:g.s.nextId++,actor,action,x,y,z,planet,item,amount,tick:g.s.tick,...completion})
  if(events.length>64)events.shift()
}
export function industryFrame(g,p,a){
  const w=g.world(p.planet),origin=g.s.fleet[p.seat]??p
  const {rev,history}=g.s.industry
  const events=g.industryEvents.filter(e=>g.s.tick-e.tick<13&&e.planet===p.planet&&
    (e.actor===p.id||Math.hypot(e.x-origin.x,e.y-origin.y,e.z-origin.z)<220))
  if(a.reading&&(a.reading.planet!==p.planet||a.reading.epoch!==w.resourceEpoch))a.reading=undefined
  const reading=a.reading
  const cx=Math.round(origin.x/64)*64,cz=Math.round(origin.z/64)*64
  const cache=a.resourceView
  if(!cache||cache.x!==cx||cache.z!==cz||cache.planet!==p.planet||cache.epoch!==w.resourceEpoch){
    const prospect=w.prospect.nearby({x:cx,y:origin.y,z:cz},g.s.tick/20)
    a.resourceView={x:cx,z:cz,planet:p.planet,epoch:w.resourceEpoch,prospect}
  }
  return {...access(g,w,p),...yardView(g,p),rev,stock:p.stock,receipt:a.receipt??history[p.id]?.at(-1),events,
    aegis:defenceView(g,p),outpost:postView(postContext(g,p)),
    development:development||undefined,
    scan:reading?.scan,guide:reading?.guide,scanTick:reading?.tick,
    prospect:a.resourceView.prospect}
}
// The fixed server clock advances even with an empty roster. The game
// saves a changed transfer and its source together before the next frame.
export function advanceOutposts(g){
  if(!g.s.industry.outposts?.sites.length||g.s.tick%10)return
  const ctx=postContext(g)
  const manifests=ctx.ships.filter(v=>v.landed).map(v=>[v,{...v.hold}])
  if(tickOutposts(ctx,g.s.tick/20)){
    for(const [v,before] of manifests)for(const [key,n] of Object.entries(before)){
      const moved=n-(v.hold[key]??0)
      if(moved>0)sound(g,7,v.owner,'padCargo',v,key,moved,{ship:v.id,inHold:true,total:v.hold[key]??0})
    }
    g.s.industry.rev++
    g.industryDirty=true
  }
}
function scan(g,w,p,m,a){
  const {tick}=g.s
  check(tick>=(a.nextScan??0),'Scanner charging')
  const v=g.s.fleet[p.seat]
  const tier=p.stock.orbitalScanner&&aboard(w,g.s.fleet.meridian,p)?3:v&&p.stock.vehicleScanner?2:1
  const origin=v??p
  a.nextScan=tick+20
  a.reading={tick,planet:p.planet,epoch:w.resourceEpoch,
    scan:w.prospect.scan(origin,tier,tick/20,!!p.stock.deepScanner,miningModifiers(v?v.gear:p.handGear).scan),
    guide:w.prospect.guide(origin,tick/20)}
}

export function industryAction(g,w,p,m,a){
  if(m.op==='useModule'){
    check(m.planet===p.planet,'Planet changed')
    check(g.s.tick>=(a.interactAt??0),'Controls cycling')
    const {at,action}=useModule(g,w,p,m)
    sound(g,p.planet,p.id,action,at)
    a.interactAt=g.s.tick+3
    return true
  }
  if(m.op==='development')check(development,'Development commands disabled')
  else if(!commands.has(m.op)&&m.op!=='scanOre')return false
  const state=g.s.industry
  check(m.planet===p.planet,'Planet changed')
  if(m.op==='scanOre'){scan(g,w,p,m,a);return true}
  check(validCommand(m.cmd),'Missing command ID')
  const history=state.history[p.id]??[]
  const duplicate=history.find(r=>r.cmd===m.cmd)
  if(duplicate){a.receipt=duplicate;a.replayed=m.seq;return true}
  check(m.rev===state.rev,'Supplies or access changed · check and confirm again')
  a.industryTimes=(a.industryTimes??[]).filter(t=>t>g.s.tick-20)
  check(a.industryTimes.length<8,'Wait a moment')
  const {base,stores,stationId}=access(g,w,p)
  const store=stores.find(s=>s.id===m.container)
  if(m.container!=null&&m.container!=='')check(store,'Storage out of range or locked')
  const bags=[p.stock]
  // Selecting a lunar crate is for transfers. Only the chosen site's
  // linked output can fund construction, via Build and Spend below.
  if(store&&!(p.planet===7&&store.id.startsWith('part-')))bags.push(store.stock)
  let action,message,at=g.s.fleet[p.seat]??p
  if(m.op==='aegis'){
    ;({action,message,at}=defenceAction(g,w,p,m,bags))
  }else if(development&&m.op==='development'){
    check(!m.container,'Development grants use your pack')
    message=command(m.line,{
      stock:p.stock,planet:p.planet,position:at,yaw:at.yaw,prospect:w.prospect,belt:g.s.asteroids,
      obstructed:(q,r)=>[...Object.values(g.s.players),...Object.values(g.s.fleet)].some(v=>
        v.planet===p.planet&&Math.hypot(q.x-v.x,q.y-v.y,q.z-v.z)<r+(v.kind==='Meridian'?700:60)),
      miner:()=>spawnMiner(g,p),
      kestrel:()=>{check(!p.seat,'Leave your current vehicle first');g.recall(p,g.s.fleet[p.id+'-Kestrel'],w)},
      garage:kind=>callGround(g,p,{kind,planet:p.planet})
    })
    if(/^\s*spawn\s+(tree|rock|formation)\b/.test(m.line))w.saveProspect()
  }else if(m.op==='outpost'){
    // Opening Field kit suspends motion while the pilot manages supplies.
    check(!m.container,'Close storage first')
    const ctx=postContext(g,p)
    if(['upgrade','industrial','batch'].includes(m.action))checkShip(ctx,m)
    message=postCommand(ctx,m)
    savePosts(g,ctx)
    if(m.action==='select')action='postBeacon'
    if(m.action==='upgrade'||m.action==='industrial')action='postUpgrade'
  }else if(yardCommands.has(m.op)){
    check(!m.container,'Shipyard orders use pack and hold only')
    message=yardAction(g,p,m)
    action=yardSound(m.op)
  }else if(m.op==='shareBase'){
    check(base?.canShare&&m.base===base.id&&typeof m.shared==='boolean'&&typeof m.build==='boolean','Only the nearby owner may grant access')
    Object.assign(state.bases[base.id],{shared:m.shared,build:m.build})
    message='Base access updated'
  }else if(m.op==='shareStore'){
    check(store?.canShare&&typeof m.shared==='boolean','Only the vehicle owner may share storage')
    store.shared=m.shared
    message='Locker access updated'
  }else if(m.op==='transferStock'){
    check(store&&typeof m.take==='boolean'&&typeof m.item==='string'&&
      transfer(m.take?store.stock:p.stock,m.take?p.stock:store.stock,m.item,m.amount),'Check material and quantity')
    action='transfer';message='Supplies moved'
  }else if(m.op==='craft'){
    const recipe=typeof m.recipe==='string'&&forgeRecipe(m.recipe,m.boost===true)
    check(recipe,'Choose a recipe')
    check(recipe.field||stationId&&stationId===m.stationId,'Station unavailable · move closer or board the ship')
    if(p.planet===7)bags.splice(1,0,...supply(postContext(g,p),m,'craft'))
    check(craft(bags,m.recipe,!!stationId,m.boost===true),'Need '+(stockText(missing(bags,recipe.cost))||'space in inventory'))
    action=manufactured(m.recipe)?'craft':'smelt'
    message='Made '+stockText(recipe.out)
  }else if(m.op==='mountLight'||m.op==='recoverLight'){
    check(!p.seat&&!p.transit&&!a.held&&!store,'Use your pack on foot or by jetpack')
    const lights=w.p.lights??[]
    const target=lightTarget(p,p.planet,m.yaw,m.pitch,lights,w.solid.bind(w),w.rock.bind(w))
    check(target?.op===m.op,'Aim at exposed rock or a light within 24 m')
    at=target.light
    check(!trace(w.p,target.eye,m.op==='mountLight'?at:lens(at)),'Clear the line of sight')
    if(m.op==='mountLight'){
      check(!w.terrain.protected(at.x,at.z),'Protected landing area or rail line')
      check(!shield(g,w.p,at,.8,true),'Base protected')
    }
    message=placeLight(p.stock,lights,m.op,at,p.id)
    w.p.lights=lights
    w.p.revision++
    action=m.op
  }else{
    const ctx=p.planet===7?postContext(g,p):undefined
    check(!ctx||!a.held&&!['build','undo'].includes(m.op),'Use lunar Habitat on foot')
    ;({action,message,at}=buildAction(g,w,p,m,bags,ctx))
    if(ctx){
      savePosts(g,ctx)
      if(action==='place')action='postBuild'
      if(action==='repair')action='postUpgrade'
    }
    w.graph=undefined;w.p.revision++
  }
  if(store&&m.op!=='shareBase'&&m.op!=='removeModule'&&m.op!=='undoModule')
    state.stores[store.id]={stock:store.stock,shared:store.shared}
  if(action)sound(g,p.planet,p.id,action,at)
  a.receipt={cmd:m.cmd,message}
  history.push(a.receipt)
  if(history.length>32)history.shift()
  state.history[p.id]=history
  state.rev++
  a.industryTimes.push(g.s.tick)
  return true
}

// Refund the installer even if disconnected when a cut removes the wall.
// Advancing the map revision publishes the changed list with that same cut.
export function recoverLooseLights(g){
  for(const w of g.land.values()){
    const {lights,revision}=w.p
    if(!lights?.length||w.lightsChecked===revision)continue
    const rock=w.rock.bind(w)
    for(let i=lights.length-1;i>=0;i--){
      const lamp=lights[i]
      if(supported(lamp,rock)||!addStock(g.s.players[lamp.owner].stock,'helios',1))continue
      lights.splice(i,1)
      sound(g,w.p.id,lamp.owner,'recoverLight',lamp)
      w.p.revision++;g.s.industry.rev++;g.industryDirty=true
    }
    w.lightsChecked=w.p.revision
  }
}

export function cutResource(g,w,p,pose,a,press,expected,interval){
  const now=g.s.tick/20,hit=w.prospect.target(pose,now)
  if(expected&&(hit?.id!==expected.id||hit.kind!==expected.kind))return 'Target no longer in sight'
  const ship=p.planet===7&&pose.kind==='Kestrel'?g.s.fleet[p.seat]:undefined
  if(p.planet===7&&pose.kind==='Kestrel'&&
    (ship?.kind!=='Kestrel'||ship.driver!==p.id||ship.planet!==p.planet))return 'Pilot controls required'
  const bag=ship?oreHold(g,ship):p.stock
  if(hit)a.miningPress=press
  if(a.felledPress===press&&press!==undefined)return 'Release to select another target'
  if(hit){
    if(p.planet===7&&hit.shape.type==='shard'&&!expected)return 'Click the exposed deposit to lock'
    if(trace(w.p,{x:pose.x,y:pose.y+pose.eye,z:pose.z},hit))return 'Clear the line of sight'
    if(shield(g,w.p,hit,hit.r))return 'Base protected'
    const room=MAX_STACK-(bag[hit.item]??0)
    if(hit.health===1&&hit.amount>room)return ship?'Ship hold full':'Inventory full'
    const result=w.prospect.strike(hit,now)
    if(!result)return hit.rock?'Clear the fall zone':'Target unavailable'
    pose.harvest=harvestPulse(hit,result.falls?.[0],now,interval)
    if(result.finished&&hit.kind!=='ore'){
      a.felledPress=press
      harvestGrove(g,w,p,hit)
    }
    if(result.rows.length){
      w.append(result.rows)
      w.prospect.releaseOre(hit.x,hit.z,hit.r)
    }
    if(result.falls?.length)w.falls.push(...result.falls)
    if(ship&&expected&&hit.shape.type==='shard'){
      const eye={x:pose.x,y:pose.y+pose.eye,z:pose.z}
      result.amount+=lunarBeams(w.prospect,pose,pose.harvest,now,ship.miner,room-result.amount,other=>{
        if(trace(w.p,eye,other)||shield(g,w.p,other,other.r))return
        return w.prospect.strike(other,now)
      })
    }
    if(expected)continueDeposit(w.prospect,pose,pose.harvest,now)
    const {amount,finished,item}=result
    if(amount)check(addStock(bag,item,amount),'Invalid material yield')
    const action=hit.rock?amount?'breakRock':'chipRock':hit.kind==='ore'?finished?'fracture':'mine':finished?'fell':'chop'
    // The operator can release between snapshots. Keep completion with
    // the nearby world event even after the active emitter disappears.
    const receipt=pose.harvest.finished?{finished:true,emitter:p.seat||p.id,target:hit.id}:{}
    if(ship&&amount){
      Object.assign(receipt,{inHold:true,total:bag[item]})
      g.s.industry.rev++
    }
    sound(g,w.p.id,p.id,finished&&hit.kind==='stump'?'uproot':action,hit,item,amount,receipt)
    w.saveProspect()
    g.industryDirty=true
    return 'cut'
  }
  // Holding on a deposit can collect adjacent faces. Starting a bore
  // through the exposed floor needs a fresh authoritative trigger press.
  if(press!==undefined&&a.miningPress===press)return 'Release and press again to dig'
  if(w.prospect.justMined(pose,now))return 'Already mined'
  const result=w.excavate(pose)
  if(result==='cut'&&pose.strike){
    const [x,y,z]=pose.strike
    const yieldStone=!w.refilled?.(x,y,z)&&g.s.tick>=(a.stoneAt??0)&&(bag.stone??0)<MAX_STACK
    if(yieldStone){
      addStock(bag,'stone',1)
      if(ship)g.s.industry.rev++
      a.stoneAt=g.s.tick+10
      sound(g,w.p.id,p.id,'collect',{x,y,z},'stone',1,ship?{inHold:true,total:bag.stone}:undefined)
      g.industryDirty=true
    }
  }
  return result
}

export function intercept(g,w,shot,from,to){
  const hit=trace(w.p,from,to)
  if(!hit)return false
  const {at,part}=hit
  Object.assign(shot,at)
  g.events.push({...shot,type:'impact',tick:g.s.tick})
  if(!online(g,g.s.industry.bases[part.base]))return true
  if(part.k===14&&Object.values(g.s.fleet).some(v=>v.pad===part.uid||v.task?.pad===part.uid))return true
  if(gate(part.k)&&!part.open&&!(part.lunar?lunarRight(g,part,{id:shot.shooter},'build'):
    canBuild(g,g.s.industry.bases[part.base],shot.shooter)))return true
  const damaged=hitModule(part,shot.power)
  sound(g,w.p.id,shot.shooter,part.hp?'hit':'breach',at)
  if(damaged){
    w.p.revision++
    if(!part.hp){w.graph=undefined;g.s.industry.rev++}
    g.industryDirty=true
  }
  return true
}
