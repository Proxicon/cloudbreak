import {aegisView} from './aegis-view'
import {lunarView} from './lunar-view.ts'
import {warmLunarFlight} from './lunar-warmup'
import {lunarHud} from './lunar-hud.js'
import {lunarAudio} from './lunar-audio.js'
import {eyes,head,cutterPose} from './cutter'
import {wingContact} from './wing-clearance'
import {stations as mounts,gallery as bore,isFortress} from './bore-stations.js'
import {metrics} from './metrics.js'
import {crewDetails,crewPacing} from './crew-pacing.js'
import {sceneDetail} from './pacing.ts'
import {localDrive} from './crew-drive.js'
import {asteroidHit,asteroidRoof} from './asteroids.js'
import {fieldAltitude,hullBlocked,walkerBlocked} from './orbital-flight.js'
import {localWaterCeiling} from './crew-water.js'
import {updateOrbitalMaterial} from './orbital-material.js'
import {orbitMix} from './orbital'
import {orbitalStars} from './orbit'
import {hitsTrunk,bounds} from './modules'
import {padTerrain} from './outpost'
import {factorySound,industrySound,harvestSound} from './industry-audio'
import {hardwareSound} from './oasis-sound.js'
import {cutAim} from './cutter-sight'
import {oasisRig} from './oasis-rig.js'
import {createGroveView} from './oasis-grove-view.js'
import {miningModifiers} from './shipyard'
import {harvestView} from './harvest-view'
import {beams} from './tool-view.js'
import {weatherAudio} from './squall'
import {weather} from './weather'
import {exhaustColour} from './ignition.js'
import {afloat} from './swell'
import {motionClock,recordPose,samplePose,viewAngles,deckLinks,sampleDeck} from './crew-motion.js'
import {fleetCamera,tractorPose,constrainCamera,hoverChase} from './crew-camera.js'
import {asteroidCamera} from './asteroid-camera.js'
import {surfaceView,surfaceCamera,frameWrist} from './surface-view.js'
import {hailView} from './wrist-call'
import {deliveryCamera} from './delivery-camera'
import {flightPitch} from './drive.js'
import {isRoad,profiles} from './driving'
import {createGroundModel,groundRift,poseGround,seatEye,tyreWake} from './ground-models'
import {createRoadLights} from './road-lights'
import {kestrelMount,volley} from '../server/weapons.mjs'
import {kestrelPanel} from './kestrel-panel.js'
import {slipstream,bayLighting} from './crew-air.js'
import {hourAt,windTime} from './sky-clock.js'
import {unpackCaves} from '../server/cave-runs.mjs'
import {receiveNearby} from './fluid-link.js'
import {receiveSurfaces,surfaceCell} from './orbital-surface.js'
import {caveReplay,expandColumns} from './crew-caves.js'
import {rockfall} from './rockfall.js'
import {stations,pod as railPod} from './skyrail.js'
import {dive} from './dive.js'
import {liftAssembly} from './launch'
import {complexAssembly,roverAssembly} from './complex'
import {createFordRun} from './ford-run'
import {vehicleAssembly} from './vehicle-assembly'
import {railway,followGrade} from './rail'
import {reef,journal} from './ocean'
import {createEffects} from './effects'
import {wingSparks} from './wing-sparks'
import {firstContact,plasma as projectiles} from './plasma'
import {crewSound} from './crew-sound'
import * as T from 'three'
import {WebGPURenderer} from 'three/webgpu'
import {createWorld} from './world'
import {compatibilityFlight} from './projection'
import {harbour} from './harbour'
import {newSea} from './tides'
import {TerrainData} from './terrain-data'
import {fortressAssembly} from './fortress'
import {carrierHull,mothership} from './mothership'
import {fleet,fleetAssembly,floats} from './fleet'
import {radar} from './crew-radar'
import {portal,transfer,recallRift} from './crew-effects'
import {thrust} from './thrust'
import {instruments} from './bridge'
import {creature,field} from './guardians'
import {starshipAssembly} from './starship'
import {explorer} from './explorer'
import {packLights} from './jet-light'
import {thrusterLights} from './vehicle-light'
import {groundFireView} from './ground-fire-view'
import {sound} from './audio'
import {orbitView} from './orbit-view.js'
import {sight,rockAim} from './orbit-play.js'
import {relic,group,piece,trainModel} from './models'
import {panel,Ti,Au,carbon,windowBlue,softCube} from './forge'

