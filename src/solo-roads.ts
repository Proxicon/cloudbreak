import * as T from 'three'
import {createDrive,profiles,roadSiteFree,stepDrives,wheelStep,type Drive,type Driver,type RoadKind,type RoadSurface} from './driving'
import {findGarageSite,garageKinds,validGarageSite,type GarageKind} from './garage'
import {deliveryTime,freshGarage,type GarageSave,type GroundVehicle,type Site} from './ground-save'
import {createGroundModel,poseGround,groundRift,tyreWake} from './ground-models'
import {groundRiftSound} from './drive-sound'
import {sound} from './audio'
import {atvFull} from './transport'
import {gates} from './course'
import {worlds} from './orbital'
import {track} from './terrain-data'
import type {createWorld} from './world'
import type {createNavigation} from './navigation'
import type {createFortress} from './fortress'
import type {expedition} from './expedition'
import type {createVehicle} from './complex'

const description={Kudu:'4×4 · Steep climbs',Springbok:'Monster buggy · Fast jumps',Pangolin:'6×6 · Rock crawler'}
type Fort=ReturnType<typeof createFortress>
type Quad=ReturnType<typeof createVehicle>
type Options={
  scene:T.Scene,world:ReturnType<typeof createWorld>,trip:ReturnType<typeof expedition>,
  nav:ReturnType<typeof createNavigation>,fort:Fort,reserve:()=>Fort|undefined,quads:Quad[],
  onFoot:()=>boolean,notify:(s:string)=>void,commit:(g:GarageSave)=>Promise<boolean>,
  dispatch:(prepare:(reserve:boolean)=>undefined|(()=>void))=>void
  save:()=>void,reduced:()=>boolean,heading:()=>number
  trees:NonNullable<Driver['trees']>,flatten:NonNullable<Driver['flatten']>
}
const pos=(b:Site)=>new T.Vector3(b.x,b.y,b.z)
const resting=(b:Drive)=>b.grounded&&Math.hypot(b.vx,b.vy,b.vz)<.24
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
function waypoint(site:Site,right=0,up=23,forward=0):Site{
  const yaw=site.yaw-Math.PI,c=Math.cos(yaw),s=Math.sin(yaw)
  return {x:site.x+right*c-forward*s,y:site.y+up,z:site.z-right*s-forward*c,yaw}
}
const distant=(site:Site)=>waypoint(site,56,110,145)

