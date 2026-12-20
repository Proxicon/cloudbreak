import {sound} from './audio'
import {worlds} from './orbital'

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
    view??=await (await import('./crew-view.js')).createView()
    connect(login.id)
  }catch(err){showError(err);$('join').disabled=false}
}
let retry=0,yaw=0,pitch=.24
function connect(id){
  const socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/play?v='+version)
  ws=socket;seq=0;frame=null
  socket.onmessage=e=>{
    if(ws!==socket)return
    const f=JSON.parse(e.data)
    if(f.error)return notify(f.error)
    const p=f.pilots.find(q=>q.id===id),old=vehicle()
    const first=!frame,change=first||frame.planet!==f.planet||me.seat!==p.seat||old?.epoch!==f.fleet.find(v=>v.id===p.seat)?.epoch
    frame=f;me=p;retry=0
    if(change){
      $('port').hidden=true;$('hud').hidden=false
      closeWheel(false);keys.clear();pending=null;yaw=p.yaw
      send('resume');text('notice','')
    }
    view.accept(f,p)
    const v=vehicle()
    text('location',worlds[p.planet]+'  /  '+Math.round(p.y)+' m')
    text('seat',v?v.kind+' · '+(v.driver===p.id?'Pilot':v.driver?'Passenger':v.claimAt>f.tick?'Held '+Math.ceil((v.claimAt-f.tick)/20)+' s':'Take controls')+(v.kind==='Kestrel'?' · '+v.mode+' · '+v.items.length+'/3 relics':''):p.name+' · On foot')
    text('crew',f.pilots.map(q=>q.name).join('  •  ')+(f.queued?'   /   Update queued':''))
    text('help','Scroll / Tab   Actions     ·     WASD   Move     ·     Drag   Look     ·     '+(v?(v.driver===id?'Space / Q   Lift     F   Fire     R   Drop':'E   Exit'):'E   Board     Space   Jump     G   Dig'))
    if(performance.now()>noticeAt)text('notice','')
  }
  socket.onclose=()=>{
    if(ws!==socket||leaving)return
    keys.clear();closeWheel(false);notify('Reconnecting…')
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
$('leave').onclick=async()=>{leaving=true;ws?.close();try{await api('logout')}finally{location.reload()}}
function controls(){
  const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b))
  if(!frame||!$('wheel').hidden||document.hidden)return
  if(keys.has('ArrowLeft'))yaw+=.095
  if(keys.has('ArrowRight'))yaw-=.095
  const v=vehicle()
  if(!v||v.driver===me.id)send('input',{move:axis('KeyW','KeyS'),strafe:axis('KeyD','KeyA'),lift:axis('Space','KeyQ'),yaw,boost:keys.has('ShiftLeft')})
  view.camera(yaw,pitch)
}
setInterval(controls,50)
addEventListener('pointermove',e=>{
  if(!frame||!$('wheel').hidden||!(e.buttons&1))return
  yaw-=e.movementX*.005;pitch=Math.max(-.28,Math.min(1.12,pitch+e.movementY*.004))
})
const dist=q=>Math.hypot(q.x-me.x,q.z-me.z)
const nearby=()=>frame.fleet.filter(v=>!v.carrier&&v.id!==me.seat).sort((a,b)=>dist(a)-dist(b))
const named=v=>(v.owner===me.id?'My ':v.owner?(frame.pilots.find(p=>p.id===v.owner)?.name||'Crew')+' · ':'')+v.kind
const boardList=()=>nearby().filter(v=>dist(v)<90||v.kind==='Kestrel'&&dist(v)<250||
  v.kind==='Meridian'&&!me.planet&&Math.hypot(v.x-42,v.z+1780)<100).sort((a,b)=>Number(b.owner===me.id)-Number(a.owner===me.id)).slice(0,9).map(v=>target(v,'board'))
