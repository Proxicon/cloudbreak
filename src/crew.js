import {entryLoader} from './entry-loader.js'
import {industryUI} from './industry-ui'
import {groundRange,tiers} from './outpost'
import {industrySound,industryWarm,stationSound} from './industry-audio'
import {isFortress,stations as mounts,nextStation,limitPan} from './bore-stations.js'
import {yardCommands} from './shipyard'
import {radii} from './globe'
import {arrivalPitch} from './orbit-approach'
import {asteroidApproach} from './asteroid-landing.js'
import {fieldAltitude} from './orbital-flight.js'
import {items} from './industry'
import './tools.css'
import {toolBar} from './tool-view.js'
import {hotbar,cycleSlot,isRoot,rootName} from './shortcuts'
import {oasisInput,toolModes} from './oasis-input.js'
import {head} from './cutter'
import {isRoad,profiles} from './driving'
import {driving,headlights,manual,roofFlood} from './road-signals'
import {isGarage} from './garage'
import {fleetChoices} from './hail-panel'
import {flameNames} from './ignition.js'
import {hourAt} from './sky-clock.js'
import {stops} from './transit'
import {mountMixer} from './mixer'
import {names} from './tracks'
import {sound} from './audio'
import {worlds} from './orbital'
import {drawDial,drawSelection} from './crew-dial'
import {receiveFleet} from './crew-fleet.js'
import {receiveWater} from './crew-water.js'
import {developmentConsole} from './development-view'
import {basePath,preview} from './deployment.js'