export function soloRoads(options:Options){
  const {scene,world,trip,nav,fort,quads,notify}=options
  const {player}=nav
  const wake=tyreWake(scene)
  let data=freshGarage(),writing=false,clock=0
  const models=new Map<GarageKind,ReturnType<typeof createGroundModel>>()
  const quadsAt=new Map<number,Drive>()
  const point=new T.Vector3()
  let quad=-1
  let arrival:ReturnType<typeof groundRift>|undefined,departure:typeof arrival
  const activeGarage=()=>data.vehicles.find(v=>v.kind===data.rider)
  const active=()=>quad>=0?quadsAt.get(quad)??null:activeGarage()?.body??null
  const root=()=>quad>=0?quads[quad].root:data.rider?models.get(data.rider)?.root:undefined

  function stopRift(){
    if(arrival)arrival.root.visible=false
    if(departure)departure.root.visible=false
  }
  function restore(g?:GarageSave){
    stopRift()
    wake.clear()
    data=g?structuredClone(g):freshGarage()
    // The carrier owns an occupied quad after mount. Never carry the old
    // rider's saved body into a later on-foot garage transfer.
    data.atv=null
    for(const model of models.values())model.root.visible=false
    quadsAt.clear()
    quad=-1
    clock=0
  }
  function snapshot(){
    // Untouched garages cost no save upgrade. Once in use, keep one row per
    // model even on planets where none of those models are visible.
    if(quad<0&&!data.pending&&data.vehicles.every(v=>!v.body))return
    syncDecks()
    const out=structuredClone(data)
    if(!options.onFoot()||out.pending?.place!==trip.planet)out.pending=null
    out.atv=quad>=0?structuredClone(quadBody(quad)):null
    return out
  }
  function quadBody(i:number){
    const r=quads[i].root,p=r.getWorldPosition(point)
    const old=quadsAt.get(i)
    const yaw=r.parent===scene?r.rotation.y:Math.atan2(...direction(r))
    // Bay attachment, rescue and developer teleports discard old momentum.
    if(old&&Math.hypot(p.x-old.x,p.y-old.y,p.z-old.z)<.001&&Math.abs(wrap(yaw-old.yaw))<.001)return old
    const b=createDrive('ATV',p.x,p.y,p.z,yaw)
    quadsAt.set(i,b)
    return b
  }
  function direction(o:T.Object3D):[number,number]{
    const d=o.getWorldDirection(new T.Vector3())
    return [d.x,d.z]
  }
  function setQuad(i:number,saved?:Drive|null){
    quad=i
    data.rider=null
    if(i>=0){
      quadsAt.delete(i)
      const b=quadBody(i)
      if(saved){
        Object.assign(b,structuredClone(saved))
        quads[i].root.rotation.y=b.yaw
        poseGround(quads[i],'ATV',b,0,0,1,0)
      }
    }
    clock=0
  }
  function park(){
    const v=activeGarage(),b=active()
    if(!b)return
    b.speed=b.vx=b.vz=b.turn=b.load=b.steer=b.slip=0
    if(v&&b.grounded){
      const p=pos(b)
      const a=options.reserve()
      const live=trip.ark.here()&&fort.aboard(p),hull=live?fort:a?.root.visible&&a.aboard(p)?a:undefined
      if(hull&&Math.abs(hull.floorAt(b.x,b.z,b.y)-b.y)<1){
        const local=hull.root.worldToLocal(p)
        v.deck={hull:trip.state.bravo===live?'Bravo':'Alpha',x:local.x,y:local.y,z:local.z,yaw:b.yaw-hull.root.rotation.y}
      }
    }
    quad=-1
    data.rider=null
    clock=0
  }
  function syncDecks(){
    const s=trip.state
    for(const v of data.vehicles){
      const b=v.body,d=v.deck
      if(!d||!b)continue
      const live=(d.hull==='Bravo')===s.bravo
      const at=live?fort.root.position:point.fromArray(s.reserve!.hull.position)
      const yaw=live?fort.root.rotation.y:s.reserve!.hull.yaw
      v.place=live?s.sky.fortPlace:s.reserve!.place
      b.x=at.x+Math.cos(yaw)*d.x+Math.sin(yaw)*d.z
      b.y=at.y+d.y
      b.z=at.z+Math.cos(yaw)*d.z-Math.sin(yaw)*d.x
      b.yaw=yaw+d.yaw
    }
  }
  function draw(dt:number,detail:number,inside=false){
    syncDecks()
    for(const v of data.vehicles){
      const b=v.body
      let m=models.get(v.kind)
      if(!b||v.place!==trip.planet||Math.hypot(b.x-player.x,b.y-player.y,b.z-player.z)>2200){
        if(m)m.root.visible=false
        continue
      }
      const distance=Math.hypot(b.x-player.x,b.y-player.y,b.z-player.z)
      if(!m){m=createGroundModel(scene,v.kind,distance);models.set(v.kind,m)}
      const o=m.root
      o.visible=true;o.position.set(b.x,b.y,b.z);o.rotation.y=b.yaw
      poseGround(m,v.kind,b,distance,dt,detail,Number(v.kind===data.rider&&!inside))
    }
    const b=active(),m=quad>=0?quads[quad]:data.rider?models.get(data.rider):null
    if(b&&m){
      const {kind,x,y,z,yaw,contacts,pitch,roll,travel}=b
      world.tracks.push({id:quad>=0?quad:kind,kind,x,y,z,yaw,contacts,pitch,roll,travel})
      wake.scatter(m,b.kind,b,world,trip.planet,dt,detail<.6)
    }
    wake.step(dt)
  }
  function live(v:GroundVehicle){return v.place===trip.planet&&!!v.body}
  function close(x:number,y:number,z:number,r:number,except?:GarageKind,place=trip.planet){
    return data.vehicles.some(v=>{
      const b=v.body,p=profiles[v.kind]
      if(v.kind===except||v.place!==place||!b||Math.abs(y-b.y)>=r+p.height)return false
      const dx=x-b.x,dz=z-b.z,c=Math.cos(b.yaw),s=Math.sin(b.yaw)
      return Math.abs(dx*c-dz*s)<r+p.halfWidth&&Math.abs(dx*s+dz*c)<r+p.halfLength
    })
  }
  function nearest(){
    let dist=5.2,result:GarageKind|null=null
    for(const v of data.vehicles){
      if(!live(v)||v.kind===data.pending?.kind||!v.body||!resting(v.body))continue
      const d=player.distanceTo(pos(v.body))
      if(d<dist){dist=d;result=v.kind}
    }
    return result
  }
  function mount(kind:GarageKind){
    const v=data.vehicles.find(v=>v.kind===kind)
    if(!v?.body||!live(v)||data.pending||!resting(v.body))return false
    delete v.deck
    data.rider=kind
    clock=0
    quad=-1
    player.copy(pos(v.body))
    draw(0,1)
    return true
  }
  function outline(b:Site,kind:RoadKind,visit:(x:number,z:number)=>boolean){
    const s=Math.sin(b.yaw),c=Math.cos(b.yaw),p=profiles[kind]
    for(const u of [-p.halfWidth,0,p.halfWidth])for(const w of [-p.halfLength,0,p.halfLength]){
      if(!visit(b.x+u*c+w*s,b.z-u*s+w*c))return false
    }
    return true
  }
  function rampUsers(out:T.Vector3[]){
    for(const v of data.vehicles)if(live(v)&&v.body){
      const b=v.body
      outline(b,v.kind,(x,z)=>{out.push(new T.Vector3(x,b.y,z));return true})
    }
    return out
  }
  function rampBlocker(){
    for(const v of data.vehicles)if(live(v)&&v.body&&!v.deck){
      const b=v.body
      if(!outline(b,v.kind,(x,z)=>!fort.aboard(point.set(x,b.y,z))&&
        !(fort.ramp()&&point.distanceTo(fort.rampTip())<15)))return 'Park '+v.kind+' on deck or move clear of the ramp'
    }
    return ''
  }

  function sample(x:number,y:number,z:number):RoadSurface{
    const floor=nav.surface(x,z,y),roof=world.caves.roof(x,y,z)
    const ground=world.caves.floor(x,z,y)
    if(floor>ground+.02)return {floor,roof,deck:true}
    const fluids=world.fluids(),tile=fluids.lookup(x,z)
    const ice=world.ice.top(x,z)>=floor-.01
    const water=world.caves.level(x,y,z)
    const lava=trip.planet===4&&floor<16&&fluids.rock.floor(x,z,y)<floor-.01&&
      (fluids.land.raw(x,z)<16||!!fluids.rock.columns.get(Math.floor(x/4)*200001+Math.floor(z/4))?.some(
        (s:{low:number,high:number,depth:number})=>s.low<=floor+.1&&s.high>floor&&s.depth>.05))
    return {floor,roof,water,grip:world.grip(x,floor,z),ice,unstable:ice&&world.ice.floe(x,z),lava,
      wet:Math.max(tile&&Math.abs(tile.bed-floor)<1?tile.wet:0,water>floor?.95:0,Number.isFinite(roof)?0:world.air()?.wetness??0)}
  }
  function quadSurface(x:number,y:number,z:number):RoadSurface{
    if(trip.ark.local()&&Math.abs(trip.ship.y-y)<4&&Math.hypot(x-trip.ship.x,z-trip.ship.z)<14){
      const floor=trip.deck(point.set(x,y,z))
      if(Number.isFinite(floor))return {floor,deck:true}
    }
    return sample(x,y,z)
  }
  function clearSite(kind:GarageKind,x:number,y:number,z:number,yaw:number,delivery=false){
    if(world.prospect.blocksHull(kind,x,y,z,yaw))return false
    const r=profiles[kind].halfLength+1.5
    if(Math.abs(player.y-y)<profiles[kind].height&&Math.hypot(player.x-x,player.z-z)<r||close(x,y,z,r))return false
    if(!trip.away&&(track(x,z).d<r+6||gates.some(([u,w])=>Math.abs(x-u)<r+4&&Math.abs(z-w)<r+13)))return false
    if(!delivery&&trip.ark.local()&&Math.abs(trip.ship.y-y)<12&&Math.hypot(x-trip.ship.x,z-trip.ship.z)<r+17)return false
    const a=options.reserve()
    if(trip.ark.here()&&(fort.overHull(x,z,r)||fort.rampTip().distanceTo(point.set(x,y,z))<r+16)||
      a?.root.visible&&(a.overHull(x,z,r)||a.rampTip().distanceTo(point.set(x,y,z))<r+16))return false
    if(quads.some(o=>o.root.visible&&o.root.getWorldPosition(point).distanceTo(pos({x,y,z,yaw}))<r+2))return false
    if(trip.ark.busy(point.set(x,y,z),r)||trip.state.sea.craft.some(c=>c.place===trip.planet&&Math.hypot(x-c.x,y-c.y,z-c.z)<r+10))return false
    if(!outline({x,y,z,yaw},kind,(u,w)=>world.ready(u,w)&&!nav.blocked(u,y,w,.6,profiles[kind].height+.25)))return false
    return roadSiteFree(profiles[kind],x,y,z,yaw,options.trees,world.rockRise)&&!!exit({x,y,z,yaw},kind,true)
  }
  // Manual tractor transfers and automatic deliveries share these three rows.
  const vehicle=(kind:GarageKind)=>data.vehicles.find(v=>v.kind===kind)!
  const bays={
    vehicle,
    ready(kind:GarageKind){
      const v=vehicle(kind)
      return !writing&&!data.pending&&live(v)&&!!v.body&&resting(v.body)
    },
    valid(kind:GarageKind,site:Site){
      return !writing&&!data.pending&&!vehicle(kind).body&&validGarageSite(kind,site,sample,(...args)=>clearSite(kind,...args))
    },
    transfer(kind:GarageKind,site:Site|null){
      const v=vehicle(kind)
      if(site){
        v.body=createDrive(kind,site.x,site.y,site.z,site.yaw)
        v.place=trip.planet
      }else{
        if(data.rider===kind)data.rider=null
        v.body=null
        v.place=-1
        delete v.deck
      }
      draw(0,1)
      world.refreshShadows()
    },
    model(kind:GarageKind){
      let model=models.get(kind)
      if(!model){model=createGroundModel(scene,kind,0);models.set(kind,model)}
      if(!vehicle(kind).body)poseGround(model,kind,null,player.distanceTo(trip.ship),0)
      return model.root
    }
  }
  function exit(b:Site,kind:RoadKind,dry=false){
    const {halfWidth,halfLength}=profiles[kind]
    for(const [a,d] of [[halfWidth+1,0],[-halfWidth-1,0],[0,-halfLength-1],[0,halfLength+1]]){
      const s=Math.sin(b.yaw),c=Math.cos(b.yaw)
      const x=b.x+a*c+d*s,z=b.z-a*s+d*c
      const surface=sample(x,b.y,z)
      const y=surface.floor,water=surface.water??-Infinity
      const swimming=water>y+1.5&&!dry
      if(!Number.isFinite(y)||surface.unstable||surface.lava||dry&&water>y+.05||!swimming&&Math.abs(b.y-y)>2.5)continue
      const at=new T.Vector3(x,swimming?Math.max(y,water-1.22):y,z)
      if(nav.blocked(x,at.y,z,.38,1.7)||close(x,y,z,.2,kind==='ATV'?undefined:kind))continue
      if(quads.some((o,i)=>i!==quad&&o.root.visible&&o.root.getWorldPosition(point).distanceTo(at)<1.9))continue
      return at
    }
    return null
  }
  function canCall(){
    if(!options.onFoot()||writing||!nav.grounded||player.y>=1500||trip.state.sky.level)return false
    const s=sample(player.x,player.y,player.z)
    return Math.abs(player.y-s.floor)<.85&&player.y>=(s.water??-Infinity)-.1&&!s.unstable&&!s.lava
  }
  function deliveryClear(kind:GarageKind,x:number,y:number,z:number,yaw:number){
    return clearSite(kind,x,y,z,yaw,true)&&!Number.isFinite(world.caves.roof(x,y,z))&&
      !world.prospect.blocksHull(kind,x,y+23,z,yaw,{x,y,z,yaw})&&
      !world.prospect.blocksHull('Kestrel',x,y+23,z,yaw-Math.PI,{x,y:y+64,z,yaw:yaw-Math.PI})&&
      !world.baseworks.blocked(x,y+23,z,12,9)
  }
  const pose=()=>({x:trip.ship.x,y:trip.ship.y,z:trip.ship.z,yaw:trip.state.yaw})
  function call(kind:GarageKind){
    const v=data.vehicles.find(v=>v.kind===kind)
    if(data.pending||writing||!v)return false
    if(!canCall()){notify('Step onto stable ground to call a vehicle');return false}
    if(v.body&&!resting(v.body)){notify('Wait for '+kind+' to stop');return false}
    const from={x:player.x,y:player.y,z:player.z,yaw:options.heading()}
    const site=findGarageSite(kind,from,sample,(...args)=>deliveryClear(kind,...args))
    if(!site){notify('Find a wider, level patch away from ramps and water');return false}
    let scheduled=false
    // If a miner is active, exchange it at Meridian and save the reservation
    // together with the Kestrel's own cargo, gear and flight pose.
    options.dispatch(reserve=>{
      const start=v.body?waypoint(site,0,64,16):distant(site)
      const rollback=trip.dispatchHull(start.yaw,reserve,start)
      if(!rollback)return
      data.pending={kind,site,place:trip.planet,elapsed:0,stage:v.body?'fetch':'approach',from:pose()}
      scheduled=true
      notify('Kestrel '+(v.body?'fetching ':'delivering ')+kind+' · X Cancel')
      if(!reserve)options.save()
      return ()=>{data.pending=null;rollback()}
    })
    return scheduled
  }
  function cancel(message='Delivery cancelled'){
    if(!data.pending||writing)return false
    const {kind}=data.pending
    if(!vehicle(kind).body)message+=' · '+kind+' aboard Kestrel'
    data.pending=null;stopRift();notify(message);options.save()
    return true
  }
  async function handoff(){
    const pending=data.pending!
    const {kind,site,place,stage}=pending
    const body=vehicle(kind).body
    if(place!==trip.planet||!canCall()||player.distanceTo(pos(site))>40||(stage==='fetch')!==!!body||body&&!resting(body)||
      !validGarageSite(kind,site,sample,(...args)=>deliveryClear(kind,...args))){
      cancel('Site changed · Find open ground and call again')
      return
    }
    if(stage==='approach'){
      data.pending={kind,site,place,stage:'deploy',from:pose(),elapsed:0}
      sound.play('baylink','vehicles',.54,.78,trip.ship,180)
      return
    }
    // Each change of custody is atomic. Failed pickup leaves the source
    // parked, while a failed drop leaves the same ID safely aboard.
    const fetching=stage==='fetch'
    const target=structuredClone(data)
    target.pending=fetching?{kind,site,place,stage:'approach',from:pose(),elapsed:0}:null
    const row=target.vehicles.find(item=>item.kind===kind)!
    row.place=fetching?-1:place
    row.body=fetching?null:createDrive(kind,site.x,site.y,site.z,site.yaw)
    delete row.deck
    writing=true
    let ok=false
    try{ok=await options.commit(target)}
    catch(error){console.error('Ground fleet save failed',error)}
    finally{writing=false}
    if(data.pending!==pending)return
    if(!ok){cancel('Could not save delivery · Vehicle retained');return}
    data=target
    stopRift()
    draw(0,1)
    world.refreshShadows()
    if(fetching){
      groundRiftSound(trip.ship,true,480)
      notify(kind+' aboard Kestrel · Returning')
    }else{
      sound.play('mech','vehicles',.69,.85,site)
      notify(kind+' ready · Walk over and press E')
    }
  }
  function deliver(dt:number){
    const p=data.pending
    if(!p||writing)return
    if(!options.onFoot()||p.place!==trip.planet){cancel();return}
    // Resume a legacy pending request through the normal dispatch checks.
    if(!p.stage){data.pending=null;call(p.kind);return}
    const {stage,from,site}=p,duration=deliveryTime[stage]
    if(stage==='fetch'&&!p.elapsed)sound.play('flyby','vehicles',.81,.92,trip.ship,400)
    const previous=p.elapsed
    p.elapsed=Math.min(duration,p.elapsed+dt)
    if(stage!=='deploy'){
      // Rise before crossing the terrain, then descend directly over the pad.
      const to=stage==='fetch'?distant(site):waypoint(site)
      const u=p.elapsed/duration,{smoothstep,lerp}=T.MathUtils,k=smoothstep(u,.24,.83)
      const x=lerp(from.x,to.x,k),z=lerp(from.z,to.z,k),yaw=from.yaw+wrap(to.yaw-from.yaw)*k
      const top=Math.max(from.y,to.y)+25
      const y=lerp(lerp(from.y,top,smoothstep(u,0,.35)),to.y,smoothstep(u,.56,1))
      if(y<world.heightAt(x,z)-.15||world.prospect.blocksHull('Kestrel',x,y,z,yaw,pose())||
        world.baseworks.blocked(x,y,z,9,9)){cancel('Kestrel flight path blocked');return}
      trip.ship.set(x,y,z);trip.state.yaw=trip.model.rotation.y=yaw
      const v=vehicle(p.kind)
      if(stage==='fetch'&&p.elapsed>duration-.7&&live(v)&&v.body){
        departure??=groundRift(scene)
        departure.show(v.body,1-(duration-p.elapsed)/.7,options.reduced(),false)
        if(previous<=duration-.7)groundRiftSound(v.body,false)
      }
      if(stage==='approach'&&p.elapsed<.7&&pos(from).distanceTo(pos(distant(site)))<.01){
        arrival??=groundRift(scene)
        arrival.show(pose(),p.elapsed/.7,options.reduced())
      }else if(arrival)arrival.root.visible=false
    }
    if(p.elapsed>=duration)void handoff()
  }
  function shot(){
    const p=data.pending
    if(!p||p.stage!=='deploy'&&(p.stage!=='approach'||p.elapsed<deliveryTime.approach-1.2))return
    return {site:p.site,hover:waypoint(p.site),seconds:p.elapsed+(p.stage==='deploy'?deliveryTime.approach:0)}
  }
  function panel(){
    const ready=canCall()
    const help=!ready?'Step out onto solid ground to call a vehicle.':
      data.pending?'A vehicle is arriving. Close this menu and press X to cancel.':'Call a Kestrel delivery or use H from the '+trip.shipName()+' to deploy.'
    return '<small>FLEET &nbsp; / &nbsp; '+worlds[trip.planet]+'</small><h2 id="book-title">Ground fleet</h2><p>'+help+'</p>'+
      data.vehicles.map((v,i)=>{
        const label=data.pending?.kind===v.kind?'Arriving':data.rider===v.kind?'Occupied':v.body?
          (v.deck?v.deck.hull+' deck':resting(v.body)?'Parked':'Moving')+' · '+worlds[v.place]+
          (v.place===trip.planet?' · '+Math.round(player.distanceTo(pos(v.body)))+' m':''):'Aboard '+trip.shipName()
        const enabled=ready&&!data.pending&&(!v.body||resting(v.body))
        return '<article><div><strong>'+v.kind+'</strong><span>'+description[v.kind]+'</span><span class="garage-status">'+label+
          '</span></div><div class="cargo-actions"><button type="button" data-command="Digit'+(i+1)+'" '+(enabled?'':'disabled')+
          ' aria-label="Call '+v.kind+'"><kbd>'+(i+1)+'</kbd> Call</button></div></article>'
      }).join('')+'<footer>Tab for Fleet · Esc to close</footer>'
  }
  function choose(key:string){
    if(!/^Digit[1-3]$/.test(key))return false
    call(garageKinds[Number(key.slice(-1))-1])
    return true
  }

  function allowed(body:Drive,x:number,y:number,z:number,yaw:number){
    if(!world.ready(x,z))return false
    const isQuad=body.kind==='ATV',p=profiles[body.kind]
    if(trip.ark.local()&&trip.state.flight==='park'&&Math.abs(trip.ship.y-y)<4&&Math.hypot(x-trip.ship.x,z-trip.ship.z)<19){
      const q=trip.local(point.set(x,y,z)),old=trip.local(point.set(body.x,body.y,body.z))
      const bay=Math.abs(q.x)<4&&q.z> -6&&q.z<10.5
      const retreat=old.z> -5&&old.z<11&&Math.abs(old.x)<4&&q.z>old.z
      if(!retreat&&bay&&(!isQuad||atvFull(trip.state)||Math.abs(q.x)>1.55||q.z< -3||Math.abs(trip.door.rotation.x)>.6))return false
      if(!isQuad&&Math.abs(q.x)<4+p.halfWidth&&q.z> -8-p.halfLength&&q.z<10.5+p.halfLength&&
        Math.hypot(q.x,q.z)<=Math.hypot(old.x,old.z))return false
    }
    if(nav.blocked(x,y,z,isQuad?.84:p.halfWidth,p.height,true))return false
    if(!isQuad){
      const s=Math.sin(yaw)*p.halfLength*.74,c=Math.cos(yaw)*p.halfLength*.74
      if(nav.blocked(x+s,y,z+c,p.halfWidth,p.height,true)||nav.blocked(x-s,y,z-c,p.halfWidth,p.height,true))return false
    }
    return true
  }
  function guided(b:Drive,throttle:number,brake:boolean){
    if(b.kind!=='ATV'||throttle<=0||brake||!trip.ark.local()||trip.state.flight!=='park'||trip.state.sea.afloat||
      atvFull(trip.state)||Math.abs(trip.door.rotation.x)>=.6)return false
    const q=trip.local(point.set(b.x,b.y,b.z))
    return Math.abs(q.y)<4&&q.z>0&&q.z<11.55&&Math.abs(q.x)<1.85&&Math.cos(trip.state.yaw+Math.PI-b.yaw)>.78
  }
  function centre(b:Drive,distance:number){
    const q=trip.local(point.set(b.x,b.y,b.z))
    const delta=wrap(trip.state.yaw+Math.PI-b.yaw)*(1-Math.exp(-distance*.58))
    const adjusted=trip.port(q.x*Math.exp(-distance*.38),q.z)
    b.x=adjusted.x;b.z=adjusted.z;b.yaw+=delta
    b.vx=Math.sin(b.yaw)*b.speed;b.vz=Math.cos(b.yaw)*b.speed
    return q.z<=1.22&&Math.abs(q.x)<.85
  }
  const frozen:Driver['clear']=()=>false
  const dormant=new WeakMap<Drive,number>()
  let elapsed=0
  function advance(dt:number,throttle:number,steer:number,brake:boolean,
    gate?:(x0:number,z0:number,x:number,z:number)=>void){
    clock+=dt
    let secure=false
    const rider=quad>=0?quadBody(quad):active()
    while(clock>=wheelStep-1e-9){
      clock=Math.max(0,clock-wheelStep)
      elapsed+=wheelStep
      const entries:Driver[]=[]
      const x0=rider?.x??0,z0=rider?.z??0
      let x1=x0,z1=z0
      const assist=!!rider&&guided(rider,throttle,brake)
      const add=(body:Drive,attached=false)=>{
        const pilot=body===rider,close=!!rider&&Math.hypot(rider.x-body.x,rider.z-body.z)<12
        if(!pilot&&!close&&(attached||(dormant.get(body)??0)>elapsed))return
        entries.push({body,rockRise:world.rockRise,throttle:pilot?throttle:0,steer:pilot?steer:0,brake:!pilot||brake,parked:!pilot,
          formations:world.prospect,trees:options.trees,flatten:options.flatten,
          limit:world.cutSpeed,protected:!pilot||assist,clear:pilot?(...args)=>allowed(body,...args):frozen,
          moved:pilot&&gate?(x,_y,z)=>{x1=x;z1=z}:undefined,sample:body.kind==='ATV'?quadSurface:sample})
      }
      for(const [i,o] of quads.entries()){
        if(!o.root.visible||trip.state.carrier.stowed&&trip.state.carrier.slot===i||trip.state.rescue?.slot===i)continue
        if(i!==quad&&o.root.parent!==scene&&!rider)continue
        add(quadBody(i),o.root.parent!==scene)
      }
      for(const v of data.vehicles)if(live(v)&&v.body)add(v.body,!!v.deck)
      if(entries.length)stepDrives(entries,trip.planet)
      if(rider&&quad>=0){
        // Keep the stored solo yaw continuous across the back of the compass.
        rider.yaw+=Math.round((quads[quad].root.rotation.y-rider.yaw)/(2*Math.PI))*2*Math.PI
        if(assist&&rider.speed>0)secure=centre(rider,rider.speed*wheelStep)
        if(gate)gate(x0,z0,x1,z1)
      }
      for(const {body,parked} of entries){
        if(parked&&resting(body)&&Math.abs(body.vy)<.03)dormant.set(body,elapsed+.22)
        if(body.kind!=='ATV')continue
        for(const [i,a] of quadsAt)if(a===body){
          const m=quads[i]
          if(m.root.parent===scene){
            m.root.position.set(body.x,body.y,body.z)
            m.root.rotation.y=body.yaw
            poseGround(m,'ATV',body,player.distanceTo(m.root.position),wheelStep,1,0)
          }
        }
      }
      if(secure){clock=0;break}
    }
    if(rider)player.set(rider.x,rider.y,rider.z)
    return secure
  }
  function move(x:number,y:number,z:number,yaw:number,speed=0){
    const b=active()
    if(!b)return false
    world.prepare(x,z)
    Object.assign(b,createDrive(b.kind,x,y,z,yaw),{speed,vx:speed*Math.sin(yaw),vz:speed*Math.cos(yaw)})
    player.set(x,y,z)
    const o=root()!
    o.position.copy(player);o.rotation.set(0,yaw,0,'YXZ')
    clock=0
    return true
  }
  return {snapshot,restore,active,root,draw,deliver,shot,rampUsers,rampBlocker,park,setQuad,nearest,exit,mount,sample,bays,
    fleet:()=>data.vehicles,state:()=>data,panel,choose,close,call,cancel,advance,move,get writing(){return writing}}
}