const point=q=>new T.Vector3(q.x,q.y,q.z)
async function graphics(compiled){
  const backend=new URLSearchParams(location.search).get('renderer')
  if(!['webgl','compat'].includes(backend)){
    try{return await (await import('./gelatin.js')).createCinema(compiled)}
    catch(e){console.warn('WebGPU unavailable',e)}
  }
  // Direct WebGL2 avoids shader translation stalls on the first flight.
  return new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
}
// One speculative renderer, shared across PIN retries and pilot switches.
let preparing,expiry,compiled
export function prepareGraphics(){
  clearTimeout(expiry)
  const pending=preparing??=graphics((done,total)=>compiled?.(done,total))
    .catch(error=>{preparing=undefined;throw error})
  // Release the idle device if the pilot leaves the PIN prompt open.
  expiry=setTimeout(()=>{
    if(preparing!==pending)return
    preparing=undefined
    pending.then(r=>r.engine?r.release():r.dispose(),()=>{})
  },90000)
  return pending
}
export async function createView(settings={},send,notify,replaceCanvas,entry){
  compiled=entry.compiled
  const pending=prepareGraphics()
  clearTimeout(expiry)
  let renderer=await pending,present
  preparing=compiled=undefined
  entry.step(3,renderer.engine?'Gelatin WebGPU':'WebGL 2')
  await entry.paint()
  const measure=metrics(document.getElementById('prefs'))
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(56,1,.16,400000)
  scene.userData.orbitCamera=camera
  const surfaces=scene.userData.orbitalSurfaces=new Map(),acceptSurfaces=receiveSurfaces(surfaces)
  const orbit=orbitView(scene,camera)
  const jetLamps=packLights(scene)
  document.body.prepend(renderer.domElement)
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12
  const query=new URLSearchParams(location.search)
  let pacing=crewPacing(query,settings.quality,renderer,window),submitted=true
  const {preset}=pacing,low=preset==='low'
  renderer.shadowMap.enabled=!low;renderer.shadowMap.type=T.PCFShadowMap
  function resize(){
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()
    pacing.applyResolution()
    renderer.setSize(innerWidth,innerHeight)
  }
  resize();addEventListener('resize',resize)
  scene.userData.nativeOcean=!!renderer.engine
  const world=createWorld(scene,2841,renderer instanceof WebGPURenderer,true)
  entry.step(4,'Terrain ready')
  await entry.paint()
  const stars=orbitalStars(scene),skyTint=new T.Color(0x04091a)
  const engines=thrusterLights(scene)
  const fires=groundFireView(scene,world,renderer instanceof WebGPURenderer)
  if(!renderer.engine)compatibilityFlight(scene)
  const clouds=weather(scene,false),shower=weatherAudio(sound)
  const rubble=rockfall(scene,world,sound)
  let runoffSound
  let subView=dive(scene,world,renderer)
  let roadLights=createRoadLights(scene,!!renderer.engine,true)
  const wind=slipstream(scene),lights=bayLighting(scene)
  let cells=[],waterRuns=[],hour,replay
  // Finish before the first low-altitude terrain request, including a
  // transfer or a large correction that skips the usual descent.
  const caveCeiling=localWaterCeiling
  function restoreCaves(until=Infinity){
    while(replay){
      if(replay.step(cells,world)){replay=undefined;break}
      if(performance.now()>=until)break
    }
  }
  const explosions=createEffects(scene,()=>{},world.bedAt)
  const scrapes=wingSparks(scene,sound)
  const bolts=projectiles(scene,world,camera,explosions.burst,()=>{})
  const audio=crewSound()
  // Play the release at input time. Negative ids are local only, and
  // cannot create contacts. The server owns travel, cooldowns and damage.
  const driver=localDrive()
  // A preview never cuts its own route. Check the leading footprint
  // against the last accepted terrain, molten deposits and module walls.
  function space(x,y,z,t){
    const rock=world.fluids().rock
    const w=t.kind==='Kestrel'?12:t.kind==='ATV'?2:t.kind?head(t.kind)?.[0]??4:.32
    const h=t.kind==='Kestrel'?9:t.kind?head(t.kind)?.[2]??4:1.8
    if(world.baseworks.blocked(x,y,z,w,h)||rock.solid(x,y+.05,z))return false
    if(t.kind==='Kestrel'&&(!t.air||t.orbit||y<world.water(x,z)+3))return false
    if(t.kind==='Kestrel'&&Number.isFinite(world.caves.roof(t.x,t.y,t.z))&&
       wingContact(world.rock,t,{x,y,z,yaw:t.yaw}))return false
    if(y>=fieldAltitude&&state&&(t.kind==='Kestrel'?
      hullBlocked(state.planet,t,{x,y,z},t.yaw,t.yaw,state.asteroids):
      walkerBlocked(state.planet,x,y,z,w,h,state.asteroids)))return false
    if(t.kind==='ATV'&&world.water(x,z)>y+.2)return false
    if(!t.kind&&!t.swim&&world.water(x,z)>y+.7)return false
    for(const [u,v] of [[0,0],[w,0],[-w,0],[0,w],[0,-w]]){
      const a=x+u,b=z+v
      if(world.caves.solid(a,y+.25,b)||world.caves.roof(a,y,b)<y+h)return false
    }
    return true
  }
  const pose=(kind,t,yaw,pitch,station)=>head(kind)&&cutterPose(kind,t,yaw,pitch,station,t.yaw)
  function stationRay(v,station,pan,pitch){
    const m=moving.get(v.id)
    return cutterPose(v.kind,m.pos,pan,pitch,station,m.yaw)
  }
  entry.step(5,'Environment ready')
  await entry.paint()
  const rig=oasisRig(scene,world),groves=createGroveView(scene,world)
  const tools=group(scene)
  const focus=harvestView(scene,camera,document.getElementById('hud'))
  const cutters=beams(tools,sound,world.caves,camera,focus)
  const pullAudio=harvestSound(true)
  const previews=new Set(),drops=new Set(),reticle=document.querySelector('.reticle')
  let nextPreview=0,feedback
  function predict(op,seq,v,yaw,pitch,focus){
    // A delayed pose can still report the last cooldown after the next
    // input is due. Gate local feedback on elapsed time since our click.
    if(!me||me.transit||v&&v.driver!==me.id||performance.now()<nextPreview)return
    const s={tick:state.tick,bombs:[],nextId:0},p={...me}
    if(op==='fire'){
      volley(s,p,v&&{...v},yaw,pitch,0,focus)
      for(const b of s.bombs)if(b.launch===s.tick){
        const dx=-Math.sin(b.yaw)*Math.cos(b.pitch),dy=Math.sin(b.pitch),dz=-Math.cos(b.yaw)*Math.cos(b.pitch)
        let d=0
        while(d+1<=Math.min(36,b.velocity*.045)&&!world.caves.solid(b.x+dx*(d+1),b.y+dy*(d+1),b.z+dz*(d+1)))d++
        observe({...b,id:-seq*8-b.id,x:b.x+d*dx,y:b.y+d*dy,z:b.z+d*dz})
      }
    }else{
      if(v?.kind!=='Kestrel')return
      sound.play('orbcast','combat',.75,1,point(v),490)
      p.cooldown=s.tick+16
    }
    nextPreview=performance.now()+(p.cooldown-s.tick)*50-50
    previews.add(seq)
    if(previews.size>32)previews.delete(previews.values().next().value)
    reticle.animate([{scale:op==='drop'?1.65:1.35,color:'#ffdf94'},{scale:1}],{duration:175})
    feedback={seq,op,at:performance.now()}
  }
  const predicted=b=>b.shooter===me?.id&&previews.has(b.input)
  function observe(b,hit=false){
    const origin=point(b.origin||b),end=point(b)
    const v={family:b.family||'wingorb',origins:[origin],target:end,speed:b.velocity,
      size:b.size||.82,submerged:b.source==="Bubble"&&origin.y<world.water(origin.x,origin.z),radius:b.power,depth:b.depth||0,arc:b.arc}
    bolts.observe(b.id,origin,end,v,hit?{point:end,wet:b.type==='steam',ice:!!b.ice||b.planet===2}:undefined,
      predicted(b)?-8*b.input-(b.id-b.salvo):undefined)
  }
  const display=radar(world),panelView=instruments(renderer.domElement),kestrelView=kestrelPanel(renderer.domElement)
  let firstPerson=true,shot,excavator=false,station
  const hud=document.getElementById('hud')
  const cinema=fleetCamera(),clip=(pivot,eye)=>constrainCamera(world.caves,pivot,eye)
  const landingCamera=asteroidCamera(),delivery=deliveryCamera()
  let dropSubject
  const boots=surfaceView()
  const hail=hailView(scene,sound)
  const sea=newSea(),dock=harbour(scene,world,()=>{})
  const tags=document.getElementById('tags'),pool=new Map(),moving=new Map(),seen=new Set(),effects=[]
  const clock=motionClock(),angles=viewAngles(),treads=tyreWake(scene)
  const seatRotation=new T.Euler(0,0,0,'YXZ')
  world.baseworks.setClearance(m=>{
    if(world.protectedSite(m.x,m.z))return false
    if(m.k===14&&!padTerrain(m,(x,z,y)=>world.caves.floor(x,z,y)))return false
    if(state?.fleet?.some(v=>isRoad(v.kind)&&!v.carrier&&Math.abs(v.y-m.y)<6&&
      Math.hypot(v.x-m.x+.3*(v.vx||0),v.z-m.z+.3*(v.vz||0))<(m.k>=11?3.5:7.5)))return false
    const h=world.caves.floor(m.x,m.z,m.y+.5)
    if(h>m.y+.8)return false
    if(m.k>=11){
      if(hitsTrunk(m,world.prospect.roadTrees(m.x,m.z,2,(state?.tick??0)/20)))return false
      const {w,d}=bounds(m)
      for(const x of [-w,0,w])for(const z of [-d,0,d])if(world.caves.solid(m.x+x,m.y+1.7,m.z+z))return false
    }
    return Math.abs(h-m.y)<=2||world.baseworks.save().some(q=>q.hp&&Math.abs(q.x-m.x)<=6&&Math.abs(q.z-m.z)<=6&&Math.abs(q.y-m.y)<=6)
  })
  let state,me,map,hydro,previous=performance.now(),elapsed=0,frames=0
  // Time spent in a background tab is not a GPU stall. Start a fresh
  // sampling window on return and leave the server clock alone.
  let resumed=false
  function resetSamples(){
    resumed=true;elapsed=frames=0
    submitted=true;pacing.budget.reset()
  }
  document.addEventListener('visibilitychange',resetSamples)
  const trackRoot=group(scene),tracks=railway(trackRoot,world.heightAt)
  const race=createFordRun(scene,world.heightAt)
  const diver=new T.Vector3(),trip={state:{sea},finds:Array.from({length:18},()=>new T.Object3D())}
  const life=reef(scene,camera,world,trip,diver,notify,()=>send('scan',{species:sea.journal.at(-1)}))
  const hint=document.getElementById('instruments')
  const prepared=new Map(),detailRanges=crewDetails(scene)
  const assembly=vehicleAssembly(modelParts)
  function model(v){
    detailRanges.vehicleAdded()
    return assembly.request(v)
  }
  function* modelParts(v){
    // Reuse the precompiled shells for the first actual transfer.
    const ready=prepared.get(v.kind)
    if(ready){
      prepared.delete(v.kind)
      scene.add(ready.root)
      return ready
    }
    // Build out of sight. A cancelled descent never leaves half a vehicle,
    // a booster or a landing marker in the active scene.
    const staging=new T.Scene()
    if(['Alpha','Bravo','Delta'].includes(v.kind)){
      const fort=yield* fortressAssembly(staging,world,false)
      fort.restore({position:point(v).toArray(),yaw:v.yaw,ramp:!!v.ramp})
      yield
      fort.hardware=yield* liftAssembly(staging,fort)
      scene.add(...staging.children)
      return fort
    }
    if(v.kind==='Base'){
      const root=group(staging),complex=yield* complexAssembly(root,false,false)
      scene.add(root)
      return {root,complex}
    }
    if(v.kind==='Rail'){
      const parts=trainModel()
      scene.add(parts.train)
      return {root:parts.train,coach:parts.coachBody,axles:parts.axles,turret:parts.turret}
    }
    if(v.kind==='Meridian'){
      const ark=mothership(scene)
      stations(ark.root)
      return ark
    }
    if(v.kind==='Kestrel'){
      const root=group(staging)
      const ship=yield* starshipAssembly(root)
      const quad=yield* roverAssembly(ship.hull,0,0,0x489a91,Au)
      scene.add(root)
      const wash=thrust(scene,root,world,ship.hull)
      const gear=floats(ship.hull),shield=field(root,29,0x44dfff)
      quad.root.position.set(0,.78,2)
      return {root,...ship,bank:0,wash,gear,shield,quad}
    }
    if(v.kind==='ATV'){
      const quad=yield* roverAssembly(staging,0,0,0x489a91,Au)
      scene.add(quad.root)
      return quad
    }
    if(isRoad(v.kind))return createGroundModel(scene,v.kind,point(me).distanceTo(v))
    const rig=yield* fleetAssembly(staging,['Anchor','Bubble','Sol','Nova'].indexOf(v.kind),true)
    scene.add(rig.root)
    return rig
  }
  function get(key,make){
    if(!pool.has(key)){
      const entry=make()
      entry.root.visible=false
      pool.set(key,entry)
    }
    const a=pool.get(key);a.used=true;a.root.visible=true
    if(a.preparedForLanding){
      a.preparedForLanding=false
      detailRanges.vehicleAdded()
    }
    return a
  }
  const projected=new T.Vector3()
  function tag(a,pos,name,color,height=0,inbound=false){
    if(shot&&!inbound)return
    const v=projected.copy(pos)
    v.y+=height
    const offset=inbound?-Math.min(.25*innerHeight,24+10*innerHeight/camera.position.distanceTo(v)):0
    v.project(camera)
    a.tagged=!(v.z>1||v.z<0||Math.abs(v.x)>1||Math.abs(v.y)>1)
    if(!a.tagged)return
    if(!a.tag){
      a.tag=document.createElement('span');tags.append(a.tag)
    }
    // Stationary labels need no DOM writes. In motion, retain their text
    // nodes and change visibility only when an entry enters or leaves view.
    if(a.tag.textContent!==name)a.tag.textContent=name
    const style='left:'+50*(1+v.x)+'%;top:'+50*(1-v.y)+'%;border-color:'+color+(inbound?';margin-top:'+offset+'px':'')
    if(a.tagStyle!==style)a.tag.style.cssText=a.tagStyle=style
  }
  let arrival=false,aimAt=0,aimRange=26000,rangeSeat,aimSeat,aimOrigin
  function accept(f,player){
    if(f.map){
      const m=f.map
      const append=f.editOffset!==undefined
      const previous=replay?.length??cells.length
      if(!append){waterRuns=[];previews.clear();nextPreview=0;replay=undefined}
      const changedWorld=!map||map.seed!==m.seed||m.generator!==undefined&&map.generator!==m.generator||!state||f.tick<state.tick||previous>f.offset
      if(append){
        if(changedWorld||map.changes.length!==f.editOffset||previous!==f.offset){
          return false
        }
        if(!f.caveOnly){
          const washes=m.changes.filter(e=>e.drift).length
          if((map.erosion??0)+washes!==(m.erosion??0))return false
          m.geology=map.geology
        }
        m.changes=f.caveOnly?map.changes:map.changes.concat(m.changes)
      }
      const highHome=f.planet===0&&player.y>caveCeiling
      const orbitalArrival=changedWorld&&player.y>=6000
      if(!append){
        cells.length=f.offset||0
        if(orbitalArrival&&highHome)replay=caveReplay(f)
      }
      let batch=[]
      if(!replay||append){
        const runs=f.caveColumns?expandColumns(f.caveColumns):f.caveRuns
        batch=runs?unpackCaves(runs):f.excavations||[]
        if(!replay)for(const c of batch)cells.push(c)
      }
      if(changedWorld){
        cinema.clear();landingCamera.clear();delivery.clear();shot=undefined
        scrapes.clear()
        hour=hourAt(f.sky,f.tick)
        runoffSound=undefined;rubble.clear();treads.clear();life.reset();world.reset(m.seed,orbitalArrival);moving.clear();seen.clear();drops.clear();bolts.clear();explosions.clear();audio.reset()
        for(const fx of effects)fx.mesh.visible=false
      }
      // A full checkpoint can replace the tail of a prior save.
      if(append){
        if(m.hydro)Object.assign(hydro,m.hydro)
        for(let i=map.changes.length;i<m.changes.length;i++){
          const e=m.changes[i]
          if(e.drift)world.runoff(e)
          else world.deform(new T.Vector3(e.x,0,e.z),e.radius,e.depth,true)
        }
        if(m.ice)world.ice.sync(m.ice)
      }else{
        hydro=m.hydro
        const data=new TerrainData(m.seed,world.homeData(),m.geology)
        for(const e of m.changes)data.deform(e.x,e.z,e.radius,e.depth,e.drift)
        world.restore({geology:m.geology,ramps:m.ramps,caves:cells,seed:m.seed,ice:m.ice&&{...m.ice,waves:[]},count:m.changes.length,edits:data.edits},orbitalArrival)
        if(hydro){sea.hydro=hydro;world.hydro(hydro)}
      }
      if(!f.caveOnly){
        // Equalisation completes on a water tick after the original E
        // command. Sound that second leaf only when it actually moves.
        if(append&&map.modules?.some(q=>q.cycle)){
          for(const prior of map.modules)if(prior.cycle){
            const opened=m.modules?.find(q=>q.uid===prior.uid&&q.hp&&q.leaf)
            if(opened)industrySound('doorOpen',bounds(opened),false)
          }
        }
        world.baseworks.restore(m.modules||[],append)
        world.caves.panelsChanged()
        world.helios.sync(m.lights??[])
        // A four-metre foundation is separate from the habitat modules.
        // Reserve its half-diagonal until an undo or dig removes the panel.
        world.reserveTrees(m.buildings.map(({x,z})=>({x,z,r:3})))
      }
      if(append&&(batch.length||m.ramps?.length)){
        if(replay)replay.append(batch,m.ramps)
        else world.extendCaves(batch,m.ramps)
      }
      if(!f.caveOnly)map=m
    }
    if(replay&&(player.y<=caveCeiling||f.waterHeads||f.fluids||f.flood||f.tributaries))restoreCaves()
    if(f.fluids){
      if(f.fluids.revision!==(f.map?.revision??map?.revision))return false
      receiveNearby(world.fluids(),f.fluids)
    }
    if(f.caveOnly&&map)map.revision=f.map.revision
    world.scorch((f.burns||[]).map(b=>({...b,t:9-(b.until-f.tick)/20})))
    if(f.streamReset||f.waterDiscard)waterRuns=[]
    if(f.waterRuns)waterRuns=f.waterRuns
    if(f.waterHeads){
      if(f.waterRevision!==undefined&&f.waterRevision!==map?.revision)return false
      if(f.waterHeads.length&&!waterRuns.length||waterRuns.length%3)return false
      for(let i=0;i<waterRuns.length;i+=3)
        if(waterRuns[i]+waterRuns[i+1]>cells.length||waterRuns[i+2]>=f.waterHeads.length)return false
      world.caves.levels(cells,waterRuns,f.waterHeads)
    }
    if(f.hydro&&hydro)Object.assign(hydro,f.hydro)
    if(f.ice)world.ice.sync(f.ice)
    if(f.flood)world.receiveFlood(f.flood,f.spills??world.spills())
    if(f.tributaries)world.receiveStreams(f.tributaries)
    if(!acceptSurfaces(f,map))return false
    f.fires??=state?.planet===f.planet?state.fires:[]
    if(state&&state.planet!==f.planet)arrival=!f.fleet.find(v=>v.id===player.seat)?.lunar
    if(me&&player.planet===me.planet&&!player.seat&&!me.seat&&!(player.vy< -7)&&point(player).distanceTo(point(me))>40)sound.play('portal','environment',.65)
    sea.journal=[...(player.journal||[])]
    trip.planet=f.planet;trip.away=!!f.planet
    if(f.planet===6)for(let j=0;j<3;j++){
      const o=trip.finds[15+j],item=f.items.find(q=>q.index===j)
      o.visible=!!item
      if(item)o.position.copy(item)
    }
    clock.observe(f.tick,performance.now(),!moving.size)
    driver.observe(f,player,f.fleet.find(v=>v.id===player.seat))
    world.baseworks.lunar(f.planet===7)
    if(f.industry?.prospect)world.prospect.sync(f.industry.prospect)
    groves.sync(f)
    world.industryTime(f.tick/20)
    if(state?.planet!==f.planet)orbit.reset()
    // The owner hears the command even if the empty ship is on the
    // other side of the Moon and outside this client's visible fleet.
    if(state&&me?.id===player.id&&f.lunarRecall?.some(r=>!state.lunarRecall?.some(old=>old.id===r.id))){
      sound.play('lunarRecall','interface',.5)
    }
    if(f.orbital?.note&&f.orbital.note.tick!==state?.orbital?.note?.tick)notify(f.orbital.note.message)
    state=f;me=player
    const present=new Set()
    for(const q of [...f.pilots,...f.fleet,...f.guards]){
      present.add(q.id)
      const seat=q.seat&&f.fleet.find(v=>v.id===q.seat)
      moving.set(q.id,recordPose(moving.get(q.id),q,seat,f.tick,f.cutters?.some(c=>c.contact&&c.id===(seat||q).id)))
    }
    for(const id of moving.keys())if(!present.has(id))moving.delete(id)
    berths=deckLinks(f,moving)
    audio.sample(f,player)
    for(const b of f.bombs)if(b.mode==='plasma')observe(b)
    for(const e of f.events)if(!seen.has(e.id)){
      seen.add(e.id)
      if(seen.size>128)seen.delete(seen.values().next().value)
      if(e.type==='aegispass'||e.type==='aegisblock'){aegis.contact(e);continue}
      if(hardwareSound(e,f,me))continue
      if(e.type==='wingBump'){
        if(e.planet===f.planet&&f.tick-e.tick<9)scrapes.hit(e,e.ship===me.seat,settings.flashes)
        continue
      }
      if(e.type==='groundRift'){audio.groundRift(e);continue}
      if(e.type==='asteroid'){bolts.retire(e.id);orbit.strike(e,e.heavy);continue}
      if(e.type==='fractureCannon'){sound.play('starcannon','combat',.85,1,e,640);continue}
      if(e.type==='recallRift'){
        sound.play(e.entering?'arrive':'rift','vehicles',.65,1,point(e),1500)
        continue
      }
      if(e.type==='erosion'){if(f.tick-e.tick<10)runoffSound=e;continue}
      if(e.type==='collapse'){rubble.add(e);continue}
      if(e.mode==='plasma'){observe(e,true);continue}
      const wet=f.planet===2||e.ice||e.type==='steam'||world.water(e.x,e.z)>=e.y-.5
      if(e.type==='defeat')sound.play('reward','interface',.55)
      else if(e.type==='stun'||e.type==='hit')sound.play('shield','combat',.55,1,point(e),120)
      else sound.impact(e,wet,e.power)
      world.motion.hit(e.x,e.y,e.z,e.power*.12)
      spray(e,wet)
    }
    return true
  }
  function spray(e,wet){
      for(let i=0;i<Math.min(28,e.power);i++){
        let fx=effects.find(x=>!x.mesh.visible)
        if(!fx){
          if(effects.length>=80)break
          const mesh=new T.Mesh(new T.IcosahedronGeometry(1,1),new T.MeshBasicMaterial({transparent:true,depthWrite:false}))
          fx={mesh};effects.push(fx);scene.add(mesh)
        }
        const r=e.type==='splash'?.96:Math.sqrt(e.power),a=i*2.4
        Object.assign(fx,{age:0,r,steam:e.type==='steam',speed:new T.Vector3(Math.cos(a)*r,2*r+Math.random()*r,Math.sin(a)*r)})
        fx.mesh.visible=true;fx.mesh.position.copy(e);fx.mesh.material.color.set(wet?0xd5faff:0xf6bb72)
      }
  }
  if(location.hostname==='127.0.0.1'&&new URLSearchParams(location.search).has('qa')){
    // Distinguish a planted tree from an instance submitted on the last frame.
    window.crewForest=(x,z,r=48)=>{
      const drawn=[]
      for(const mesh of scene.children){
        if(!mesh.visible||mesh.userData.treeLevel===undefined)continue
        const matrices=mesh.instanceMatrix.array
        for(let i=0;i<mesh.count*16;i+=16){
          const u=matrices[i+12],v=matrices[i+14]
          if((u-x)**2+(v-z)**2<=r*r)drawn.push([u,matrices[i+13],v])
        }
      }
      return {seed:world.seed(),y:world.bedAt(x,z),trees:world.forestNear(x,z,r),drawn,stats:scene.userData.forestStats}
    }
  }
  const aegis=aegisView(scene,camera,low)
  const lunar=lunarView(scene,camera),rangeHud=lunarHud(camera,world),moonSound=lunarAudio(sound)
  const machines=factorySound()
  let warmFleet,warming=false,berths=[]
  async function compileVisible(samples){
    // The target scene already provides the live lights. Borrow only the
    // visible geometry without reparenting objects or compiling hidden layers.
    const batch=new T.Group()
    batch.visible=false
    batch.children.push(samples)
    scene.traverseVisible(o=>{
      if((o.isMesh||o.isPoints||o.isLine||o.isSprite)&&o.geometry?.attributes.position){
        batch.children.push(o)
      }
    })
    await renderer.compileAsync(batch,camera,scene)
  }
  function draw(now){
    if(warming)return
    const measured=resumed?0:Math.max(0,(now-previous)*.001),dt=Math.min(.1,measured)
    previous=now;resumed=false
    if(!state)return
    // Charge backpressure to the prior submission. A rejected
    // draw still advances input, interpolation, audio and local effects.
    const previousLevel=pacing.budget.level
    if(pacing.budget.sample(measured*1000,preset,submitted))pacing.applyResolution()
    const {light,urgent,road:roadDetail,wash:strength}=sceneDetail(preset,pacing.budget.level,previousLevel)
    display(state,me,map)
    const time=clock.time(now),t=Math.min(time*.001,state.tick*.05+.12),crew=state.fleet.find(v=>v.id===me.seat)
    for(const [id,m] of moving)samplePose(m,time,dt,id===me.id||id===me.seat?world.caves:null)
    // A callback's frame timestamp can predate an input dispatched just
    // before drawing. Sample the local history on its own input clock.
    const beamsNow=driver.draw(performance.now(),dt,state,me,crew,moving,space,pose)
    sampleDeck(berths)
    for(const o of pool.values()){o.used=false;if(o.tag)o.tagged=false}
    scene.userData.downwash=undefined
    const pos=moving.get(me.id).pos
    if(replay)restoreCaves(pos.y<=caveCeiling?Infinity:performance.now()+(pos.y>44000?1.5:3))
    const contact=boots(!crew&&me.bootSurface,now,dt,settings.reducedMotion)
    let {yaw,pitch}=angles.sample(now),inside=firstPerson
    const road=crew&&isRoad(crew.kind)?profiles[crew.kind]:null
    const range=road?Math.max(9,road.halfLength*4.04):({Kestrel:46,Alpha:150,Bravo:150,Delta:150,Base:82,Rail:32,Meridian:1150,ATV:9,Anchor:26,Bubble:24,Sol:26,Nova:26})[crew?.kind]||5.8
    const chair=road?(me.chair??(crew.driver===me.id?0:1)):0
    // Rear passengers use the clear instrument view. The front row sees
    // the model's actual dashboard, suspension and steering column.
    let dashboard=inside&&road&&chair<2&&!(crew.kind==='ATV'&&chair)
    const ship=crew?.kind==='Kestrel'
    const hover=ship&&crew.driver===me.id&&crew.air&&!crew.cruise&&!crew.task&&!crew.docked
    if(me.transit)yaw=me.yaw
    const suit=crew?.kind==='Sol'||crew?.kind==='Nova'
    const look=pos.clone();look.y+=ship?7:suit?5.6:crew?range*.105:1.55
    // Input keeps its free-look offset from the newest heading. Reapply it
    // to the rendered pose so the screen turns with the wheels between packets.
    const seat=road?moving.get(crew.id):null
    const heading=seat?yaw+seat.yaw-crew.yaw:yaw
    const tilt=inside&&seat?T.MathUtils.clamp(pitch+(seat.drive?.pitch??0)*(settings.reducedMotion?.4:.8),-1.5,1.5):pitch
    const direction=new T.Vector3(-Math.sin(heading)*Math.cos(tilt),Math.sin(tilt),-Math.cos(heading)*Math.cos(tilt))
    camera.position.copy(look).addScaledVector(direction,-range)
    // Look over the vehicle along the same line as the server muzzles.
    // Sample contact distance separately so looking around remains smooth.
    const up=new T.Vector3(Math.sin(heading)*Math.sin(tilt),Math.cos(tilt),Math.cos(heading)*Math.sin(tilt))
    // A range sample may be cached. A muzzle position must never survive
    // a frame or a change of seat, particularly while flying in the cabin.
    aimSeat=crew?.id
    aimOrigin=undefined
    const target=(muzzle)=>{
      aimOrigin=muzzle.clone()
      if(rangeSeat!==crew.id||now>=aimAt){
        rangeSeat=crew.id;aimAt=now+90
        const hit=firstContact(world,muzzle,muzzle.clone().addScaledVector(direction,360))
        aimRange=hit?hit.point.distanceTo(muzzle):26000
      }
      return muzzle.clone().addScaledVector(direction,aimRange)
    }
    const height=ship?14:suit?8:crew?.kind==='Anchor'?8:crew?.kind==='Rail'?10:road?road.height*.84:0
    if(!inside&&hover){
      hoverChase(camera.position,pos,direction,heading,tilt,world.caves,0,state.planet===7)
    }else if(!inside&&height){
      const pivot=pos.clone()
      pivot.y+=ship?2.18:suit?6.2:crew.kind==='Rail'?7:crew.kind==='Anchor'?3.19:road.height*.67
      camera.position.copy(pivot).addScaledVector(direction,-range).addScaledVector(up,height)
      if(suit)camera.position.addScaledVector(new T.Vector3(Math.cos(yaw),0,-Math.sin(yaw)),10)
      const forward=ship?3.18:suit?3:crew.kind==='Anchor'?7.54:crew.kind==='Rail'?2.6:0
      pivot.x-=Math.sin(yaw)*forward;pivot.z-=Math.cos(yaw)*forward
      if(road)look.copy(pivot).addScaledVector(direction,range*.29)
      else look.copy(target(pivot))
    }
    if(me.transit){
      camera.position.copy(pos).addScaledVector(direction,-6)
      camera.position.y+=3
    }else if(inside){
      camera.position.copy(pos)
      camera.position.y+=crew?.kind==='Meridian'?115:eyes[crew?.kind]??eyes.Pilot
      if(road){
        // View limits and the horizon stay independent of suspension roll.
        // The attachment point still follows the selected chair in a turn.
        seatRotation.set(-(seat.drive?.pitch??0),seat.yaw+Math.PI,-(seat.drive?.roll??0))
        camera.position.fromArray(seatEye(crew.kind,chair))
          .applyEuler(seatRotation).add(seat.pos)
      }
      if(ship)camera.position.addScaledVector(direction,12)
      look.copy(camera.position).add(direction)
    }
    const artillery=['Alpha','Bravo','Delta','Base'].includes(crew?.kind)
    const pod=station!==undefined&&crew?.driver===me.id&&isFortress(crew.kind)?
      stationRay(crew,station,yaw,pitch):undefined
    const sight=inside&&artillery
    if(pod){
      // The clear view and the seated view use the same physical sight
      // line. Hide the housing in clear view instead of panning through a wall.
      camera.position.set(pod.x,pod.y+pod.eye,pod.z)
      direction.set(pod.dx*pod.flat,pod.dy,pod.dz*pod.flat)
      look.copy(camera.position).add(direction)
      pitch=pod.pitch
    }else if(sight){
      // Sight lives above the breech, with the actual barrel in the lower
      // field of view. Align the crosshair with the muzzle's first contact.
      const base=crew.kind==='Base',c=Math.cos(crew.yaw),s=Math.sin(crew.yaw),x=base?33.4:33.4*.84
      const pivot=pos.clone().add(new T.Vector3(x*c-12.25*s,base?16.37:32.37,-x*s-12.25*c))
      const muzzle=pivot.clone().addScaledVector(direction,62.4024)
      camera.position.copy(pivot).addScaledVector(direction,11).addScaledVector(up,5.5)
      look.copy(target(muzzle))
    }
    // Resolve after chase offsets and cabin placement. Keep the near
    // plane clear through the entire orbit, even across a voxel corner.
    if(!pod&&!me.transit&&(!inside||ship)&&range<200){
      const pivot=pos.clone()
      pivot.y+=ship?5:suit?5:crew?3:1.55
      const hit=pivot.y>=fieldAltitude&&asteroidHit(state.planet,pivot,camera.position,.4,state.asteroids)
      if(hit)camera.position.lerpVectors(pivot,camera.position,Math.max(0,hit.t-.02))
      const clear=!hit&&(hover&&!inside||constrainCamera(world.caves,pivot,camera.position))
      if(!clear&&inside)look.copy(camera.position).add(direction)
    }
    if(ship){
      const mount=kestrelMount(crew,state.tick)
      aimOrigin=pos.clone().add(point(mount).sub(point(crew)))
    }
    if(hover)camera.rotation.set(tilt,heading,0,'YXZ')
    else camera.lookAt(look)
    if(contact)surfaceCamera(camera,contact,pos,state.planet,state.asteroids,yaw,pitch,inside)
    const approach=ship&&crew.task?.kind==='land'?crew.task:undefined
    const call=hail.draw(camera,now,!crew&&!me.transit,inside,me.color)
    if(call&&!inside&&!settings.reducedMotion)frameWrist(camera,pos,contact,yaw,call.lift,state.planet,state.asteroids,world.caves)
    // Only the caller gets the cutaway. Other pilots see the same live
    // Kestrel, suspended vehicle and beam through their own camera.
    const carrier=!crew&&!me.transit&&state.fleet.find(v=>v.owner===me.id&&v.task?.delivery)
    const job=carrier?.task
    const drop=job&&job.stage!=='fetch'?{site:job.site,hover:job.to,
      seconds:t-job.start/20+(job.stage==='deploy'?3:0)}:undefined
    if(drop)dropSubject={kind:'delivery',phase:job.stage,ship:carrier.id,cargo:job.cargo}
    if(crew||me.transit||call)delivery.clear()
    const delivering=!call&&delivery.draw(camera,pos,world.caves,drop,now,settings.reducedMotion)
    if(delivering)dropSubject.weight=delivery.weight
    shot=call?undefined:delivering?dropSubject:landingCamera.draw(camera,state.planet,state.asteroids,ship&&crew.id,pos,approach?.route,
      t-(approach?.start??0)/20,now,settings.reducedMotion)??
      cinema.draw(camera,state.fleet,me,crew,moving,t*20,now,clip,settings.reducedMotion)
    if(shot){inside=false;dashboard=false}
    hud.classList.toggle('cinematic',!!shot||!!call)
    hud.classList.toggle('inbound',shot?.kind==='recall')
    hud.classList.toggle('flight-chase',!!ship&&!inside&&!shot)
    if(!shot&&!call)rig.camera(camera,state,crew,pos,inside,settings.reducedMotion)
    camera.updateMatrixWorld()
    if(inside&&crew&&!ship){
      const cabin=moving.get(crew.id),sub=crew.kind==='Bubble'
      const water=sub?world.baseworks.waterLevel(pos.x,pos.y,pos.z,world.sampleWater(pos.x,pos.y,pos.z,t).height):0
      const bed=sub||crew.kind==='Anchor'||suit?world.caves.floor(pos.x,pos.z,pos.y):0
      panelView(crew.kind,cabin.drive?.speed??crew.route?.speed??cabin.speed,pos.y,cabin.yaw,bed,water,
        cabin.drive??crew.drive,sight?pitch:undefined)
    }else panelView()
    kestrelView(inside&&ship,ship?moving.get(crew.id).speed:0,pos.y)
    const view=inside?crew?'cabin':'eyes':'chase'
    if(renderer.domElement.dataset.view!==view)renderer.domElement.dataset.view=view
    const {x:cx,y:cy,z:cz}=camera.position
    const level=world.baseworks.waterLevel(cx,cy,cz,world.sampleWater(cx,cy,cz,t).height),wet=level>cy
    const listener=shot?camera.rotation.y:pod?Math.atan2(-pod.dx,-pod.dz):heading
    sound.begin(state.planet,camera.position,Math.cos(listener),-Math.sin(listener),wet?1:0,!!crew?.lunar)
    machines(world.baseworks.plants)
    if(contact?.touch)sound.play('starboots','vehicles',.84,1)
    if(arrival){sound.play('rift','vehicles',.44);sound.play('warp','vehicles',.65);sound.play('arrive','vehicles',.57);arrival=false}
    const kind=crew?.kind||'Pilot'
    focus.aim(pod&&!shot?world.prospect.target(pod):excavator&&!shot&&!me.transit&&!world.baseworks.enabled&&(!crew||crew.driver===me.id)&&head(kind)?
      cutAim(camera,world,kind,seat?.pos??pos,miningModifiers(kind==='Pilot'?me.handGear:kind==='Kestrel'?crew.gear:undefined).reach).hit:undefined)
    if(world.helios.active){
      if(crew||me.transit||world.baseworks.enabled||shot)world.helios.arm(false)
      else world.helios.aim(camera,world,pos,state.planet,state.industry.stock.helios??0,me.id,settings.drag)
    }
    cutters(state.oasis?.beams?.length?[...beamsNow,...state.oasis.beams]:beamsNow,me.seat||me.id,settings.flashes,light,moving,t,pod,id=>pool.get(id)?.hull)
    pullAudio(beamsNow,me.seat||me.id)
    audio.scene(state,pos,crew,inside,wet,hydro,dt,world)
    bolts.step(dt,light,settings.flashes)
    explosions.step(dt)
    scrapes.step(dt,settings.flashes)
    rubble.draw(t)
    if(runoffSound){sound.erosion(runoffSound.bank,runoffSound.bar,runoffSound.volume);runoffSound=undefined}
    // The arc can traverse hundreds of terrain cells at orbital altitude.
    // Start streaming collision detail only when approaching the landing site.
    if(state.planet!==7||pos.y<7500||crew?.lunar?.leg==='approach')world.tick(pos.x,pos.z,pos.y)
    world.lightFocus(pos)
    // Submit the same ocean meshes as solo play. Only the server routes water.
    dock.step(sea,state.planet,dt,0,true)
    trackRoot.visible=!state.planet&&pos.y<6000
    if(trackRoot.visible)tracks(pos,map.seed)
    sea.pilot=crew?.kind==='Bubble'?1:-1
    diver.copy(pos)
    life.update(dt,low)
    let readout=''
    if(sea.pilot===1)readout=['L Lights '+(crew.lamps===false?'off':'on'),life.scanning?'Scanning…':'R Scan · N Journal',life.alarm,life.sonar,life.collect>=0?'E Salvage':''].filter(Boolean).join('  /  ')
    if(crew?.kind==='ATV'&&!state.planet){
      race.update(dt,pos,notify,me.gate||0)
      readout=race.status(pos)+(me.best?' · Best '+me.best.toFixed(2)+' s':'')
      if(me.gate)readout='Ford Run '+me.gate+'/8 · '+((state.tick-me.start)/20).toFixed(2)+' s'
    }else race.reset()
    if(crew?.kind==='Rail')readout=Math.round(crew.route.speed*3.6)+' km/h · Space brake · A/D switch · T stations · H Horn'
    if(pod){
      readout=mounts[station].name.toUpperCase()+' · '+Math.round(pod.pitch*180/Math.PI)+'° · 4 Next pod · K '+(inside?'Clear view':'Cabin')+' · '+bore.depth+' m cut'
    }else if(artillery){
      const charge=state.charges?.find(o=>o.id===crew.id)
      readout=(sight?'GUN SIGHT':'CHASE')+' · '+Math.round(pitch*180/Math.PI)+'° · K View'+(crew.kind==='Base'?'':' · G Ramp')+(charge?' · '+Math.min(100,Math.floor((state.tick-charge.start)*2.5))+'%':'')
    }
    const edit=world.baseworks.update(pos,direction,(x,z,y)=>world.caves.floor(x,z,y))
    if(edit)readout=edit+' · Z Undo · E Use'
    hint.classList.toggle('sight',!!sight)
    if(hint.textContent!==readout)hint.textContent=readout
    const targetHour=hourAt(state.sky,t*20)
    const difference=(targetHour-hour+36)%24-12
    hour=(hour+difference*(1-Math.exp(-3.6*dt))+24)%24
    world.update(dt,hour,preset,settings.fog/100,dt,light,state.sky.wind,t,pos,settings.flashes,windTime(state.sky,t*20))
    dock.swell(pos,state.planet,t)
    scene.userData.weatherBudget=low?.6:pacing.budget.level>=3?.55:pacing.budget.level>=2?.78:1
    clouds(camera,dt,hour,settings.weatherQuality,wet||state.planet===7)
    if(!low)world.refreshShadows()
    wind(pos,!crew&&!me.jet&&!me.swim?me.vy||0:0,dt,settings.flashes)
    lights(state.fleet.find(v=>v.kind==='Meridian'),camera.position)
    const covered=Number.isFinite(pos.y>=fieldAltitude?
      asteroidRoof(state.planet,pos.x,pos.y+1,pos.z,state.asteroids):world.caves.roof(pos.x,pos.y+1,pos.z))
    shower(world.air(),camera.position,wet||covered||!!(inside&&crew)||world.baseworks.dry(pos.x,pos.y,pos.z))
    const headlamp=settings.torch&&(ship||suit)?{local:true,height:ship?5:6,orbital:ship&&pos.y>=fieldAltitude}:null
    subView.start(camera,crew?.kind==='Bubble'?{...crew,local:crew.driver===me.id}:headlamp,pos,direction,level)
    if(renderer.engine){
      // Switching FFT size destroys the ocean textures. Keep the player's
      // spectrum independent of transient pressure on effects.
      renderer.world=state.planet;renderer.time=t;renderer.detail=low?0:1;renderer.submerged=wet
    }
    const high=state.planet===7?1:orbitMix(pos.y)
    stars(pos,high)
    world.sky.children[0].material.color.setScalar(1-high).lerp(skyTint,high)
    if(!wet&&scene.fog)scene.fog.density=world.haze()*T.MathUtils.clamp(1-(pos.y-1200)/2400,.025,1)*(1-high*.65)
    for(const e of state.events)if(e.type==='recallRift'){
      get('rift'+e.ship+e.entering,()=>recallRift(scene)).show(e,t-e.tick*.05,settings.flashes)
    }
    for(const e of state.events)if(e.type==='groundRift'&&pos.distanceToSquared(e)<300**2){
      get('garage-rift-'+e.vehicle+e.entering,()=>groundRift(scene)).show(e,t-e.tick*.05,settings.flashes,e.entering)
    }
    const hauling=state.fleet.filter(v=>v.task?.cargo)
    roadLights.start()
    let strongest=Infinity,wash
    // Start while the craft is still high enough to spread construction
    // over the descent. The draw radii below still govern first visibility.
    if(crew?.task?.kind==='land'&&pos.y<16500){
      const approaching=state.fleet.find(v=>!v.carrier&&v.kind!=='Meridian'&&!v.task&&
        !pool.has(v.id)&&Math.hypot(v.x-pos.x,v.z-pos.z)<(v.kind==='Kestrel'?1000:500))
      const rig=approaching&&assembly.advance(approaching,performance.now()+2.5)
      if(rig){
        rig.preparedForLanding=true
        rig.root.visible=false
        pool.set(approaching.id,rig)
      }
    }else assembly.cancel()
    for(const v of state.fleet){
      const tow=hauling.find(o=>o.task.cargo===v.id)
      if(v.carrier&&!tow)continue
      const track=moving.get(v.id),top=tow&&moving.get(tow.id).pos
      const lift=tow&&tractorPose(tow.task,top,t*20)
      const m=lift?{...track,pos:lift.pos}:track,d=m.pos.distanceTo(pos)
      const featured=shot&&(shot.ship===v.id||shot.cargo===v.id)
      if(!featured&&(v.kind==='Meridian'?pos.y<970:d>(v.task?.jump?1300:v.kind==='Kestrel'?1000:500)))continue
      const farCarrier=v.kind==='Meridian'&&d>11500&&!featured&&!v.task&&!pool.has(v.id)
      const a=farCarrier?get('hull:'+v.id,()=>carrierHull(scene)):get(v.id,()=>model(v))
      a.root.position.copy(m.pos);a.root.rotation.y=m.yaw
      const occludes=!inside&&(pod||(height||shot)&&camera.position.distanceTo(pos)<range*.55)
      a.root.visible=!((inside&&!sight&&!dashboard||occludes)&&crew?.id===v.id)
      if(lift){
        a.root.scale.setScalar(lift.scale)
        const beam=get('beam'+tow.id,()=>transfer(scene))
        beam.root.visible=lift.strength>0
        if(beam.root.visible){
          beam.show(top,lift.site,t,lift.down,lift.strength)
          sound.bed('liftbeam','vehicles',.45*lift.strength,.94,top,180,true,tow.id)
        }
      }else if(v.task?.jump){
        const offset=t-v.task.crossAt*.05
        a.root.scale.setScalar(T.MathUtils.smoothstep(Math.abs(offset),0,.51))
      }else a.root.scale.setScalar(1)
      if(a.hardware){
        a.pointPod(camera,v.id===crew?.id&&pod?pod:beamsNow.find(beam=>beam.id===v.id),inside&&v.id===crew?.id)
        a.follow(dt,!!v.ramp,!!v.air,!!v.docked)
        const water=world.caves.level(v.x,v.y,v.z),bed=world.caves.floor(v.x,v.z,v.y)
        const lift=!v.docked&&(v.air||v.task)?(v.lifting?1:.78):0
        a.hardware(camera,dt,t,lift,true,water>bed,Math.max(bed,water),undefined,v.accent)
        if(lift)sound.bed('fusion','vehicles',.68*lift,.97,m.pos,550,true,'fusion'+v.id)
      }
      if(a.turret){
        followGrade(v.route,a.coach,a.axles)
        a.turret.rotation.set(v.elevation||0,(v.aim??v.yaw)-v.yaw,0,'YXZ')
      }
      if(a.complex){
        const aiming=crew?.id===v.id&&v.driver===me.id&&!pod
        a.complex.yaw.rotation.y=(aiming?yaw:v.aim??v.yaw)-v.yaw
        a.complex.pitch.rotation.x=aiming?pitch:v.elevation||0
        const charging=state.charges?.find(c=>c.id===v.id)
        a.complex.setCharge(charging?Math.min(1,(t*20-charging.start)/40):v.fired!=null?Math.max(0,1-(t*20-v.fired)/12):0)
      }
      if(v.kind==='Kestrel'){
        const local=v.driver===me.id&&!m.moored
        // The sight can turn independently while the hull is up against
        // rock. Draw the accepted heading and keep the tips level here.
        const covered=Number.isFinite(world.caves.roof(m.pos.x,m.pos.y,m.pos.z))
        const airborne=(v.air||v.cruise)&&!v.task&&!covered&&!m.moored&&!v.docked
        const cutting=v.pipe?.open||v.pipe?.length>0||local&&(beamsNow.some(c=>c.id===v.id)||state.orbital?.pulls.some(p=>p.source===v.id))
        a.root.rotation.set(0,local&&!covered&&!v.task?.route?yaw:m.yaw,0,'YXZ')
        a.lift.rotation.x=airborne?(local?flightPitch(pitch,v.cruise,cutting):m.pitch):0
        a.bank=covered?0:T.MathUtils.damp(a.bank,v.bank||0,6.8,dt)
        const spin=v.rollStart==null?0:T.MathUtils.smoothstep(t-v.rollStart*.05,0,1.05)
        a.lift.rotation.z=a.bank+(spin<1?spin*2*Math.PI*(v.rollDirection||1):0)
        const landed=(!v.task&&!v.air&&!v.spool)||!!v.docked
        if(v.task?.kind==='recall'&&v.owner===me.id&&(!v.task.jump||t*20>=v.task.crossAt))
          tag(a,m.pos,(v.miner?'Miner '+v.serial:'Kestrel')+' inbound · '+Math.round(d)+' m','#a5f6d8',4,true)
        a.quad.root.visible=landed&&state.fleet.some(o=>o.carrier===v.id&&o.kind==='ATV')
        for(const hinge of a.gear)hinge.visible=landed&&!!v.afloat
        const fieldOn=landed&&v.shield&&!v.docked
        a.charge=T.MathUtils.damp(a.charge||0,fieldOn?1:0,fieldOn?4.5:7,dt)
        a.shield.root.visible=a.charge>.02&&!v.docked
        a.shield.root.scale.setScalar(.1+.9*a.charge)
        a.shield.surface.material.opacity=.07+.019*Math.sin(t*3)+.22*(1-a.charge)
        a.shield.grid.rotation.y=t*.044+a.charge*.65
        const fly=!!v.task||v.air||v.spool>0
        if(d<270||featured){
          a.wash(dt,fly,!!v.boost&&!!(v.velocity||v.task),v.task?85:v.velocity||0,v.lifting||!!v.task||!!v.spool&&!v.air,undefined,0,false,d<80?strength:Math.min(.32,strength),v.accent,v.task||v.air?1:v.spool,v.orbit)
          if(fly&&d<strongest){strongest=d;wash=scene.userData.downwash}
        }else a.wash.hide()
        a.ramp.rotation.x=T.MathUtils.damp(a.ramp.rotation.x,landed?.135:-Math.PI/2,9,dt)
        for(const leg of a.legs)leg.visible=(landed||!!v.spool&&!v.air)&&!v.afloat
      }
      if(v.kind==='Anchor'||v.kind==='Bubble'){
        const p=m.pos
        afloat(a.pose,p,m.yaw,Number(v.kind==='Bubble'),state.planet,t,dt,world.water(p.x,p.z),
          !!tow||!!v.docked||!!v.carrier,undefined,(x,z)=>world.sampleWater(x,p.y,z,t).height,true)
      }
      a.update?.(d,t,m.walk,!!v.air&&!tow,v.tool||0,!!v.driver,d>120,v.accent)
      if(v.air&&!tow&&(v.kind==='Sol'||v.kind==='Nova'))sound.bed('jet','vehicles',.45,1.16,m.pos,120,true,v.id+'pack')
      if(isRoad(v.kind)){
        // Network headings use -Z. Every local model, including the ATV,
        // has its headlights on +Z. The Kestrel's stowed quad is separate.
        a.root.rotation.y=m.yaw+Math.PI
        const seats=[]
        if(d<54)for(const q of state.pilots)if(q.seat===v.id&&(!dashboard||q.id!==me.id))seats.push(q.chair??(q.id===v.driver?0:1))
        const detail=roadDetail*.625/Math.tan(camera.fov*Math.PI/360)
        poseGround(a,v.kind,m.drive,camera.position.distanceTo(m.pos),dt,detail,seats)
        if(m.drive&&d<100&&!tow&&!v.carrier&&!v.docked){
          const {contacts,pitch,roll,travel}=m.drive
          if(v.driver||Math.abs(m.drive.speed)>.05)
            world.tracks.push({id:v.id,kind:v.kind,x:m.pos.x,y:m.pos.y,z:m.pos.z,yaw:a.root.rotation.y,contacts,pitch,roll,travel})
          if(d<80)treads.scatter(a,v.kind,m.drive,world,state.planet,dt,light)
        }
      }
      if(v.signals)roadLights.add(a.coach??a.root,v.signals,v.id===crew?.id,d)
      a.show?.(pos,1,true,0,0,t)
      if((inside&&!sight&&!dashboard||occludes)&&crew?.id===v.id)a.root.visible=false
      audio.vehicle(v,m,me,world)
      if(v.kind==='Meridian'&&d<600){
        const lift=get('lift-sign',()=>({root:group(scene)}))
        tag(lift,m.pos.clone().add(new T.Vector3(116,Math.max(20,pos.y-m.pos.y)+4,233)),'G · Lift','#96ffe6')
      }
      if(v.kind==='Meridian'&&pos.y>1200&&d>510)tag(a,m.pos,'Meridian · '+Math.round(d)+' m · M Dock','#ffc363',80)
      if(v.id!==me.seat&&d<200&&!v.task&&!tow&&!crew?.task?.cargo){
        const rider=state.pilots.find(p=>p.id===v.driver)
        tag(a,m.pos,(v.owner===me.id?'My ':'')+v.kind+(rider?' · '+rider.name:''),rider?.color||'#98d6d7',a.complex?25:6)
      }
    }
    roadLights.finish()
    treads.step(dt)
    scene.userData.downwash=wash
    const walkers=state.pilots.filter(p=>!p.seat&&!p.swim&&!p.transit&&moving.has(p.id))
      .map(p=>{const {x,y,z}=moving.get(p.id).pos;return {id:p.id,x,y,z,jet:p.jet,d:(x-pos.x)**2+(z-pos.z)**2}})
      .sort((a,b)=>a.d-b.d)
    fires.update(state.fires,t,camera,light,settings.flashes)
    fires.audio()
    world.landscapes(camera,dt,low,light,walkers,
      [...pool.values()].filter(o=>o.used&&o.overHull),!!(inside&&crew),!!ship,urgent)
    for(const p of state.pilots)if(p.transit){
      const a=get('pod'+p.id,()=>railPod(scene))
      a.root.position.copy(moving.get(p.id).pos);a.root.rotation.y=p.yaw
      sound.bed('skyrail','vehicles',.37,1.05,a.root.position,70,true,'rail'+p.id)
    }
    scene.userData.swimmer=null
    jetLamps.start()
    let closestSwimmer=Infinity
    for(const p of state.pilots){
      if(p.seat)continue
      const m=moving.get(p.id),d=m.pos.distanceTo(pos)
      if(m.gait&&!p.transit){
        audio.boots(p,m,me)
        if(m.gait.splash){
          const {x,y,z}=m.pos,level=world.caves.level(x,y,z)
          world.motion.hit(x,level,z,1.7)
          spray({x,y:level,z,type:'splash',power:14},true)
        }
      }
      const local=p.id===me.id,lit=!p.transit&&!!(local?settings.torch:p.torch)
      const hidden=local&&(inside||shot&&camera.position.distanceTo(pos)<2.4)
      // First person still needs the posed lenses. Hide the whole rig from
      // both renderers only after obtaining this frame's attachment points.
      if(hidden&&!lit&&!p.jet)continue
      if(d>480)continue
      const a=get(p.id,()=>{const root=group(scene);return {root,pose:explorer(root,p),boots:surfaceView()}})
      const stance=local?contact:a.boots(p.bootSurface,now,dt,settings.reducedMotion)
      if(!local&&stance?.touch)sound.play('starboots','vehicles',.73,1,m.pos,65)
      const y=world.caves.level(m.pos.x,m.pos.y,m.pos.z)
      const facing=local?yaw:m.yaw,lookPitch=local?pitch:m.pitch
      const jet=m.gait?m.gait.last==='jet':p.jet,swim=m.gait?.swim??p.swim
      const reflection=a.pose(dt,m.pos,undefined,facing,true,jet?m.lean:m.walk,0,y,!jet&&swim,camera.position,d>35,jet,!jet&&!swim&&(m.gait?m.vy:p.vy)< -7,p.color,exhaustColour(p.color,p.flame),world.air().flow.gust,m.gait?m.flare:p.flare,!!renderer.engine,lit,lookPitch,m.gait,stance,local?call:undefined)
      if(lit){
        if(local){
          const ray=contact&&camera.getWorldDirection(new T.Vector3())
          subView.helmet(a.pose.lamps,ray?Math.atan2(-ray.x,-ray.z):facing,ray?Math.asin(T.MathUtils.clamp(ray.y,-1,1)):lookPitch)
        }
        else subView.remote(p.id,a.pose.lamps,facing,lookPitch,d)
      }
      if(jet)jetLamps.add(a.pose.exhaust,d)
      if(hidden)a.root.visible=false
      if(reflection&&d<closestSwimmer){scene.userData.swimmer=reflection;closestSwimmer=d}
      if(hidden)continue
      if(p.id!==me.id)tag(a,m.pos,p.name,p.color,2.5)
    }
    subView.finish()
    for(const p of state.pilots)if(p.jet&&!p.seat)audio.pack(p,moving.get(p.id),me)
    for(const [i,q] of (me.points||[]).entries())if(q?.planet===me.planet){
      const a=get('portal'+i,()=>portal(scene,i))
      a.root.position.copy(q);a.root.rotation.y=q.yaw
      a.disc.material.opacity=.18+.1*Math.sin(t*3)
      tag(a,q,'Portal '+('AB'[i]),i?'#ffae57':'#68deff',4)
      sound.bed('beam','environment',.1,.68,point(q),23,true,'pad'+i)
    }
    for(const q of state.guards){
      const a=get('guard'+q.id,()=>{
        const rig=creature(scene,q.planet,q.index)
        return {...rig,root:rig.body}
      })
      const r=moving.get(q.id).pos,phase=t*(q.alert?9:4)+q.index
      a.root.position.copy(r);a.root.rotation.y=q.yaw
      a.head.rotation.y=.18*Math.sin(phase)
      a.limbs.forEach((limb,i)=>limb.rotation.x=.48*Math.sin(phase+i*Math.PI))
      a.dot.visible=a.signal.visible=q.alert
      a.health(q.hits)
      a.bar.scale.setScalar(T.MathUtils.clamp(r.distanceTo(pos)/18,.65,3.5))
      sound.play(['','growl','ice','sky','rock','jungle'][q.planet],'environment',.43,q.alert?1.08:.92,r,115,q.alert?3:6)
    }
    for(const b of map.buildings){
      if(point(b).distanceTo(pos)>650)continue
      const a=get('base'+b.id,()=>{
        const root=group(scene)
        panel(root,carbon,0,-.08,0,4,1,4)
        panel(root,Ti,0,.49,0,3.9,.2,3.9)
        for(const k of [-1,1])panel(root,Au,k*1.66,.6,0,.06,.03,3.6)
        return {root}
      })
      a.root.position.copy(b)
    }
    for(const [i,q] of state.bombs.entries()){
      if(q.mode==='plasma')continue
      const a=get('bomb'+i,()=>{
        const root=group(scene)
        panel(root,Au,0,0,0,.6,1.4,.6)
        return {root}
      })
      if(!drops.has(q.id)){
        drops.add(q.id)
        if(drops.size>64)drops.delete(drops.values().next().value)
        if(!predicted(q))sound.play('orbcast','combat',.75,1,point(q),490)
        sound.play('orbfall','combat',.6,1,point(q),480)
      }
      a.root.position.copy(q)
      bolts.trail(a.root.position,q.velocity)
    }
    if(me.beacon?.planet===me.planet){
      const a=get('beacon',()=>{const root=group(scene);panel(root,Ti,0,1,0,.3,2,.3);panel(root,0x60fff4,0,2,0,.7,.34,.7);return {root}})
      a.root.position.copy(me.beacon);tag(a,me.beacon,'Beacon',me.color,2.6)
    }
    const gallery=trackRoot.visible?state.gallery.map((id,i)=>({id,index:i%3,x:150+i*2,y:16,z:53,shown:true})):[]
    for(const q of state.items.concat(gallery)){
      if(!q.shown&&pos.distanceToSquared(q)>1000*1000)continue
      const a=get('item'+q.id,()=>{const root=group(scene);relic(root,q.index);return {root}})
      a.root.position.copy(q);a.root.rotation.y=t
      if(!q.shown)tag(a,q,'Relic · '+Math.round(pos.distanceTo(q))+' m','#ffd684',3)
    }
    for(const fx of effects)if(fx.mesh.visible){
      fx.age+=dt
      if(!fx.steam)fx.speed.y-=18*dt
      fx.mesh.position.addScaledVector(fx.speed,dt)
      fx.mesh.scale.setScalar(fx.r*(fx.steam?.34:.13)*(.6+fx.age))
      fx.mesh.material.opacity=Math.max(0,.46-fx.age*.31)
      fx.mesh.visible=fx.age<1.48
    }
    for(const a of pool.values()){
      if(a.tag&&a.tag.hidden===a.tagged)a.tag.hidden=!a.tagged
      if(!a.used){a.root.visible=false;a.wash?.hide();a.hardware?.(camera,dt,t,0,false,false,0)}
    }
    rig.draw(state,moving,pool,me,crew,pos,dt,t,camera)
    groves.draw(camera,t,low,moving)
    engines(camera.position)
    orbit.draw({planet:state.planet,belt:state.asteroids,at:moving.get(crew?.id)?.pos??pos,hand:!crew,ship,
      ships:state.fleet.filter(v=>v.kind==='Kestrel'&&!v.carrier).map(v=>({
        id:v.id,orbit:v.lunar?0:v.orbit,miner:v.miner,local:v===crew,pos:moving.get(v.id)?.pos??v,
        hull:pool.get(v.id)?.hull,running:v.air})),gear:crew?crew.gear:me.handGear,
      hold:state.industry?.hold,local:me.id,cutting:excavator,reduced:settings.flashes,pulls:state.orbital?.pulls??[],
      auto:state.orbital?.auto,resolve:id=>moving.get(id)?.pos})
    lunar.draw({planet:state.planet,at:pos,route:crew?.lunar,dt,reduced:settings.flashes,boost:crew?.orbit??0})
    aegis.draw(state,pos,lunar,crew?.lunar?.leg==='cross',settings.flashes)
    updateOrbitalMaterial(scene,camera,state.planet,hour,t,low)
    rangeHud({beacon:crew?.lunar?.beacon?state.beaconName:state.industry?.outpost?.target?.name,
      active:!me.transit&&!document.getElementById('hud').hidden,planet:state.planet,at:pos,route:crew?.lunar,
      lock:crew?.lunarLock,recall:state.lunarRecall?.length?(state.lunarRecall[0].meters??118000)/2035:null,
      ship:ship&&crew.air,cruise:crew?.cruise,belt:state.asteroids})
    for(const v of state.fleet)if(v.kind==='Kestrel')moonSound(v.id,v.lunar,v,v===crew,v.lunarRecall)
    sound.end()
    detailRanges.draw(camera,pacing.budget.level)
    if(warmFleet&&renderer.extensions.has('KHR_parallel_shader_compile')){
      // The populated scene finally has its actual fortress and base lights.
      // Let WebGL link programs while the loader can still paint.
      warming=true
      entry.step(8,'Compiling WebGL shaders')
      void compileVisible(warmFleet).then(()=>entry.step(8,'WebGL shaders ready',.7))
        .catch(error=>console.warn('Scene warm-up',error))
        .finally(()=>{warming=false;resetSamples()})
      warmFleet=undefined
      return
    }
    // Three renders synchronously. Gelatin returns false under GPU pressure.
    submitted=renderer.render(scene,camera)!==false
    if(submitted&&present){
      // A cold WebGPU queue can accept two frames before displaying either.
      // Wait only at entry, using the engine's existing completion fence.
      const ready=present,active=renderer
      present=undefined
      entry.step(9,active.engine?undefined:'WebGL 2')
      const complete=()=>{
        if(active!==renderer||active.engine?.deviceLost||active.getContext?.().isContextLost()){
          present??=ready
        }else ready()
      }
      if(active.engine)active.engine.getLastSubmissionPromise().then(complete,()=>{present??=ready})
      else requestAnimationFrame(complete)
    }
    measure(measured*1000,state.tick,renderer,submitted)
    if(warmFleet){
      // Only this first populated frame includes the actual fortress and
      // base lights. Their count is part of each WebGL program key.
      const samples=warmFleet
      warmFleet=undefined
      void renderer.compileAsync(samples,camera,scene).catch(error=>console.warn('Fleet warm-up',error))
    }
    if(submitted&&feedback&&!feedback.drawn)feedback.drawn=performance.now()
    elapsed+=measured
    if(submitted)frames++
    if(elapsed>2&&!entry.active){
      const fps=frames/elapsed
      renderer.domElement.dataset.fps=fps.toFixed(1)
      frames=elapsed=0
    }
  }
  if(location.hostname==='127.0.0.1'&&query.has('qa')){
    // Instance order changes as field tiles stream. Identify the same stone by its map position.
    function stoneAt(x,z){
      const mesh=scene.getObjectByName('Habitat · stone')
      if(!mesh?.visible)return null
      const a=mesh.instanceMatrix.array
      for(let i=0;i<mesh.count*16;i+=16)
        if(Math.abs(a[i+12]-x)<.002&&Math.abs(a[i+14]-z)<.002)return a[i+13]
      return null
    }
    window.crewField=()=>({scene,world,quality:renderer.getPixelRatio(),preset,pixelRatio:renderer.getPixelRatio(),
      pacing:{level:pacing.budget.level,fps:pacing.budget.fps,light:sceneDetail(preset,pacing.budget.level).light},
      render:renderer.info.render,memory:renderer.info.memory,
      planet:state?.planet,tick:state?.tick,at:moving.get(me?.seat)?.pos,
      cells:cells.length,pendingCaves:replay?replay.length-cells.length:0,
      route:state?.fleet.find(v=>v.id===me?.seat)?.lunar})
    function shotReport(){
      if(!shot)return
      const {kind,phase,weight,ship,cargo}=shot
      const craft=pool.get(ship),load=pool.get(cargo)
      return {kind,phase,weight,ship:craft?.root.visible&&craft.root.position.toArray(),
        cargo:load?.root.visible&&load.root.position.toArray(),scale:load?.root.scale.x,
        beam:!!pool.get('beam'+ship)?.root.visible,ramp:craft?.ramp.rotation.x}
    }
    function hoverReport(){
      const ship=pool.get(me?.seat)
      if(!ship?.lift)return
      return {pitch:ship.lift.rotation.x,yaw:ship.root.rotation.y,bank:ship.lift.rotation.z,at:ship.root.position.toArray(),
        up:new T.Vector3(0,1,0).applyQuaternion(camera.quaternion).toArray()}
    }
    function surfaceReport(x,z,id){
      const body=surfaces.get(id)
      if(!body)return
      const {version,editVersion,ready,tick,sample,editsThrough,water}=body
      return {id,version,editVersion,ready,tick,waterTick:sample,editsThrough,size:water.size,
        sample:water.get(surfaceCell(x,z))}
    }
    window.crewReport=(x,z)=>({orbitalSurface:surfaceReport(x,z,state?.planet),
      remoteSurface:surfaceReport(x,z,state?.planet===7?0:7),hover:hoverReport(),fires:fires.stats,impacts:state?.fires,industry:state?.industry,stoneY:x===undefined?undefined:stoneAt(x,z),driver:driver.stats,sample:state?.waterSample,feedback,hour,weather:world.air(),samples:scene.userData.cloudSamples,backend:renderer.engine?'Gelatin WebGPU':renderer instanceof WebGPURenderer?'Three GPU renderer':'WebGL 2',low,bay:scene.userData.hangar,cells:cells.length,audio:sound.report(),plasma:bolts.report(),
      shot:shotReport(),wingContact:scrapes.stats,dust:scene.userData.dustStats,frame:previous,tick:state?.tick,eye:camera.position.toArray(),ray:camera.getWorldDirection(new T.Vector3()).toArray(),position:moving.get(me?.id)?.pos.toArray()})
  }
  if(renderer.isWebGLRenderer){
    // A cut can expose rock and another pilot for the first time together.
    // Prepare their shared programs and the fleet reflection map before
    // joining. These meshes use the game caches and are never drawn.
    lights(null,camera.position)
    await warmLunarFlight(renderer,scene,camera)
    const samples=new T.Group()
    samples.add(new T.Mesh(softCube,world.caves.stone))
    for(const c of [Ti,windowBlue])piece(samples,c,0,0,0,1,1,1)
    // Warm the shared enamel, sun shield and packed shell materials before
    // the first remote pilot appears or the local camera switches to chase.
    const warmPilot=explorer(samples,{color:'#3399dd',suit:0,mark:1})
    warmPilot(0,new T.Vector3(),undefined,0,true,0,0,-5,false,camera.position,false,false,false,undefined,'flame',0,0,false,true)
    // Road shells and instanced wheels use vertex-colour variants of
    // the fleet shaders. Compile both before the first timed transfer.
    prepared.set('Kudu',createGroundModel(samples,'Kudu'))
    const [anchor,bubble]=fleet(samples,[0,1],true)
    prepared.set('Anchor',anchor)
    prepared.set('Bubble',bubble)
    transfer(samples)
    warmFleet=samples
    if(!renderer.extensions.has('KHR_parallel_shader_compile')){
      await renderer.compileAsync(samples,camera,scene)
    }
    await renderer.compileAsync(tools,camera,scene)
  }
  function watchContext(canvas){
    canvas.addEventListener('webglcontextlost',()=>{
      send('hold')
      notify('Graphics paused · Waiting for the browser to restore the display')
    })
    canvas.addEventListener('webglcontextrestored',()=>{resetSamples();send('resume');notify('Display restored')})
  }
  if(renderer.engine){
    const active=renderer
    active.engine.device.lost.then(()=>{
      if(renderer!==active)return
      active.setAnimationLoop(null)
      try{
        active.release()
        // Keep the world, connection, seat and input history. Only the
        // canvas needs replacing, since WebGPU owns its context forever.
        const next=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
        next.toneMapping=active.toneMapping;next.toneMappingExposure=active.toneMappingExposure
        next.shadowMap.enabled=!low;next.shadowMap.type=T.PCFShadowMap
        replaceCanvas(next.domElement)
        active.domElement.replaceWith(next.domElement)
        renderer=next
        pacing=crewPacing(query,preset,renderer,window)
        resize()
        scene.userData.nativeOcean=false
        compatibilityFlight(scene)
        subView=dive(scene,world,next)
        roadLights=createRoadLights(scene,false,true)
        watchContext(next.domElement)
        resetSamples()
        next.setAnimationLoop(draw)
        notify('Graphics reset · Continuing in compatibility mode')
      }catch{
        send('hold')
        const button=document.createElement('button')
        button.textContent='Graphics reset · Rejoin in compatibility mode'
        Object.assign(button.style,{position:'fixed',top:'40%',left:'25%',zIndex:9999})
        button.onclick=()=>{const url=new URL(location.href);url.searchParams.set('renderer','webgl');location.assign(url)}
        document.body.append(button)
      }
    })
  }else watchContext(renderer.domElement)
  renderer.setAnimationLoop(draw)
  return {driver,hail,helios:world.helios,whenPresented(ready){present=ready},finishHarvest(e,local){
    pullAudio.finish(e,local)
    focus.finish(e)
  },stationTarget(v,index,pan,pitch){
    return world.prospect.target(stationRay(v,index,pan,pitch))
  },oasisAim(){
    const pos=moving.get(me?.id)?.pos
    if(shot||!pos||me.seat)return
    const ray=camera.getWorldDirection(new T.Vector3())
    const point=world.rayHit(camera.position,ray,36)
    if(point){
      const delta=point.clone().sub(pos)
      delta.y-=1.73
      if(delta.dot(ray)>0)ray.copy(delta)
    }
    return {yaw:Math.atan2(-ray.x,-ray.z),pitch:Math.atan2(ray.y,Math.hypot(ray.x,ray.z))}
  },cutDirection(kind){
    const pos=moving.get(me?.seat||me?.id)?.pos
    if(shot||!pos||!head(kind))return
    const gear=kind==='Pilot'?me.handGear:kind==='Kestrel'?state.fleet.find(v=>v.id===me.seat)?.gear:undefined
    const {cutYaw,cutPitch,harvestOnly,hit}=cutAim(camera,world,kind,pos,miningModifiers(gear).reach)
    return {cutYaw,cutPitch,harvestOnly,lockHarvest:hit?.id,lockKind:hit?.kind}
  },scanFields:orbit.scan,orbitAim(){
    const pos=moving.get(me.seat||me.id)?.pos
    if(pos&&state.asteroids)return sight(state.planet,state.asteroids,camera,!me.seat&&me.bootSurface?
      {...pos,bootSurface:me.bootSurface}:pos,!me.seat)
  },aim(yaw,pitch){
    if(!me.seat&&me.bootSurface){
      const ray=camera.getWorldDirection(new T.Vector3())
      return {yaw:Math.atan2(-ray.x,-ray.z),pitch:Math.atan2(ray.y,Math.hypot(ray.x,ray.z))}
    }
    if(shot||!aimOrigin||aimSeat!==me.seat)return {yaw,pitch,focus:26000}
    const ray=camera.getWorldDirection(new T.Vector3())
    const target=rockAim(state.planet,state.asteroids,camera,26000)??world.rayHit(camera.position,ray,26000)
    if(!target)return {yaw:Math.atan2(-ray.x,-ray.z),pitch:T.MathUtils.clamp(Math.asin(ray.y),-1.5,1.5),focus:26000}
    const delta=target.sub(aimOrigin)
    if(delta.dot(ray)<1)return {yaw,pitch,focus:12}
    return {yaw:Math.atan2(-delta.x,-delta.z),pitch:T.MathUtils.clamp(Math.atan2(delta.y,Math.hypot(delta.x,delta.z)),-1.5,1.5),focus:delta.length()}
  },conditions:world.air,accept,predict,journal,editor:world.baseworks,scan:()=>life.scan(),salvage:()=>life.collect>=0&&!life.held,get canvas(){return renderer.domElement},camera(y,p,first,stepping,digging,index,oasisMode){
    scene.userData.oasisMode=oasisMode
    station=index
    excavator=digging
    if(first!==firstPerson)rangeSeat=undefined
    angles.set(y,p,performance.now(),stepping)
    firstPerson=first
  }}
}