const $=id=>document.getElementById(id)
const text=(id,value)=>{const el=$(id);if(el.textContent!==value)el.textContent=value}
const logbook=$('logbook')
const lessMotion=matchMedia('(prefers-reduced-motion: reduce)').matches
const settings={weatherQuality:'medium',alwaysRun:true,quality:'balanced',sensitivity:1,fog:76,drag:false,flashes:lessMotion,reducedMotion:lessMotion,master:sound.previous}
const settingsKey=preview?'flood-preview-crew-settings':'crew-settings'
try{Object.assign(settings,JSON.parse(localStorage.getItem(settingsKey)))}catch{}
if(!['low','medium','high'].includes(settings.weatherQuality))settings.weatherQuality='medium'
const mix=mountMixer($('master'))
for(const key of Object.keys(settings)){
  const el=$(key)
  if(!el)continue
  const prop=el.type==='checkbox'?'checked':el.type==='range'?'valueAsNumber':'value'
  el[prop]=settings[key]
  el.oninput=()=>{
    settings[key]=el[prop]
    if(key==='drag')$('capture').hidden=settings.drag||locked()
    if(key==='weatherQuality')sound.play('skyselect','interface',.56)
    if(key==='alwaysRun')sound.play('runshift','interface',.55,settings.alwaysRun?1.1:.9)
    if(key==='master'){sound.unlock();sound.setVolume(settings.master);mix()}
    try{localStorage.setItem(settingsKey,JSON.stringify(settings))}catch{}
  }
}
sound.setVolume(settings.master);mix()
for(const name of flameNames){
  const label=({flame:'Natural',gas:'Gas blue',jet:'Plasma'})[name]??name[0].toUpperCase()+name.slice(1)
  $('flame').add(new Option(label,name))
}
function repaint(){
  send('appearance',{color:$('suit-colour').value,flame:$('flame').value})
}
$('suit-colour').onchange=$('flame').onchange=repaint
let refocus=false
const sky=$('sky-controls')
function paintSky(){
  if(sky.hidden)return
  const h=hourAt(frame.sky,frame.tick),minutes=Math.floor(h*60)
  text('sky-time',String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0'))
  const air=view?.conditions()
  if(air){
    const label=({clear:'Clear',fair:'Fair',cloudy:'Cloudy',fog:'Mist',drizzle:'Drizzle',rain:'Rain',storm:'Thunderstorm',dust:'Blowing dust',snow:'Snow'})[air.name]
    text('sky-local',label+' · '+Math.round(100*air.cover)+'% cover'+(air.cover<.1?'':' · Base '+Math.round(air.base)+' m'))
  }
  text('sky-shared','Everyone on '+worlds[frame.planet]+' shares these settings.')
  text('pause-sky',frame.sky.paused?'▶ Run clock':'Ⅱ Pause clock')
  const period=h<5.5||h>=19?0:h<8?6.5:h<17?12:17.75
  for(const b of sky.querySelectorAll('button[data-hour],button[data-cycle],button[data-wind]')){
    const key=Object.keys(b.dataset)[0]
    b.setAttribute('aria-pressed',String(+b.dataset[key]===(key==='hour'?period:frame.sky[key])))
  }
}
sky.onclick=e=>{
  const b=e.target.closest('button')
  if(!b)return
  const key=b.id==='pause-sky'?'paused':Object.keys(b.dataset)[0]
  sound.play('click')
  send('sky',{planet:frame.planet,key,value:key==='paused'?!frame.sky.paused:+b.dataset[key]})
}
function panel(journal=false,weather=false){
  refocus=locked();suspend();releaseMouse()
  $('prefs').hidden=journal||weather
  $('suit-colour').value=me.color
  $('flame').value=me.flame??'auto'
  sky.hidden=!weather
  text('panel-label',weather?'Planet controls':'Home Fleet / Flight deck')
  paintSky()
  text('log-title',weather?'Sky & wind':journal?'Expedition journal':'Options')
  text('entries',journal?[
    me.discoveries.length+' relics collected   /   '+frame.gallery.length+' displayed',
    'Visited   ·   '+me.visits.map(i=>worlds[i]).join('  /  '),
    ...view.journal.map(([name,fact,icon],i)=>me.journal?.includes(i)?icon+' '+name+'\n'+fact:'◇  Unidentified · Scan from Bubble')
  ].join('\n\n'):'')
  logbook.showModal()
}
$('sky-button').onclick=()=>panel(false,true)
$('preferences').onclick=()=>panel()
$('done').onclick=()=>logbook.close()
logbook.onclose=()=>{resume();if(refocus&&!settings.drag)captureMouse()}
const motion=stop=>{
  document.body.classList.toggle('still',stop)
  text('motion',stop?'Play motion':'Pause motion')
}
motion(matchMedia('(prefers-reduced-motion: reduce)').matches)
$('motion').onclick=()=>motion(!document.body.classList.contains('still'))
async function api(path,data={}){
  const res=await fetch(basePath+'api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  const body=await res.json()
  if(!res.ok)throw Error(body.error)
  return body
}
const version=document.querySelector('meta[name="cloudbreak-build"]')?.content||'local'
let selected,admin,me,ws,view,frame,seq=0,leaving=false,noticeAt=0
const entry=entryLoader()
function showError(err){text('status',err.message)}
function portrait(p){
  const w=p.suit?34:42
  return `<svg viewBox="0 0 100 100" aria-hidden="true" fill="#162435">
    <path d="M${50-w} 96V70L31 57H69L${50+w} 70V96Z" fill="#a4b2bf"/>
    <path d="M${50-w-5} 93V77L${50-w+4} 67 42 83 58 83 ${50+w-4} 67 ${50+w+5} 77V93Z" fill="${p.color}"/>
    <path d="M19 64L26 56H74L81 64 69 88H31Z" stroke="#e6edeb" stroke-width="5"/>
    <path d="M21 44Q20 11 50 11T79 44L73 60 61 69H39L27 60Z" fill="#e3e8e6" stroke="#394859" stroke-width="3"/>
    <path d="M38 14L44 8H56L62 14 60 29 40 29Z"/>
    <path d="M20 38L31 28 44 31H56L69 28 80 38 71 52 60 59H40L29 52Z" fill="#8b4714" stroke="#172333" stroke-width="4"/>
    <path d="M25 38L36 31 50 35 67 31 75 38 48 41Z" fill="#ecab4c"/>
    <path d="M28 43L48 45 73 42 63 48H35Z" fill="#ffd982"/>
    <path d="M42 67L44 57H56L58 67Z"/>
    <path d="M8 35H21V50H8ZM79 35H92V50H79Z" fill="#a9faff" stroke="#182e3c" stroke-width="3"/>
    <rect x="34" y="74" width="32" height="21" rx="5" stroke="#b9c7cd" stroke-width="2"/>
    <text x="50" y="90" text-anchor="middle" font-size="15" font-weight="bold" fill="white">${p.mark}</text></svg>`
}
let retryUpdate
async function refresh(){
  clearTimeout(retryUpdate)
  const {approved,pilots,maintenance,version:live,stage,pending,seconds}=await api('status')
  if(live!==version&&version!=='local'){location.reload();return}
  text('connection',maintenance?'Updating world':stage==='retrying'?'Update delayed':stage==='waiting'?'Update queued':'●  Server online')
  if(maintenance){
    text('status',stage==='stalled'?'Waiting for the server to recover. This page will retry.':
      stage==='installing'?'Installing the update. This page will refresh automatically.':
      'Saving the world · '+pending+' water steps left · '+seconds+' s. Joining will reopen automatically.')
    $('join').disabled=true
    $('pin').disabled=true
    retryUpdate=setTimeout(checkUpdate,2500)
    return
  }
  if($('pin').disabled){$('pin').disabled=false;text('status','The world is ready. Select a pilot to join.')}

  selected=null
  $('roster').replaceChildren()
  $('join').disabled=true
  $('code').hidden=$('join').hidden=!pilots.length
  if(!pilots.length)text('roster',approved?'Create the first pilot in family settings.':'Have a parent approve this device in family settings.')
  for(const p of pilots){
    const b=document.createElement('button')
    b.type='button';b.innerHTML=portrait(p);b.append(p.name)
    b.onclick=()=>{
      if($('port').inert)return
      selected=p
      for(const el of $('roster').children)el.classList.toggle('chosen',el===b)
      $('join').disabled=maintenance
      $('pin').value='';$('pin').focus()
      // Only warm public assets. No world data or session before approval.
      void import('./crew-view.js').then(m=>m.prepareGraphics()).catch(()=>{})
    }
    $('roster').append(b)
  }
}
async function checkUpdate(){
  try{await refresh()}
  catch{
    text('status','Server restarting. This page will retry automatically.')
    retryUpdate=setTimeout(checkUpdate,2500)
  }
}
function fields(){
  const op=$('command').value
  $('callsign').hidden=!['approve','create'].includes(op)
  $('callsign').placeholder=op==='create'?'Pilot name':'Device name'
  $('suit').hidden=op!=='create'
  $('newpin').hidden=!['create','reset'].includes(op)
  $('target').hidden=!['revoke','reset','recover','claimBase'].includes(op)
  const list=op==='revoke'?admin?.devices:op==='recover'?admin?.recoverable.map(id=>({id,name:id})):admin?.pilots
  $('claim-site').hidden=op!=='claimBase'
  $('claim-site').replaceChildren(...(admin?.bases??[]).filter(b=>!b.owner).map(b=>new Option(worlds[b.planet]+' · '+[b.x,b.y,b.z].map(Math.round).join(', '),b.id)))
  $('target').replaceChildren(...(list||[]).map(p=>new Option(p.name,p.id)))
  text('status',!$('target').hidden&&!list?.length?'Choose Review first to load available records.':'')
}
$('command').onchange=fields
$('manage').onclick=()=>{$('entry').hidden=true;$('parent').hidden=false;fields()}
$('back').onclick=()=>{
  admin=null;$('parent').reset();$('parent').hidden=true;$('entry').hidden=false
  text('records','');text('status','');refresh().catch(showError)
}
$('parent').onsubmit=async e=>{
  e.preventDefault()
  try{
    admin=await api('admin',{password:$('pass').value,op:$('command').value,name:$('callsign').value,
      pin:$('newpin').value,suit:+$('cut').value,color:$('paint').value,id:$('target').value,base:$('claim-site').value})
    $('newpin').value='';$('callsign').value=''
    fields()
    text('records','Pilots · '+admin.pilots.map(p=>p.name).join(', ')+'   /   Devices · '+admin.devices.map(p=>p.name).join(', '))
    text('status','Ready')
  }catch(err){showError(err)}
}
checkUpdate()
$('entry').onsubmit=async e=>{
  e.preventDefault()
  if(!selected||$('join').disabled)return
  $('port').inert=true
  $('join').disabled=true;text('status','Verifying pilot…');sound.soundStart()
  try{
    const login=await api('login',{version,id:selected.id,pin:$('pin').value})
    $('pin').value=''
    entry.begin()
    await entry.paint()
    if(!view){
      const module=await import('./crew-view.js')
      entry.step(2,'Assets loaded')
      view=await module.createView(settings,send,notify,replaceCanvas,entry)
      bindMouse(view.canvas);bindIndustry()
    }
    entry.step(6,'Flight systems ready')
    connect(login.id)
  }catch(err){
    entry.cancel()
    showError(err);$('join').disabled=false
    $('pin').focus();$('pin').select()
  }
}
let lunarLook
let retry=0,yaw=0,pitch=-.24,callTimer,callStart
const equipment=toolBar($('hud')),bar=hotbar(settingsKey)
let waterMode=false,root='',pipeRequest=0,mouseBeforeModes=false
const water=oasisInput({
  send:(action,data)=>send('oasis',{action,...data}),read:()=>frame?.oasis,notify,
  active:()=>!!frame&&!suspended&&!leaving&&!me.transit&&!modes.visible&&$('wheel').hidden&&
    !view.hail.active()&&!view.editor.enabled&&!kit?.isOpen&&!logbook.open&&!consoleUI?.open,
  aim(action){
    if(action==='spray')return view.oasisAim()
    if(station!==undefined)return {yaw,pitch,station}
    const aim=view.cutDirection(vehicle()?.kind||'Pilot')
    return {yaw:aim?.cutYaw??yaw,pitch:aim?.cutPitch??pitch}
  }
})
const modes=toolModes($('hud'),{
  open(){
    mouseBeforeModes=locked()
    water.clear()
    shooting=drillHeld=false
    keys.clear()
    send('hold')
    releaseMouse()
  },
  close(){
    resume()
    if(mouseBeforeModes)captureMouse()
  },
  choose(open){selectTool(3,open,false)}
})
let digging=false,drillHeld=false,chosen=0
let station,bridgeView
let followHorizon=false
let harvestPress=0
let firstPerson=true,diveEyes=false,cabin=false,lastJump=-1000,shooting=false,nextShot=0
function camera(stepping=false){
  if(station!==undefined)yaw=limitPan(yaw)
  const mode=root?'plant':!digging?'':!waterMode?'restore':vehicle()?'pipe':'spray'
  view.camera(yaw,pitch,vehicle()?cabin:me?.vy< -7?diveEyes:firstPerson,stepping,digging,station,mode)
}
function changeView(){
  if(vehicle()){
    cabin=!cabin
    if(isRoad(vehicle().kind))pitch=cabin?-.045:-.24
  }
  else if(me.vy< -7)diveEyes=!diveEyes
  else firstPerson=!firstPerson
  camera();sound.play('click')
}
function connect(id){
  const socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+basePath+'play?v='+version)
  ws=socket;seq=0;frame=null
  const receive=receiveWater()
  socket.onopen=()=>{if(ws===socket&&entry.active)entry.step(7,'Connected')}
  outstanding.length=0;lastInput=lastSync=-Infinity
  socket.onmessage=e=>{
    if(ws!==socket)return
    const f=JSON.parse(e.data)
    if(f.error){pendingConsole?.finish(f.error);if(kit?.isOpen){kit.receipt(f.error);industrySound('deny')}return notify(f.error)}
    if(!receiveFleet(f,frame))return send('sync')
    while(outstanding.length&&outstanding[0]<=f.ack)outstanding.shift()
    if(f.map&&f.editOffset===undefined)lastSync=-Infinity
    const p=f.pilots.find(q=>q.id===id),old=vehicle()
    const receipt=receive(f,p)
    if(!receipt||!view.accept(f,p))return send('sync')
    const first=!frame,change=first||me.transit&&!p.transit||frame.planet!==f.planet||me.seat!==p.seat||old?.epoch!==f.fleet.find(v=>v.id===p.seat)?.epoch
    const personal=f.fleet.find(q=>q.owner===id&&q.kind==='Kestrel'&&!q.miner)
    const incoming=f.fleet.find(q=>q.owner===id&&q.kind==='Kestrel'&&q.task?.kind==='recall')
    const landed=!first&&frame.planet===f.planet&&f.fleet.find(q=>q.owner===id&&q.kind==='Kestrel'&&
      q.recalled&&q.recalled!==frame.fleet.find(prev=>prev.id===q.id)?.recalled)
    const previousShip=frame?.fleet.find(q=>q.id===personal?.id)
    if(!first&&p.stun>f.tick&&p.stun!==me.stun)notify('Guard strike · Use plasma or return to the ship shield')
    else if(incoming&&incoming.task.start!==frame?.fleet.find(q=>q.id===incoming.id)?.task?.start)
      notify((incoming.miner?'Miner '+incoming.serial:'Kestrel')+' inbound')
    else if(personal?.task&&!personal.task.delivery&&personal.task.kind!=='recall'&&personal.task.start!==previousShip?.task?.start)notify(personal.task.kind==='dock'?'Approaching Meridian':'Kestrel · '+personal.task.kind)
    else if(!first&&p.discoveries.length>me.discoveries.length){
      notify('Relic collected · Kestrel cargo '+personal.items.length+'/3')
      sound.play('reward','interface',.65)
    }else if(landed){
      notify((landed.miner?'Miner '+landed.serial:'Kestrel')+' ready · '+Math.round(Math.hypot(p.x-landed.x,p.z-landed.z))+' m')
      sound.play('scan','interface',.48)
    }else if(!first&&personal&&previousShip?.items.length>personal.items.length){
      notify('Relics delivered · Gallery '+f.gallery.length)
      sound.play('reward','interface',.65)
    }else if(f.pickup&&f.pickup!==frame?.pickup)notify(f.pickup)
    const diving=(p.vy< -7)!==(me?.vy< -7)
    if(!change&&old?.kind==='Kestrel'&&!!old.pole!==!!f.fleet.find(o=>o.id===p.seat)?.pole){
      yaw=Math.PI-yaw
      camera()
    }
    if(!change&&isRoad(old?.kind)){
      const turn=p.yaw-old.yaw
      yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))
      camera()
    }
    const arrival=f.garage?.find(o=>o.status==='Arriving')
    if(!first&&p.groundNotice?.id!==me.groundNotice?.id&&p.groundNotice){
      notify(p.groundNotice.message)
      if(p.groundNotice.postAlert)sound.play('postAlert','interface',.48)
    }
    if(f.industry?.scanTick!=null&&frame?.planet===f.planet&&frame.industry?.scanTick===f.industry.scanTick){
      f.industry.scan??=frame.industry.scan
      f.industry.guide??=frame.industry.guide
    }
    const previous=frame
    frame=f;me=p;retry=0;paintSky()
    const seat=vehicle()
    if(change){
      water.clear(true);modes.cancel();root='';waterMode=false;pipeRequest=0
      bar.profile(p.id,seat?.miner?'Miner':seat?.kind||'Pilot',seat?.miner?['Fracture cannon']:arsenal(seat)||['Plasma'],!!head(seat?.kind||'Pilot'))
      updateBindings()
    }
    if(seat?.kind==='Kestrel'&&waterMode&&f.ack>=pipeRequest&&!f.oasis?.ship?.open){
      water.clear(true);waterMode=false;camera()
    }
    showIndustry(f,previous,change)
    if(diving){
      if(p.vy< -7&&!diveEyes)pitch=Math.min(pitch,-.78)
      camera()
    }
    if(change){
      if(first&&entry.active){
        entry.step(8,worlds[p.planet])
        view.whenPresented(()=>{
          if(ws!==socket||socket.readyState!==WebSocket.OPEN||!frame)return
          entry.finish()
          if(!document.hidden&&!suspended)send('resume')
        })
      }
      digging=drillHeld=false;chosen=vehicle()?.tool||0;shooting=false;closeWheel(false);keys.clear();cancelCall();yaw=p.yaw;pitch=vehicle()?.kind==='Kestrel'?0:-.24
      station=bridgeView=undefined
      const gun=vehicle()
      // A reconnect to a hovering ship is not a planetary transfer. With
      // sight-directed thrust the arrival angle would point W at the ground.
      followHorizon=gun?.kind==='Kestrel'&&!gun.docked&&gun.air&&p.y>=1500&&
        (previous&&previous.planet!==f.planet||gun.task?.soft)
      if(followHorizon)pitch=arrivalPitch(radii[f.planet],p.y)
      if(cabin&&isRoad(gun?.kind))pitch=-.045
      if(arsenal(gun)===siegeWeapons){
        const flight=gun.kind!=='Base'&&p.entry&&Math.hypot(p.entry.x-34.44,p.entry.z+29)<6
        cabin=!flight;yaw=flight?gun.yaw:gun.aim??gun.yaw;pitch=flight?-.24:gun.elevation??0
      }else if(arsenal(old)===siegeWeapons)cabin=false
      if(gun&&view.editor.enabled)view.editor.key('Digit5')
      camera()
      send(entry.active||consoleUI?.open?'hold':'resume');text('notice','')
    }
    if(f.waterUpdate||f.fluidUpdate||f.orbitalSurface)send('waterAck',{protocol:2,update:f.waterUpdate,
      fluid:f.fluidUpdate,surface:f.orbitalSurface?.update,...receipt})
    const v=vehicle()
    if(v?.lunar&&!v.lunar.paused&&v.driver===p.id){
      followHorizon=false
      // Guidance owns the hull. Carry the pilot's view offset across
      // snapshots, including the seat epoch change at lunar approach.
      if(lunarLook?.ship!==v.id)lunarLook={ship:v.id,yaw:0,pitch:0}
      yaw=v.yaw+lunarLook.yaw
      pitch=clampPitch(v.pitch+lunarLook.pitch)
      camera(true)
    }else lunarLook=undefined
    if(followHorizon&&v?.kind==='Kestrel'){
      if(!v.air||v.cruise||v.docked||v.task&&v.task.kind!=='land')followHorizon=false
      else if(v.task?.soft){
        pitch=arrivalPitch(radii[f.planet],p.y)
        camera(true)
      }
    }
    text('location',v?.lunar?.leg==='cross'?'Open space · '+Math.round(v.lunar.speed)+' m/s':worlds[p.planet]+'  /  '+Math.round(p.y)+' m')
    const tool=station===undefined?arsenal(v)?.[v?.tool||0]:mounts[station].name+' excavator'
    text('seat',v?(v.miner?'Miner '+v.serial:v.kind)+' · '+(v.driver===p.id?'Pilot':v.driver?'Passenger':v.claimAt>f.tick?'Held '+Math.ceil((v.claimAt-f.tick)/20)+' s':'Take controls')+(isRoad(v.kind)?' · '+Math.round(Math.abs(v.drive?.speed||0)*3.6)+' km/h'+(v.drive?.speed<-.2?' R':''):tool?' · '+tool:v.kind==='Kestrel'?' · '+(landing(v)?'Landing':v.cruise?'Cruise':v.air?'Hover':v.afloat?'Afloat':'Landed')+' · '+v.mode+(p.planet===7||v.lunar?'':' · '+v.items.length+'/3 relics'):''):p.name+(p.jet?' · Jetpack':p.swim?' · Swimming':p.vy< -7?' · Skydiving · '+Math.round(-p.vy)+' m/s':' · On foot'))
    text('crew',f.pilots.map(q=>q.name).join('  •  '))
    $('upgrade').hidden=!f.queued
    if(f.queued){
      text('upgradeTitle',f.retrying?'Update delayed':'Server update ready')
      text('upgradeInfo',f.retrying?'You can keep playing. The server will retry when everyone leaves.':
        'Save and exit so the server can update. Rejoin after everyone has left and the update finishes.')
    }
    const use=currentUse()
    const swift=settings.alwaysRun?'Shift Slow':'Shift Boost'
    const lights=canDriveLights(v)
    $('torch').hidden=!lights&&!canIlluminate(v)
    const beam=lights&&(v.signals&roofFlood?'Roof flood':v.signals&headlights?(v.signals&manual?'Low beam':'Auto low'):v.signals&manual?'Lights off':'Auto lights')
    text('torch',lights?beam+' · L':searchlights(v)?'Searchlights · L':'Torch · L')
    $('torch').setAttribute('aria-pressed',String(lights?!!(v.signals&headlights):!!settings.torch))
    $('field-switch').hidden=v?.kind!=='Kestrel'||v.driver!==id||!!(v.task||v.docked||v.air||v.spool)
    $('field-switch').setAttribute('aria-pressed',String(!!v?.shield))
    const hint=!v?(p.swim?'Q Dive · Space Surface':p.jet?'Space/Q Fly · '+swift:p.vy< -7?'WASD Steer · J Jetpack':'Space Jump · J Jetpack · '+(settings.alwaysRun?'Shift Walk':'Shift Run'))+' · Tap C View · Hold C Call · H Kestrel · Tab Ground fleet · G Dig · E '+(use?.label??'Use'):
      v.lunar?v.driver!==id?'Passenger · Assisted flight':v.lunar.paused?'Aim at Home or the Moon · F Resume':'Mouse Look around · F Hover':
      v.driver!==id?'Passenger · E Exit':isRoad(v.kind)?
      'W/S Drive or reverse · A/D Steer · Space Brake · L Lights · Shift Boost · C Retrieve · E Exit':v.kind==='Kestrel'?
      'F '+(v.cruise?'Hover · W/S Speed · A/D Turn':'Cruise · WASD Hover')+' · Space/Q Lift · '+swift+' · Z/C Roll · R Drop · B Mode · V '+(landing(v)?'Cancel':'Land')+' · E '+(use?.label??'Exit'):
      (arsenal(v)?arsenal(v).map((_,i)=>bar.key('gun'+i)).join('/')+' Weapons · '+(charging(v)?'Hold left to charge · ':''):'')+'WASD Move · Space/Q Lift · Left or F Fire · E Exit'
    const ark=f.fleet.find(o=>o.kind==='Meridian')
    const approach=v?.driver===id&&shelfFor(v,f)
    const orbitalHint=approach?.rock?(v.air?'V Land on asteroid · '+Math.round(approach.distance)+' m':'Space Lift off · E Exit '+(v.miner?'miner':'Kestrel')):
      approach?.reason?'No shelf within 900 m':undefined
    const atLift=ark&&!v&&Math.hypot(p.x-ark.x-116,p.z-ark.z-233)<12&&p.y>ark.y&&p.y<ark.y+150
    const job=v?.task||frame.fleet.find(o=>o.id===v?.lock)?.task, cargo=f.pickups.map(id=>f.fleet.find(o=>o.id===id)?.kind)
    const atPortal=p.points?.some(q=>q&&q.planet===p.planet&&dist(q)<4&&Math.abs(p.y-q.y)<4)
    const status=arrival?arrival.kind+' · '+(arrival.stage==='fetch'?'Kestrel retrieving':arrival.stage==='approach'?'Kestrel inbound':'Tractor drop')+' · '+Math.max(0,(arrival.until-f.tick)/20).toFixed(1)+' s'+(!v?' · X Cancel':''):p.transit?'Pod • '+stops[p.transit.index].name+' · '+Math.ceil((p.transit.start+p.transit.duration-f.tick)/20)+' s':f.quad?'E Drive ATV'+(f.shuttle?' · P Hangar pod':''):f.ramp&&!v?'E Rear ramp':f.shuttle&&!atLift?'P Hangar pod · '+(settings.alwaysRun?'Shift Walk':'Shift Run'):v?.inLock?'Lock transit':f.dam?.lock?'G Pass through lock':atLift?'G Meridian lift':landing(v)?(job.route?'Asteroid landing · ':'Landing · ')+Math.max(0,(job.duration+job.start-f.tick)/20).toFixed(1)+' s'+(v.driver===id?' · V Cancel':''):job?job.kind.toUpperCase()+' · '+Math.max(0,(job.duration+job.start-f.tick)/20).toFixed(1)+' s'+(job.cargo&&v?.driver===id?' · X Cancel':''):
      v?.docked?'M Launch · T Jump with Meridian · E Hangar':
      v?.lunar?v.lunar.paused?'Aim at either world · F Resume':'Assisted flight · F Hover':
      f.planet===7&&v?.kind==='Kestrel'?(v.driver===id?(v.air?'V Land · ':v.pad?'On pad · Space Lift off · ':''):'')+
        'Aim at Home · F Return · '+bar.key('excavator')+' Extract':
      orbitalHint||(['Kestrel','Alpha','Bravo','Delta'].includes(v?.kind)&&p.y>=1500?(v.kind==='Kestrel'&&v.driver===id?'V Land · ':'')+(ark?'M Dock with Meridian · '+Math.round(dist(ark))+' m':'M Summon Meridian from '+worlds[f.meridian]):
      cargo.length?'X Pick up '+cargo[0]:!v&&atPortal?'V Use linked portal':
      !v&&incoming?'Approaching · '+Math.round(Math.hypot(dist(incoming),incoming.y-p.y))+' m':
      v&&['Sol','Nova'].includes(v.kind)?bar.key('gun0')+' Pulse · '+bar.key('gun1')+' Cannon · '+bar.key('gun2')+' Flame · V Land':
      !v&&p.stun>f.tick?'Guard strike':v?.afloat?'Floats deployed':v?.miner?'H Shipyard':v?.kind==='Kestrel'?'H Bays · X Tractor':v?.kind==='Meridian'?'T Travel · E Hangar':'')
    const tap=!v&&f.oasis?.refill
    text('contextHint',tap?(use?'Tap E · '+use.label+' · ':'')+'Hold E · Fill pack':
      v?.lunar||!use||arrival||p.transit||landing(v)?status:!v||!status||use.salvage||use.link?'E '+use.label:
      status.includes('E ')?status:status+' · E '+use.label)
    const checkpoint=!f.saved?'Saving…':f.tick-f.saved>250?'Save delayed':'Saved · '+Math.floor((f.tick-f.saved)/20)+'s ago'
    text('checkpoint',f.excavationFull?checkpoint+' · Drilling paused to protect saves':checkpoint)
    const cut=f.cutters?.find(c=>c.id===(v?.id||p.id))
    if(change||harvestPress&&(cut?.press===harvestPress?(cut.blocked||cut.harvest?.finished):
      f.applied?.seq>=harvestPress))harvestPress=0
    if(!cut||change)contactUntil=-Infinity
    if(cut?.contact)contactUntil=f.tick+(v?7:14)
    drawBar(cut)
    text('help',p.transit?'Meridian hangar pod · Automatic stop':hint+(['Sol','Nova','ATV','Bubble','Anchor'].includes(v?.kind)?' · C Recover':'')+(v?' · K Cabin':'')+' · Tab Actions · Esc Cursor')
    if(performance.now()>noticeAt)text('notice','')
  }
  socket.onclose=()=>{
    if(ws!==socket||leaving)return
    water.clear(true);modes.cancel();cancelCall();view.driver.clear();keys.clear();releaseMouse();closeWheel(false);notify('Reconnecting…')
    if(entry.active)entry.step(6,'Reconnecting…')
    if(++retry<=4)setTimeout(()=>{if(ws===socket&&!leaving)connect(id)},1200*retry)
    else location.reload()
  }
}
const keys=new Set()
const vehicle=()=>me?.seat?frame?.fleet.find(x=>x.id===me.seat):null
// Keep key edges responsive but avoid queuing a stream of stale poses when
// the server is behind. controls() samples the current keys again every 50ms.
const outstanding=[]
let lastInput=-Infinity,lastSync=-Infinity,contactUntil=-Infinity
let kit,lastEvent=0,kitFocus=false
let consoleUI,pendingConsole
const paid=new Set([...yardCommands,'aegis','outpost','craft','transferStock','placeModule','removeModule','undoModule','build','undo','shareBase','shareStore','mountLight','recoverLight'])
function equipLight(){
  if(vehicle()||me.transit)return
  if(view.editor.enabled)view.editor.key('Digit5')
  stopTool()
  if(frame?.asteroids)send('orbitCut',{cancel:true})
  controls(true,!!harvestPress)
  industryWarm()
  view.helios.arm(true,bar.key('helios'))
  camera()
}
function bindIndustry(){
  if(import.meta.env?.VITE_CLOUDBREAK_DEBUG==='1'){
    paid.add('development')
    consoleUI=developmentConsole({
      after:$('inventory'),
      enter(){
        if(!frame?.industry?.development||!$('wheel').hidden||kit?.isOpen||logbook.open||leaving)return false
        refocus=locked();suspend();releaseMouse()
        return true
      },
      leave(){if(!frame||leaving)return;resume();if(refocus&&!settings.drag)captureMouse()},
      run(line){
        if(!frame?.industry?.development||ws?.readyState!==1)throw Error('Development commands unavailable')
        return new Promise(resolve=>{
          const timeout=setTimeout(()=>pendingConsole?.finish('No confirmation · check your pack before retrying'),8000)
          pendingConsole={cmd:send('development',{line}),finish(message){
            clearTimeout(timeout);pendingConsole=undefined;resolve(message)
          }}
        })
      }
    })
  }
  kit=industryUI({
    editor:view.editor,position:()=>vehicle()||me,planet:()=>frame?.planet,
    read:()=>frame?.industry||{stock:{},stores:[],station:false},
    command:send,canBuild:()=>!vehicle()&&!me?.transit,
    canLight:()=>!vehicle()&&!me?.transit,equipLight,
    shortcuts:bar.read,oasis:()=>frame?.oasis,player:()=>me.id,drag:()=>settings.drag,
    assign(id,index){const msg=bar.assign(id,index);updateBindings();return msg},
    equip:selectSlot,prepareBuild:prepareBuild,
    enter(){kitFocus=locked();suspend();releaseMouse()},
    leave(){if(!frame||leaving)return;resume();if(kitFocus&&!settings.drag)captureMouse()}
  })
  view.editor.resources(m=>kit?.bags(undefined,m?.k!==13||!!m.uid)||[])
  view.editor.beforePlace(part=>{
    if(frame?.planet!==7||part.k===13&&!part.uid)return
    const post=frame.industry?.outpost,site=post?.site
    if(!site){
      if(post?.local.length>1)throw Error('Select one outpost first')
      if(part.k===14)throw Error('Place a beacon and select its outpost first')
      return
    }
    if(!site.rights.includes('build'))throw Error('Building permission required')
    if(groundRange(site,part)>tiers[site.tier]+1e-7)throw Error('Outside the beacon radius')
  })
  $('inventory').onclick=()=>{if(frame&&!logbook.open&&$('wheel').hidden)kit?.open()}
}
function showIndustry(f,old,change){
  const s=f.industry
  if(!s)return
  consoleUI?.enable(!!s.development)
  if(pendingConsole&&s.receipt?.cmd===pendingConsole.cmd)pendingConsole.finish(s.receipt.message)
  if(change){kit?.reset();view.editor.cancel();view.helios.arm(false)}
  const say=t=>kit?.isOpen?kit.receipt(t):notify(t)
  if(old&&s.receipt&&s.receipt.cmd!==old.industry?.receipt?.cmd)say(s.receipt.message)
  if(old&&s.scanTick&&s.scanTick!==old.industry?.scanTick){
    industrySound('scan');say((s.scan?.length??0)+' signals nearby')
  }
  for(const e of s.events??[]){
    if(e.id<=lastEvent)continue
    lastEvent=e.id
    if(!old||change)continue
    const local=e.actor===me.id
    industrySound(e.action,e,local,e.item)
    if(e.finished)view.finishHarvest(e,local)
    if(e.action==='smelt'||e.action==='craft')view.editor.press()
    if(local&&e.action==='padCargo')say(e.amount+' '+(items[e.item]?.name??e.item)+' to refinery')
    else if(local&&e.amount){
      if(e.action!=='collect')industrySound('collect')
      say('+'+e.amount+' '+(items[e.item]?.name??e.item)+' · '+(e.inHold?(s.hold?.[e.item]??e.total)+' in hold':s.stock[e.item]+' in pack'))
    }
  }
  kit?.step()
}
function send(op,data={},edge=false){
  if(!frame||ws?.readyState!==1)return
  const now=performance.now()
  if(op==='oasis')data={...data,planet:frame.planet}
  if(paid.has(op)||op==='oasis'&&data.action==='buildTanker'){
    data={...data,cmd:Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join(''),planet:frame.planet,rev:frame.industry?.rev}
    if(frame.planet===7&&['outpost','craft','placeModule','aegis'].includes(op))data.supplyShip=frame.industry?.outpost?.ship?.id??''
    if(op==='craft')data.stationId=frame.industry?.stationId
    if(op==='placeModule'||op==='aegis')data.container=kit?.selected
  }else if(op==='scanOre'||op==='useModule'||op==='recall')data={...data,planet:frame.planet}
  if(op==='input'){
    // A delayed acknowledgement must never swallow a key press or release.
    if(!edge&&(outstanding.length>=5||ws.bufferedAmount>8192)&&now-lastInput<(data.cut||data.drillAim||harvestPress?120:250))return
    if(outstanding.length===5)outstanding.shift()
    outstanding.push(seq+1)
    lastInput=now
  }
  if(op==='resume'||op==='sync')data.protocol=2
  if(op==='sync'){
    if(now-lastSync<1000)return
    lastSync=now
  }
  ws.send(JSON.stringify({seq:++seq,op,seat:me.seat,epoch:vehicle()?.epoch,...data}))
  if(op==='recall'&&!me.seat&&!view.hail.active())view.hail.begin(!!data.target)
  if(op==='development')return data.cmd
  if(op==='oasis')return seq
  if(op==='input'){
    view.driver.input(seq,data,now)
    if(data.cancelHarvest)harvestPress=0
    else if(data.lockHarvest){harvestPress=seq;shooting=false}
  }
  // A map resync does not cancel an accepted cut on the server. Keep
  // the press so the next click still means cancel after a snapshot gap.
  if(op==='hold'||op==='resume'){harvestPress=0;view.driver.clear()}
  if(op==='fire'||op==='drop')view.predict(op,seq,vehicle(),data.yaw??yaw,data.pitch??pitch,data.focus)
}
function notify(str){text('notice',str);noticeAt=performance.now()+3600}
function updateBindings(){
  view.editor.setShortcut(bar.key('build')||5)
  if(view.helios.active)view.helios.arm(true,bar.key('helios')||6)
}
function equipped(){return root?'root:'+root:digging?'excavator':view.helios.active?'helios':'gun'+chosen}
function drawBar(cut){
  const v=vehicle(),o=frame.oasis,primary=settings.drag?'P':'Left',id=equipped()
  const enabled=!me.transit&&!view.editor.enabled&&!view.helios.active&&(!v||v.driver===me.id)
  const mode='Hold '+bar.key('excavator')+' · Modes'
  const msg=root?primary+' · Plant     Right · Cancel':
    !digging?'Scroll · Tools     Tab · Actions':
    waterMode?v?'Water   '+primary+' · Fill    Right · Pour    '+mode:
      'Water   '+primary+' · Dig    Right · Spray'+(o?.sprayHere?' ('+o.sprayHere.targets+')':'')+'    '+mode:
    me.y>=22000?v?primary+' · Lock':primary+' · Cut    Hold to drill':
    water.action==='restore'?'Restore · Free    Raise · 1 Stone per pulse':
    cut?.blocked||(cut?.ready?(frame.tick<=contactUntil?'Cutting':'Seeking rock'):shooting?'Charging':
      'Ground   '+primary+' · Dig    Right · Restore / raise    '+mode)
  equipment(enabled,bar.read(),id,frame.industry?.stock??{},o,msg,water.action,waterMode)
}
function stopTool(){
  water.clear()
  modes.cancel()
  shooting=digging=drillHeld=false
  if(waterMode&&vehicle()?.kind==='Kestrel')send('oasis',{action:'pipe',open:false})
  waterMode=false
  root=''
  view.helios.arm(false)
}
function prepareBuild(){
  stopTool()
  controls(true,!!harvestPress)
  camera()
}
function toggleBuild(){
  if(vehicle())return notify('Exit your vehicle to build.')
  prepareBuild()
  view.editor.key('Digit5')
}
function selectSlot(id){
  if(!id||me.transit||vehicle()&&vehicle().driver!==me.id)return
  modes.cancel()
  if(id==='build')return toggleBuild()
  if(view.editor.enabled)view.editor.key('Digit5')
  if(id==='helios')return view.helios.active?view.helios.arm(false):equipLight()
  if(isRoot(id)){
    if(vehicle())return
    if(!frame.oasis?.roots?.[id.slice(5)])return notify('Collect another '+rootName(id.slice(5))+'.')
    stopTool()
    root=id.slice(5)
    controls(true,!!harvestPress)
    camera()
    drawBar()
    return
  }
  selectTool(id==='excavator'?3:Number(id.slice(-1)))
}
function selectTool(i,open=digging&&waterMode,cyclePod=true){
  const v=vehicle()
  if(me.transit||view.editor.enabled||v&&v.driver!==me.id)return
  if(i===3?!head(v?.kind||'Pilot'):i>=(arsenal(v)?.length||1))return
  water.clear()
  root=''
  view.helios.arm(false)
  shooting=drillHeld=false
  digging=i===3
  const next=digging&&open&&(!v||v.kind==='Kestrel')
  if(v?.kind==='Kestrel'&&next!==waterMode)
    pipeRequest=send('oasis',{action:'pipe',open:next})??0
  waterMode=next
  if(digging&&isFortress(v?.kind)){
    if(cyclePod||station===undefined){
      bridgeView??={yaw,pitch,cabin}
      station=nextStation(station??-1)
      yaw=pitch=0;cabin=true
      stationSound(sound)
    }
  }else if(bridgeView){
    ;({yaw,pitch,cabin}=bridgeView)
    station=bridgeView=undefined
  }
  camera()
  if(!digging&&frame?.asteroids&&!v?.miner)send('orbitCut',{cancel:true})
  if(!digging){
    chosen=i
    if(arsenal(v))send('tool',{tool:i})
  }else{
    industryWarm()
    sound.warm(['cuton','cutbeam','cutoff','cutload','cutstone','cutfall'])
  }
  controls(true,!!harvestPress)
  drawBar()
}
function shoot(){
  if(digging||root||view.helios.active||view.editor.enabled)return
  send('fire',vehicle()||me.bootSurface?view.aim(yaw,pitch):{yaw,pitch})
  const v=vehicle()
  nextShot=performance.now()+(arsenal(v)===mechWeapons&&v.tool===2?485:v?845:385)
}
addEventListener('mouseup',e=>{
  water.end(e.button)
  if(e.button===0&&view?.editor.dragging){
    if(!suspended&&!kit?.isOpen&&!vehicle())send('placeModule',view.editor.selection())
    view.editor.cancel();return
  }
  if(e.button===0&&locked()){
    if(shooting&&!digging&&charging(vehicle())&&locked()&&!suspended)shoot()
    shooting=drillHeld=false
    if(digging)controls(true)
  }})
