import {sound} from './audio'
import {worlds} from './orbital'
import {drawDial,drawSelection} from './crew-dial'

const $=id=>document.getElementById(id)
const text=(id,value)=>{$(id).textContent=value}
const motion=stop=>{
  document.body.classList.toggle('still',stop)
  text('motion',stop?'Play motion':'Pause motion')
}
motion(matchMedia('(prefers-reduced-motion: reduce)').matches)
$('motion').onclick=()=>motion(!document.body.classList.contains('still'))
async function api(path,data={}){
  const res=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  const body=await res.json()
  if(!res.ok)throw Error(body.error)
  return body
}
const version=document.querySelector('meta[name="cloudbreak-build"]')?.content||'local'
let selected,admin,me,ws,view,frame,seq=0,leaving=false,noticeAt=0
function showError(err){text('status',err.message)}
function portrait(p){
  const w=p.suit?26:32
  return `<svg viewBox="0 0 100 100" aria-hidden="true" fill="${p.color}">
    <path d="M7 94L${50-w} 71 36 62H64L${50+w} 71 93 94Z"/>
    <path d="M26 72L48 96H52L74 72 62 64H38" fill="#172536"/>
    <path d="M17 45Q18 7 50 7T83 45L74 66 59 75H41L26 66Z" stroke="#dbeef0" stroke-width="2"/>
    <rect x="22" y="28" width="56" height="31" rx="14" fill="#0a1d2b"/>
    <path d="M27 45Q32 31 69 34L47 42Z" fill="#bafaff"/><path d="M36 64H64" stroke="#20354a" stroke-width="4"/>
    <text x="50" y="90" text-anchor="middle" font-size="12" fill="white">${p.mark}</text></svg>`
}
async function refresh(){
  const {approved,pilots,maintenance}=await api('status')
  text('connection',maintenance?'Updating world':'●  Server online')
  selected=null
  $('roster').replaceChildren()
  $('join').disabled=true
  $('code').hidden=$('join').hidden=!pilots.length
  if(!pilots.length)text('roster',approved?'Create the first pilot in family settings.':'Have a parent approve this device in family settings.')
  for(const p of pilots){
    const b=document.createElement('button')
    b.type='button';b.innerHTML=portrait(p);b.append(p.name)
    b.onclick=()=>{
      selected=p
      for(const el of $('roster').children)el.classList.toggle('chosen',el===b)
      $('join').disabled=maintenance
      $('pin').value='';$('pin').focus()
    }
    $('roster').append(b)
  }
}
function fields(){
  const op=$('command').value
  $('callsign').hidden=!['approve','create'].includes(op)
  $('callsign').placeholder=op==='create'?'Pilot name':'Device name'
  $('suit').hidden=op!=='create'
  $('newpin').hidden=!['create','reset'].includes(op)
  $('target').hidden=!['revoke','reset','recover'].includes(op)
  const list=op==='revoke'?admin?.devices:op==='recover'?admin?.recoverable.map(id=>({id,name:id})):admin?.pilots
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
      pin:$('newpin').value,suit:+$('cut').value,color:$('paint').value,id:$('target').value})
    $('newpin').value='';$('callsign').value=''
    fields()
    text('records','Pilots · '+admin.pilots.map(p=>p.name).join(', ')+'   /   Devices · '+admin.devices.map(p=>p.name).join(', '))
    text('status','Ready')
  }catch(err){showError(err)}
}
refresh().catch(()=>text('connection','Server unavailable'))
$('entry').onsubmit=async e=>{
  e.preventDefault()
  if(!selected)return
  $('join').disabled=true;sound.soundStart()
  try{
    const login=await api('login',{version,id:selected.id,pin:$('pin').value})
    $('pin').value='';text('status','Approaching Home…')
    if(!view){
      view=await (await import('./crew-view.js')).createView()
      bindMouse(view.canvas)
    }
    connect(login.id)
  }catch(err){showError(err);$('join').disabled=false}
}
let retry=0,yaw=0,pitch=-.24,callTimer
let firstPerson=true,cabin=false,lastJump=-1000,shooting=false,nextShot=0
function camera(){
  view.camera(yaw,pitch,vehicle()?cabin:firstPerson)
}
function changeView(){
  if(vehicle())cabin=!cabin
  else firstPerson=!firstPerson
  camera();sound.play('click')
}
function connect(id){
  const socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/play?v='+version)
  ws=socket;seq=0;frame=null
  socket.onmessage=e=>{
    if(ws!==socket)return
    const f=JSON.parse(e.data)
    if(f.error)return notify(f.error)
    const p=f.pilots.find(q=>q.id===id),old=vehicle()
    const first=!frame,change=first||frame.planet!==f.planet||me.seat!==p.seat||old?.epoch!==f.fleet.find(v=>v.id===p.seat)?.epoch
    const personal=f.fleet.find(q=>q.owner===id&&q.kind==='Kestrel')
    const previousShip=frame?.fleet.find(q=>q.id===personal?.id)
    if(!first&&p.stun>f.tick&&p.stun!==me.stun)notify('Guard strike · Use plasma or return to the ship shield')
    else if(personal?.task&&personal.task.start!==previousShip?.task?.start)notify(personal.task.kind==='recall'?'Kestrel inbound':personal.task.kind==='dock'?'Approaching Meridian':'Kestrel · '+personal.task.kind)
    else if(!first&&p.discoveries.length>me.discoveries.length){
      notify('Relic collected · Kestrel cargo '+personal.items.length+'/3')
      sound.play('reward','interface',.65)
    }else if(!first&&personal?.recalled&&personal.recalled!==previousShip?.recalled&&frame.planet===f.planet){
      notify('Kestrel ready · '+Math.round(Math.hypot(p.x-personal.x,p.z-personal.z))+' m')
      sound.play('scan','interface',.48)
    }else if(!first&&personal&&previousShip?.items.length>personal.items.length){
      notify('Relics delivered · Gallery '+f.gallery.length)
      sound.play('reward','interface',.65)
    }else if(f.pickup&&f.pickup!==frame?.pickup)notify(f.pickup)
    frame=f;me=p;retry=0
    if(change){
      $('port').hidden=true;$('hud').hidden=false
      shooting=false;closeWheel(false);keys.clear();clearTimeout(callTimer);yaw=p.yaw;pitch=vehicle()?.kind==='Kestrel'?0:-.24
      camera()
      send('resume');text('notice','')
    }
    view.accept(f,p)
    const v=vehicle()
    text('location',worlds[p.planet]+'  /  '+Math.round(p.y)+' m')
    text('seat',v?v.kind+' · '+(v.driver===p.id?'Pilot':v.driver?'Passenger':v.claimAt>f.tick?'Held '+Math.ceil((v.claimAt-f.tick)/20)+' s':'Take controls')+(v.kind==='Kestrel'?' · '+(v.cruise?'Cruise':'Hover')+' · '+v.mode+' · '+v.items.length+'/3 relics':''):p.name+(p.jet?' · Jetpack':p.swim?' · Swimming':' · On foot'))
    text('crew',f.pilots.map(q=>q.name).join('  •  ')+(f.queued?'   /   Update queued':''))
    const target=boarding()[0]
    const hint=!v?(p.swim?'Q Dive · Space Surface':p.jet?'Space/Q Fly · Shift Boost':'Space Jump · J Jetpack')+' · C View / hold to call · G Dig · E '+(target?'Board '+named(target):'Find craft'):
      v.driver!==id?'Passenger · E Exit':v.kind==='Kestrel'?
      'F '+(v.cruise?'Hover · W/S Speed · A/D Turn':'Cruise · WASD Hover')+' · Space/Q Lift · Shift Boost · Z/C Roll · Left Fire · Right Drop · B Mode · L Land · E Exit':
      'WASD Move · Space/Q Lift · Left or F Fire · E Exit'
    const ark=f.fleet.find(o=>o.kind==='Meridian')
    const atLift=ark&&!v&&Math.hypot(p.x-ark.x-116,p.z-ark.z-233)<12&&p.y>ark.y&&p.y<ark.y+150
    const job=v?.task||frame.fleet.find(o=>o.id===v?.lock)?.task, cargo=f.pickups.map(id=>f.fleet.find(o=>o.id===id)?.kind)
    const atPortal=p.points?.some(q=>q&&q.planet===p.planet&&dist(q)<4&&Math.abs(p.y-q.y)<4)
    const status=atLift?'G Meridian lift':job?job.kind.toUpperCase()+' · '+Math.max(0,(job.duration+job.start-f.tick)/20).toFixed(1)+' s':
      v?.docked?'M Launch · T Jump with Meridian · E Hangar':
      ['Kestrel','Alpha','Bravo','Rail'].includes(v?.kind)&&p.y>=1500?(ark?'M Dock with Meridian · '+Math.round(dist(ark))+' m':'M Summon Meridian from '+worlds[f.meridian]):
      cargo.length?'X Pick up '+cargo[0]:!v&&atPortal?'V Use linked portal':
      !v&&personal?.task?.kind==='recall'?'Approaching · '+Math.round(dist(personal))+' m':
      v&&['Sol','Nova'].includes(v.kind)?'1 Pulse · 2 Cannon · 3 Flame · L Land':
      !v&&p.stun>f.tick?'Guard strike':v?.afloat?'Floats deployed':v?.kind==='Kestrel'?'H Bays · X Tractor':v?.kind==='Meridian'?'T Travel · E Hangar':''
    text('contextHint',status)
    text('checkpoint',!f.saved?'Saving…':f.tick-f.saved>250?'Save delayed':'Saved · '+Math.floor((f.tick-f.saved)/20)+'s ago')
    text('help',hint+(['Sol','Nova','ATV','Bubble','Anchor'].includes(v?.kind)?' · C Recover':'')+(v?' · K Cabin':'')+' · Tab/Scroll Actions · Esc Cursor')
    if(performance.now()>noticeAt)text('notice','')
  }
  socket.onclose=()=>{
    if(ws!==socket||leaving)return
    keys.clear();releaseMouse();closeWheel(false);notify('Reconnecting…')
    if(++retry<=4)setTimeout(()=>{if(ws===socket&&!leaving)connect(id)},1200*retry)
    else location.reload()
  }
}
const keys=new Set()
const vehicle=()=>me?.seat?frame?.fleet.find(x=>x.id===me.seat):null
function send(op,data={}){
  if(!frame||ws?.readyState!==1)return
  ws.send(JSON.stringify({seq:++seq,op,seat:me.seat,epoch:vehicle()?.epoch,...data}))
}
function notify(str){text('notice',str);noticeAt=performance.now()+3600}
function shoot(){
  send('fire',{yaw,pitch})
  const v=vehicle()
  nextShot=performance.now()+(v?.tool===2?185:v?635:385)
}
addEventListener('mouseup',e=>{if(e.button===0)shooting=false})
$('leave').onclick=async()=>{leaving=true;releaseMouse();ws?.close();try{await api('logout')}finally{location.reload()}}
const clampPitch=p=>Math.max(-1.5,Math.min(1.5,p))
let suspended=false,restoreMouse=false
const locked=()=>view&&document.pointerLockElement===view.canvas
function releaseMouse(){if(locked())document.exitPointerLock()}
function suspend(){shooting=false;clearTimeout(callTimer);suspended=true;keys.clear();send('hold')}
function resume(){suspended=false;send('resume')}
function captureMouse(){
  const fallback=()=>{text('capture','Mouse capture unavailable · Drag to look or use arrows');resume()}
  if(!view.canvas.requestPointerLock)return fallback()
  view.canvas.focus({preventScroll:true})
  try{view.canvas.requestPointerLock()?.catch(fallback)}catch{fallback()}
}
function bindMouse(canvas){
  canvas.tabIndex=-1
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  canvas.addEventListener('mousedown',e=>{
    if(!frame||!$('wheel').hidden)return
    if(!locked()){
      if(e.button===0)captureMouse()
      return // the click to capture must never fire a weapon
    }
    const v=vehicle()
    if(v&&v.driver!==me.id)return
    if(e.button===0){shooting=true;shoot()}
    if(e.button===2&&v?.kind==='Kestrel')send('drop')
  })
  document.addEventListener('pointerlockchange',()=>{
    $('capture').hidden=locked()
    if(!frame||!$('wheel').hidden||leaving){releaseMouse();return}
    if(locked())resume()
    else{ suspend();text('capture','Click to resume mouse control') }
  })
  document.addEventListener('pointerlockerror',()=>{
    if(frame&&$('wheel').hidden&&!locked()){resume();text('capture','Drag to look or use arrows · Click to retry')}
  })
  document.addEventListener('mousemove',e=>{
    if(!frame||!$('wheel').hidden||(!locked()&&(!(e.buttons&1)||e.target!==canvas)))return
    yaw-=e.movementX*.0025;pitch=clampPitch(pitch-e.movementY*.0025)
    camera()
  })
}
function controls(){
  const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b))
  if(!frame||!$('wheel').hidden||document.hidden||suspended)return
  if(shooting&&locked()&&performance.now()>=nextShot)shoot()
  if(keys.has('ArrowLeft'))yaw+=.095
  if(keys.has('ArrowRight'))yaw-=.095
  const v=vehicle()
  pitch=clampPitch(pitch+.07*axis('ArrowUp','ArrowDown'))
  const strafe=axis('KeyD','KeyA')
  if(v?.cruise&&v.driver===me.id)yaw-=strafe*.05*1.22
  if(!v||v.driver===me.id)send('input',{move:axis('KeyW','KeyS'),strafe,lift:axis('Space','KeyQ'),yaw,pitch,boost:keys.has('ShiftLeft')||keys.has('ShiftRight')})
  camera()
}
setInterval(controls,50)
const dist=q=>Math.hypot(q.x-me.x,q.z-me.z)
const nearby=()=>frame.fleet.filter(v=>!v.carrier&&v.id!==me.seat).sort((a,b)=>dist(a)-dist(b))
const named=v=>(v.owner===me.id?'My ':v.owner?(frame.pilots.find(p=>p.id===v.owner)?.name||'Crew')+' · ':'')+v.kind
const boarding=()=>frame.boardable.map(id=>frame.fleet.find(v=>v.id===id)).filter(Boolean)
const boardList=()=>boarding().slice(0,9).map(v=>target(v,'board'))
let actions=[],index=0
const choose=(label,icon,desc,op,data={},spec='')=>({label,icon,desc,op,data,spec})
const sub=(label,icon,desc,list)=>choose(label,icon,desc,'submenu',list,'Open options')
const target=(v,op)=>choose(named(v),op,op==='board'?'Join as pilot or passenger.':op==='load'?'Bring this vehicle aboard.':'Release into clear space ahead.',op,{target:v.id},Math.round(dist(v))+' m')
const travel=()=>worlds.flatMap((name,i)=>i===me.planet?[]:[choose(name,'planet','Move the crew and cargo together.','warp',{planet:i})])
function bays(){
  const v=vehicle()
  return [
    ...frame.fleet.filter(o=>o.carrier===v.id).map(o=>sub(o.kind,'bays',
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
function menu(){
  const v=vehicle(),rescue=choose('Return','home','Return to your beacon or the Home fortress.','rescue',{},'Y · Rescue')
  const plasma=choose('Plasma','plasma','Aim with the mouse. Left click to fire.','armPlasma',{},v?'1,500 m range':'300 m range')
  if(!v)return [
    sub('Board','board','Choose a craft or join another pilot.',boardList),
    choose('Recall','radio','Call your empty Kestrel to the deck or nearby ground.','recall',{},'Hold C or press H'),
    plasma,
    choose(me.jet?'Pack off':'Jetpack','deploy','Space climbs, Q descends and Shift boosts.','jet',{},'J · Toggle'),
    choose('Dig','dig','Excavate ahead or break through sea ice.','dig',{},'G · 9 m radius'),
    choose('Build','build','Lay a four-metre foundation six metres ahead.','build'),
    choose('Undo','undo','Remove your latest nearby foundation.','undo'),
    choose('Journal','journal','Relics are collected on foot within 5 m. Land near Home to unload.',()=>notify('Nearest relic · '+(frame.items.length?Math.round(Math.min(...frame.items.map(dist)))+' m':'all found')),{},me.discoveries.length+' found · '+frame.gallery.length+' on display'),
    sub('Navigation','nav','Set a beacon or save two local warp points.',()=>[
      choose('Beacon','beacon','Set a rescue beacon. Select again beside it to remove it.','beacon'),
      ...[0,1].map(slot=>choose('Portal '+('AB'[slot]),'mark','Place this end of the pair at your feet.','savePoint',{slot},(slot?'2':'1')+' · Place')),
      choose('Cross','warp','Use the linked portal beside you.','portal',{},'V · Cross'),rescue])]
  const exit=choose('Exit','exit','Step out here. The pack catches you in open air.','exit',{},'E · Leave seat')
  if(v.driver!==me.id)return [...(!v.driver?[choose('Take helm','helm','Volunteer after the 15-second pilot hold.','take')]:[]),exit,rescue]
  const list=[plasma]
  if(v.kind==='Kestrel')list.push(
    choose('Surface','surface','Right click to drop. Explodes on first contact.','arm',{mode:'surface'},'Contact fuse · 70 m'),
    choose('Seabed','depth','Right click to drop. Breaks through ice and sinks to the bottom.','arm',{mode:'seabed'},'Depth fuse · 23 m/s'),
    choose('Land','land','Touch down on clear ground or water below.','land',{},'L · Land'),
    sub('Bays','bays','Deploy, enter or pick up a vehicle.',bays),meridian())
  if(['Alpha','Bravo','Rail','Sol','Nova'].includes(v.kind))list.push(choose('Land','land','Descend to the surface.','land',{},'L · Land'))
  if(['Alpha','Bravo','Rail'].includes(v.kind))list.push(meridian())
  if(['Sol','Nova','ATV','Bubble','Anchor'].includes(v.kind))list.push(choose('Retrieve','radio','Call your free ship and return with this vehicle.','retrieve',{},'C · Retrieve / X · Cancel'))
  list.push(exit)
  if(v.docked||['Kestrel','Meridian'].includes(v.kind))list.push(sub('Travel','planet','Jump with everyone on board above 1,500 m.',travel))
  if(!me.planet&&list.length<9)list.push(choose('Dam gate','gate','Release water at the Home dam.','gate',{},'Within 350 m'))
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
  shooting=false;clearTimeout(callTimer);keys.clear();send('hold');actions=list;$('wheel').hidden=false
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
  closeWheel()
  if(typeof a.op==='function')a.op()
  else if(a.op==='armPlasma')notify('Plasma ready · Left click to fire')
  else send(a.op,a.data)
}
function roll(n){
  if($('wheel').hidden)openWheel()
  else{highlight(index+n);sound.play('click','interface',.32)}
}
addEventListener('wheel',e=>{if(frame){e.preventDefault();roll(Math.sign(e.deltaY))}},{passive:false})
addEventListener('keydown',e=>{
  if(!frame||e.ctrlKey||e.altKey||e.metaKey)return
  if(e.code==='Tab'||e.code==='Space')e.preventDefault()
  if(e.repeat)return
  if(e.code==='Tab'){roll(e.shiftKey?-1:1);return}
  if(!$('wheel').hidden){
    e.preventDefault()
    if(e.key==='Escape')closeWheel()
    if(e.key==='Enter')selectAction()
    if(e.key.startsWith('Arrow'))roll(['ArrowUp','ArrowLeft'].includes(e.key)?-1:1)
    return
  }
  if(e.code==='Escape'){releaseMouse();return}
  if(suspended)resume()
  keys.add(e.code)
  const v=vehicle()
  if(e.code==='KeyE'){
    const target=boarding()[0]
    if(v)send('exit')
    else if(target)send('board',{target:target.id})
    else notify('Move closer to board or use Recall on the wheel')
  }
  if(!v&&e.code==='KeyG'){
    const ark=frame.fleet.find(o=>o.kind==='Meridian')
    send(ark&&me.y>ark.y&&Math.hypot(me.x-ark.x-116,me.z-ark.z-233)<12?'lift':'dig')
  }
  if(e.code==='KeyK')changeView()
  if(!v){
    if(e.code==='KeyC')callTimer=setTimeout(()=>{callTimer=null;send('recall')},450)
    if(e.code==='KeyH')send('recall')
    if(e.code==='Space'){
      if(performance.now()-lastJump<330&&!me.jet&&!me.swim)send('jet')
      lastJump=performance.now()
    }
    if(e.code==='KeyJ')send('jet')
    if(e.code==='Digit1'||e.code==='Digit2')send('savePoint',{slot:e.code==='Digit1'?0:1})
    if(e.code==='KeyV')send('portal')
    if(e.code==='KeyX')send('removePoint')
  }
  if(!v&&e.code==='KeyY')send('rescue')
  if(!v&&e.code==='KeyP')shoot()
  if(v?.driver===me.id){
    if(['Sol','Nova'].includes(v.kind)&&/^Digit[123]$/.test(e.code))send('tool',{tool:Number(e.code.slice(-1))-1})
    if(e.code==='KeyF')v.kind==='Kestrel'?send('flight'):shoot()
    if(e.code==='KeyT'&&(v.docked||['Kestrel','Meridian'].includes(v.kind)))openWheel(travel())
    if(e.code==='KeyC'&&['Anchor','Bubble','Sol','Nova','ATV'].includes(v.kind))send('retrieve')
    if(e.code==='KeyX'&&v.lock)send('cancel')
    if(e.code==='KeyM'&&['Alpha','Bravo','Rail'].includes(v.kind))send(meridian().op)
    if(e.code==='KeyL')send('land')
    if(v.kind==='Kestrel'){
      if(e.code==='KeyM')send(meridian().op)
      if(e.code==='KeyH')openWheel(bays())
      if(e.code==='KeyX')v.task?.cargo?send('cancel'):frame.pickups.length?send('load',{target:frame.pickups[0]}):openWheel(bays())
      if(e.code==='KeyB')send('arm',{mode:v.mode==='surface'?'seabed':'surface'})
      if(e.code==='KeyZ'||e.code==='KeyC')send('roll',{direction:e.code==='KeyZ'?1:-1})
      if(e.code==='KeyP')shoot()
    }
    if(e.code==='KeyR'&&v.kind==='Kestrel')send('drop')
  }
})
addEventListener('keyup',e=>{
  if(e.code==='KeyC'&&keys.has('KeyC')&&!vehicle()&&callTimer){
    clearTimeout(callTimer);callTimer=null;changeView()
  }
  keys.delete(e.code)
})
addEventListener('blur',()=>{if(frame){suspend();releaseMouse()}})
addEventListener('focus',()=>{if(frame&&$('wheel').hidden)resume()})
