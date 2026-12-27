import {phaseSound} from './phase-sound.js'
import type {Camera} from 'three'
import type {createWorld} from './world'
import type {expedition} from './expedition'
import type {createFortress} from './fortress'
import type {waterworld} from './waterworld'
import type {createNavigation} from './navigation'
import {biome,riverX,shore,damX,damZ,track} from './terrain-data'
import {east,south} from './flow'
import {wave} from './tides'
import {weatherAudio} from './squall'
import {sound} from './audio'
import type {Drive,RoadKind} from './driving'
import {contactSound,driveSound,ignition,trackSound} from './drive-sound'

const themes=['home','ember','frost','lumina','inferno','verdara','ocean']
const unit=(v:number)=>Math.max(0,Math.min(1,v))
const dam={x:damX,z:damZ}
const factory={x:0,z:0}
const channel=(x:number,z:number)=>({x,z})

// Use the same moving edges as whitewater, before any graphics density cap.
// Two emitters represent the near lip and the pool, regardless of bank length.
export function strongest(edges:ArrayLike<number>,x:number,z:number){
  let best=0,lip=0,base=0,power=0
  for(let i=0;i<edges.length;i+=4){
    const k=edges[i],d2=(east(k)-x)**2+(south(k)-z)**2
    if(d2>22500)continue
    const flow=Math.sqrt(Math.max(0,edges[i+2]-.055)*edges[i+3]*5)
    const weight=flow/(1+d2/900)
    if(weight>best){best=weight;lip=k;base=edges[i+1];power=unit(flow)}
  }
  return {power,lip:channel(east(lip),south(lip)),base:channel(east(base),south(base))}
}
export function listenToWorld(camera:Camera,w:ReturnType<typeof createWorld>,trip:ReturnType<typeof expedition>,
    fort:ReturnType<typeof createFortress>,ocean:ReturnType<typeof waterworld>,nav:ReturnType<typeof createNavigation>){
  let last=-1,px=0,pz=0,py=0,stride=0,joint=0,railSpeed=0,grounded=true,air=false,boost=false
  let hatch=0,gear=false,pilot=-1,ride='',ramp=0,motor=false,gate=0,repair=false,bird=2,spillIn=0,orbit=false
  let spill=strongest([],0,0),wet=false,atv=false,view='',dive=false,assist=false
  let descending=false,aboard=false,down=false,reverse=0,depthState=0,idle=0,pump=-1,lastTurn='',subTime=0,lastMotion=0,transit='',pumpSpeed=0,shade=0,roll=0
  const shower=weatherAudio(sound),phases=phaseSound(sound)
  const {play,bed}=sound
  let motorId='',kind:RoadKind='ATV',land=0,bump=0,rock=0,tracking=false
  return (dt:number,hour:number,mode:string,speed:number,keys:Set<string>,beam:boolean,tools?:()=>void,
    drive?:Drive|null,vehicleId?:string,inside=false)=>{
    const p=nav.player,n=trip.planet,s=trip.state,a=s.sea,d=a.hydro,id=a.pilot
    const home=n===0,ship=s.ride==='ship',rail=s.ride==='train',sub=id===1,boat=id===0
    const titan=id===2||id===3,quad=mode==='atv',heavy=mode==='fortress'
    const foot=!s.sky.piloting&&!s.ride&&id<0&&(mode==='explore'||mode==='build')
    const changed=last!==n,same=!changed&&id===pilot&&ride===s.ride
    const roadCab=inside&&(heavy||drive?.kind==='Kudu'||drive?.kind==='Pangolin')
    const cab=roadCab||ship&&a.cockpit||id>=0&&!!(a.views&(1<<id)),r=s.rail,t=track(r.x,r.z),tunnel=rail&&t.y<0
    const eye=camera.position,m=camera.matrixWorld.elements
    const {x,z}=p,water=w.baseworks.waterLevel(x,p.y,z,w.caves.level(x,p.y,z)),ground=w.caves.floor(x,z,p.y)
    const depth=ocean.surface(eye.x,eye.z,eye.y)-eye.y,under=depth>.08
    const zone=home?biome(x,z):'',day=hour>=5.5&&hour<18.8
    const forest=zone==='Woodland'||n===5,grass=zone==='Grasslands'||forest
    const moving=Math.hypot(x-px,z-pz),run=keys.has('ShiftLeft')||keys.has('ShiftRight')
    const height=unit(1-(p.y-ground)/230),speed01=unit(Math.abs(ocean.speed)/18)
    const drowned=water>p.y+.08
    orbit=p.y>=(orbit?1465:1500)
    sound.begin(n,eye,m[0],m[2],under?.81+depth/110:cab?.62:tunnel?.49:0)
    if(changed){motorId='';tracking=false;sound.warm(['roadgate','wheelstart','pwrstart','trackbrake'])}
    const next=drive?(vehicleId||drive.kind):''
    if(motorId&&next!==motorId)ignition(kind,false)
    if(drive){
      kind=drive.kind
      if(next!==motorId)ignition(kind,true)
      else contactSound(drive,{land,bump,rock},kind)
      driveSound(next,kind,drive)
      if(roadCab)bed('cabin','vehicles',.16,.93)
      land=drive.land;bump=drive.bump;rock=drive.rock??0
    }
    motorId=next
    if(trip.ark.here()&&!s.sky.flying&&!s.sky.floating&&!s.sky.fortBay){
      const pos=heavy?undefined:fort.root.position
      const moving=Math.abs(fort.speed())>.12||fort.load()>.08
      if(tracking&&!moving)play('trackbrake','vehicles',.58,.94,pos,185)
      trackSound('fort',fort.speed(),fort.load(),pos)
      tracking=moving
    }else tracking=false
    phases(w.fluids(),p,dt,under,!under&&height>.8&&water===.6&&water-ground<4&&water-ground>-.3)
    shower(w.air(),eye,under||cab||tunnel||Number.isFinite(w.caves.roof(eye.x,eye.y,eye.z))||w.baseworks.dry(eye.x,eye.y,eye.z))
    if(!s.sky.follow&&p.y>930)bed('cathedral','environment',s.sky.level?.19:.46,s.sky.level?.79:1,trip.ark.entry,3500)
    if(trip.ark.here()){
      const pos=s.sky.piloting?undefined:fort.root.position
      if(s.sky.flying||s.sky.ignition)bed('fusion','vehicles',s.sky.ignition?.23:.56,keys.has('Space')?1.11:.87,pos,1150)
      if(s.sky.floating)bed('floatdrive','vehicles',.19+unit(Math.abs(fort.speed())/17)*.56,.92,pos,228)
      if(!home&&!s.sky.flying&&!s.sky.fortBay){
       bed('fortress','vehicles',.49,.9,pos,210)
       bed('tread','vehicles',.48*unit(Math.abs(fort.speed())/24),.9,pos,174)
      }
    }
    if(changed){
      spillIn=0;bird=3;stride=joint=0
      sound.warm(['click','splash','spark','laser','pulse','scan'])
    }
    const focus=[n,mode,id,s.ride].join('/')
    const climb=dt>0&&same?(p.y-py)/dt:0
    const thrustUp=unit(Math.abs(climb)/22)
    const stroke=water>p.y+.16
    if(!changed&&id!==pilot&&pilot===4)play('servo','vehicles',.49,1.32)
    if(!changed&&view&&view!==focus&&(mode==='fortress'||mode==='cannon'))play('click','vehicles',.7,.69)
    if(!changed&&foot&&home&&fort.aboard(p)!==aboard)play('steel','environment',.27,.8)
    aboard=home&&fort.aboard(p)
    if(focus!==view){
      view=focus
      const launch=ship?'wingorb':rail?'railorb':heavy?'fortorb':titan?'titanorb':boat?'anchororb':''
      if(launch)sound.warm([launch,'orbrush','earthhit','vaporhit','blast'])
      sound.warm((ship?'lift hover landing boost warp':rail?'rail clack horn brake pulse blast':heavy||mode==='cannon'?'whine blast pulse splash debris boom beam':titan?'mech servo jet pulse flare':sub?'trimvalve trimpump trimwash trimstop scan reward shield':quad?'atv quad':boat?'boat wake':'step grass paddle steel').split(' '))
    }
    if(!orbit){
      shade+=((grass&&w.grows(x,z)?1:0)-shade)*Math.min(1,dt*2.6)
      if(home&&zone==='Desert valley'){
        idle-=dt
        if(idle<=0){
          idle=8+Math.random()*13
          play('ballast','environment',.15,.78,factory,122)
          play('grass','environment',.09,.77,channel(18,30),85)
        }
      }
      bed('wind','environment',(.12+.09*(1-height))*(forest?.62:1),[1,.82,1.22,.66,.93,.78,.86][n],undefined,0,true)
      if(forest)bed('canopy','environment',.24*height*shade,1,undefined,0,true)
      if(grass)bed('leaf','environment',(forest?.19:.11)*height*shade,forest?.96:1.12,undefined,0,true)
      if(!day&&(grass||zone==='Riverlands'))bed('crickets','environment',.17*height,1,undefined,0,true)
      if(n===2||n===3)bed('dive','environment',.1,n===2?1.31:.77,undefined,0,true,'air')
      if(n===4)bed('fire','environment',.18*height,.67,undefined,0,true,'lava')
      if(n===6||home&&z>shore(x)-180)bed('surf','environment',height*(n===6?.34:.44*unit(1-Math.abs(z-shore(x))/190)+.17*unit((z-shore(x))/100)),1,undefined,0,true)
      if(under||sub)bed('dive','environment',under?.35:.16,1-unit(depth/130)*.19)
      if(home){
        bed('factory','environment',.59,.91,factory,158)
        if(day&&height>.18&&(bird-=dt)<0){
          bird=4+Math.random()*7
          const b=w.birds.filter(v=>v.visible).sort((u,v)=>u.position.distanceToSquared(eye)-v.position.distanceToSquared(eye))[0]
          if(b)play('bird','environment',.41,.95+Math.random()*.1,b.position,210)
        }
        const bank=riverX(z),reservoir=zone==='Beacon Reservoir'
        if(z<shore(x)&&!reservoir)bed('river','environment',.52,1,channel(bank,z),174)
        if(reservoir&&water>ground)play('paddle','environment',.12,.77,channel(x+6,z),42,9)
        if(reservoir)bed('river','environment',.26*height,.72,undefined,0,true)
        if(water>ground&&Math.abs(x-bank)>85&&!reservoir&&z<shore(x))bed('river','environment',.29*height,.88,undefined,0,true,'pool')
        if((spillIn-=dt)<=0){spill=strongest(w.tributarySpills(),eye.x,eye.z);if(!spill.power)spill=strongest(w.spills(),eye.x,eye.z);spillIn=.095}
        if(spill.power){
          bed('rapids','environment',.53*spill.power,1.05,spill.lip,135)
          play('paddle','environment',.44*spill.power,1.08,spill.base,85,.72)
          bed('spill','environment',.67*spill.power,.85+spill.power*.14,spill.base,165)
        }
        if(!changed){
          if(gate!==d.gate)play('gate','environment',.77,.8,dam,285)
          if(!repair&&d.repair>0)play('boom','environment',1,.7,dam,730)
          if(repair&&!d.repair){play('gate','environment',.7,.76,dam,310);play('menu','interface',.56,1.21,dam,390)}
          if(pump!==d.pump)play('servo','environment',.54,d.pump<0?.7:1.32,channel(riverX(damZ+Math.max(pump,d.pump)*128),damZ+Math.max(pump,d.pump)*128),350)
        }
        pump=d.pump
        pumpSpeed+=((pump>=0?1:0)-pumpSpeed)*dt*2
        if(d.repair)play('click','environment',.48,.68,dam,240,2.45)
        if(d.lock.phase)bed('pump','environment',.51,d.lock.phase===4?1.15:.89,dam,124,true,'lock')
        if(d.repair||d.gate)bed('spill','environment',d.repair?.95:.2*d.gate,.87,dam,380,true,'sluice')
        if(d.pump>=0){
          const reach=damZ+d.pump*128+64
          bed('pump','environment',.74,.76+.24*pumpSpeed,channel(riverX(reach),reach),340)
        }
        if(z>=damZ)bed('rapids','environment',.55*unit(wave(d,z)*2)*height,.87,channel(bank,z),315,true,'crest')
        if(trip.ark.here()&&!s.sky.flying&&!s.sky.fortBay){
        const crawl=unit(Math.abs(fort.speed())/24),body=heavy?undefined:fort.root.position
        const load=unit(crawl+Math.abs(fort.root.rotation.y-roll)*4)
        roll=fort.root.rotation.y
        bed('fortress','vehicles',.5+.21*load,.92+.2*load,body,210)
        if(heavy){
          if(lastMotion>.08&&load<=.08)play('brake','vehicles',.45,.65)
          bed('cabin','vehicles',.18,.68)
          if(water>fort.root.position.y+.3)bed('wake','vehicles',load*.55,.73)
        }
        lastMotion=load
        bed('tread','vehicles',.52*crawl,.82+.31*crawl,body,173)
        const opened=fort.rampProgress(),turning=Math.abs(ramp-opened)>.00001
        if(!changed&&motor!==turning)play(turning?'gate':'click','vehicles',.79,turning?1.05:.7,fort.rampTip(),155)
        motor=turning;ramp=opened
        }
        const train=rail?undefined:channel(r.x,r.z),velocity=Math.abs(r.speed)
        if(rail||velocity>.1)bed('rail','vehicles',.38+.27*unit(velocity/80),.84+.26*unit(velocity/92),train,280)
        const turn=r.dx+','+r.dz
        if(velocity>.2){
          if(lastTurn&&turn!==lastTurn)play('brake','vehicles',.55,1.33,train,165)
          if(w.water(r.x,r.z)>t.y)bed('wake','vehicles',.35,1,train,154)
          if(tunnel)bed('cabin','vehicles',.28,.73,undefined,0,false,'tunnel')
          joint+=velocity*dt
          if(joint>14){joint%=14;play('clack','vehicles',t.y>5?.71:.48,tunnel?.73:t.y>5?.9:1.08,train,186,.082)}
        }else if(!changed&&railSpeed>.2)play('brake','vehicles',.58,1,train,190)
        lastTurn=turn;railSpeed=velocity;gate=d.gate;repair=d.repair>0
      }
      let nearest=Infinity
      for(const b of a.burns)if(b.place===n&&b.t<9){
        const dist=(b.x-x)**2+(b.z-z)**2
        if(dist<nearest)nearest=dist
      }
      if(nearest<8100){
        const b=a.burns.find(b=>b.place===n&&b.t<9&&(b.x-x)**2+(b.z-z)**2===nearest)
        if(b)bed('fire','environment',.5*unit((9-b.t)/2),1,b,90)
      }
    }
    for(const pad of s.pads)if(Math.hypot(x-pad[0],z-pad[2])<17)
      bed('beam','environment',.16,.68,channel(pad[0],pad[2]),23,true,'pad'+pad[0])
    if(titan&&same&&moving>.02&&moving<1.8&&stroke)play('paddle','vehicles',.54,.8,undefined,100,.42)
    if(beam&&heavy)bed('beam','combat',.68)
    if(foot&&same&&!atv){
      const powder=n===2&&!drowned&&w.fluids().grip(x,p.y,z)<1
      const material=powder?1:zone==='Desert valley'?1.17:grass?.96:n===2?.8:1
      if(wet&&!drowned)play('paddle','environment',.31,1.42)
      const step=drowned?'paddle':powder?'powder':(orbit||trip.ark.here()&&fort.aboard(p)||home&&p.y-ground>.55)?'steel':grass?'grass':'step'
      if(grounded&&!nav.grounded&&p.y>py&&!drowned)play(step,'environment',.25,1.18)
      if((!grounded&&nav.grounded)||(!wet&&drowned))play(step,'environment',.45+.23*thrustUp,.83)
      if((nav.grounded||drowned)&&moving>.001&&moving<1.6){
        stride+=moving
        if(stride>(drowned?2.9:powder?1.55:run?2.25:1.83)){stride=0;play(step,'environment',run||powder?.52:.39,material*(run?1.08:.99))}
      }
    }else stride=0
    if(quad&&water-p.y<=1.5){
      const load=unit(Math.abs(speed)/28)
      if(!drive)bed('atv','vehicles',.34+.19*load,.88+.39*load)
      if((speed<-.2?-1:speed>.2?1:0)!==reverse&&Math.abs(speed)>.2)play('servo','vehicles',.22,.9)
      reverse=speed<-.2?-1:speed>.2?1:0
      if(moving>.08&&moving<1.8&&thrustUp>.1)play('click','vehicles',.33,.78,undefined,100,.45)
      if(speed<-.3)play('click','vehicles',.26,.81,undefined,0,1.75)
      if(load>.28&&keys.has('Space'))play('brake','vehicles',.47,1.35,undefined,0,.82)
      if(!atv&&!changed)play('quad','vehicles',.45)
      if(!drive&&load>.08&&moving>.02)bed(drowned?'wake':'tread','vehicles',.29*load,1.2)
    }
    if(!changed&&transit&&transit!==s.flight&&s.flight==='park'&&!a.afloat)
      play(s.dock>=0?'steel':'click','vehicles',.7,.73,ship?undefined:trip.ship,175)
    const movingDoor=Math.abs(trip.door.rotation.x-hatch)>.004
    if(!changed&&gear!==movingDoor)play(movingDoor?'servo':'click','vehicles',movingDoor?.34:.21,movingDoor?.8:.72,ship?undefined:trip.ship,75)
    gear=movingDoor;hatch=trip.door.rotation.x
    transit=s.flight
    if(trip.ark.local()&&(s.flight!=='park'||trip.closing||trip.pickup)){
      if(ship&&p.y-Math.max(ground,water)<24&&!trip.closing)
        bed(water>ground?'wake':'leaf','vehicles',.31*unit(1-(p.y-Math.max(ground,water))/26),1.31,undefined,0,true,'wash')
      const thrust=unit(Math.abs(s.velocity)/210)
      bed('hover','vehicles',.48+.14*thrust,.87+thrust*.24,ship?undefined:trip.ship,320,true)
      if(ship)bed('cruise','vehicles',.5*thrust,.86+.24*thrust,undefined,0,true)
    }
    if(!changed&&trip.descending&&!descending)play('landing','vehicles',.32,.82)
    descending=trip.descending
    const accelerating=ship&&run&&s.flight!=='park'
    if(accelerating&&!boost&&same)play('boost','vehicles',.61)
    if(cab||sub)bed('cabin','vehicles',.28,sub?.8:1)
    if(ocean.phase==='approach')bed('cruise','vehicles',.22+unit(ocean.shipSpeed/160)*.35,.8+unit(ocean.shipSpeed/220)*.5,trip.ship,740,true,'recall')
    if(ocean.phase==='surface')bed('sub','vehicles',.36,1.2)
    if(s.rescue||ocean.transfer)bed('liftbeam','vehicles',.48,s.rescue?1.23:.83)
    if(!changed&&s.ride!==ride)play('click','vehicles',.53,ship?.86:1.18)
    if(boat){
      bed('boat','vehicles',.41+.22*speed01,.88+.32*speed01)
      if(speed01>.027)bed('wake','vehicles',.52*speed01,.82+.26*speed01)
      if(speed01>.4)play('paddle','vehicles',.26,.85,undefined,100,2.3)
    }
    if(sub&&same&&under!==down)play('paddle','environment',.31,under?.88:1.26)
    down=under
    const diving=sub&&p.y<water-.65
    if(sub){
      if(diving&&Number.isFinite(w.caves.roof(p.x,p.y,p.z)))bed('cavewash','vehicles',.29+.25*speed01,.86+.29*speed01)
      bed('sub','vehicles',.37+.24*speed01,.86+speed01*.29+thrustUp*.11)
      const direction=climb>1?1:climb< -1?-1:0
      if(direction&&!depthState)play('trimvalve','vehicles',.42,direction>0?1.08:.94)
      if(!direction&&depthState)play('trimstop','vehicles',.32)
      if(direction){
        bed('trimpump','vehicles',.49,direction>0?1.06:.92)
        bed('trimwash','vehicles',.51,.96)
      }
      depthState=direction
      const find=trip.finds[15+ocean.life.target]
      if(ocean.life.target>=0&&find?.visible&&ocean.life.collect<0&&!ocean.life.scanning&&!ocean.life.held&&s.cargo.length<3)
        play('scan','interface',.19,1.28,undefined,110,.8+unit(find.position.distanceTo(p)/600)*3.2)
    }
    if(!sub)depthState=0
    const airborne=titan&&p.y>Math.max(ground,home?fort.floorAt(x,z,p.y):-Infinity)+.55
    if(airborne||id===4)bed('jet','vehicles',(titan?.55:.32)+.14*thrustUp,(titan?.75:1.14)+thrustUp*.13+speed01*.07)
    if(titan&&same&&air!==airborne)play(airborne?'boost':stroke?'splash':'mech','vehicles',.74,.78)
    const held=ocean.life.held
    if(same&&assist&&!held)play('shield','interface',.41,1.3)
    sound.score(orbit?'orbit':themes[n],ship&&s.flight!=='park',diving,dt)
    tools?.()
    sound.end()
    last=n;px=x;pz=z;py=p.y;pilot=id;ride=s.ride;atv=quad;grounded=nav.grounded;air=airborne
    boost=accelerating;wet=drowned;dive=diving;assist=held
  }
}