$('upgradeExit').onclick=$('leave').onclick=async()=>{leaving=true;releaseMouse();ws?.close();try{await api('logout')}finally{location.reload()}}
const clampPitch=p=>Math.max(-1.5,Math.min(1.5,p))
let suspended=false,restoreMouse=false
const locked=()=>view&&document.pointerLockElement===view.canvas
function releaseMouse(){if(locked())document.exitPointerLock()}
function cancelCall(){
  clearTimeout(callTimer)
  callTimer=null
  view?.hail.cancel()
}
function chooseShip(){
  clearTimeout(callTimer)
  callTimer=null
  if(!frame||me.seat||me.transit||frame.garage?.some(o=>o.status==='Arriving')||suspended||leaving||!$('wheel').hidden||logbook.open||kit?.isOpen||consoleUI?.open)return
  water.clear();modes.cancel()
  shooting=drillHeld=false
  view.editor.cancel()
  keys.clear()
  controls(true)
  const miners=frame.industry?.yard?.calls??[]
  const ships=[{id:'Kestrel',name:'Kestrel'},...miners]
  view.hail.open(fleetChoices(ships,frame.garage??[]),id=>{
    if(isGarage(id))return send('groundCall',{kind:id,planet:frame.planet})
    send('recall',id==='Kestrel'?{}:{target:id})
  })
}
function suspend(){
  water.clear();modes.cancel()
  view?.editor.cancel();shooting=drillHeld=false;cancelCall();suspended=true;keys.clear();send('hold')
}
function resume(){if(entry.active||consoleUI?.open)return;suspended=false;send('resume')}
function captureMouse(){
  if(settings.drag||modes.visible||logbook.open||kit?.isOpen||consoleUI?.open)return
  const fallback=()=>{text('capture','Mouse capture unavailable · Drag to look or use arrows');resume()}
  if(!view.canvas.requestPointerLock)return fallback()
  view.canvas.focus({preventScroll:true})
  try{view.canvas.requestPointerLock()?.catch(fallback)}catch{fallback()}
}
function replaceCanvas(canvas){
  // Stop firing and release steering before swapping a lost GPU surface.
  if(frame){suspend();releaseMouse()}
  bindMouse(canvas,true)
  if(frame&&!settings.drag){$('capture').hidden=false;text('capture','Click to resume mouse control')}
  else if(frame&&settings.drag&&document.hasFocus())resume()
}
function pressCutter(){
  const v=vehicle()
  if((v??me).y>=22000&&(!v||v.kind==='Kestrel'&&v.driver===me.id)&&frame.asteroids){
    shooting=false
    const aim=view.orbitAim()
    drillHeld=!v&&!!aim
    if(aim)send('orbitCut',{...aim,planet:frame.planet,held:drillHeld})
    return
  }
  shooting=!harvestPress
  controls(true,!!harvestPress,true)
}
function primary(button){
  if(water.action||view.editor.enabled||view.helios.active)return
  const v=vehicle()
  if(v&&v.driver!==me.id)return
  if(root){
    if(!frame.oasis?.roots?.[root])return notify('Select another root in your pack.')
    return send('oasis',{action:'plant',species:root,yaw,pitch})
  }
  if(digging&&waterMode&&v)return water.start('pump',button,{mode:'fill'})
  shooting=true
  if(digging)pressCutter()
  else if(charging(v))send('charge')
  else shoot()
}
function secondary(button=2){
  if(root){selectTool(3,false);return}
  const v=vehicle()
  if(!digging){if(v?.kind==='Kestrel')send('drop');return}
  if(water.action)return
  shooting=drillHeld=false
  controls(true,!!harvestPress)
  if(waterMode&&v)water.start('pump',button,{mode:'pour'})
  else water.start(waterMode?'spray':'restore',button)
}
function bindMouse(canvas,replacing=false){
  $('capture').hidden=settings.drag||locked()
  canvas.tabIndex=-1
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  canvas.addEventListener('mousedown',e=>{
    if(!frame||modes.visible||view.hail.active()||logbook.open||kit?.isOpen||!$('wheel').hidden)return
    if(view.helios.active&&(locked()||settings.drag)){
      if(suspended)resume()
      const target=view.helios.command
      if(target&&e.button===(locked()?0:2))send(target.op,{yaw:target.yaw,pitch:target.pitch})
      return
    }
    if(!vehicle()&&view.editor.enabled&&(locked()||settings.drag)&&e.button===0){
      if(suspended)resume()
      view.editor.begin();return
    }
    if(!locked()){
      if(settings.drag&&e.button===2){
        if(suspended)resume()
        if(root||digging)secondary()
        else shoot()
      }
      else if(e.button===0)captureMouse()
      return // the click to capture must never fire a weapon
    }
    const v=vehicle()
    if(v&&v.driver!==me.id)return
    if(!v&&view.editor.enabled)return
    if(e.button===0)primary(0)
    if(e.button===2)secondary()
  })
  if(replacing)return
  document.addEventListener('pointerlockchange',()=>{
    $('capture').hidden=settings.drag||locked()
    if(!frame||modes.visible||logbook.open||kit?.isOpen||consoleUI?.open||!$('wheel').hidden||leaving){releaseMouse();return}
    if(locked())resume()
    else{ suspend();text('capture','Click to resume mouse control') }
  })
  document.addEventListener('pointerlockerror',()=>{
    if(frame&&$('wheel').hidden&&!locked()){resume();text('capture','Drag to look or use arrows · Click to retry')}
  })
  document.addEventListener('mousemove',e=>{
    if(modes.visible||view.hail.active()||kit?.isOpen||view.editor.drag(e.movementX,e.movementY))return
    if(!frame||!$('wheel').hidden||(!locked()&&(!(e.buttons&1)||e.target!==view.canvas)))return
    if(e.movementX||e.movementY)followHorizon=false
    yaw-=e.movementX*.0025*settings.sensitivity;pitch=clampPitch(pitch-e.movementY*.0025*settings.sensitivity)
    if(lunarLook){
      const v=vehicle()
      lunarLook.yaw=yaw-v.yaw
      lunarLook.pitch=pitch-v.pitch
    }
    camera()
  })
}
const movement=/^(Key[WASDQ]|Space|ShiftLeft|ShiftRight)$/
const landing=v=>v?.kind==='Kestrel'&&v.task?.kind==='land'&&!v.task.dock
const searchlights=v=>v?.kind==='Kestrel'&&v.y>=fieldAltitude
const shelfFor=(v,f=frame)=>searchlights(v)&&!v.docked&&!v.task&&f.asteroids?asteroidApproach(f.planet,v,f.asteroids):undefined
function controls(edge=false,cancelHarvest=false,press=false){
  const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b))
  if(!frame||entry.active||modes.visible||!$('wheel').hidden||document.hidden||logbook.open||suspended)return
  if(!edge&&shooting&&!charging(vehicle())&&locked()&&performance.now()>=nextShot)shoot()
  if(!edge&&keys.has('ArrowLeft'))yaw+=.095
  if(!edge&&keys.has('ArrowRight'))yaw-=.095
  if(keys.has('ArrowUp')||keys.has('ArrowDown')||keys.has('ArrowLeft')||keys.has('ArrowRight'))followHorizon=false
  const v=vehicle()
  if(!edge)pitch=clampPitch(pitch+.07*axis('ArrowUp','ArrowDown'))
  const strafe=axis('KeyD','KeyA')
  const shift=keys.has('ShiftLeft')||keys.has('ShiftRight')
  const boost=settings.alwaysRun&&(!v||v.kind==='Kestrel')?!shift:shift
  if(!edge&&v?.cruise&&v.driver===me.id)yaw-=strafe*.05*1.22
  const cut=digging&&shooting&&!view.editor.enabled
  if(station!==undefined)yaw=limitPan(yaw)
  const hit=station!==undefined&&cut?view.stationTarget(v,station,yaw,pitch):undefined
  const spray=!v&&digging&&waterMode&&!cut?view.oasisAim():undefined
  const aim=drillHeld&&digging&&!v?{drillAim:view.orbitAim()}:
    station!==undefined?{station,harvestOnly:!!hit,lockHarvest:hit?.id,lockKind:hit?.kind}:
    cut?view.cutDirection(v?.kind||'Pilot'):spray?{cutYaw:spray.yaw,cutPitch:spray.pitch}:undefined
  if(aim&&!press){delete aim.lockHarvest;delete aim.lockKind}
  if(!v||v.driver===me.id&&!v.inLock)send('input',{breakLunar:keys.has('ArrowUp')||keys.has('ArrowLeft')||keys.has('ArrowRight')||keys.has('ArrowDown')||undefined,cut,...aim,cancelHarvest:cancelHarvest||undefined,planet:frame.planet,brake:isRoad(v?.kind)&&keys.has('Space'),move:axis('KeyW','KeyS'),strafe,lift:axis('Space','KeyQ'),yaw,pitch,boost,pole:v?.kind==='Kestrel'?!!v.pole:undefined,torch:v?undefined:!!settings.torch},edge)
  camera(!edge)
}
setInterval(controls,50)
const mechWeapons=['Twin pulse','Terrain cannon','Flame arc']
const trainWeapons=['Rail shot','Blast shell','Twin plasma']
const siegeWeapons=['Charged cannon','Mini-nuke','Twin plasma']
const arsenal=v=>['Sol','Nova'].includes(v?.kind)?mechWeapons:['Alpha','Bravo','Delta','Base'].includes(v?.kind)?siegeWeapons:v?.kind==='Rail'?trainWeapons:null
const charging=v=>arsenal(v)===siegeWeapons&&v.tool!==2&&v.kind!=='Rail'
const padded=(v,a)=>v.y>=a.y&&v.y<a.y+160&&Math.hypot(v.x-a.x,v.z-a.z)<600
const dist=q=>Math.hypot(q.x-me.x,q.z-me.z)
const nearby=()=>frame.fleet.filter(v=>!v.carrier&&v.id!==me.seat).sort((a,b)=>dist(a)-dist(b))
const named=v=>(v.owner===me.id?'My ':v.owner?(frame.pilots.find(p=>p.id===v.owner)?.name||'Crew')+' · ':'')+(v.miner?'Miner '+v.serial:v.kind)
const boarding=()=>frame.boardable.map(id=>frame.fleet.find(v=>v.id===id)).filter(Boolean)
// A single choice drives both the on-screen hint and the E key. The
// server rechecks range, visibility and access for the selected part.
function currentUse(){
  const v=vehicle(),use=frame.industry?.use
  const action=(label,op,data)=>({label,act:()=>send(op,data)})
  if(me.transit)return
  if(v){
    const hitch=frame.oasis?.hitch
    if(v.driver===me.id&&hitch?.ready)return {...action('Link tanker','oasis',{action:'hitch',target:hitch.id}),link:true}
    if(v.kind==='Bubble'&&v.driver===me.id&&view.salvage())return {...action('Pick up relic','salvage'),salvage:true}
    return action(v.docked||v.kind==='Meridian'?'Enter hangar':'Exit '+(v.miner?'miner':v.kind),'exit')
  }
  if(use)return {label:use.label,act:()=>{
    if(use.locked){industrySound('lockDenied',me);notify(use.label);return}
    if(use.k===13)kit?.open('outpost')
    else if(use.k===11)kit?.open('craft')
    else if(use.k===12)kit?.open('pack',use.target)
    else send('useModule',{target:use.target})
  }}
  const valve=frame.oasis?.valve
  if(valve)return action(valve.open?'Close outlet':'Open outlet','oasis',{action:'valve',target:valve.id,open:!valve.open})
  if(frame.quad)return action('Drive ATV','unloadATV')
  if(frame.ramp)return action('Rear ramp','ramp')
  const portal=me.points?.findIndex(q=>q&&q.planet===me.planet&&dist(q)<4&&Math.abs(me.y-q.y)<4)
  if(portal>=0&&me.points[1-portal]?.planet===me.planet)return action('Use linked portal','portal')
  if(!frame.pickup&&frame.items.some(q=>dist(q)<5&&Math.abs(me.y-q.y)<5))return action('Pick up relic','collect')
  const ark=frame.fleet.find(o=>o.kind==='Meridian')
  if(ark&&Math.hypot(me.x-ark.x-116,me.z-ark.z-233)<12&&me.y>ark.y&&me.y<ark.y+150)return action('Meridian lift','lift')
  const target=boarding()[0]
  if(target){
    const flight=['Alpha','Bravo','Delta'].includes(target.kind)&&
      Math.hypot(me.x-target.x-34.44*Math.cos(target.yaw)+29*Math.sin(target.yaw),me.z-target.z+34.44*Math.sin(target.yaw)+29*Math.cos(target.yaw))<6
    return action(flight?'Flight controls':'Board '+named(target),'board',{target:target.id})
  }
  if(frame.shuttle)return {label:'Hangar pod',act:()=>openWheel(shuttle())}
  if(frame.dam)return {label:'Dam controls',act:()=>openWheel(damActions())}
  if(frame.industry?.stationId?.startsWith('vehicle-'))return {label:'Use forge',act:()=>kit?.open('craft')}
}
const boardList=()=>boarding().slice(0,9).map(v=>target(v,'board'))
let actions=[],index=0
const choose=(label,icon,desc,op,data={},spec='')=>({label,icon,desc,op,data,spec})
const sub=(label,icon,desc,list)=>choose(label,icon,desc,'submenu',list,'Open options')
const target=(v,op)=>choose(named(v),op,op==='board'?'Join as pilot or passenger.':op==='load'?'Bring this vehicle aboard.':'Release into clear space ahead.',op,{target:v.id},Math.round(dist(v))+' m')
const travel=()=>me.planet===7||vehicle()?.lunar?[]:worlds.slice(0,7).flatMap((name,i)=>i===me.planet?[]:[
  choose(name,'planet',[
    'Home base, Beacon Dam and the gallery','Lava fields and guarded relics','Ice shelves and submerged finds',
    'Highland patrols','Volcanic terrain','Forest patrols','Launch Bubble and use sonar to recover wrecks'
  ][i]+'. Crew and cargo travel together.','warp',{planet:i},
    (i+1)+' · '+(me.visits.includes(i)?'Visited':'Unexplored')+(frame.meridian===i?' · Meridian here':''))
])
const fortresses=()=>frame.fleet.filter(o=>['Alpha','Bravo','Delta'].includes(o.kind)&&!o.docked).map(o=>choose(o.kind,'radio','Clear the deck before recall.','returnFort',{target:o.id}))
const canRetrieve=v=>isRoad(v.kind)||['Sol','Nova','Bubble','Anchor'].includes(v.kind)
function bays(){
  const v=vehicle()
  const cargo=frame.fleet.filter(o=>o.carrier===v.id&&!isGarage(o.kind))
  if(v.owner===me.id)for(const {kind,target,status} of frame.garage){
    if(status==='Stored'||status==='Aboard')cargo.push({kind,id:target})
  }
  return [
    ...cargo.map(o=>sub(cargo.some(c=>c!==o&&c.kind===o.kind)?(o.owner?'My ':'Shared ')+o.kind:o.kind,isGarage(o.kind)?o.kind:'bays',
      ['Anchor','Bubble'].includes(o.kind)?'Lower onto open water.':'Lower onto level ground or ice.',()=>[
        choose('Deploy','deploy','Lower '+o.kind+' and stay in the Kestrel.','deploy',{target:o.id}),
        choose('Deploy & enter','helm','Take the controls after touchdown.','deploy',{target:o.id,enter:true})])),
    ...frame.pickups.map(id=>target(frame.fleet.find(o=>o.id===id),'load'))]
}
function meridian(){
  const v=vehicle()
  const summon=frame.meridian!==frame.planet
  return choose(v.docked?'Launch':summon?'Summon':'Dock','helm',v.docked?'Leave the Meridian hangar.':summon?'Call the empty Meridian to orbit.':'Fly into the Meridian hangar with your crew.',summon?'summon':'dock',{},'M · Meridian')
}
function damActions(){
  return [
    choose('Sluices','gate','Cycle between closed and three opening levels.','gate',{},'U · '+frame.dam.gate+'/3 open'),
    choose('Breach','dig','Break the spillway. Repairs take 51 seconds.','breach',{},'Backslash · Auto repair'),
    choose('Pumps','deploy','Drain this reach downstream.','pump',{},'O · Local pumps'),
    ...(frame.dam.lock?[choose('Lock','helm','Move between the reservoir and river.','lockPass')]:[])]
}
const shuttle=()=>stops.map(({name},index)=>choose(name,'nav','Ride the pod along the hangar gallery.','shuttle',{index},'P'+(index+1)+' · Meridian'))
const stations=()=>names.map((name,index)=>choose(name,'nav','Follow the track to this stop.','station',{index}))
const roles={Kudu:'Trail 4×4',Springbok:'Long-travel buggy',Pangolin:'Low-gravity 6×6'}
function groundFleet(){
  return frame.garage.map(({kind,status,planet})=>{
    const location=planet===undefined?status:status+' · '+worlds[planet]
    const vehicle=sub(kind,kind,roles[kind]+' · '+profiles[kind].seats+' seats',()=>{
      const current=frame.garage.find(o=>o.kind===kind)
      if(current.status==='Arriving')return [choose('Cancel','undo','Abort Kestrel delivery of '+kind+'.','groundCancel')]
      const available=['Stored','Parked','Aboard'].includes(current.status)
      return [available?choose('Call','warp','Have the Kestrel lower '+kind+' onto clear ground nearby.','groundCall',{kind,planet:frame.planet},'X to cancel'):
        choose('Back','undo',kind+' is unavailable. Wait for the crew to step out.','submenu',groundFleet,current.status)]
    })
    vehicle.spec=location
    return vehicle
  })
}
const ramp=choose('Ramp','gate','Open or shut the rear garage.','ramp')
const browse=()=>panel(true)
const canIlluminate=v=>!v||['Kestrel','Sol','Nova'].includes(v.kind)
const canDriveLights=v=>!!(v?.signals&driving)&&v.driver===me.id
function toggleTorch(){
  const v=vehicle()
  if(canDriveLights(v)){
    send('roadLights',{planet:frame.planet})
    sound.play('roadlight','interface',.68,(v.signals&roofFlood)?.94:1.08)
    return
  }
  if(!canIlluminate(vehicle()))return
  settings.torch=!settings.torch
  if(!vehicle())controls(true)
  $('torch').setAttribute('aria-pressed',String(settings.torch))
  sound.play('lampswitch','interface',.68,settings.torch?1.12:.85)
  notify((searchlights(vehicle())?'Searchlights ':'Torch ')+(settings.torch?'on':'off'))
}
$('torch').onclick=toggleTorch
$('field-switch').onclick=()=>send('shield')
function menu(){
  const v=vehicle(),rescue=choose('Return','home','Return to your beacon or the Home fortress.','rescue',{},'Y · Rescue')
  const plasma=choose('Plasma','plasma','Aim with the mouse. Left click to fire.','armPlasma',{},v?'Line of sight':'300 m range')
  const utilities=sub('Utilities','beacon','Inventory, lights and protection.',()=>[
    choose('Inventory','build','Check supplies, scan or craft.','fieldKit',{},'I · Field kit'),
    choose(searchlights(v)?'Searchlights':'Torch','beacon','Switch the forward beam '+(settings.torch?'off':'on')+'.',toggleTorch,{},'L · '+(settings.torch?'On':'Off')),
    ...(v?.kind==='Kestrel'?[choose('Shield','surface','Switch the parked Kestrel field '+(v.shield?'off':'on')+'.','shield',{},'Y · '+(v.shield?'On':'Off'))]:[])])
  const {valve,rescue:recovery,ship}=frame.oasis??{}
  if(!v)return [
    sub('Board','board','Choose a craft or join another pilot.',boardList),
    ...(recovery?[choose('Return to ship','home','Return to your loaded ship on '+worlds[recovery.planet]+'.','oasis',{action:'waterRescue',target:recovery.id})]:[]),
    ...(valve?[choose(valve.open?'Close outlet':'Open outlet','gate','Control irrigation from the parked tanker.','oasis',{action:'valve',target:valve.id,open:!valve.open})]:[]),
    choose('Recall','radio','Bring your empty Kestrel from any planet. Leave room for landing.','recall',{},'H · Hold C to choose'),
    sub('Ground fleet','Kudu','Call your trail 4×4, buggy or rover to clear ground.',groundFleet),
    plasma,
    choose(me.jet?'Pack off':'Jetpack','deploy','Space climbs, Q descends. Hold Shift to '+(settings.alwaysRun?'slow down.':'boost.'),'jet',{},'J · Toggle'),
    utilities,
    choose('Dig','dig','Excavate ahead or break through sea ice.','dig',{},'G · 9 m radius'),
    ...(me.planet===7?[]:[
      choose('Build','build','Spend 1 stone on a four-metre foundation six metres ahead.','build'),
      choose('Undo','undo','Remove your latest nearby foundation.','undo')]),
    choose('Journal','journal','Fish, planets and collected relics.',browse,{},'N · '+me.discoveries.length+' found'),
    sub('Navigation','nav','Set a beacon or save two local warp points.',()=>[
      choose('Beacon','beacon','Set a rescue beacon. Select again beside it to remove it.','beacon'),
      ...[0,1].map(slot=>choose('Portal '+('AB'[slot]),'mark','Place this end of the pair at your feet.','savePoint',{slot},'Place')),
      choose('Cross','warp','Use the linked portal beside you.','portal',{},'V · Cross'),rescue,
      ...(frame.shuttle?[sub('Hangar pod','nav','Choose a pickup point.',shuttle)]:!me.planet?[choose('Call train','radio','Meet the empty train at the nearest track.','trainCall')]:[]),
      ...(frame.ramp?[ramp]:[]),
      ...(frame.dam?[sub('Beacon Dam','gate','Operate nearby controls.',damActions)]:[]),
      choose('Habitat','build','Choose and rotate building parts.',toggleBuild,{},bar.key('build')+' · Editor')])]
  const exit=choose('Exit','exit','Step out here. The pack catches you in open air.','exit',{},frame.oasis?.hitch?.ready?'Leave seat':'E · Leave seat')
  if(v.driver!==me.id)return [...(!v.driver?[choose('Take helm','helm','Volunteer after the 15-second pilot hold.','take')]:[]),exit,rescue]
  const guns=arsenal(v)
  const list=guns?guns.map((name,tool)=>choose(name,['plasma','surface','depth'][tool],
    (guns===mechWeapons?['One pulse from each arm.','Punch a deep opening in rock.','Six bursts of flame at close range.']:
      ['Hold fire to build power.','A much wider blast. Keep your distance.','Fire both emitters at once.'])[tool],
    'tool',{tool},bar.key('gun'+tool)+' · '+((v.tool||0)===tool?'Equipped':'Select'))):[plasma]
  if(ship?.tanker)list.push(choose('Detach tanker','deploy','Park the tanker on clear ground or return it to the rack.','oasis',{action:'detach'}))
  if(canIlluminate(v))list.push(utilities)
  const shelf=shelfFor(v)
  if(v.kind==='Kestrel')list.push(
    choose('Surface','surface','Press R to drop. Explodes on first contact.','arm',{mode:'surface'},'Contact fuse · 70 m'),
    choose('Seabed','depth','Press R to drop. Breaks through ice and sinks to the bottom.','arm',{mode:'seabed'},'Depth fuse · 23 m/s'),
    landing(v)?choose('Cancel landing','land','Stop the approach and hover here.','cancel',{},'V · Cancel'):
      shelf?.rock?choose(v.air?'Land on asteroid':'On asteroid','land',v.air?'Fly around the rim and touch down on the shelf.':'Press Space to lift off.',v.air?'land':()=>notify('Space to lift off'),{asteroid:shelf.rock.id},v.air?'V · '+Math.round(shelf.distance)+' m':'Space · Lift off'):
      shelf?.reason?choose('Shelf unavailable','land',shelf.reason,()=>notify(shelf.reason)):
      choose('Land','land','Descend to a clear shelf, ground or water. Brake over the last 1,500 m.','land',{},'V · Land'),
    ...(v.miner?[]:[sub('Bays','bays','Deploy, enter or pick up a vehicle.',bays)]),...(v.lunar||me.planet===7?[]:[meridian()]))
  if(['Alpha','Bravo','Delta','Sol','Nova'].includes(v.kind)&&!canDriveLights(v))list.push(choose('Land','land','Descend to the surface.','land',{},canIlluminate(v)?'V · Land':'L · Land'))
  if(['Alpha','Bravo','Delta'].includes(v.kind))list.push(meridian())
  if(canRetrieve(v))list.push(choose('Retrieve','radio','Call your free ship and return with this vehicle.','retrieve',{},'C · Retrieve / X · Cancel'))
  if(['Alpha','Bravo','Delta'].includes(v.kind))list.push(ramp)
  if(v.kind==='Bubble')list.push(choose(v.lamps===false?'Lights on':'Lights off','beacon','Switch the two bow spotlights.','lights',{},'L · Toggle'),
    choose('Scan','radio','Aim at a fish to record it.',()=>view.scan(),{},'R · Scan'),
    choose('Journal','journal','Open your field notes.',browse))
  if(v.kind==='Rail')list.push(sub('Stations','nav','Choose a stop.',stations),choose('Brake','land','Stop here.','brake'))
  if(isRoad(v.kind))list.push(rescue)
  if(v.kind==='ATV')list.push(choose('Load ATV','load','Drive to the rear of your Kestrel.','rampLoad'))
  if(v.kind==='Meridian')list.push(sub('Fortresses','radio','Recall an empty fortress to orbit.',fortresses))
  list.push(exit)
  if(v.docked||['Kestrel','Meridian'].includes(v.kind))list.push(sub('Travel','planet','Jump with everyone on board above 1,500 m.',travel))
  if(frame.dam)list.push(sub('Beacon Dam','gate','Manage the reservoir and lock.',damActions))
  return list
}
function highlight(i){
  index=(i+actions.length)%actions.length
  for(const [n,b] of [...$('options').children].entries())b.classList.toggle('chosen',n===index)
  const a=actions[index]
  text('action',a.label);text('detail',a.desc);text('spec',a.spec||'Ready')
  drawSelection(a)
}
function openWheel(list=menu()){
  if(!list.length){closeWheel();notify('Nothing in range');return}
  if($('wheel').hidden)restoreMouse=locked()
  water.clear();modes.cancel()
  shooting=drillHeld=false;cancelCall();keys.clear();send('hold');actions=list;$('wheel').hidden=false
  releaseMouse()
  text('context',worlds[me.planet]+' / '+(vehicle()?.kind||'Explorer'))
  text('hub',vehicle()?.driver===me.id?'Stabilised':me.seat?'Passenger':'On foot')
  drawDial(list,highlight,selectAction)
  sound.play('click');highlight(0)
}
function closeWheel(restart=true){
  keys.clear();$('wheel').hidden=true
  if(restart){
    resume()
    if(restoreMouse)captureMouse()
  }else suspended=false
  restoreMouse=false
}
function selectAction(){
  const a=actions[index]
  sound.play('click')
  if(a.op==='submenu')return openWheel(a.data())
  if(a.op==='fieldKit'){
    const focus=restoreMouse
    closeWheel(false);kit?.open();kitFocus=focus
    return
  }
  if(a.op===browse)restoreMouse=false
  closeWheel()
  if(typeof a.op==='function')a.op()
  else if(a.op==='armPlasma')selectTool(0)
  else if(a.op==='tool')selectTool(a.data.tool)
  else send(a.op,a.data)
}
function roll(n){
  if($('wheel').hidden)openWheel()
  else{highlight(index+n);sound.play('click','interface',.32)}
}
addEventListener('wheel',e=>{if(frame&&!logbook.open&&!kit?.isOpen){e.preventDefault()
    if(!$('wheel').hidden)return roll(Math.sign(e.deltaY))
    if(!e.deltaY||modes.visible||view.editor.enabled||view.hail.active())return
    selectSlot(cycleSlot(bar.read().slots,equipped(),e.deltaY,id=>id!=='build'&&
      (id!=='helios'||frame.industry?.stock?.helios)&&(!isRoot(id)||frame.oasis?.roots?.[id.slice(5)])))}},{passive:false})