let actions=[],index=0
const choose=(label,icon,desc,op,data={},spec='')=>({label,icon,desc,op,data,spec})
const sub=(label,icon,desc,list)=>choose(label,icon,desc,()=>openWheel(list()))
const target=(v,op)=>choose(named(v),op==='board'?'↗':'◇',op==='board'?'Join as pilot or passenger.':op==='load'?'Bring this vehicle aboard.':'Release into clear space ahead.',op,{target:v.id},Math.round(dist(v))+' m')
function menu(){
  const v=vehicle(),rescue=choose('Return','⌂','Return to your beacon or the Home fortress.','rescue')
  if(!v)return [
    sub('Board','↗','Take a seat. Shuttles link Home to Kestrels and Meridian.',boardList),
    choose('Recall','⌁','Bring your empty Kestrel to clear ground ahead. Cargo stays aboard.','recall'),
    choose('Dig','⌄','Excavate ahead or break through sea ice.','dig',{},'9 m radius'),
    choose('Build','▱','Lay a four-metre foundation six metres ahead.','build'),
    choose('Undo','↶','Remove your latest nearby foundation.','undo'),
    choose('Collect','✧','Stow a nearby relic in your ship. Land near Home to display it.','collect',{},'Within 5 m'),
    sub('Navigation','⌖','Set a beacon or save two local warp points.',()=>[
      choose('Beacon','⌖','Set a rescue beacon. Select again beside it to remove it.','beacon'),
      ...[0,1].flatMap(slot=>[choose('Mark '+(slot+1),'＋','Save this safe position.','savePoint',{slot}),choose('Warp '+(slot+1),'⇄','Return to this local position.','returnPoint',{slot})]),rescue]),
    choose('Journal','≡','Visited '+me.visits.map(i=>worlds[i]).join(', ')+'. Gallery holds '+frame.gallery.length+' relics.',()=>notify('Nearest relic · '+(frame.items.length?Math.round(Math.min(...frame.items.map(dist)))+' m':'all found')))]
  const exit=choose('Exit','↙','Step off at a safe point. If landing is unsafe, return to base.','exit')
  if(v.driver!==me.id)return [...(!v.driver?[choose('Take helm','✦','Volunteer after the 15-second pilot hold.','take')]:[]),exit,rescue]
  const list=[choose('Plasma','✧','Press F to strike ahead. Water turns to steam.','armPlasma',{},'48 m ahead')]
  if(v.kind==='Kestrel')list.push(
    choose('Surface','◉','Press R to drop. Explodes at the first surface it touches.','arm',{mode:'surface'},'Contact fuse · 70 m'),
    choose('Seabed','⇣','Press R to drop. Punches through ice and sinks to the bottom.','arm',{mode:'seabed'},'Depth fuse · 23 m/s'),
    choose('Land','⤓','Touch down on clear ground or water below.','land'),
    sub('Bays','▤','Two heavy craft and an ATV are supplied. One heavy slot is free.',()=>[
      ...frame.fleet.filter(q=>q.carrier===v.id).map(q=>target(q,'deploy')),
      ...nearby().filter(q=>dist(q)<24).map(q=>target(q,'load'))]))
  if(['Kestrel','Meridian'].includes(v.kind))list.push(sub('Travel','◎','Jump with everyone on board above 1,500 m.',()=>worlds.flatMap((name,i)=>i===me.planet?[]:[choose(name,'◌','Move the crew and cargo together.','warp',{planet:i})])))
  if(!me.planet)list.push(choose('Dam gate','≋','Release water at the Home dam.','gate',{},'Within 350 m'))
  return [...list,exit]
}
function highlight(i){
  index=(i+actions.length)%actions.length
  for(const [n,b] of [...$('options').children].entries())b.classList.toggle('chosen',n===index)
  const a=actions[index]
  text('action',a.label);text('detail',a.desc);text('spec',a.spec||'Ready  /  '+me.name)
  const glyph=a.op==='arm'?'M98 12h24l6 13-10 38-8 14-8-14-10-38zM92 25l-9-12 14 4m31 8 9-12-14 4M98 45h24M101 60h18':
     'M110 8l17 21 39 23v10l-42-7-4 15h-20l-4-15-42 7V52l39-23zM110 8v63M93 29l4 26m30-26-4 26M99 72v7m21-7v7'
  $('schematic').innerHTML='<svg viewBox="0 0 220 86" stroke="currentColor" fill="none"><path d="'+glyph+'"/><path opacity=".45" stroke-dasharray="3 3" d="M110 0v86M5 44h210M22 14v57m-5-57h10m-10 57h10M137 22h45l12-12h21"/></svg>'
}
function openWheel(list=menu()){
  if(!list.length){closeWheel();notify('Nothing in range');return}
  keys.clear();send('hold');actions=list;$('wheel').hidden=false
  text('context',worlds[me.planet]+' / '+(vehicle()?.kind||'Explorer'))
  text('hub',vehicle()?.driver===me.id?'Stabilised':me.seat?'Passenger':'On foot')
  $('options').replaceChildren()
  list.forEach((a,i)=>{
    const b=document.createElement('button'),icon=document.createElement('b'),t=2*Math.PI*i/list.length
    icon.textContent=a.icon;b.append(icon,a.label)
    b.style.left=(50+37*Math.sin(t))+'%';b.style.top=(50-37*Math.cos(t))+'%'
    b.onpointerenter=()=>highlight(i)
    b.onclick=()=>{highlight(i);selectAction()}
    $('options').append(b)
  })
  sound.play('click');highlight(0)
}
function closeWheel(resume=true){
  keys.clear();$('wheel').hidden=true
  if(resume)send('resume')
}
let pending
function selectAction(){
  const a=actions[index]
  sound.play('click');closeWheel()
  if(typeof a.op==='function')a.op()
  else if(a.op==='armPlasma')notify('Plasma ready · F to fire')
  else if(a.op==='deploy'){pending=a.data;notify('Bay selected · Press X to deploy')}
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
  keys.add(e.code)
  const v=vehicle()
  if(e.code==='KeyE')v?send('exit'):openWheel(boardList())
  if(!v&&e.code==='KeyG')send('dig')
  if(v?.driver===me.id){
    if(e.code==='KeyF')send('fire')
    if(e.code==='KeyR'&&v.kind==='Kestrel')send('drop')
    if(e.code==='KeyX'&&pending){send('deploy',pending);pending=null}
  }
})
addEventListener('keyup',e=>keys.delete(e.code))
addEventListener('blur',()=>{keys.clear();pending=null;send('hold')})
addEventListener('focus',()=>{if($('wheel').hidden)send('resume')})
