import {visibility} from './dive.js'
import {asteroidFloor,asteroidHit} from './asteroids.js'
import {bootStep,releaseBoot} from './asteroid-boots.js'
import {jetMotion} from './drive.js'
import {fieldAltitude,orbitCeiling} from './orbital-flight.js'
import {ORBIT,worlds} from './orbital'
import {approachShip,counts,distanceXZ,loadCount,manifest,names as heavyNames,overlaps,transportPanel,type Rendezvous,type Card} from './transport'
import {garageKinds,heavyBays,type GarageKind} from './garage'
import {deliveryTime} from './ground-save'
import type {soloRoads} from './solo-roads'
import {blendShot,constrainCamera} from './crew-camera.js'
import {asteroidCamera} from './asteroid-camera.js'
import {outline,sweep,afloat,trail} from './swell'
import {dryLedge,liftOpening} from './bubble'
import {Ti,Au,carbon} from './forge'
import {sound} from './audio'
import * as T from 'three'
import type {expedition} from './expedition'
import type {createWorld} from './world'
import type {createFortress} from './fortress'
import {instruments} from './bridge'
import {harbour} from './harbour'
import {reef,journal} from './ocean'
import {fleet,floats} from './fleet'
import {group,piece,relicNames} from './models'
import {fleetNames,dives,reach,reservoir,breach} from './tides'
import {biome,clamp,damX,damZ,hash,riverX,shore,track} from './terrain-data'
const V=T.Vector3,el=(id:string)=>document.getElementById(id)!
const modes=['Twin pulse','Terrain cannon','Flame arc']
// Keep the four existing craft and jetpack index unchanged in old saves.
// The additional indices are used by the transport panel and beam only.
const names=[...heavyNames,'Jetpack',...garageKinds]
const rover=(id:number):GarageKind|undefined=>garageKinds[id-5]
const dropSite=(q:T.Vector3,yaw:number)=>({x:q.x,y:q.y,z:q.z,yaw:yaw+Math.PI})
const pt=(v:{x:number,y:number,z:number})=>new V(v.x,v.y,v.z)
const pose=(v:{x:number,y:number,z:number},q:T.Vector3)=>{v.x=q.x;v.y=q.y;v.z=q.z}
export function waterworld(scene:T.Scene,cam:T.PerspectiveCamera,w:ReturnType<typeof createWorld>,trip:ReturnType<typeof expedition>,p:T.Vector3,fort:ReturnType<typeof createFortress>,move:(v:T.Vector3)=>void,notice:(s:string)=>void,save:()=>void,burst:(v:T.Vector3,power?:number)=>void,blocked:(x:number,y:number,z:number,r:number,h:number)=>boolean,plasma:import('./plasma').Plasma){
 const cabinParts=instruments(el('canvas-host'))
 const dock=harbour(scene,w,notice),life=reef(scene,cam,w,trip,p,notice,save)
 const machines=fleet(scene),pontoons=floats(trip.hull)
 const beam=new T.Mesh(new T.CylinderGeometry(.86,4,1,24,1,true),new T.MeshBasicMaterial({color:0x64fff4,transparent:true,opacity:.25,depthWrite:false,side:T.DoubleSide}))
 const guide=new T.Mesh(new T.RingGeometry(5.4,5.65,42),new T.MeshBasicMaterial({color:0x62ffdf,side:T.DoubleSide}))
 guide.rotation.x=-Math.PI/2
 scene.add(beam,guide)
 const fx=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshBasicMaterial(),950)
 fx.frustumCulled=false;scene.add(fx)
 const dummy=new T.Object3D(),colour=new T.Color()
 const s=()=>trip.state.sea, water=w.water,h=w.heightAt,ship=trip.ship
 const wake=trail(scene,water,h,w.motion.current,(x,z)=>surface(x,z,water(x,z)))
 const full=()=>loadCount(trip.state)>=heavyBays
 const passengerModel=group(scene)
 piece(passengerModel,carbon,0,.7,0,.6,1.35,.42)
 piece(passengerModel,Ti,0,1.65,0,.58,.58,.58,new T.SphereGeometry(.5,20,16))
 for(const k of [-1,1])piece(passengerModel,Au,k*.32,.89,.19,.14,.64,.31)
 passengerModel.visible=false
 let job:Rendezvous|null=null,shipSpeed=0
 const approachView=new V()
 const tractorEye=new V(),tractorRay=new V()
 let outside=0,viewPlanet=-1
 const landingCamera=asteroidCamera()
 let time=0,drive=0,pitch=-.17,yaw=0,auto=0,lastJump=-1,book='',lastBook='',shield=-1
 let warning=0,previous=s(),subDir=-1,lockWas=false
 let to: null|{id:number,from:T.Vector3,target:T.Vector3,load:boolean,board:boolean,t:number,launch?:boolean,recover?:boolean,playerOnly?:boolean}=null

 const cradles=[group(scene),group(scene)]
 for(const [i,g] of cradles.entries()){
  for(const side of [-1,1]){
   piece(g,carbon,side*2.2,-.72,0,.54,.54,i?7:16)
   for(let j=-1;j<2;j++)piece(g,Au,side*2.2,-.43,j*(i?2.9:6.25),.59,.09,.94)
  }
  if(!i)for(const end of [-1,1])piece(g,Ti,0,-.66,end*6.2,5,.41,.58)
 }
 const home=(i:number)=>fort.toWorld(i===0?-41:-39,fort.deck+.88,i===0?31:-18)
 const ark=trip.ark
 let groundFleet:ReturnType<typeof soloRoads>,groundSeat:(kind:GarageKind|null)=>void
 function setGroundFleet(fleet:typeof groundFleet,seat:typeof groundSeat){
  groundFleet=fleet;groundSeat=seat
 }
 function here(i:number){
  const kind=rover(i)
  if(kind)return groundFleet.bays.vehicle(kind).place===trip.planet
  return s().craft[i].place===trip.planet||s().craft[i].place===-2&&fort.root.visible
 }
 function xy(i:number){
  const kind=rover(i)
  if(kind)return pt(groundFleet.bays.vehicle(kind).body!)
  return s().craft[i].place===-2?home(i):pt(s().craft[i])
 }
 function heading(i:number){
  const kind=rover(i)
  if(kind)return groundFleet.bays.vehicle(kind).body!.yaw-Math.PI
  const v=s().craft[i]
  return v.place===-2?fort.root.rotation.y:v.yaw
 }
 function nearby(from:T.Vector3,d:number){
  let result=-1
  s().craft.forEach((_,i)=>{if(here(i)){
   const v=s().craft[i],a=v.place===-2?fort.root.rotation.y:v.yaw
   const q=xy(i).sub(from)
   if(i<2){q.applyAxisAngle(T.Object3D.DEFAULT_UP,-a);q.z-=clamp(q.z,i?-4:-6,i?4:6)}
   const r=q.length()
   if(r<d){result=i;d=r}
  }})
  return result
 }
 function seats(i:number){
  if(!here(i)||s().hydro.lock.pilot===i)return
  const v=s().craft[i]
  if(v.place===-2&&trip.state.sky.fortBay){notice('Deploy on the surface • use the flight room');return}
  if(v.place===-2&&i===0){launch();return}
  if(v.place===-2){pose(v,home(i));v.yaw=fort.root.rotation.y;v.place=trip.planet}
  drive=0;auto=0;trip.state.ride='';s().pilot=i;trip.state.laser=false
  yaw=v.yaw;pitch=i===1?-.08:-.18
  move(pt(v));w.prepare(p.x,p.z);sound.play('click','vehicles',.66,.83);notice(fleetNames[i]+' • ready');save()
 }
 function settle(id:number){
  if(id<2||id>3)return
  const v=s().craft[id]
  if(ark.here()&&fort.aboard(pt(v))&&home(3).distanceTo(pt(v))<10&&!s().craft.some((other,i)=>i!==id&&i>1&&other.place===-2))v.place=-2
  else v.y=floor(v.x,v.z,v.y)
 }
 function leave(){
  const a=s(),id=a.pilot
  if(id===1&&p.y<h(p.x,p.z)){
   const ledge=dryLedge(p,yaw,floor,waterAt,(x,y,z,r,height)=>
     w.caves.solid(x,y,z)||w.caves.solid(x,y+height,z)||blocked(x,y,z,r,height))
   if(ledge)move(pt(ledge))
   else move(p.clone())
   a.pilot=-1;drive=auto=0;save();return
  }
  const submerged=id===1&&p.y<waterAt(p.x,p.y,p.z)-1
  const side=new V()
  for(const k of [1,-1,2,-2]){
   side.copy(p);side.x+=k*6*Math.cos(yaw);side.z-=k*6*Math.sin(yaw)
   side.y=submerged?p.y:Math.max(h(side.x,side.z),water(side.x,side.z)-1.1,floor(side.x,side.z,p.y))
    if(submerged&&(w.caves.floor(side.x,side.z,side.y)>side.y-.2||water(side.x,side.z)<side.y+1))continue
   if(!blocked(side.x,side.y,side.z,.44,2)){settle(id);move(side);a.pilot=-1;drive=auto=0;save();return}
  }
  notice('Hatch blocked • move to clear water')
 }
 function rescue(carry=false){
  const id=s().pilot
  if(carry&&id>=0&&id<4){
   if(full()){book='full';sound.play('menu','interface',.48,.62);return}
   beginPickup(id,true,false);return
  }
  if(id>=0)settle(id)
  s().pilot=-1;drive=auto=0;trip.key('KeyY');save()
 }
 function issue(i:number,playerOnly=false){
  const a=s(),kind=rover(i)
  if(!ark.local()||trip.state.sky.dispatch||trip.state.sky.shipBay||trip.state.sky.route||trip.state.sky.portal)return 'Use C on the fortress deck to call the ship first'
  if(!here(i))return 'Vehicle moved'
  const at=xy(i)
  if(!kind&&!playerOnly&&full())return 'Heavy hold full · deploy a vehicle first'
  if(kind&&!groundFleet.bays.ready(kind))return 'Stop on solid ground first'
  if(a.hydro.lock.pilot===i)return 'Wait for the lock to open'
  if(i===1&&life.held&&a.pilot===1)return 'Wait for the guardian to release Bubble'
  if(iRoof(i,at))return 'Move clear of the rock arch'
  if(kind){
   if(h(at.x,at.z)>at.y+2||!clearView(at)&&!(ark.here()&&fort.aboard(at)))return 'Move into the open first'
  }else if(a.craft[i].place!==-2&&!(i>=2&&ark.here()&&fort.aboard(at))&&!clearView(at))return 'Move into the open first'
  if(trip.state.flight==='park'&&trip.obstructed())return 'Reverse ATV '+trip.blocker()+' clear of the ramp'
  return ''
 }
 function abort(reason='Pickup cancelled'){
  job=null;to=null;beam.visible=false;auto=0;shipSpeed=0
  sound.play('menu','interface',.38,.72);notice(reason)
 }
 function beginPickup(id:number,passenger:boolean,playerOnly:boolean){
  const error=issue(id,playerOnly)
  if(error){notice(error);return}
  const a=s(),state=trip.state
  // Hold the original vehicle location until a successful beam handover.
  trip.cancel();a.afloat=false;state.flight='hover';state.velocity=0;auto=0
  // Keep a steady view along the incoming flight path, including a ship behind the driver.
  approachView.copy(xy(id)).sub(ship);approachView.y=0
  if(approachView.lengthSq()<32)approachView.set(Math.sin(state.yaw+1.08),0,Math.cos(state.yaw+1.08))
  else approachView.normalize().applyAxisAngle(T.Object3D.DEFAULT_UP,.51)
  job={id,passenger,playerOnly,stage:'approach',elapsed:0,speed:0,bank:0,height:0}
  sound.play('scan','vehicles',.44,.85)

 }
 function rendezvous(dt:number){
  const r=job
  if(!r||!dt)return
  const a=s(),state=trip.state,id=r.id,v=a.craft[id]
  if(r.stage==='rise'){
   ship.y+=Math.min(16*dt,Math.max(0,r.height-ship.y))
   p.copy(ship)
   if(ship.y>=r.height-.01){job=null;start(id,false,r.passenger)}
   return
  }
  const error=issue(id,r.playerOnly)
  if(error){abort(error);return}
  const at=xy(id),surface=id===1?waterAt(at.x,at.y,at.z):water(at.x,at.z)
  if(id===1){
   at.y=Math.max(at.y,surface)
   // Stay above the lip even if the ship is narrower than the shaft.
   outline(1,at.x,at.z,v.yaw,(x,z)=>{at.y=Math.max(at.y,h(x,z));return true})
  }
  const terrain=Math.max(floor(ship.x,ship.z,ship.y),water(ship.x,ship.z),
   ark.here()&&fort.overHull(ship.x,ship.z)?fort.root.position.y+fort.deck:-Infinity)
  const before={x:ship.x,y:ship.y,z:ship.z,yaw:state.yaw}
  let aligned=approachShip(r,state,ship,at,heading(id),terrain,dt)
  if(w.prospect.blocksHull('Kestrel',ship.x,ship.y,ship.z,state.yaw,before)){
   // A turn beside a pier can clip the inside wing before the first
   // forward step. Keep the climb, then retry the turn higher up.
   state.yaw=before.yaw
   ship.x=before.x;ship.z=before.z
   r.bank=r.speed=0;aligned=false
   if(ship.y<=before.y||w.prospect.blocksHull('Kestrel',ship.x,ship.y,ship.z,state.yaw,before)){
    ship.y=before.y
    abort('Approach blocked • move clear of the rock')
    return
   }
  }
  shipSpeed=r.speed
  trip.model.rotation.y=state.yaw
  trip.autobank(r.bank)
  if(state.ride==='ship'){p.copy(ship);state.view=state.yaw}
  if(r.stage==='approach'){
   if(!aligned)return
   r.stage='align';r.elapsed=0;auto=0
  }
  r.elapsed+=dt
  if(r.passenger&&Math.abs(drive)>.65)return
  if(!aligned||r.elapsed<.25)return
  if(id===1&&v.y<surface-.03){
   if(r.stage!=='surface'){r.stage='surface';sound.play('ballast','vehicles',.66)}
   v.y=Math.min(surface,v.y+dt*31)
   if(r.passenger)move(pt(v))
   if(v.y<surface-.03)return
   v.y=surface
   sound.play('splash','vehicles',.8,1.04,at,160);burst(at,.37)
  }
  job=null;shipSpeed=0;drive=0
  start(id,true,r.passenger,r.playerOnly)
 }
 function iRoof(id:number,at:T.Vector3){
  return id===1&&!liftOpening(at,s().craft[id].yaw,(x,z)=>
   w.caves.floor(x,z,at.y)<=at.y&&!Number.isFinite(w.caves.roof(x,at.y,z))&&
   !w.baseworks.blocked(x,at.y,z,.25,Math.max(0,h(x,z)-at.y)+29)&&
   (trip.planet!==6||!life.overhead(x,at.y,z)))
 }
 function waterAt(x:number,y:number,z:number){return w.baseworks.waterLevel(x,y,z,w.caves.level(x,y,z))}
 function clearView(v:T.Vector3){
  return !(ark.here()&&fort.overHull(v.x,v.z,4))&&(trip.away||track(v.x,v.z).d>12&&(Math.abs(v.z-damZ)>50||Math.abs(v.x-damX)>120))
 }
 function floor(x:number,z:number,y:number,targetY=y){
  if(y>=fieldAltitude)return Math.max(w.caves.floor(x,z,y),asteroidFloor(trip.planet,x,y+.1,z,trip.state.sky.asteroids))
  return Math.max(w.baseworks.floor(x,z,y),w.caves.floor(x,z,y),ark.floor(x,y,z,targetY),ark.here()&&fort.overHull(x,z)&&y>=fort.root.position.y+fort.deck-2?fort.root.position.y+fort.deck:-Infinity)
 }
 function dockClear(x:number,z:number){
  if(trip.away||Math.abs(z+2750)>18)return true
  const u=Math.abs(x-riverX(-2750))
  return u>11.1||(u<4.77&&z> -2765)
 }
 function validDrop(i:number,pos:T.Vector3,check=true,heading=trip.state.yaw){
  const aquatic=i<2
  const a=water(pos.x,pos.z),b=h(pos.x,pos.z)
  if(!clearView(pos))return false
  const kind=rover(i)
  if(kind){
   pos.y=b
   return groundFleet.bays.valid(kind,dropSite(pos,heading))
  }
  if(check&&groundFleet.close(pos.x,aquatic?a:b,pos.z,aquatic?10:5))return false
  if(check&&s().craft.some((_,j)=>i!==j&&here(j)&&overlaps(i,pos,heading,j,xy(j),s().craft[j].place===-2?fort.root.rotation.y:s().craft[j].yaw)))return false
  if(aquatic&&!outline(i,pos.x,pos.z,heading,(x,z)=>
   water(x,z)-h(x,z)>=(i===1?4:.85)&&dockClear(x,z)&&
   (!ark.here()||!fort.overHull(x,z,.2))&&(trip.away||track(x,z).d>10)&&
   !(trip.planet===6&&life.rock(x,a,z))))return false
  if(!aquatic)for(let n=0;n<12;n++){
   const r=i===4?12:4.4,x=pos.x+r*Math.cos(n*.524),z=pos.z+r*Math.sin(n*.524)
   if(aquatic||i===4){
    if(water(x,z)-h(x,z)<(i===1?4:i===4?2:.85))return false
   }else if(Math.abs(h(x,z)-b)>3||water(x,z)>h(x,z)+1||blocked(x,b,z,2,9))return false
  }
  if((aquatic||i===4)&&a-b<(i===1?4:1))return false
  if(w.prospect.blocksHull(i===4?'Kestrel':names[i],pos.x,aquatic||i===4?a:b,pos.z,heading))return false
  pos.y=aquatic||i===4?a:b
  return true
 }
 function clearCradle(){
  const q=home(0)
  if(ark.busy(q,8)||s().craft.slice(1).some((v,i)=>here(i+1)&&xy(i+1).distanceTo(q)<11))return false
  const start=xy(0)
  for(let i=1;i<=12;i++){
   const v=start.clone().lerp(q,i/12)
   if(h(v.x,v.z)>q.y+7||trip.planet===6&&life.rock(v.x,q.y+12,v.z))return false
  }
  return true
 }
 function recover(){
  if(!ark.here()||trip.state.sky.fortBay||trip.state.sky.flying||xy(0).distanceTo(home(0))>143){notice('Sail alongside the fortress');return}
  if(Math.abs(fort.speed())>.3||!clearCradle()||s().hydro.lock.pilot===0){notice('Stop the fortress and clear the cradle');return}
  drive=auto=0
  to={id:0,from:xy(0),target:home(0),load:false,board:false,t:0,launch:true,recover:true}
  sound.play('servo','vehicles',.56);notice('Tractor beam • X Cancel')
 }
 function launch(){
  const v=s().craft[0]
  if(!ark.here()||v.place!==-2)return
  if(trip.state.sky.fortBay||trip.state.sky.flying){notice('Land beside water first');return}
  if(Math.abs(fort.speed())>.3){notice('Stop the fortress before launching');return}
  const start=home(0)
  for(let d=14;d<=128;d+=5)for(let n=0;n<36;n++){
   const q=start.clone().add(new V(d*Math.cos(n*.17453),0,d*Math.sin(n*.17453)))
   if(!validDrop(0,q,true,Math.PI))continue
   to={id:0,from:start,target:q,load:false,board:true,t:0,launch:true};sound.play('servo','vehicles',.39);notice('Lowering Anchor • X cancel');return
  }
  notice('No clear water nearby • H to airlift the boat')
 }
 function dropIssue(id:number){
  const kind=rover(id)
  if((kind?groundFleet.bays.vehicle(kind):s().craft[id]).place!==-1)return 'Vehicle no longer aboard'
  const pos=ship.clone(),base=id<2?water(ship.x,ship.z):h(ship.x,ship.z)
  if(ship.y-base>(id<2?145:180))return 'Fly lower to deploy'
  if(!s().afloat&&ship.y-base<13)return 'Rise above 13 m'
  if(!validDrop(id,pos))return id<2?'Find deeper open water with room for the hull':'Find clear, level ground'
  return ''
 }
 function start(id:number,load:boolean,board:boolean,playerOnly=false){
  const error=load?issue(id,playerOnly):dropIssue(id)
  if(error){abort(error);return}
  const from=load?xy(id):ship.clone().add(new V(0,-3,0)),target=ship.clone()
  if(!load&&s().afloat){
   job={id,stage:'rise',height:ship.y+22,passenger:board,playerOnly:false,speed:0,bank:0,elapsed:0}
   s().afloat=false;trip.cancel();trip.state.flight='hover';trip.state.velocity=0;sound.play('lift','vehicles',.6)
   return
  }
  if(load)target.y-=4
  else if(!validDrop(id,target))return
  if(playerOnly)from.y+=id>=2?6:2
  const yaw=load?heading(id):trip.state.yaw
  if(w.prospect.blocksHull(playerOnly?'Pilot':names[id],target.x,target.y,target.z,yaw,from)){
   abort('Move clear of the rock before transfer')
   return
  }
  trip.cancel();trip.state.flight='hover';trip.state.velocity=0;s().afloat=false
  to={id,from,target,load,board,t:0,playerOnly}
  sound.play('scan','vehicles',.4,.84)
 }
 function beamStep(dt:number){
  const task=to
  if(!task||!dt)return
  const {id,load,board,from,target,playerOnly}=task
  const a=s(),v=a.craft[id],kind=rover(id)
  if(load){
   const error=issue(id,playerOnly)
   if(error){abort(error);return}
   if(!kind&&v.place===-2&&task.t<.7)from.copy(home(id))
   else if((kind||v.place!==-2)&&!playerOnly&&xy(id).distanceTo(from)>(kind?.5:6)){abort('Vehicle moved');return}
  }
  if(!load&&!task.launch&&!validDrop(id,target)){abort('Site changed • cargo retained');return}
  if(task.recover&&(!clearCradle()||Math.abs(fort.speed())>.3||home(0).distanceTo(target)>2)){abort('Cradle obstructed');return}
  task.t+=dt
  if(task.t<1.5)return
  to=null;beam.visible=false
  if(kind){
   if(w.prospect.blocksHull(kind,target.x,target.y,target.z,load?heading(id):trip.state.yaw,from)){
    abort('Site changed • transfer cancelled');return
   }
   groundFleet.bays.transfer(kind,load?null:dropSite(target,trip.state.yaw))
   if(board)groundSeat(load?null:kind)
   notice((load?'Secured • ':'Deployed • ')+kind)
   sound.play(load?'click':'mech','vehicles',.69,.85)
   if(!load||!board)save()
   return
  }
  if(task.recover){
   v.place=-2;a.pilot=-1;drive=auto=0;move(fort.toWorld(-31,fort.deck,30))
   sound.play('skylock','vehicles',.49);notice('Anchor secured');save();return
  }
  if(task.launch){
   if(v.place!==-2||home(id).distanceTo(from)>1||!validDrop(id,target,true,Math.PI)){abort('Launch cancelled • site changed');return}
   v.place=trip.planet;pose(v,target);v.yaw=Math.PI;seats(0);sound.play('splash','vehicles',.6);notice('Launched! F follows the river');return
  }
  if(load){
   if(playerOnly)settle(id)
   else v.place=-1
   a.pilot=-1
   if(board)trip.board()
   notice((playerOnly?'Parked here • ':'Secured • ')+fleetNames[id])
  }else{
   if(v.place!==-1||!validDrop(id,target)){abort('Transfer cancelled • site changed');return}
   v.place=trip.planet;pose(v,target);v.yaw=trip.state.yaw
   if(board)seats(id)
   else notice('Deployed • '+names[id])
  }
  sound.play(load?'click':id<2?'splash':'mech','vehicles',.69,.85)
  if(load||!board)save()
 }
 function drawBeam(transfer=to){
  const to=transfer
  beam.visible=!!to;passengerModel.visible=false
  if(!to)return
  const {id,from,target}=to
  const f=clamp(to.t/1.5,0,1)
  const at=from.clone().lerp(target,f*f*(3-2*f))
  if(to.launch){
   const u=T.MathUtils.smoothstep(f,.24,.72),top=Math.max(from.y+17,target.y+11)
   at.lerpVectors(from,target,u)
   at.y=T.MathUtils.lerp(from.y,top,T.MathUtils.smoothstep(f,0,.24))
      +(target.y-top)*T.MathUtils.smoothstep(f,.72,1)
  }
  const hook=to.recover?target:to.launch?from:ship,end=hook.clone().sub(at)
  beam.scale.y=end.length()
  beam.position.copy(at).lerp(hook,.5);beam.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP,end.normalize())
  const kind=rover(id)
  const m=kind?groundFleet.bays.model(kind):to.playerOnly?passengerModel:machines[id].root;m.visible=true;m.position.copy(at)
  if(kind)m.rotation.y=(to.load?heading(id):trip.state.yaw)+Math.PI
  else if(to.recover)m.rotation.y=T.MathUtils.lerp(yaw,fort.root.rotation.y,f)
  else if(to.launch)m.rotation.y=fort.root.rotation.y+(Math.PI-fort.root.rotation.y)*T.MathUtils.smoothstep(f,.26,.71)
  else if(!to.load)m.rotation.y=trip.state.yaw
 }
 function inRange(i:number){
  if(!here(i))return false
  const v=xy(i)
  return (i===1&&v.y<water(v.x,v.z)-1)?distanceXZ(ship,v)<=115&&ship.y-water(v.x,v.z)<=115:v.distanceTo(ship)<=115
 }
 function panel(){
  const a=s(),id=a.pilot,state=trip.state
  if(book==='full')return transportPanel('Heavy hold full',counts(state),[['Leave this vehicle here?',[
   {name:names[id],detail:'The ship can collect just you. Find your vehicle again in Fleet.',choices:[
    {code:'park',label:'Park '+names[id]+' here and pick me up'},{code:'stay',label:'Keep driving'}]}]]])
  const nearby:Card[]=[],aboard:Card[]=[]
  let ground=0
  for(let i=0;i<names.length;i++){
   if(i===4)continue
   const name=names[i],kind=rover(i),v=kind?groundFleet.bays.vehicle(kind):a.craft[i]
   if(v.place===-1){
    if(kind)ground++
    const reason=dropIssue(i)
    aboard.push({name,detail:i<2?'Open water':'Level ground',choices:[{code:'drop'+i,label:'Deploy',reason},{code:'board'+i,label:'Deploy and board',reason}]})
   }else if(inRange(i)){
    const at=xy(i),sub=i===1&&at.y<water(at.x,at.z)-1
    nearby.push({name,detail:(v.place===-2?'Fortress deck · ':'')+Math.round(at.distanceTo(ship)/5)*5+' m',choices:[
     {code:'load'+i,label:sub?'Surface and pick up':'Pick up',reason:issue(i)}]})
   }
  }
  const other=state.bravo?'Alpha':'Bravo'
  state.reserve?.machines.forEach((v,i)=>{
    if(v.place===-1)aboard.push({name:names[i?3:0]+' • '+other,detail:'Tab then F to transfer crew for deployment',choices:[]})
  })
  if(state.reserve?.stowed!=null)aboard.push({name:'ATV '+(state.reserve.stowed+1)+' • '+other,detail:'Tab then F to transfer crew to drive out',choices:[]})
  return transportPanel(trip.shipName()+' transport',counts(state)+' · Ground '+ground+'/'+garageKinds.length,[['In tractor range',nearby],['On board',aboard]])
 }
 function choose(code:string){
  if(/^Digit[1-9]$/.test(code))code=el('book-content').querySelectorAll<HTMLButtonElement>('button')[+code.slice(-1)-1]?.dataset.command||''
  if(book==='full'){
   if(code==='park'){closeBook();beginPickup(s().pilot,true,true)}
   if(code==='stay')closeBook()
   return
  }
  if(!/^(load|board|drop)[0-35-7]$/.test(code))return
  const id=Number(code.slice(-1))
  closeBook()
  if(code.startsWith('load')){
   if(!inRange(id)){notice('Move within tractor range');return}
   beginPickup(id,false,false)
  }else start(id,false,code.startsWith('board'))
 }
 function quick(n:number){
  if(trip.state.sky.dispatch||trip.state.sky.level||trip.state.sky.route||trip.state.sky.portal||ark.inHall()||n>=4&&(!ark.local()||trip.state.sky.shipBay||n===7&&!ark.here())){notice('Use the lift or recall your ship first');return}
  const a=s()
  if(n<4&&n>=0){
   if(!here(n)){notice('This vehicle is elsewhere');return}
   if(n===0&&a.craft[n].place===-2){
    if(issue(n)){notice(issue(n));return}
    if(trip.state.ride!=='ship')trip.board()
    beginPickup(n,false,false);return
   }
   seats(n);return
  }
  if(n===4||n===5||n===6||n===7||n===8){
   if(trip.away&&!(trip.planet===6&&(n===5||n===6))){notice('Choose Home on the star map');return}
   const at=[new V(damX,64,damZ-102),trip.away?new V(42,41,271):new V(660,40,4730),new V(42,60,62),home(0),new V(42,72,62)][n-4]
   approach(at)
   if(n===4||n===5){trip.state.view=trip.state.yaw=Math.PI;trip.state.pitch=-.46}
   save()
  }
 }
 function approach(at:T.Vector3){
  const state=trip.state
  trip.cancel();s().pilot=-1;s().afloat=false;state.ride='ship';state.flight='hover';state.velocity=0
  const c=state.carrier
  if(c.slot>=0&&!c.stowed){s().atvs[c.slot]=trip.planet;c.slot=-1}
  ship.copy(at);ship.y=Math.max(ship.y,h(ship.x,ship.z)+34,water(ship.x,ship.z)+28,floor(ship.x,ship.z,100)+32)
  move(ship);w.prepare(ship.x,ship.z);auto=drive=0
 }
 function closeBook(){
  book=lastBook=''
  el('ocean-book').hidden=true
 }
 function action(code:string,mode:string,angle:number,lookPitch=0){
  const a=s(),id=a.pilot,state=trip.state
  if(book&&(code==='Escape'||code===book)){
   closeBook();sound.play('menu','interface',.33,.79);return true
  }
  if(trip.menu||trip.warping||state.rescue||state.sky.route==='ship'||state.sky.piloting)return false
  if(state.sky.dispatch&&code==='KeyX')return false
  if(book==='Tab'&&code==='KeyF'){closeBook();trip.transferCrew();return true}
  if(book==='Tab'&&code==='KeyG'){book='KeyG';lastBook='';sound.play('menu','interface',.39);return true}
  if(book==='KeyG'&&code!=='Tab'){
    if(groundFleet.choose(code))closeBook()
    return true
  }
  if(!book&&code!=='Tab'&&ark.inHall()&&id<0&&(!state.ride||code==='KeyL'||code==='KeyH'))return false
  if(to||job){
   if(code==='KeyX'||code==='KeyY'){abort();if(code==='KeyY'&&mode!=='rover')rescue()}
   else if(job?.stage==='approach'&&job.id===0&&code==='KeyK')a.views^=1
   return true
  }
  if(book==='KeyH'||book==='full'){choose(code);return true}
  if(code==='KeyN'||code==='Tab'){
   sound.play('menu','interface',.39);book=code;return true
  }
  if(book){
   if(book==='Tab'&&code==='KeyP'){
    closeBook()
    if(mode==='explore'&&!state.ride&&id<0&&!state.sky.piloting)trip.key('PlacePad')
    else notice('Step out to place a portal')
    return true
   }
   if(book==='Tab'&&/^Digit[1-9]$/.test(code)){
    closeBook()
    if(mode!=='explore'||state.ride==='train'||id>=0||a.hydro.lock.phase&&id!==-1){notice('Step out or Y to board the ship first');return true}
    quick(+code.slice(-1)-1)
   }
   return true
  }
  if(!trip.away&&['Backslash','KeyU','KeyO'].includes(code)&&mode!=='build'){dock.key(code,a,p.z);save();return true}
  if(mode==='fortress'&&code==='KeyH'){notice('Leave the controls • H from the deck');return true}
  if(mode==='rover'&&code==='KeyC'){
   const kind=groundFleet.state().rider
   if(kind)beginPickup(5+garageKinds.indexOf(kind),true,false)
   return true
  }
  if(mode!=='explore'||state.ride==='train')return false
  if(state.ride==='ship'){
   if(code==='KeyK'){a.cockpit=!a.cockpit;sound.play('click','vehicles',.41,a.cockpit?.84:1.21);return true}
   if(code==='KeyH'){
    if(state.flight==='park'&&trip.obstructed())notice('ATV '+trip.blocker()+' blocks the ramp • reverse it clear')
    else if(trip.closing||trip.descending||trip.pickup||a.afloat&&ship.y>water(ship.x,ship.z)+.5)notice('Wait for the ship to settle')
    else {book='KeyH';sound.play('menu','interface',.45)}
    return true
   }
   if(a.afloat){
    if(code==='Space'){a.afloat=false;state.flight='hover';sound.play('lift','vehicles',.64);sound.play('paddle','vehicles',.53,.7);ship.y+=4;return true}
    if(code==='KeyE'){
     if(ship.y>water(ship.x,ship.z)+.5){notice('Wait for the floats to settle');return true}
     // Leave clear of both floats and the stern ramp, within boarding range.
     for(const [x,z] of [[0,16],[9,14],[-9,14],[18,0],[-18,0]]){
       const at=new V(x,0,z).applyAxisAngle(T.Object3D.DEFAULT_UP,state.yaw).add(ship)
       const surface=water(at.x,at.z)
       at.y=surface-1.22
       if(Math.abs(surface-ship.y)>1||floor(at.x,at.z,at.y)>at.y-.3||
          blocked(at.x,at.y,at.z,.44,2)||nearby(at,4)>=0)continue
       state.ride='';move(at);sound.play('splash','vehicles',.5,.94)
       notice('Q Dive • Space Rise • E Board');save();return true
     }
     notice('Exit blocked • move to deeper water');return true
    }
    if(['KeyL','KeyV'].includes(code)){notice('Floating • Space to lift off');return true}
   }
   if(code==='KeyL'&&ship.y<1500&&!a.afloat&&state.flight!=='park'&&water(ship.x,ship.z)>h(ship.x,ship.z)+1&&(!ark.here()||!fort.overHull(ship.x,ship.z,6))){
    const q=ship.clone()
    if(!validDrop(4,q)){sound.play('menu','interface',.38,.62);notice('Move to clear, deeper water');return true}
    trip.cancel();state.flight='park';state.velocity=0;a.afloat=true;sound.play('servo','vehicles',.56,.79);save();return true
   }
   return false
  }
  if((id===4||id===-1)&&trip.inPickupZone()){
   if(code==='KeyC'){trip.hail(id===4?yaw:angle);return true}
   if(code==='KeyX'&&trip.orbitalPickup)return trip.key(code)
   if(id===4&&code==='KeyE'&&trip.boardingRange()){drive=0;trip.board();return true}
  }
  if(id===-1){
   if(waterAt(p.x,p.y,p.z)<p.y+.65&&(code==='KeyJ'||code==='Space'&&time-lastJump<.36)){
    if(a.bootSurface){
     move(pt(releaseBoot(p,a.bootSurface)))
     a.bootSurface=undefined;a.pilot=4;drive=0;state.laser=false;yaw=angle;pitch=lookPitch
     sound.play('boost','vehicles',.37,1.5);return true
    }
    const lift=Math.min(1.9,w.caves.roof(p.x,p.y,p.z)-p.y-1.8)
    if(lift<=0){notice('Not enough jetpack clearance');return true}
    a.pilot=4;drive=0;state.laser=false;yaw=angle;pitch=lookPitch
    if(p.y<fieldAltitude||!obstacle(p.x,p.y+lift,p.z,4))p.y+=lift
    sound.play('boost','vehicles',.37,1.5);return true
   }
   if(code==='Space')lastJump=time
   if(code==='KeyH'&&ark.here()&&fort.aboard(p)){launch();return true}
   const i=nearby(p,10)
   if(code==='KeyE'&&i>=0){seats(i);return true}
   return false
  }
  if(code==='KeyH'&&id===0){recover();return true}
  if(code==='KeyY'){rescue();return true}
  if(code==='KeyP'){if(id<4)beginPickup(id,true,true);else rescue();return true}
  if(code==='KeyK'&&id!==1&&id<4){a.views^=1<<id;sound.play('click','vehicles',.42);return true}
  if(a.hydro.lock.pilot===id)return true
  if(code==='KeyC'){rescue(id<4);return true}
  if(id===4&&(code==='KeyJ'||code==='KeyE')){a.pilot=-1;move(p);return true}
  if(id<2&&code==='KeyF'){
   if(auto){sound.play("click");auto=0}
   else if(!id&&!trip.away){sound.play('menu');auto=1;subDir=Math.cos(yaw)>0?-1:1}
   else if(id===1&&trip.planet===6&&life.target>=0){sound.play('scan');auto=2}
   else notice('Use WASD to explore here')
   return true
  }
  if(code==='KeyR'&&id===1){life.scan();return true}
  if(code==='KeyE'&&id!==4){
   if(id===1&&life.held){notice('Guardian hold • wait a moment');return true}
   if(id===1&&life.collect>=0){
    const k=15+life.collect
    if(state.cargo.length>=3){sound.play('menu','interface',.4,.6);notice('Full cargo • deliver at Home')}
    else if(trip.finds[k].visible){state.cargo.push(k);trip.refresh();auto=0;notice('Found! '+relicNames[k]);sound.play('reward','interface',.65);save()}
    return true
   }
   if(!trip.away&&dock.key(code,a,p.z)){auto=0;return true}
   leave();return true
  }
  if(id>=2&&id<4&&/^Digit[123]$/.test(code)){a.mode=Number(code.slice(-1))-1;sound.play('servo','vehicles',.32,1.24);notice(modes[a.mode])}
  return true
 }
 function fire(){
  const a=s(),id=a.pilot
  if(![0,1,2,3,4].includes(id)||to||book||job)return
  if(id===1||id===4){
    const origin=p.clone()
    origin.y+=id===1?1.1:1.6
    plasma.send({family:'wingorb',origins:[origin],target:plasma.aim(),speed:420,size:.64,radius:18,depth:11,
      submerged:id===1&&origin.y<water(origin.x,origin.z)},.62)
    return
  }
  const boat=id===0,arc=!boat&&a.mode===2,heavy=!boat&&a.mode===1
  const target=plasma.aim()
  const origin=(x:number,y:number,z:number)=>machines[id].pose.localToWorld(new V(x,y,z))
  const origins=boat?[origin(0,3.19,-7.54)]:arc?Array.from({length:6},()=>origin(3.55,6.2,-3)):
    (heavy?[1]:[-1,1]).map(k=>origin(k*3.55,6.2,-3))
  plasma.send({family:boat?'anchororb':'titanorb',origins,target,speed:boat?330:arc?64:heavy?255:360,
   size:boat?.84:arc?.42:heavy?1.38:.8,radius:boat?12:heavy?46:9,depth:heavy?28:5,arc,
   ignite:(x,z,y)=>{if(!fort.overHull(x,z,5))w.fires.arc(x,y,z)}},arc?.44:.82)
 }
 function plant(x:number,z:number){
  const y=h(x,z)
  return water(x,z)<y&&(!trip.away?['Woodland','Grasslands'].includes(biome(x,z))&&track(x,z).d>19&&!fort.overHull(x,z,5):trip.planet===5)&&Math.abs(h(x-3,z)-y)<1.7&&w.grows(x,z)
 }
 function ignite(x:number,z:number,origin=[x,z]){
  if(!plant(x,z)||s().burns.length>=50||Math.hypot(x-origin[0],z-origin[1])>11||s().burns.some(b=>b.place===trip.planet&&Math.hypot(x-b.x,z-b.z)<3))return
  s().burns.push({x,z,t:0,place:trip.planet,origin});sound.play('flare','environment',.32,1.2,{x,z},85,.78)
 }
 function mote(x:number,y:number,z:number,r:number,t:number,d:number,c:number){
  if(fx.count>=950)return
  dummy.position.set(x,y,z);dummy.scale.set(r,t,d);dummy.updateMatrix()
  fx.setColorAt(fx.count,colour.set(c));fx.setMatrixAt(fx.count++,dummy.matrix)
 }
 function smoke(dt:number,low:boolean){
  const a=s(),id=a.pilot
  fx.count=0
  for(const b of a.burns){
   if(b.place!==trip.planet&&b.place!==0)continue
   const old=b.t;b.t+=dt
   if(b.place!==trip.planet)continue
   const y=h(b.x,b.z)
   if(water(b.x,b.z)>y){if(old<9)sound.play('ballast','environment',.36,1.2,b,110,.65);b.t=Math.max(b.t,10)}
   if(b.t<9&&Math.floor(b.t/2)>Math.floor(old/2)){
    const k=hash(Math.round(b.x*10),Math.floor(b.t),w.seed())*6.28
    ignite(b.x+4*Math.cos(k),b.z+4*Math.sin(k),b.origin)
   }
   w.fires.legacy(b)
  }
  a.burns=a.burns.filter(b=>b.t<160)
  if(id>=2&&id<4&&p.y>floor(p.x,p.z,p.y)+.55){
   for(const side of [-1,1])for(let j=0;j<(low?12:45);j++){
    const f=(time*2.7+hash(j,side,47))%1
    const d=1.53+.94*f,local=new V(side*d+Math.cos(j*6.13)*.38,4.41-f*6.92,2.5+f)
    local.applyAxisAngle(T.Object3D.DEFAULT_UP,yaw).add(p)
    const r=(1-f)*.3
    mote(local.x,local.y,local.z,r,r*2.5,r,local.y<water(local.x,local.z)+.7?0xbcfffd:j%3===0?0xfff9b0:0xff7015)
   }
  }
  if(job?.stage==='surface'){
   const q=xy(1)
   for(let k=0;k<(low?10:32);k++){
    const f=(time*.63+k*.139)%1
    mote(q.x+Math.cos(k)*2,q.y+1-f*9,q.z+Math.sin(k)*3,.16,.26,.16,0xb5f8ff)
   }
  }
  if(id===0||id===1&&p.y>water(p.x,p.z)-2||id>=2&&id<4&&Math.abs(water(p.x,p.z)-p.y)<6){
   const power=clamp(Math.abs(drive)*.045,0,1)
   for(let j=0;j<(low?30:105)*power;j++){
    const f=(hash(j,7,6)+time*.82)%1,k=j%2?-1:1
    const q=new V(k*((id===0?3.38:2.75)+5*f),0,(drive<0?-1:1)*(20*f-(id===0?6:3))).applyAxisAngle(T.Object3D.DEFAULT_UP,yaw).add(p)
    const level=water(q.x,q.z)
    if(level>h(q.x,q.z))mote(q.x,level+.07+Math.sin(f*Math.PI*2)*.43,q.z,.17+f*.3,.18,.26,0xc0fff9)
   }
  }
  if(fx.count){fx.instanceMatrix.needsUpdate=true;fx.instanceColor!.needsUpdate=true}
 }
 function obstacle(x:number,y:number,z:number,id:number){
  if(trip.planet===6&&id===1&&life.rock(x,y,z))return true
  if(!trip.away){
   if(Math.abs(z-damZ)<(Math.abs(x-damX)<22?42:17)&&Math.abs(x-damX)<128&&y<35)return true
   const t=track(x,z)
   if(t.d<11&&y>t.y-9&&y<t.y+12)return true
   if(t.d<6&&Math.abs(x-riverX(z))>48&&y<t.y&&Math.abs((Math.abs(x+8)%32)-16)>10)return true
  }
  return blocked(x,y,z,id===4?.39:2,id===4?1.75:8)
 }
 function spaceWalk(x:number,z:number,vy:number,angle:number,forward:number,right:number,fast:boolean,dt:number,jump:boolean){
  const a=s()
  if(p.y<fieldAltitude||a.pilot!==-1||trip.state.ride){a.bootSurface=undefined;return}
  const to=a.bootSurface?p:{x,y:p.y+vy*dt,z}
  const result=bootStep(trip.planet,trip.state.sky.asteroids,p,to,a.bootSurface,
    {yaw:angle,move:forward,strafe:right,boost:fast,lift:Number(jump),jet:false,vy},dt)
  a.bootSurface=result?.bootSurface
  if(result?.jet){
   a.pilot=4;drive=0;trip.state.laser=false;yaw=angle;pitch=-.17
   sound.play('boost','vehicles',.37,1.5)
  }
  return result
 }
 function pilot(dt:number,keys:Set<string>){
  const a=s(),id=a.pilot,v=a.craft[id],lock=a.hydro.lock
  const coasting=job?.stage==='align'&&id===0
  const down=(c:string)=>Number(!coasting&&keys.has(c)),go=down('KeyW')-down('KeyS'),boost=down('ShiftLeft')||down('ShiftRight')
  let rise=down('Space')-down('KeyQ'),side=down('KeyD')-down('KeyA')
  if(id===-1||to||trip.menu||book)return
  if(job&&job.stage!=='approach'&&!coasting){
   drive=T.MathUtils.damp(drive,0,4.6,dt)
   return
  }
  if(lock.pilot===id){move(pt(v));yaw=v.yaw;drive=0;lockWas=true;return}
  if(lockWas){lockWas=false;if(v)move(pt(v))}
  if(life.held&&id===1)return
  if(go||rise||side){if(auto)sound.play('click','interface',.28,.73);auto=0}
  const ground=floor(p.x,p.z,p.y),surface=id===1?waterAt(p.x,p.y,p.z):water(p.x,p.z),air=p.y>ground+.5
  let speed=[boost?65:28,boost?54:19,air?46:13,air?46:13,boost?43:20][id]*go
  if(id<2){yaw-=side*dt*1.48;side=0}
  if(auto===1){
   if(Math.abs(p.z-damZ)<112&&Math.sign(damZ-p.z)===subDir&&!a.hydro.repair){dock.key('KeyE',a,p.z);return}
   if(p.z>4800&&subDir>0||p.z< -3075&&subDir<0){auto=0;sound.play('menu');notice('Arrived • turn around for return')}
   else{
     // The old centreline went through Bubble's closed-end berth on the return trip.
     const ahead=p.z+subDir*24
     const bypass=1-T.MathUtils.smoothstep(Math.abs(ahead+2750),49,163)
     const lane=T.MathUtils.lerp(riverX(ahead),riverX(-2750)+35,bypass)
     yaw=Math.atan2(p.x-lane,-subDir*24);speed=55
    }
  }
  if(auto===3&&iRoof(id,p)){auto=0;sound.play('menu','interface',.4,.61);notice('Move out from under the arch • P for rescue')}
  if(auto===3){rise=1;if(p.y>=surface-.65){auto=0;rescue(true);return}}
  if(auto===2){
   if(life.target<0)auto=0
   else{
    const goal=trip.finds[15+life.target].position,d=Math.hypot(goal.x-p.x,goal.z-p.z)
    yaw=Math.atan2(p.x-goal.x,p.z-goal.z);pitch=clamp(Math.atan2(goal.y-p.y,d),-.7,.55)
    speed=clamp((d-7)*2,0,46)
    rise=clamp((Math.max(goal.y+1.5,h(p.x,p.z)+4.5)-p.y)*.4,-1,1)
    if(p.distanceTo(goal)<9){auto=0;speed=drive=0;sound.play('menu','interface',.43,1.28);notice('Treasure within reach • E')}
   }
  }
  const jet=id===4?jetMotion({yaw,pitch,move:go,strafe:side,lift:rise,boost},dt):undefined
  if(jet&&Number.isFinite(w.cutSpeed)){
   const k=Math.min(1,w.cutSpeed*dt/Math.max(1e-8,Math.hypot(jet.dx,jet.dz,jet.climb)))
   jet.dx*=k;jet.dz*=k;jet.climb*=k
  }
  const grip=id>=2&&!jet&&!air?w.grip(p.x,p.y,p.z):1
  side*=grip
  drive+=(speed-drive)*Math.min(1,dt*(id===0?3:8)*grip)
  if(Number.isFinite(w.cutSpeed)){
    drive=clamp(drive,-w.cutSpeed,w.cutSpeed)
    side=clamp(side,-w.cutSpeed/16,w.cutSpeed/16)
  }
  const drift=id<2&&!job&&!auto?w.motion.current(p.x,p.y,p.z):{u:0,v:0}
  const x=p.x+(jet?.dx??dt*(drift.u+side*16*Math.cos(yaw)-drive*Math.sin(yaw)))
  const z=p.z+(jet?.dz??dt*(drift.v-side*16*Math.sin(yaw)-drive*Math.cos(yaw)))
  const ceiling=jet&&p.y>1000?Math.min(Math.max(orbitCeiling,p.y),ark.ceiling(x,p.y+jet.climb,z)-1.75):315
  if(jet&&p.y>=fieldAltitude){
   // Sweep the unclamped jet step so a helmet approaching from below can
   // touch the actual rock before a world-up floor or roof intervenes.
   const to={x,y:Math.min(ceiling,p.y+jet.climb),z}
   const result=bootStep(trip.planet,trip.state.sky.asteroids,p,to,undefined,
     {yaw,move:go,strafe:side,lift:rise,boost:!!boost,jet:true},dt)
   if(result){
    if(result.bootSurface){
     a.pilot=-1;a.bootSurface=result.bootSurface;drive=0
     move(pt(result));ark.face(yaw,pitch);save()
    }else p.copy(result)
    return
   }
  }
  const bed=floor(x,z,p.y,p.y+(jet?.climb??0)),wet=id===1||id===4?waterAt(x,p.y,z):water(x,z)
  let y=p.y
  if(id===0)y=wet
  if(id===1&&rise<0&&surface-ground<3.2)notice('Too shallow to dive')
  if(id===1)y=clamp(y+rise*dt*(boost||auto?34:11),bed+2.37,wet)
  if(id>1){
   const groundLevel=Math.max(bed,id===4?wet:wet-5)
   if(jet)y+=jet.climb
   else if(rise||air)y+=dt*rise*29
   else y=groundLevel
   y=clamp(y,groundLevel,ceiling)
   if(id<4&&rise>0&&p.y-ground<6&&ground===h(p.x,p.z))ignite(p.x,p.z)
  }
  // Don't climb the overburden when the next column is solid. The
  // stationary vertical fallback below still lets the pilot dive.
  const blockedRise=(id===1||id===4)&&y>p.y+Math.max(.55,(jet?.climb??dt*34)+.01)
  let fail=blockedRise||w.baseworks.blocked(x,y,z,2,3)||id===0&&wet-bed<.75||id===1&&wet-bed<3.2||id>1&&bed>p.y+1.25&&rise<=0
  if(id<2){
   const clear=sweep(id,p,v.yaw,x,z,yaw,(xx,zz,u,v)=>{
    const bottom=w.caves.floor(xx,zz,y),depth=(id===1?waterAt(xx,y,zz):water(xx,zz))-bottom
    if(depth<(id===1?2.13:.77)||!dockClear(xx,zz))return false
    if(ark.here()&&fort.overHull(xx,zz,.15)||!trip.away&&Math.abs(zz-damZ)<34&&Math.abs(xx-damX)<128)return false
    if(id===1){
     const keel=Math.abs(u)>2.5?1.54:Math.abs(v)>5.51?1.53:2.11
     if(bottom+keel>p.y+Math.max(.55,dt*34+.01))return false
     y=Math.max(y,bottom+keel)
     if(y+2>w.caves.roof(xx,y,zz)||y>waterAt(xx,y,zz)||trip.planet===6&&life.rock(xx,y,zz))return false
    }
    return true
   })
   if(!clear||id===1&&trip.planet===6&&!outline(id,x,z,yaw,(u,v)=>!life.rock(u,y,v))){
    fail=true
    if(v)yaw=v.yaw
    if(Math.abs(drive)>.45&&time>warning){notice('Clearance low • reverse or C to recover');warning=time+3}
   }
  }
  // The former centre probe could clear an opening narrower than a pod
  // or shorter than a Titan. Sweep the complete body, including turns.
  if(v&&w.prospect.blocksHull(names[id],x,y,z,yaw,v)){
   yaw=v.yaw
   fail=true
  }
  if(!fail&&!obstacle(x,y,z,id)){
   if(jet&&jet.climb<0&&y<=Math.max(bed,wet)+.04){move(new V(x,y,z));a.pilot=-1;save();return}
   if(id<2&&Math.abs(drive)>.02&&p.y>=surface-3){
    const travel=Math.abs(drive)*dt
    if(w.fluids().owns(p.x,p.z))w.fluids().disturb(p.x,p.z,travel)
    else if(!trip.planet)w.displace(p.x,p.z,yaw,travel*.04)
   }
   p.set(x,y,z)
  }
  else{
   drive=0
   const vertical=clamp(p.y+(jet?.climb??rise*dt*18),ground+(id===1?2.37:0),id===1?surface:ceiling)
   if((id>1||id===1&&surface>ground+2.37&&outline(id,p.x,p.z,yaw,(x,z)=>
    vertical>=w.caves.floor(x,z,p.y)+2.11&&vertical+2<=w.caves.roof(x,p.y,z)&&vertical<=waterAt(x,p.y,z)&&(trip.planet!==6||!life.rock(x,vertical,z))))&&!obstacle(p.x,vertical,p.z,id)&&
    (!v||!w.prospect.blocksHull(names[id],p.x,vertical,p.z,yaw,v)))p.y=vertical
   if(auto===1&&!a.hydro.repair)auto=0
  }
  if(v){pose(v,p);v.yaw=yaw}
  if(trip.away){
   const i=Math.floor((p.x+9216)/1152)+16*Math.floor((p.z+8448)/1056)
   if(Math.abs(p.x)<9216&&Math.abs(p.z)<8448&&!trip.state.visited.includes(i))trip.state.visited.push(i)
  }
 }
 function reset(){
  outside=0
  wake.clear();warning=0;to=null;job=null;shipSpeed=0;beam.visible=false;passengerModel.visible=false;closeBook();previous=s();auto=drive=0;life.reset();lockWas=false;lastJump=-1
  const id=s().pilot
  if(id>=0&&id<4){move(xy(id));yaw=s().craft[id].yaw}
  pitch=-.18
 }
 function step(dt:number,keys:Set<string>,waterDt=dt){
  const a=s(),d=a.hydro,state=trip.state
  if(previous!==a)reset()
  if(book||trip.menu)waterDt=dt=0
  time=w.weatherTime()
  dock.step(a,trip.planet,dt,waterDt)
  if(state.dock>=0)a.afloat=false
  if(a.afloat&&ark.local()){
   const q=ship.clone()
   if(state.flight!=='park'||!validDrop(4,q,false)){a.afloat=false;state.flight='hover';ship.y=Math.max(ship.y,h(ship.x,ship.z)+9)}
   else {const target=q.y+.11*Math.sin(time*1.5),gap=ship.y-target
    if(gap>.25&&gap<=dt*101+.25)sound.play('splash','vehicles',.65,.88)
    ship.y=gap>.25?Math.max(target,ship.y-101*dt):target
   }
   if(state.ride==='ship')p.copy(ship)
  }
  if(!trip.away&&d.repair>0&&shield!==Math.ceil(d.repair/10)){shield=Math.ceil(d.repair/10);sound.play('scan','interface',.47,.63,{x:damX,z:damZ},800,1,true);notice('Flood warning • repairs '+Math.ceil(d.repair)+' s')}
  pilot(dt,keys)
  rendezvous(dt)
  beamStep(dt)
  for(const [i,v] of a.craft.entries()){
   if(!here(i)||v.place===-2||a.pilot===i||d.lock.pilot===i)continue
   if(i===0)v.y=Math.max(water(v.x,v.z),h(v.x,v.z))
   if(i===1)v.y=Math.max(w.caves.floor(v.x,v.z,v.y)+2.25,Math.min(waterAt(v.x,v.y,v.z),w.caves.roof(v.x,v.y,v.z)-2,v.y===22?reservoir(d):v.y))
   if(i>1)v.y=floor(v.x,v.z,v.y)
  }
 }
 // Follow one uninterrupted exterior shot across approach, surfacing and
 // beam handover. Frame the two ends even when the pilot switches seats.
 function tractorView(){
  const i=(to??job)!.id,rising=job?.stage==='rise'
  const at=rising?ship.clone():to?.recover?to.from:to?.launch?to.target:to?.load||job?xy(i):to!.target
  const hook=to?.recover?to.target:to?.launch?to.from:ship
  if(rising)at.y=i<2?water(at.x,at.z):h(at.x,at.z)
  const towards=!rising&&(job||to?.load)?approachView:new V(Math.sin(trip.state.yaw+1.08),0,Math.cos(trip.state.yaw+1.08))
  const deep=i===1?T.MathUtils.smoothstep(water(at.x,at.z)-at.y,3,32):0
  const span=Math.min(180,Math.abs(at.y-hook.y))
  const half=Math.tan(cam.fov*Math.PI/360)
  const dist=to?.launch?Math.max(58,distanceXZ(at,hook)*1.2):Math.max(54,20/(half*cam.aspect),(span*.5+12)/half+9)
  tractorEye.copy(at)
  if(to?.launch)tractorEye.lerp(hook,.5)
  tractorEye.addScaledVector(towards,T.MathUtils.lerp(dist,26,deep))
  tractorEye.y+=to?.launch?22:T.MathUtils.lerp(clamp(.42*span+5,12,85),8,deep)
  tractorEye.y=Math.max(tractorEye.y,h(tractorEye.x,tractorEye.z)+1.8)
  // Ease from an underwater follow to the angular midpoint as Bubble surfaces.
  tractorRay.copy(at).sub(tractorEye).normalize().addScaledVector(hook.clone().sub(tractorEye).normalize(),1-deep).normalize()
 }
 function render(dt:number,active:boolean,low:boolean,quiet:boolean,steady=quiet,exploring=true,driver?:import('./driving').Drive){
  const a=s(),id=a.pilot,shipRide=trip.state.ride==='ship'
  const pilotView=id>=0&&id<4&&id!==1&&!!(a.views&(1<<id))
  if(!active||trip.menu||book)dt=0
  if(viewPlanet!==trip.planet){viewPlanet=trip.planet;outside=0}
  const watching=!!to||!!job,seatView=shipRide&&a.cockpit||id===1||pilotView
  outside=clamp(outside+dt*(watching?1/.5:-1/.65),0,1)
  const blend=T.MathUtils.smoothstep(outside,0,1)
  let inside=seatView&&blend<.035
  if(!active)dock.step(a,trip.planet,0)
  const closeChase=shipRide&&!inside&&!watching&&trip.state.flight==='hover'&&cam.position.distanceTo(ship)<24
  trip.model.visible=ark.local()&&!(shipRide&&inside)&&!closeChase&&!(trip.state.dock>=0&&!fort.root.visible)
  for(const [i,g] of pontoons.entries()){
   g.visible=a.afloat||Math.abs(g.rotation.z)<1.39
   g.rotation.z=T.MathUtils.damp(g.rotation.z,(i?1:-1)*(a.afloat?0:1.43),6,dt)
  }
  cradles.forEach((g,i)=>{g.visible=fort.root.visible;g.position.copy(home(i));g.rotation.y=fort.root.rotation.y})
  const loads=manifest(trip.state)
  dock.swell(p,trip.planet,time)
  wake.step(trip.planet,to||a.hydro.lock.pilot===id?-1:id,p,yaw,drive,time,dt,low)
  machines.forEach(({root,pose:visual,update},i)=>{
   const v=a.craft[i]
   root.visible=here(i)&&!(inside&&id===1&&i===1)
   const q=xy(i),d=q.distanceTo(p)
   if(i<2)afloat(visual,q,v.yaw,i,trip.planet,time,dt,water(q.x,q.z),v.place<0||!!to&&to.id===i||a.hydro.lock.pilot===i,undefined,(x,z)=>surface(x,z,q.y))
   if(!root.visible&&to?.id!==i)return
   if(d>1800){root.visible=false;return}
   root.position.copy(q);root.rotation.set(0,v.place===-2?fort.root.rotation.y:v.yaw,0)
   update(d,time,id===i?clamp(Math.abs(drive)/12,0,1):0,i>=2&&id===i&&p.y>floor(p.x,p.z,p.y)+.55,a.mode,id===i,low)
  })
  const drop=groundFleet.state().pending
  drawBeam(drop?.stage==='deploy'?{
    id:5+garageKinds.indexOf(drop.kind),from:ship.clone().add(new V(0,-3,0)),target:pt(drop.site),
    t:1.5*drop.elapsed/deliveryTime.deploy,load:false,board:false
  }:to)
  guide.visible=shipRide&&loads.length>0&&ship.y<145&&!to&&!job&&trip.state.flight!=='park'
  if(guide.visible){
   const q=ship.clone();guide.material.color.set(loads.some(i=>!dropIssue(i))?0x50ffe0:0xff6442)
   guide.position.set(q.x,Math.max(water(q.x,q.z),h(q.x,q.z))+.21,q.z)
  }
  if(active&&!trip.menu){
   if(seatView){
    cam.position.copy(p)
    if(pilotView){
     const deck=id===0
     cam.position.add(new V(0,deck?4.48:10.46,deck?-4.02:-2.18).applyAxisAngle(T.Object3D.DEFAULT_UP,yaw))
     if(!steady&&!deck)cam.position.y+=Math.sin(time*12)*.049*Math.min(1,Math.abs(drive)/12)
    }else cam.position.y+=id===1?.36:4
    cam.rotation.set(shipRide?trip.state.pitch:pitch,shipRide?trip.state.view:yaw,0,'YXZ')
   }else if(id>=0){
    const focus=p.clone();focus.y+=id===4?1.4:id===0?3:6.6
    const dir=new V(0,0,-1).applyEuler(new T.Euler(pitch,yaw,0,'YXZ'))
    cam.position.copy(focus).addScaledVector(dir,id===4?-5:id===0?-26:-23)
    if(id===4){
     // The lake and terrain above a tunnel must not pull the camera out
     // through the roof. Clip the chase arm against this gallery instead.
     cam.position.y+=1.12
     const {x,z}=cam.position
     const level=Math.max(w.caves.floor(x,z,p.y)+1.4,waterAt(x,p.y,z)+1.65)
     if(level<=focus.y+1.65)cam.position.y=Math.max(cam.position.y,level)
     constrainCamera(w.caves,focus,cam.position)
    }else cam.position.y=Math.max(cam.position.y+3.8,h(cam.position.x,cam.position.z)+1.4,water(cam.position.x,cam.position.z)+1.65)
    if(id===4&&p.y>=fieldAltitude){
     const hit=asteroidHit(trip.planet,focus,cam.position,.28,trip.state.sky.asteroids)
     if(hit)cam.position.lerpVectors(focus,cam.position,Math.max(.01,hit.t-.04))
    }
    cam.lookAt(focus.addScaledVector(dir,8))
   }
   if(!steady&&!watching){
    if(id===0||id===1){
     const motion=machines[id].pose
     cam.position.y+=motion.position.y*.22
     cam.rotateX(motion.rotation.x*.18)
     cam.rotateZ(motion.rotation.z*.19)
    }else if(shipRide&&a.cockpit&&trip.state.flight==='cruise')cam.rotateZ(trip.bank*.16)
   }
   if(blend>0){
    if(watching)tractorView()
    blendShot(cam,tractorEye,tractorRay,blend)
    if(shipRide&&a.cockpit&&cam.position.distanceTo(ship)<13)trip.model.visible=false
    if(id===1&&cam.position.distanceTo(p)<6)machines[1].root.visible=false
   }
   if(landingCamera.draw(cam,trip.planet,trip.state.sky.asteroids,shipRide?'local':null,ship,
     trip.asteroidRoute,trip.asteroidElapsed,performance.now(),steady)){
    inside=false
    trip.model.visible=cam.position.distanceTo(ship)>22
   }
   cam.updateMatrixWorld()
  }
  const cp=cam.position
  const depth=waterAt(cp.x,cp.y,cp.z)-cp.y
  if(depth>0&&scene.fog instanceof T.FogExp2){
   const col=new T.Color(0x0c8e9c).lerp(new T.Color(0x061238),clamp(depth/112,.08,1))
   scene.fog.color.copy(col);scene.fog.density=visibility(depth);scene.background=col
  }
  const height=p.y-floor(p.x,p.z,p.y)
  if(active&&!trip.menu&&driver&&blend<.035){
   cabinParts(driver.kind,driver.speed,driver.y,driver.yaw+Math.PI,0,0,driver)
  }else if(active&&inside&&!trip.menu){
   cabinParts(shipRide?trip.shipName():['Anchor','Bubble','Sol','Nova'][id],shipRide?(trip.state.lunar?.speed??trip.state.velocity):drive,
    p.y,shipRide?trip.state.yaw:yaw,p.y-height,id===1?waterAt(p.x,p.y,p.z):0)
  }else cabinParts()
  life.update(dt,low);smoke(dt,low)
  w.scorch(a.burns.filter(v=>v.place===trip.planet))
  if(!active){for(const key of ['ocean-book','cockpit','voyage'])el(key).hidden=true;return}
  const d=a.hydro,l=d.lock,lock=l.pilot===id&&id>=0
  const msg=el('voyage'),cabin=el('cockpit')
  cabin.hidden=!inside||!!trip.menu
  if(!cabin.hidden){
   cabin.className=pilotView?'panorama '+(id===0?'cutter':'titan'):id===1?'dome':'bridge'
   const heading=Math.round((360-(shipRide?trip.state.view:yaw)*180/Math.PI%360)%360)%360
   const a1=id===1?'Depth '+Math.max(0,waterAt(p.x,p.y,p.z)-p.y).toFixed(1)+' m  •  Floor '+Math.max(0,height).toFixed(1)+' m':'ALT '+Math.round(p.y)+' m  •  '+(a.afloat?'FLOAT':trip.state.dock>=0?'DECK':trip.state.flight)
   el('sonar').textContent=pilotView?names[id]+'   /   '+String(heading).padStart(3,'0')+'°':heading+'°    /    '+a1
   el('cargo-display').textContent=pilotView?id===0?Math.round(3.6*Math.abs(drive))+' km/h   ·   Coral':Math.round(height)+' m   ·   '+modes[a.mode]:
    id===1?life.sonar:counts(trip.state)
   el('scan-ring').hidden=!life.scanning
  }
  if(id>=0||to||a.afloat&&shipRide){el('interaction').hidden=true;el('guide-pin').hidden=true}
  if(shipRide&&a.cockpit)el('guide-pin').hidden=true
  if(exploring&&id<0&&!trip.state.ride&&fort.aboard(p)&&ark.here()&&s().craft[0].place===-2)el('key-guide').textContent='H Launch Anchor   J Jetpack   C Call ship   Y Rescue'
  if(id>=0){
   el('mode-title').textContent=(fleetNames[id]||'Plasma pack')+'   •   '+(id===1?'◆ '+trip.state.cargo.length+'/3':id===0?Math.round(Math.abs(drive)*3.6)+' km/h':id===4?Math.round(p.y-h(p.x,p.z))+' m':modes[a.mode])
   el('key-guide').textContent=id===4?'WASD Fly   Space ↑   Q Land   J Fold   Y Rescue':(id===1?'Space ↑   Q Dive   R Scan   F Find   ':id===0?'WASD Sail   H Recover   F Follow   K View   Hold left   ':'Space ↑   Q Land   K View   1–3 Tools   Hold left   ')+(life.collect>=0?'E Collect   ':id<2&&Math.abs(p.z-damZ)<155&&!trip.away?'E Lock   ':'E Exit   ')+'C Return with vehicle   P Park here   Y Rescue'
  }
  if(id===4&&trip.inPickupZone())el('key-guide').textContent='WASD Fly   Space ↑   Q ↓   J Fold   '+(trip.orbitalPickup?'X Cancel pickup':trip.boardingRange()?'E Board':'C Call ship')+(p.y>=fieldAltitude?'   4 Drill':'')+'   Y Rescue'
  if(shipRide&&trip.planet===7&&!trip.descending)el('mode-title').textContent='Moon / '+trip.state.flight+' · '+Math.round(ship.y-w.heightAt(ship.x,ship.z))+' m above terrain'
  else if(shipRide&&ship.y<ORBIT&&!trip.descending)el('mode-title').textContent=worlds[trip.planet]+' / '+trip.state.flight+' · '+Math.round(ship.y)+' m · '+counts(trip.state)+' · B '+(trip.state.deep?'Seabed':'Surface')+(trip.state.charges.length?' · Falling '+trip.state.charges.length:'')
  if(a.afloat&&shipRide&&ship.y>water(ship.x,ship.z)+.5)el('key-guide').textContent='Landing on water  •  Space to cancel'
  else if(a.afloat&&shipRide)el('key-guide').textContent='Floating   •   E Swim   Space Lift off   K Camera   H Transfer'
  const nearbyId=nearby(p,10)
  const prompt=job?(job.stage==='surface'?'Surfacing':job.stage==='rise'?'Rising for deployment':job.stage==='align'?'Matching speed':'Ship approaching '+names[job.id]+' · '+Math.round(distanceXZ(ship,xy(job.id)))+' m')+'   X Cancel':to?(to.load?'Lifting ':'Deploying ')+(to.playerOnly?'pilot':names[to.id])+'   X Cancel':lock?['','Matching level','Entering','Closing gates','Changing depth','Leaving'][l.phase]+'   •   '+Math.round(l.height)+' m   •   Y Rescue':id===1&&life.alarm?life.alarm+(life.collect>=0?'   •   E Collect':''):id===1&&auto===3?'Surfacing…':auto?'Pilot assist   •   F Cancel':!trip.away&&(d.repair>0||d.gate||Math.abs(p.z-damZ)<165&&Math.abs(p.x-damX)<190)?(d.repair?'Repair '+Math.ceil(d.repair)+' s':'Sluices '+d.gate+'/3')+'   U Gates   \\ Breach   O Pump':shipRide?'K View   •   H Transport':id===-1&&!trip.state.ride&&nearbyId>=0?'E '+(nearbyId===0&&a.craft[0].place===-2?'Launch boat':fleetNames[nearbyId]):id===-1&&!trip.state.ride?'J Jetpack':''
  msg.textContent=job||to?prompt:(prompt?prompt+'   /   ':'')+'Tab Fleet   N Journal';msg.hidden=!!trip.menu||!!book||!exploring
  if(shipRide&&trip.descending)msg.textContent=trip.asteroidRoute?'Asteroid landing   •   V Cancel':'Soft landing   •   V Cancel   •   K View'
  const pane=el('ocean-book');pane.hidden=!book
  const transport=book==='KeyH'||book==='full'||book==='KeyG'
  pane.classList.toggle('transport',transport)
  if(transport){
   const html=book==='KeyG'?groundFleet.panel():panel()
   if(html!==lastBook){if(!lastBook)pane.scrollTop=0;el('book-content').innerHTML=html;lastBook=html}
   return
  }
  if(book&&book!==lastBook){
   lastBook=book
   const marine=book==='KeyN'
   pane.scrollTop=0
   const garage=marine?'':'<button class="garage-link" type="button" data-command="KeyG"><kbd>G</kbd> Ground fleet <span>Call a Kudu, Springbok or Pangolin</span></button>'
   el('book-content').innerHTML='<small>WATERWORLD &nbsp; / &nbsp; '+worlds[trip.planet]+'</small><h2 id="book-title">'+(marine?'Marine journal &nbsp; '+a.journal.length+' / 4':'Fleet • '+(trip.state.bravo?'Bravo':'Alpha'))+'</h2>'+garage+'<section>'+(marine?journal.map(([name,fact,icon],i)=>'<article><b>'+(a.journal.includes(i)?icon:'?')+'</b><strong>'+(a.journal.includes(i)?name:'Undiscovered')+'</strong><span>'+(a.journal.includes(i)?fact:['Reservoir','Sunlit reef','Deep water','Ocean shallows'][i])+'</span></article>').join(''):fleetNames.map((name,i)=>{
    const v=a.craft[i]
    return '<article><b>'+(i+1)+'</b><strong>'+name+'</strong><span>'+(v.place===-1?'In ship':v.place===-2?'Fortress deck':worlds[v.place]+' • '+Math.round(v.x)+', '+Math.round(v.z))+'</span></article>'
   }).join(''))+'</section><p>'+(marine?'Centre a fish from inside Bubble and press R.':'P Place portal   •   F Transfer crew to '+(trip.state.bravo?'Alpha':'Bravo')+'   •   1–4 Board or lift   •   5 Reservoir   •   6 Open sea   •   7 Island / Base   •   8 Deck   •   9 Home<br>ATV '+a.atvs.map((k,i)=>(i+1)+' '+(trip.state.carrier.slot===i&&trip.state.carrier.stowed?'In ship':worlds[k])).join(' &nbsp; / &nbsp; ')+'<br>'+(trip.state.bravo?'Alpha':'Bravo')+' • '+worlds[trip.state.reserve?.place??0]+' • '+(trip.state.reserve?.machines??[]).map((m,i)=>names[i?3:0]+' '+(m.place===-1?'in ship':m.place===-2?'on deck':worlds[m.place])).join(' / ')+(trip.state.reserve?.stowed!=null?' / ATV '+(trip.state.reserve.stowed+1)+' in ship':'')+'<br>Try Tab 1 to lift Anchor, Tab 5 for the dam, then H to sail.')+'</p><small>'+(marine?'N':'Tab')+' or Esc to close</small>'
  }
 }
 function surface(x:number,z:number,atY:number){
   const y=waterAt(x,atY,z)
   return y===.6?w.sampleWater(x,atY,z,time).height:y
 }
 return {get aim(){return {pitch,yaw}},get clock(){return time},surface,step,render,action,closeBook,fire,reset,life,machines,wake,validDrop,get delivery(){return groundFleet.state().pending?.stage},get transfer(){return !!to},get busy(){return !!to||!!book||!!job&&(job.stage!=='approach'||!!rover(job.id))},get holding(){return !!job||!!to||!!book},get phase(){return job?.stage??(to?(to.load?'lifting':'deploying'):'')},get shipSpeed(){return shipSpeed},get open(){return !!book},get speed(){return drive},
   spaceWalk,setGroundFleet,look(dx:number,dy:number){
    yaw-=dx
    pitch=clamp(pitch-dy,s().pilot===4?-1.5:-1.34,s().pilot===1||s().pilot===4?1.5:1.1)
   },
  pad(v:T.Vector3){return s().craft.some((o,i)=>o.place===trip.planet&&xy(i).distanceTo(v)<11)}
 }
}