addEventListener('keydown',e=>{
  if(entry.active)return
  if(modes.visible){e.preventDefault();if(!e.repeat)modes.key(e.code);return}
  if(callTimer&&e.timeStamp-callStart>=450)chooseShip()
  if(view?.hail.active()){
    e.preventDefault()
    if(!e.repeat)view.hail.key(e.code)
    return
  }
  if(frame&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&(e.code==='Backquote'||e.key==='~'||e.key==='`')){
    e.preventDefault()
    if(e.repeat)return
    if(logbook.open){if(!sky.hidden)logbook.close();return}
    if(!$('wheel').hidden)closeWheel(false)
    return panel(false,true)
  }
  if(!frame||logbook.open||e.ctrlKey||e.altKey||e.metaKey)return
  if(e.code==='Tab'||e.code==='Space')e.preventDefault()
  if(e.repeat)return
  if(e.code==='KeyI'){if(!$('wheel').hidden)closeWheel(false);kit?.open();return}
  if(e.code==='Escape'&&view.editor.dragging){view.editor.cancel();return}
  if(e.code==='Tab'){roll(e.shiftKey?-1:1);return}
  if(!$('wheel').hidden){
    e.preventDefault()
    if(actions[0]?.op==='warp'){
      if(e.code==='KeyT')return closeWheel()
      if(/^Digit[1-7]$/.test(e.code)){
        const i=actions.findIndex(a=>a.data.planet===Number(e.code.slice(-1))-1)
        if(i<0)return closeWheel()
        highlight(i);return selectAction()
      }
    }
    if(e.key==='Escape')closeWheel()
    if(e.key==='Enter')selectAction()
    if(e.key.startsWith('Arrow'))roll(['ArrowUp','ArrowLeft'].includes(e.key)?-1:1)
    return
  }
  if(e.code==='Escape'){releaseMouse();return}
  if(suspended)resume()
  keys.add(e.code)
  if(movement.test(e.code))controls(true)
  const v=vehicle()
  if(e.code==='Comma')return panel()
  if(e.code==='KeyN')return browse()
  if(e.code==='KeyU'&&me.planet!==7&&!v?.lunar&&(v?.kind==='Kestrel'||me.y>=22000))return view.scanFields()
  if(me.transit)return
  if((canIlluminate(v)||canDriveLights(v))&&e.code==='KeyL')return toggleTorch()
  if(/^Digit[1-7]$/.test(e.code)){
    if(v&&v.driver!==me.id||view.editor.dragging)return
    const id=bar.read().slots[Number(e.code.slice(-1))-1]
    if(id==='excavator'){
      if(view.editor.enabled)view.editor.key('Digit5')
      return modes.press(e.code,!v||v.kind==='Kestrel'?{ship:!!v}:false,waterMode,()=>selectSlot(id))
    }
    return selectSlot(id)
  }
  if(!v&&view.editor.key(e.code)){shooting=false;controls(true);return}
  if(!v&&view.editor.enabled&&['KeyX','KeyZ'].includes(e.code))return send(e.code==='KeyZ'?'undoModule':'removeModule',view.editor.target)
  if(!v&&e.code==='KeyT'&&!frame.shuttle)send('trainCall')
  if(!v&&e.code==='KeyB')send('useModule')
  if(e.code==='KeyE'){
    const use=currentUse()
    if(!v&&frame.oasis?.refill)return water.downE(use)
    if(use)use.act()
    else notify('Move closer to a usable object')
    return
  }
  if(!v&&e.code==='KeyG'){
    const ark=frame.fleet.find(o=>o.kind==='Meridian')
    send(ark&&me.y>ark.y&&Math.hypot(me.x-ark.x-116,me.z-ark.z-233)<12?'lift':'dig')
  }
  if(frame.dam&&['KeyU','Backslash','KeyO'].includes(e.code))send(({KeyU:'gate',Backslash:'breach',KeyO:'pump'})[e.code])
  if(e.code==='KeyK')changeView()
  if(!v){
    if(e.code==='KeyC'&&!callTimer){
      callStart=e.timeStamp
      callTimer=setTimeout(chooseShip,450)
    }
    if(e.code==='KeyH'){cancelCall();send('recall')}
    if(e.code==='Space'){
      if(performance.now()-lastJump<330&&!me.jet&&!me.swim)send('jet')
      lastJump=performance.now()
    }
    if(e.code==='KeyJ')send('jet')
    if(e.code==='KeyV')send('portal')
    if(e.code==='KeyX')send(frame.garage?.some(o=>o.status==='Arriving')?'groundCancel':'removePoint')
  }
  if(!v&&e.code==='KeyY')send('rescue')
  if(e.code==='KeyP'&&settings.drag&&(digging||root))return primary('KeyP')
  if(!v&&e.code==='KeyP')frame.shuttle?openWheel(shuttle()):shoot()
  if(v?.driver===me.id){
    if(e.code==='KeyF')v.kind==='Kestrel'?send('flight',{planet:frame.planet,yaw,pitch}):shoot()
    if(e.code==='KeyT'&&me.planet!==7&&!v.lunar&&(v.docked||['Kestrel','Meridian'].includes(v.kind)))openWheel(travel())
    if(e.code==='KeyC'&&canRetrieve(v))send('retrieve')
    if(e.code==='KeyX'&&v.lock)send('cancel')
    if(e.code==='KeyM'&&['Alpha','Bravo','Delta'].includes(v.kind))send(meridian().op)
    if(v.kind==='Kestrel'&&e.code==='KeyY')send('shield')
    if(!isRoad(v.kind)&&v.kind!=='Rail'&&e.code===(canIlluminate(v)?'KeyV':'KeyL')){
      if(landing(v))return send('cancel')
      const shelf=shelfFor(v)
      if(shelf?.reason)return notify(shelf.reason)
      if(shelf?.rock)return v.air?send('land',{asteroid:shelf.rock.id}):notify('Space to lift off')
      const ark=frame.fleet.find(o=>o.kind==='Meridian')
      send(v.kind==='Bubble'?'lights':v.docked?'dock':ark&&['Alpha','Bravo','Delta','Kestrel'].includes(v.kind)&&padded(v,ark)?'berth':'land')
    }
    if(e.code==='KeyG'&&(!isRoad(v.kind)||v.kind==='ATV'))send(frame.dam?.lock?'lockPass':v.kind==='ATV'?'rampLoad':'ramp')
    if(e.code==='KeyH'&&v.kind==='Rail')send('horn')
    if(e.code==='KeyR'&&v.kind==='Meridian')openWheel(fortresses())
    if(e.code==='KeyR'&&v.kind==='Bubble')view.scan()
    if(e.code==='KeyT'&&v.kind==='Rail')openWheel(stations())
    if(v.kind==='Kestrel'){
      if(e.code==='KeyH')v.miner?kit?.open('build'):openWheel(bays())
      if(e.code==='KeyX'&&!v.miner)v.task?.cargo?send('cancel'):frame.pickups.length?send('load',{target:frame.pickups[0]}):openWheel(bays())
      if(e.code==='KeyB')send('arm',{mode:v.mode==='surface'?'seabed':'surface'})
      if(e.code==='KeyZ'||e.code==='KeyC')send('roll',{direction:e.code==='KeyZ'?1:-1})
      if(e.code==='KeyP')shoot()
    }
    if(e.code==='KeyR'&&v.kind==='Kestrel')send('drop')
  }
})
addEventListener('keyup',e=>{
  if(e.code==='KeyE')water.upE()
  modes.up(e.code)
  if(e.code==='KeyP'&&settings.drag){
    water.end('KeyP')
    if(digging){shooting=drillHeld=false;controls(true)}
  }
  if(e.code==='KeyC'&&keys.has('KeyC')&&!vehicle()&&callTimer){
    clearTimeout(callTimer);callTimer=null
    if(e.timeStamp-callStart>=450)chooseShip()
    else changeView()
  }
  if(keys.delete(e.code)&&movement.test(e.code))controls(true)
})
addEventListener('blur',()=>{if(frame){suspend();releaseMouse()}})
addEventListener('focus',()=>{if(frame&&!logbook.open&&!kit?.isOpen&&$('wheel').hidden)resume()})
