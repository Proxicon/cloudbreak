import {advance,radii} from './globe'
import {asteroidHit} from './asteroids.js'
import {fieldAltitude,manualScale} from './orbital-flight.js'
import {asteroidApproach} from './asteroid-landing.js'
import {meridianRoof,meridianCeiling,nearMeridianHull} from './meridian-roof.js'
import * as T from 'three'
import type {State} from './expedition'
import type {createWorld} from './world'
import {ORBIT,setStation,CX,CZ,KEEL,FLOOR,CEILING,bay,inBay,heights,liftX,liftZ,berth,pad,worlds} from './orbital'
import {mothership} from './mothership'
import {station,landingSite,liftHardware,status,hullContact,type Fort} from './launch'
import {clamp} from './terrain-data'
import {fitsGallery} from './bore-stations.js'
import {sound} from './audio'

const V=T.Vector3, entry=new V(CX,FLOOR+32,CZ+519),padPoint=new V(...pad),park=new V(...berth)
const atLift=new V(liftX,FLOOR,liftZ)
const distance=(v:T.Vector3,q:T.Vector3)=>Math.hypot(v.x-q.x,v.z-q.z)
const inside=(q:T.Vector3)=>inBay(q.x,q.y,q.z)
const steer=(a:number,b:number,n:number)=>a+clamp(Math.atan2(Math.sin(b-a),Math.cos(b-a)),-n,n)
function glide(v:T.Vector3,t:T.Vector3,speed:number,dt:number){
 const d=v.distanceTo(t)
 if(d<.08||d<=speed*dt){v.copy(t);return true}
 v.lerp(t,Math.min(1,speed*dt/d));return false
}

export function carrier(scene:T.Scene,world:ReturnType<typeof createWorld>,f:Fort,
 state:()=>State,planet:()=>number,p:T.Vector3,ship:T.Vector3,move:(p:T.Vector3)=>void,
 notice:(message:string)=>void,save:()=>void,chart:()=>void,obstacle:(p:T.Vector3)=>boolean){
 const craft=mothership(scene),hardware=liftHardware(scene,f),body=f.root.position
 const sky=()=>state().sky
 const here=()=>sky().fortPlace===planet()
 const local=()=>sky().shipPlace===planet()
 const present=()=>sky().meridian===planet()
 const frame={x:CX,y:KEEL,z:CZ,yaw:0}
 const inHall=()=>present()&&(sky().level>0||inside(p))
 // The keel spans every vertical approach lane, including the open bays.
 const aboveHull=(q:T.Vector3)=>present()&&q.y>=FLOOR-90&&hullContact(new V(q.x,FLOOR-1,q.z),false,0)
 let door=0,opening=false,time=0,arrival=0,vertical=0,thrust=0,locked=false,stationCam=0,camPitch=.27
 let check:ReturnType<typeof landingSite>|undefined
 const cue=(k:string,g=.7,pos?:T.Vector3,r=500)=>sound.play(k,'vehicles',g,1,pos,r)
 function syncStation(){
  const a=sky()
  a.anchor??=[42,-1780];a.reserveETA??=0
  setStation(...a.anchor)
  frame.x=CX;frame.z=CZ
  entry.set(CX,FLOOR+32,CZ+519);padPoint.fromArray(pad);park.set(CX+(state().bravo?300:0),FLOOR,CZ+174)
  atLift.set(liftX,FLOOR,liftZ)
  craft.root.position.x=CX;craft.root.position.z=CZ
 }
 function reset(){
  syncStation()
  arrival=vertical=thrust=time=0;check=undefined;locked=false;stationCam=0;camPitch=.27
  door=inside(p)||sky().route?1:0;opening=door>0
  f.orbit(sky().fortBay);f.root.visible=here()
 }
 function stop(){
  const a=sky()
  a.goal=null;a.route='';a.leg=0;a.queued=false;a.portal=0;a.savedFort=null
 }
 function cancel(){
  const a=sky(),s=state()
  if(a.savedFort){
   a.fortPlace=a.source;a.floating=a.sourceWet
   if(s.dock>=0)a.shipPlace=a.source
   a.flying=false;f.restore({position:a.savedFort,yaw:a.savedYaw,ramp:a.sourceRamp})
  }
  stop();vertical=thrust=0;cue('servo');notice('Assistance cancelled');save()
 }
 function dockShip(){
  if(!present()){notice('T then M • summon Meridian');return}
  const a=sky(),s=state()
  if(a.follow>0){a.queued=true;notice('Docking queued • waiting for Meridian');return}
  if(a.route||a.portal||s.flight==='park')return
  if(a.fortBay&&inside(ship)&&distance(ship,body)<77&&ship.y<FLOOR+59){
   notice('Hold Space to clear the tower before docking');return
  }
  a.route='ship';a.leg=inside(ship)?1:0;a.queued=false
  s.flight='hover';s.velocity=0;s.dock=-1;s.view=s.yaw=0;s.pitch=-.13
  if(!a.leg){ship.set(pad[0],FLOOR+37,CZ+818);move(ship);cue('warp')}
  cue('scan');notice('Docking • Starship 02   X Cancel')
 }
 function shipPath(dt:number){
  const a=sky(),s=state()
  if(a.route!=='ship')return false
  const route=[new V(pad[0],FLOOR+29,CZ+499),new V(pad[0],FLOOR+24,CZ+332),new V(pad[0],FLOOR+14,pad[2]),padPoint]
  if(a.leg>=4){
   const out=[new V(pad[0],FLOOR+24,CZ+330),new V(pad[0],FLOOR+29,CZ+553)]
   if(door>.99&&glide(ship,out[a.leg-4]??out[1],65,dt)&&++a.leg>=6){stop();s.velocity=0;notice('Clear of Meridian • Q Descend')}
   p.copy(ship);return true
  }
  const target=route[a.leg]??padPoint
  if(a.leg===1&&door<.995){p.copy(ship);return true}
  if(a.leg>1&&api.busy(padPoint)){notice('Starship pad blocked • X Cancel');return true}
  if(glide(ship,target,[158,87,42,10][a.leg]??10,dt)){
   if(++a.leg>=route.length){move(ship);lockShip()}
  }
  p.copy(ship);s.yaw=s.view=0;s.pitch=-.19
  return true
 }
 function lockShip(){
  const a=sky(),s=state()
  stop();ship.copy(padPoint);p.copy(ship);a.shipBay=true;locked=true
  s.flight='park';s.velocity=s.yaw=s.view=0;s.pitch=-.19
  cue('skylock');notice('Starship secured • E Step out • follow cyan to lift');save()
 }
 function shipMove(old:T.Vector3,down:boolean){
  const a=sky(),s=state()
  if(!present()||a.follow>0)return
  if(inside(old))ship.y=clamp(ship.y,FLOOR+1,FLOOR+116)
  const overDeck=a.fortBay&&distance(ship,body)<77&&ship.y<FLOOR+59&&ship.y>FLOOR-10
  // The ship can start on a fortress pad. Take it vertically clear of the tower.
  if(overDeck&&distance(old,body)<77&&old.y>=FLOOR+f.deck&&old.y<FLOOR+59){
   ship.set(old.x,Math.max(old.y,ship.y),old.z);s.velocity=0;return
  }
  const reserve=s.reserve
  const other=reserve?.bay&&reserve.place===planet()&&ship.y<FLOOR+59&&ship.y>FLOOR-10&&
    Math.hypot(ship.x-reserve.hull.position[0],ship.z-reserve.hull.position[2])<77
  if(hullContact(ship,false,door)||overDeck||other){
   ship.copy(old);s.velocity=0;return
  }
  if(down&&inside(ship)&&ship.y<=FLOOR+3){
   if(distance(ship,padPoint)<22&&!api.busy(padPoint))lockShip()
   else notice('Descend inside the cyan ring • M Auto dock')
  }
 }
 function reserveBlocked(){
  const at=new V(CX+(state().bravo?0:300),FLOOR,CZ+174)
  return api.busy(at,70)||at.distanceTo(p)<70||local()&&ship.distanceTo(at)<72
 }
 function callOther(){
  const s=state(),a=sky(),r=s.reserve
  if(!r||r.bay){notice('Fortress already aboard');return}
  if(a.follow||a.route||a.portal||a.dispatch||s.summon||reserveBlocked()){notice('Clear the other berth');return}
  a.reserveETA=9;cue('rift');notice('Recalling '+(s.bravo?'Alpha':'Bravo')+' • X Cancel');save()
 }
 function receiveOther(dt:number){
  const a=sky(),s=state(),r=s.reserve
  if(!a.reserveETA||!r)return
  a.reserveETA=Math.max(0,a.reserveETA-dt)
  if(a.reserveETA)return
  if(reserveBlocked()){notice('Berth obstructed • recall cancelled');save();return}
  const x=CX+(s.bravo?0:300),z=CZ+174
  r.hull.position=[x,FLOOR,z];r.hull.yaw=0;r.hull.ramp=true
  r.place=a.meridian;r.bay=true;r.wet=false
  for(const v of r.atvs)if(v.attached)v.place=r.place
  if(r.dock>=0){
   ship.set(x+(r.dock?3:27)*.84,FLOOR+16,z+(r.dock?38:34))
   s.yaw=r.dock?-Math.PI/2:0;a.shipPlace=r.place
  }
  cue('skylock');notice((s.bravo?'Alpha':'Bravo')+' secured');save()
 }
 function recall(){
  if(!present())return
  const a=sky(),s=state()
  if(a.fortBay){notice('Fortress already aboard');return}
  if(a.route||a.portal||a.flying||s.summon||a.dispatch||api.busy(park,70)){notice('Hangar busy • clear the berth');return}
  const block=api.blocker()
  if(block){notice(block);return}
  a.source=a.fortPlace;a.savedFort=body.toArray();a.savedYaw=f.root.rotation.y
  a.sourceWet=a.floating;a.sourceRamp=f.ramp();a.portal=9
  if(f.ramp())f.toggleRamp()
  cue('rift');notice('Remote launch • '+worlds[a.source]+'   X Cancel');save()
 }
 function approach(returning:boolean){
  if(!present()){notice('Summon Meridian to this planet first');return}
  const a=sky()
  a.route=returning?'return':'fort'
  a.leg=inside(body)?2:0
  if(!a.leg&&body.z<CZ+516){a.leg=0}
  thrust=vertical=0;cue('servo');notice(returning?'Fortress approaching • keep the bay clear   X Cancel':'Fortress • docking assist   X Cancel')
 }
 function finishFort(){
  const a=sky()
  body.copy(park);f.root.rotation.y=0;f.park();f.orbit(true)
  a.flying=false;a.floating=false;a.fortBay=true;stop();locked=true
  if(!f.ramp())f.toggleRamp()
  if(a.piloting)p.copy(station(f))
  cue('skylock',.84,body);notice('Fortress secured • E Leave flight room • G Ramp');save()
 }
 function fortPath(dt:number){
  const a=sky()
  if(a.route!=='fort'&&a.route!=='return'&&a.route!=='depart')return false
  const outside=new V(park.x,FLOOR+33,CZ+566),float=new V(park.x,FLOOR+33,park.z)
  const route=a.route==='depart'?[float,outside]:[outside,new V(park.x,FLOOR+33,CZ+383),float,park]
  const target=route[a.leg]??route[route.length-1]
  if(a.route==='return'&&(distance(p,park)<75&&p.y<FLOOR+62||p.y<FLOOR+64&&Math.abs(p.x-park.x)<68&&p.z>CZ+160)){
   notice('Move clear of the approach • X Cancel');return true
  }
  if(door<.995&&a.leg===1||target===park&&api.busy(park,70)){notice('Waiting for clearance');return true}
  f.root.rotation.y=steer(f.root.rotation.y,0,dt*1.3)
  if(glide(body,target,a.route==='depart'?75:a.leg===0?158:a.leg===3?10:72,dt)&&++a.leg>=route.length){
   if(a.route==='depart'){stop();notice('Clear of Meridian • Q Descend')}
   else finishFort()
  }
  return true
 }
 function inCut(){
  const surface=world.heightAt(body.x,body.z)
  return body.y<surface+40&&world.caves.floor(body.x,body.z,body.y)<surface-.05
 }
 function sample(x:number,z:number,underground=inCut()){
  const s=state()
  return landingSite(world,x,z,f.root.rotation.y,!planet(),(u,y,v)=>{
   if(local()&&s.dock<0&&Math.abs(ship.y-y)<32&&Math.hypot(u-ship.x,v-ship.z)<22)return true
   return obstacle(new V(u,y,v))||s.sea.craft.some(q=>q.place===planet()&&Math.hypot(q.x-u,q.z-v)<14)
  },underground?body.y:undefined)
 }
 function assist(){
  const a=sky()
  if(!a.flying||a.ignition>0)return
  park.x=CX+(state().bravo?300:0)
  if(present()&&inside(body)){if(distance(body,park)<7&&body.y>FLOOR+8){a.route='depart';a.leg=0;cue('servo')}else approach(false);return}
  if(Math.abs(body.y-FLOOR)<1800&&distance(body,entry)<1900&&body.z>CZ+500){approach(false);return}
  // In a cut the surrounding surface can be hundreds of metres overhead.
  // Restrict landing assist to a vertical descent inside this room.
  const buried=inCut()
  for(let i=0;i<(buried?1:157);i++){
   const r=Math.sqrt(i)*20,x=body.x+r*Math.sin(i*2.4),z=body.z+r*Math.cos(i*2.4)
   const hit=sample(x,z,buried)
   if(hit.kind<2){
    a.goal=[x,hit.y,z];a.route='landing';thrust=vertical=0
    notice(status[hit.kind]+' • landing assist   X Cancel');cue('servo');return
   }
  }
  thrust=vertical=0;notice('Hovering • no clear ground or water nearby');cue('menu')
 }
 function land(hit:ReturnType<typeof landingSite>){
  const a=sky()
  if(hit.kind>1){body.y=hit.top+7;vertical=0;stop();notice(status[hit.kind]+' • hovering');return}
  body.y=hit.y;a.floating=hit.kind===1;a.flying=false;stop();locked=true;thrust=vertical=0;f.park()
  cue(a.floating?'skywash':'skylock');cue('brake',.42)
  notice(a.floating?'Afloat • E Deck • H Launch Anchor':'Touchdown • E Deck • drive at the tower')
  p.copy(station(f));save()
 }
 function launch(){
  const a=sky(),s=state()
  if(a.flying||a.ignition||locked)return
  const block=api.blocker()
  if(block||s.summon||a.dispatch){notice(block||'Wait for the ship to park');return}
  if(f.ramp()&&!f.toggleRamp(api.occupants())){notice('Clear the ramp first');return}
  f.park();a.ignition=1.95
  cue('ignite');if(a.floating)cue('skywash',.5)
  notice('Ramp closing • engines starting');save()
 }
 function manual(dt:number,keys:Set<string>){
  const a=sky()
  const axis=(k:string,b:string)=>+keys.has(k)- +keys.has(b)
  if(a.ignition>0){
   a.ignition=Math.max(0,a.ignition-dt)
   if(!a.ignition&&f.rampProgress()>.02){a.ignition=.08;return}
   if(!a.ignition){
    a.flying=true;a.floating=false;a.fortBay=false;f.orbit(false)
    a.route='launch'
    const roof=world.caves.roof(body.x,body.y,body.z)
    a.goal=[body.x,Math.min(body.y+(inside(body)?31:39),Math.max(body.y,roof-38)),body.z]
    vertical=2
   }
   return
  }
  if(!a.flying)return
  if(a.route==='launch'&&a.goal){
   vertical=Math.min(20,vertical+dt*6);body.y+=vertical*dt
   if(body.y>=a.goal[1]){body.y=a.goal[1];stop();vertical=0;notice(inside(body)?'S Reverse out • L Departure assist':'Space Climb • Shift Boost • L Assist')}
   return
  }
  if(a.route==='landing'&&a.goal){
   const [x,,z]=a.goal,hit=sample(x,z)
   if(hit.kind>1){stop();notice('Site changed • holding');return}
   const d=Math.hypot(body.x-x,body.z-z)
   const target=new V(x,d>1?Math.max(body.y,hit.top+32,world.heightAt(body.x,body.z)+30):hit.y,z)
   const old=body.clone()
   const arrived=glide(body,target,d>1?73:clamp((body.y-hit.y)*.94,6,148),dt)
   if(old.y>=fieldAltitude&&asteroidHit(planet(),old,body,76,a.asteroids)||
      world.prospect.blocksHull('Fortress',body.x,body.y,body.z,f.root.rotation.y,old)){
    body.copy(old);stop();notice('Approach blocked • climb and try again')
   }else if(arrived&&d<=1)land(hit)
   return
  }
  const old=body.clone(),near=distance(body,entry)<560&&Math.abs(body.y-FLOOR)<360
  const buried=inCut()
  const fast=!near&&!buried&&(keys.has('ShiftLeft')||keys.has('ShiftRight'))
  const input=axis('Space','KeyQ')-Number(keys.has('ControlLeft')&&!keys.has('KeyQ'))
  const heading=f.root.rotation.y
  const yaw=f.root.rotation.y+=axis('KeyA','KeyD')*dt*.66
  const speed=buried?22:near?48:fast?198:91
  thrust=T.MathUtils.damp(thrust,axis('KeyW','KeyS')*speed,3.4,dt)
  vertical=T.MathUtils.damp(vertical,input*(near?29:fast?170:86),3,dt)
  if(buried||world.cutSpeed<Infinity){
   const feed=Math.min(22,world.cutSpeed)
   thrust=clamp(thrust,-feed,feed);vertical=clamp(vertical,-feed,feed)
  }
  const elapsed=dt*manualScale(planet(),body,Math.hypot(vertical,thrust))
  const travel=advance(body.x,body.z,-Math.sin(yaw)*thrust*elapsed,-Math.cos(yaw)*thrust*elapsed,radii[planet()],body.y)
  body.x=travel.x;body.z=travel.z;f.root.rotation.y+=travel.turn
  body.y=Math.min(CEILING,body.y+vertical*elapsed)
  if(present()&&inside(old))body.y=Math.max(FLOOR+1,body.y)
  const reserve=state().reserve
  const collision=reserve&&reserve.place===planet()&&Math.abs(body.y-reserve.hull.position[1])<70&&
    Math.hypot(body.x-reserve.hull.position[0],body.z-reserve.hull.position[2])<142
  if(collision||present()&&hullContact(body,true,door)){
   body.copy(old);vertical=thrust=0;notice('Hull • back away and align with the opening');return
  }
  if(body.y>=fieldAltitude&&old.distanceTo(body)<512&&asteroidHit(planet(),old,body,76,a.asteroids)||
     world.prospect.blocksHull('Fortress',body.x,body.y,body.z,f.root.rotation.y,
    {x:old.x,y:old.y,z:old.z,yaw:heading})){
   body.copy(old);f.root.rotation.y=heading;vertical=thrust=0;return
  }
  if(present()&&inside(body)){
   if(body.y<=FLOOR+3&&input<0){
    if(distance(body,park)<23&&!api.busy(park,70))finishFort()
    else notice('Centre over the gold ring • L Align')
   }
   return
  }
  if(body.y<world.heightAt(body.x,body.z)+225||body.y<225){
   // Stay in the same passage while crossing its mouth. A surface-height
   // probe in a neighbouring solid column must never lift us through rock.
   if(buried||inCut()){
    const roof=world.caves.roof(body.x,old.y,body.z)
    body.y=Math.min(body.y,Math.max(old.y,roof-38))
    const hit=sample(body.x,body.z,true)
    if(hit.top>old.y+3||!fitsGallery(old,heading,body,f.root.rotation.y,world.caves.solid)){
     body.copy(old);f.root.rotation.y=heading;vertical=thrust=0;return
    }
    if(body.y<=hit.top+2&&input<0&&hit.kind<2)land(hit)
    else if(body.y<hit.top+2){body.y=hit.top+2;vertical=0}
    return
   }
   const hit=sample(body.x,body.z,false)
   if(body.y<=hit.top+2&&input<0)land(hit)
   else if(body.y<hit.top+2){body.y=hit.top+2;vertical=0}
  }
 }
 function step(dt:number,keys:Set<string>){
  const a=sky(),s=state()
  park.x=CX+(s.bravo?300:0)
  time+=dt;receiveOther(dt)
  if(!keys.has('Space'))locked=false
  if(a.follow>0){
   a.follow=Math.max(0,a.follow-dt)
   if(!a.follow&&local()&&!a.shipBay&&s.dock<0&&hullContact(ship,false,0))a.follow=.25
   else if(!a.follow){arrival=1;cue('arrive');notice('Meridian has arrived');if(a.queued&&ship.y>=ORBIT)dockShip();else a.queued=false}
  }
  arrival=Math.max(0,arrival-dt*.51)
  if(a.portal>0){
   a.portal=Math.max(0,a.portal-dt)
   if(a.portal<5.8&&a.savedFort&&!a.route){
    a.fortPlace=planet();a.flying=true;a.floating=false;f.orbit(false)
    if(s.dock>=0)a.shipPlace=planet()
    body.set(park.x,FLOOR+33,CZ+982);f.root.rotation.y=0;approach(true);cue('arrive')
   }
  }
  const want=!!(a.reserveETA||a.route&&a.route!=='landing'&&a.route!=='launch'||a.portal||inside(p)||distance(p,entry)<825&&Math.abs(p.y-FLOOR)<420||inside(ship)&&local())
  if(opening!==want){opening=want;cue('aperture',.76,entry,1100)}
  door=clamp(door+dt*(opening?.58:-.33),0,1)
  f.root.visible=here()&&!(a.follow&&a.fortBay)
  if(!fortPath(dt)&&a.piloting)manual(dt,keys)
  if(a.piloting)p.copy(station(f))
  return shipPath(dt)
 }
 function lift(level:number){
  const a=sky()
  a.level=level
  move(new V(liftX,heights[level],liftZ+1))
  api.face(level?Math.PI:1.84,level?.02:.09)
  cue('skyrail');notice(['Hangar • cyan path to pads','Observation • E Bridge • G Hangar','Command • T Star map • R Recall • E Hangar'][level]);save()
 }
 function interaction(){
  const a=sky(),s=state()
  if(s.ride||s.sea.pilot>=0)return null
  if(a.piloting)return {label:a.flying?'Fly • L Assist':a.ignition?'Starting engines':'Leave flight room',act:()=>{
   if(!a.flying&&!a.ignition){a.piloting=false;move(station(f));cue('click');save()}
  }}
  if(inHall()&&distance(p,atLift)<8)return {label:['Lift to observation','Lift to command bridge','Lift to hangar'][a.level],act:()=>lift((a.level+1)%3)}
  if(a.level===2)return {label:'Command • T Star map • R Recall fortress',act:()=>chart()}
  if(!here()||a.flying)return null
  if(p.distanceTo(station(f))<6.3)return {label:'Pilot flying fortress',act:()=>{
   a.piloting=true;f.park();s.laser=false;move(station(f));stationCam=0;camPitch=.27;cue('click');save()
  }}
  if(a.floating&&p.y<body.y+6&&f.overHull(p.x,p.z,10))return {label:'Climb aboard',act:()=>{move(f.toWorld(-29,f.deck,33));cue('steel')}}
  return null
 }
 function key(code:string){
  const a=sky(),s=state()
  if(a.reserveETA){
   if(code==='KeyX'){a.reserveETA=0;notice('Remote recall cancelled');save()}
   return true
  }
  if(code==='KeyX'&&(a.route||a.portal||a.queued)){if(a.route!=='launch')cancel();return true}
  if(a.route==='ship')return true
  if(a.piloting){
   if(code==='KeyE')interaction()?.act()
   if(code==='Space')launch()
   if(code==='KeyL'&&!a.route)assist()
   return true
  }
  if(s.ride==='ship'){
   if(code==='KeyM'&&ship.y>=ORBIT){dockShip();return true}
   if(code==='KeyL'&&inside(ship)){
    if(s.flight!=='park'&&distance(ship,padPoint)<28){
     a.route='ship';a.leg=4;s.view=s.yaw=0;s.pitch=-.14;cue('servo');notice('Departure assist • X Cancel')
    }else dockShip()
    return true
   }
   return false
  }
  if(s.ride||s.sea.pilot>=0)return false
  if(inHall()){
   if(code==='KeyG'&&a.level){lift(0);return true}
   if(a.level===2&&(code==='KeyR'||code==='Digit1'||code==='Digit2')){
    if(code==='KeyR'||(code==='Digit2')===s.bravo)recall();else callOther()
    return true
   }
   if(code==='KeyT'&&a.level===2){if(!a.route&&!a.portal)chart();else notice('Wait for docking • X Cancel');return true}
   if(code==='KeyE'&&a.level===2&&(a.portal||a.route))return true
   if(['KeyB','KeyJ','Digit1','Digit2'].includes(code))return true
  }
  return false
 }
 function rescue(){
  const a=sky(),s=state()
  if(local())return false
  a.follow=0;a.level=0;s.ride='';s.laser=false
  move(new V(liftX,FLOOR,liftZ+10));cue('skyrail')
  notice('Rescued to Meridian • ship still on '+worlds[a.shipPlace]);save();return true
 }
 function floor(x:number,y:number,z:number,targetY=y){
  if(!present()||y<FLOOR-2||sky().follow)return -Infinity
  const l=sky().level
  if(l&&x>CX+91&&x<CX+141&&z>CZ+215&&z<CZ+465)return heights[l]
  const roof=meridianRoof(frame,p,{x,y:targetY,z})
  if(Number.isFinite(roof))return roof
  return bay(x,z)?FLOOR:-Infinity
 }
 function ceiling(x:number,y:number,z:number){
  return present()&&!sky().follow&&!sky().level&&p.y>=FLOOR-2?
    meridianCeiling(frame,p,{x,y,z}):Infinity
 }
 function nearHull(at:{x:number,y:number,z:number}){
  return present()&&nearMeridianHull(frame,at)
 }
 function blocked(x:number,y:number,z:number){
  if(!present()||y<FLOOR-2||sky().follow)return false
  if(sky().level)return x<CX+94||x>CX+138||z<CZ+217||z>CZ+463
  if(!inside(p))return false
  return Math.abs(x-CX)>440||Math.abs(Math.abs(x-CX)-150)<10&&(z<CZ+290||z>CZ+352)||z<CZ+74||z>CZ+427||
   sky().fortBay&&y<FLOOR+3&&f.overHull(x,z)&&!(x>park.x-26&&x<park.x-16&&z>park.z+46)
 }
 function view(camera:T.PerspectiveCamera,dt:number){
  const a=sky()
  const inbound=present()&&a.follow>0
  craft.root.position.y=FLOOR-20+ (inbound?Math.pow(a.follow/3.5,2)*4800:0)
  craft.show(p,door,present(),a.portal||a.reserveETA,arrival,time)
  const localFort=f.root.visible
  const buried=localFort&&inCut()
  const water=buried?world.caves.level(body.x,body.y,body.z):world.water(body.x,body.z)
  const bed=buried?world.caves.floor(body.x,body.z,body.y):world.heightAt(body.x,body.z)
  check=a.flying&&a.piloting&&body.y<Math.max(260,bed+220)?sample(body.x,body.z):undefined
  hardware(camera,dt,time,a.ignition?(2-a.ignition)*.39:a.flying?1:0,localFort,a.floating||water>bed,Math.max(bed,water),check)
  if(a.level===2&&(a.portal||a.route==='return')){
   const target=a.route==='return'?body:new V(CX,FLOOR+56,CZ+982)
   const t=clamp((CZ+747-target.z)/400,0,1)
   camera.position.set(CX+85-t*10,FLOOR+85,CZ+485-t*188)
   camera.lookAt(target.x,target.y+20,target.z)
   camera.updateMatrixWorld()
   return
  }
  if(!a.piloting)return
  const close=distance(body,entry)<560&&Math.abs(body.y-FLOOR)<360
  const yaw=f.root.rotation.y+stationCam,r=close?131:182
  camera.position.set(body.x+Math.sin(yaw)*r,body.y+38+camPitch*r,body.z+Math.cos(yaw)*r)
  if(close&&body.z<CZ+445){
   camera.position.x=clamp(camera.position.x,park.x-88,park.x+88);camera.position.y=Math.min(camera.position.y,FLOOR+111)
   camera.position.z=Math.max(camera.position.z,CZ+80)
  }
  camera.lookAt(body.x,body.y+18,body.z);camera.updateMatrixWorld()
 }
 function deckMap(ctx:CanvasRenderingContext2D){
  const a=sky(),x=(u:number)=>80+(u-CX)*.34,z=(v:number)=>10+(v-CZ-72)*.34
  ctx.save()
  ctx.fillStyle='#0a1722';ctx.fillRect(0,0,160,148)
  ctx.fillStyle='#183240';ctx.fillRect(29,10,102,129)
  ctx.lineWidth=1;ctx.strokeStyle='#528291';ctx.strokeRect(29,10,102,129)
  ctx.fillStyle='#68dfeb';ctx.fillRect(47,137,66,3)
  ctx.font='bold 10px system-ui';ctx.textAlign='center'
  ctx.strokeStyle=ctx.fillStyle='#76edff'
  ctx.strokeRect(x(pad[0])-10,z(pad[2])-10,20,20)
  ctx.fillText('02',x(pad[0]),z(pad[2])+3)
  ctx.strokeStyle=ctx.fillStyle='#f8c780'
  ctx.strokeRect(56,19,48,52);ctx.fillText('01',80,48)
  if(a.level){
   ctx.fillStyle='rgba(55,113,137,.24)';ctx.fillRect(109,57,20,83)
   ctx.strokeStyle='#57ccd6';ctx.strokeRect(109,57,20,83)
  }
  ctx.fillStyle='#6af2f0';ctx.fillRect(x(liftX)-3,z(liftZ)-3,6,6)
  ctx.fillText('LIFT',145,z(liftZ)+4)
  ctx.fillStyle='#fff';ctx.shadowColor='#000';ctx.shadowBlur=4
  ctx.beginPath();ctx.arc(x(p.x),z(p.z),3.5,0,Math.PI*2);ctx.fill()
  ctx.restore()
 }
 function hud(descending=false){
  const a=sky(),s=state(),d=Math.round(p.distanceTo(entry))
  const title=document.getElementById('mode-title')!,guide=document.getElementById('key-guide')!,info=document.getElementById('travel-status')!
  if(s.ride==='ship'&&(s.lunar||planet()===7)){
   const r=s.lunar
   info.textContent=r?.paused?'Aim at either world • F':r?.leg==='cross'?'Deep space':planet()===7?'4 Extract • Aim at Home + F':'Clearing asteroid belt'
   guide.textContent=r?r.paused?'Aim at either world and press F to resume':'Assisted flight   F Hover':
    descending?'Lunar landing   V Cancel':s.flight==='park'?'E Explore   Space Launch':'F Fly to Home   V Land   4 Extract'
   return
  }
  if(s.ride==='ship'&&p.y>=ORBIT){
   const dock=present()?'M Dock':'T then M Summon'
   const shelf=p.y>=fieldAltitude&&s.flight!=='park'&&asteroidApproach(planet(),ship,a.asteroids)
   const land=shelf?shelf.rock?'V / L Land on asteroid':'Move within 900 m of a giant':'V Surface'
   guide.textContent=a.route==='ship'?'Automatic docking   X Cancel':a.shipBay?'E Step out   Space Launch   L Departure after launch':
     descending?(shelf?'Asteroid landing':'Soft landing')+'   V Cancel':
     p.y>=fieldAltitude?s.flight==='park'?'E Step out   Space Launch   Shift+L Lights':
      'U Scan   F Cruise / Hover   '+land+'   Shift+L Lights   1 Plasma   4 Extract   '+dock:
     'V Soft landing   '+dock+'   T Warp   F Cruise / Hover   Space ↑   Q ↓   Shift Boost'
   info.textContent=!present()?'Meridian • '+worlds[a.meridian]+' • T then M to summon':a.follow?'Meridian arriving • '+Math.ceil(a.follow)+' s':inside(p)?'02 • Q Land / L Depart':'Meridian • '+d+' m'
  }
  if(a.piloting){
   title.textContent=(s.bravo?'Bravo':'Alpha')+' • '+Math.round(body.y)+' m • '+(a.ignition?'Ignition':a.route|| (a.flying?'Flight':a.fortBay?'Docked':a.floating?'Afloat':'Parked'))
   guide.textContent=a.route?'Autopilot • '+a.route+(a.route!=='launch'?'   X Cancel':''):a.flying?'W/S Thrust   A/D Turn   Space ↑   Q ↓   Shift Boost   L Assist':'Space Launch   E Leave flight controls'
   info.textContent=check?status[check.kind]+' • '+Math.round(body.y-check.top)+' m':a.flying?'Hangar • '+d+' m • 18,032 m':[s.dock>=0?'Ship':'',s.sea.craft[0].place===-2?'Anchor':'',s.sea.craft[3].place===-2?'Nova':''].filter(Boolean).join(' • ')
  }else if(!s.ride&&s.sea.pilot<0){
   if(inHall()){
    title.textContent='Meridian   /   '+['Hangar','Observation deck','Command bridge'][a.level]
    guide.textContent=a.portal||a.route==='return'?'Fortress arriving   X Cancel':a.level===2?a.reserveETA?'Recall '+Math.ceil(a.reserveETA)+' s • X Cancel':'Command • T Warp   1 Alpha   2 Bravo   R Active   G Hangar':a.level===1?'E Lift to bridge   G Hangar   •   Walk to bow windows':'WASD Walk   Shift Run   E Board / Lift   •   Follow cyan to lift'
    info.textContent='Fortress • '+(a.fortBay?'Docked':worlds[a.fortPlace])
   }else if(here()&&f.aboard(p)){
    guide.textContent=a.dispatch?'Incoming ship • clear pad   X Cancel':'Flight room '+Math.round(station(f).distanceTo(p))+' m   E Use   G Ramp   C Ship   H Boat'
    info.textContent='Starboard bow • follow the aqua lights'
   }
  }
 }
 const api={face:(_yaw:number,_pitch:number)=>{},step,reset,syncStation,key,view,interaction,hud,deckMap,floor,ceiling,nearHull,blocked,here,local,rescue,inHall,aboveHull,shipMove,station:()=>station(f),entry,
  blocker:()=>'',busy:(_at:T.Vector3,_r=18)=>false,occupants:()=>[] as T.Vector3[],
  look(x:number,y:number){stationCam-=x;camPitch=clamp(camPitch+y,-.14,.47)},
  get inhibited(){return locked},get door(){return door}}
 return api
}
