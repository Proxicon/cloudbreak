import {sampleOasis,oasisBeds} from './oasis-sound.js'
import {phaseSound} from './phase-sound.js'
import {brakingHeight} from './orbit-approach'
import {strongest} from './scene-audio'
import {sound} from './audio'
import {suitContact,warmSuit} from './suit-audio'
import {isRoad} from './driving'
import {warmGround,groundRiftSound,contactSound,driveSound,ignition,trackSound} from './drive-sound'
import {damX,damZ,riverX,shore,biome} from './terrain-data'

const themes=['home','ember','frost','lumina','inferno','verdara','ocean','orbit']
const dam={x:damX,y:10,z:damZ}
const {bed,play}=sound
const powered=v=>!v.docked&&!!(v.task||v.air||v.spool)
export function crewSound(){
  let last,hydro,seat,spill,spillAt=0
  const phases=phaseSound(sound)
  const trim=new Map()
  const strides=new Map()
  function reset(){last=hydro=seat=spill=undefined;spillAt=0;strides.clear();trim.clear();sound.charge(0)}
  function sample(f,me){
    if(!last||last.planet!==f.planet)warmSuit()
    if(me.seat!==seat){
      const kind=f.fleet.find(v=>v.id===me.seat)?.kind
      if(isRoad(kind))warmGround(kind)
      else sound.warm(['roadgate','wheelstart','pwrstart','trackbrake'])
      const bank=({Sol:'mech servo jet boost titanorb flare',Nova:'mech servo jet boost titanorb flare',
        Anchor:'boat anchororb wake',Kestrel:'lift hover landing boost wingorb warp skyflare rift arrive orbcast orbfall',
        Bubble:'trimvalve trimpump trimwash trimstop scan wingorb',Rail:'horn brake clack railorb',ATV:'quad brake wingorb',
        Meridian:'ignite arrive rift skylock'})[kind]||(kind?'gate servo ignite fortorb whine brake':'steel grass jet')
      sound.warm((bank+' vaporhit earthhit blast orbrush').split(' '))
      if(last)play(kind==='ATV'?'quad':kind?'click':'brake','vehicles',.34)
      seat=me.seat
    }
    const before=last
    last=f
    sampleOasis(f,before)
    if(!before||before.planet!==f.planet)return
    for(const p of f.pilots){
      const q=before.pilots.find(o=>o.id===p.id)
      if(!q||p.seat||q.seat)continue
      const at=p.id===me.id?undefined:p
      if(p.flare&&!q.flare)play('packbrake','vehicles',.83,1,at,130)
      else if(p.jet&&!q.jet)play('packfire','vehicles',.86,1,at,125)
      if(!p.swim&&!p.jet&&q.jet&&!q.flare)play('packbrake','vehicles',.37,1.35,at,92)
    }
    for(const v of f.fleet){
      const q=before.fleet.find(o=>o.id===v.id)
      if(!q)continue
      const emitter=v.id===me.seat?undefined:v
      if(isRoad(v.kind)){
        if(!!v.driver!==!!q.driver)ignition(v.kind,!!v.driver,emitter)
        if(v.drive&&q.drive&&v.planet===q.planet&&!v.carrier)contactSound(v.drive,q.drive,v.kind,emitter)
      }
      if(Math.abs(q.trackSpeed)>.12&&Math.abs(v.trackSpeed)<=.12&&!v.air&&!v.afloat)
        play('trackbrake','vehicles',.58,.94,emitter,185)
      if(v.kind==='Kestrel'){
        const at=v.id===me.seat?undefined:v
        if(v.task?.delivery&&v.task.stage==='deploy'&&q.task?.stage!=='deploy')
          play('baylink','vehicles',.54,.78,at,180)
        if(v.task?.soft&&q.y-v.task.to.y>brakingHeight&&v.y-v.task.to.y<=brakingHeight)
          play('skyflare','vehicles',.46,1,at,420)
        if(!!v.shield!==!!q.shield)play(v.shield?'fieldrise':'fielddrop','vehicles',.9,1,at,245)
        if(powered(v)!==powered(q)){
          play(powered(v)?'fanstart':'fanstop','vehicles',.95,.94,at,530)
          if(!v.docked)play('rampdrive','vehicles',.58,powered(v)?1.13:.9,at,145)
        }
        if(!v.lunar&&v.orbit&&!q.orbit)play('boost','vehicles',.61,.77,at,340)
      }
      if(q.carrier!==v.carrier||q.docked!==v.docked)
        play(v.carrier||v.docked?'skylock':'aperture','vehicles',.58,1,v,175)
      if(v.task?.kind!==q.task?.kind&&v.task)
        play(v.task.kind==='depart'?'ignite':v.task.kind==='land'?'landing':'servo','vehicles',.56,1,v,300)
      if(v.carrier||v.task)continue
      const distance=Math.hypot(v.x-q.x,v.z-q.z)
      const pos=v.id===me.seat?undefined:v
      if(v.horn!==q.horn||v.route?.calling&&!q.route?.calling)play('horn','vehicles',.67,1,pos,360)
      if(Math.abs(q.route?.speed)>.25&&Math.abs(v.route?.speed)<.25||
         q.movingUntil>=before.tick&&v.movingUntil<f.tick)play('brake','vehicles',.49,.77,pos,170)
      if(v.lamps!==q.lamps)play('click','interface',.5,1,pos,28)
      if(v.kind==='Bubble'){
        const old=trim.get(v.id),speed=(v.y-q.y)*20/Math.max(1,f.tick-before.tick)
        if(!v.driver||q.driver!==v.driver){trim.delete(v.id);continue}
        if(Math.abs(speed)>1.2){
          if(!old)play('trimvalve','vehicles',.42,speed<0?.94:1.08,pos,95)
          trim.set(v.id,{tick:f.tick,rate:speed<0?.92:1.06})
        }else if(old&&f.tick-old.tick>5){
          trim.delete(v.id)
          play('trimstop','vehicles',.32,1,pos,95)
        }
      }
      if(v.tool!==q.tool)play('servo','vehicles',.38,1.24,pos,90)
      if(v.air!==q.air&&q.air!=null)
        play(v.air?(v.kind==='Kestrel'?'lift':v.kind==='Sol'||v.kind==='Nova'?'boost':'ignite'):v.afloat?'skywash':v.kind==='Kestrel'?'landing':'mech','vehicles',.72,.86,pos,180)
      if(!v.lunar&&q.boost!==v.boost&&v.boost)play('boost','vehicles',.6,1,pos,220)
      if(q.ramp!==v.ramp)play('gate','vehicles',.65,.85,pos,165)
      if(!v.driver&&!v.route?.calling||v.air||distance>10||distance<.015)continue
      const d=(strides.get(v.id)||0)+distance
      const rail=v.kind==='Rail',step=rail?9:4.4
      strides.set(v.id,d%step)
      if(d<step)continue
      if(v.kind==='Sol'||v.kind==='Nova'){
        play('mech','vehicles',.66,v.kind==='Nova'?.9:1.07,pos,136)
        play('servo','vehicles',.28,1.08,pos,94)
      }else if(rail)play('clack','vehicles',.56,1,pos,210)
    }
    const old=before.pilots.find(p=>p.id===me.id)
    if(!old||me.seat||me.jet||old.seat)return
    if(!!old.transit!==!!me.transit)play(me.transit?'aperture':'arrive','vehicles',.42)
    if(me.transit||me.vy< -7)return
    if(Math.abs(old.y-me.y)>21&&me.y>14000)play('lift','vehicles',.64)
  }
  function boots(p,m,me){
    suitContact(m.gait,p.id===me.id?undefined:m.pos)
  }
  function scene(f,p,v,inside,wet,h,dt,w){
    const n=f.planet
    oasisBeds(f,v?.id)
    const depth=w.water(p.x,p.z)-w.bedAt(p.x,p.z)
    phases(w.fluids(),p,dt,wet,!wet&&p.y<40&&depth>-.3&&depth<4&&w.water(p.x,p.z)===.6)
    sound.score(p.y>5000?'orbit':themes[n],v?.kind==='Kestrel'&&v.air,wet,dt)
    const charge=f.charges?.find(c=>c.id===v?.id)
    sound.charge(charge?Math.min(1,(f.tick-charge.start)/40):0)
    const pilot=f.pilots.find(q=>q.id===f.you)
    const rush=!v&&pilot?.vy< -7?Math.min(1,-pilot.vy/165):0
    if(n!==7&&!v?.lunar)bed('wind','environment',wet?.03:Math.min(.94,.16*(f.sky?.wind??1)+rush*.74),.94+rush*.54)
    if(v&&inside)bed('cabin','vehicles',.23,v.kind==='Bubble'?.8:1)
    if(wet)bed('dive','environment',.35,.9)
    if(n===6||!n&&p.z>shore(p.x)-150)bed('surf','environment',.34)
    if(p.y>930){
      const ark=f.fleet.find(o=>o.kind==='Meridian')
      if(ark)bed('cathedral','environment',.42,.95,ark,3500)
    }
    if(n===5)bed('canopy','environment',.28)
    if(n===4)bed('fire','environment',.16,.71)
    if(!n&&h){
      // A deep gallery can share its coordinates with a forest overhead.
      // Keep the close canopy and bird calls outside the rock ceiling.
      const height=p.y-w.heightAt(p.x,p.z)
      if(Math.abs(height)<55&&biome(p.x,p.z)==='Woodland'&&
          (height>=0||!Number.isFinite(w.caves.roof(p.x,p.y+1,p.z)))){
        bed('canopy','environment',.23)
        if(8.5+(f.tick/24000)%13>18.8)bed('crickets','environment',.2)
        else play('bird','environment',.29,1,undefined,105,12)
      }
      if((spillAt-=dt)<=0){
        spill=strongest(w.tributarySpills(),p.x,p.z)
        if(!spill.power)spill=strongest(w.spills(),p.x,p.z)
        spillAt=.1
      }
      if(spill?.power){
        bed('rapids','environment',.53*spill.power,1.05,spill.lip,135)
        bed('spill','environment',.67*spill.power,.87,spill.base,165,true,'falls')
      }
      bed('factory','environment',.56,.91,{x:25,y:10,z:0},155)
      if(p.z>damZ&&p.z<shore(p.x))bed('river','environment',v||pilot?.jet ? .22 : .37,1,{x:riverX(p.z),y:1,z:p.z},174)
      if(hydro){
        if(h.gate!==hydro.gate||h.lock.phase!==hydro.phase)play('gate','environment',.7,.85,dam,280)
        if(h.repair&&!hydro.repair)play('boom','environment',1,.7,dam,730)
      }
      if(h.gate||h.repair)bed('spill','environment',.71,.91,dam,380)
      if(h.lock.phase||h.pump>=0)bed('pump','environment',.59,.89,dam,245)
      hydro={phase:h.lock.phase,repair:h.repair,gate:h.gate}
    }
  }
  function vehicle(v,m,me,w){
    if(!v.driver&&!v.route?.calling&&v.kind!=='Kestrel')return
    const k=v.kind,a=m.walk,p=v.id===me.seat?undefined:m.pos
    const loop=(key,g,rate,range=210)=>bed(key,'vehicles',g,rate,p,range,true,v.id+key)
    if(isRoad(k)){
      if(v.driver&&v.drive&&!v.carrier&&!v.task)driveSound(v.id,k,v.drive,p)
      return
    }
    if(v.trackSpeed&&!v.air&&!v.afloat)trackSound(v.id,v.trackSpeed,a,p)
    if(k==='Sol'||k==='Nova'){
      if(!v.air&&a>.02)loop('servo',.11+.09*a,.68+.16*a,88)
      return
    }
    if(k==='Base')return
    if(k==='Kestrel'){
      if(v.shield&&!v.task&&!v.docked)loop('fieldhold',.77,1.07,175)
      if(!powered(v))return
      const speed=Math.min(1,Math.max(Math.abs(v.velocity||0),m.speed||0)/145)
      const spin=v.task||v.air?1:v.spool
      const thrust=Math.min(1,v.task ? .82 : v.lifting ? spin : Math.abs(v.vertical||0)/24)
      const h=Math.max(0,v.y-Math.max(w.water(v.x,v.z),w.bedAt(v.x,v.z)))
      loop('fanhover',.4+.43*spin+.17*thrust,.72+.36*spin+.23*thrust+.25*speed,620)
      loop('flyby',(.32+.46*speed+.24*thrust)*spin,.88+.37*speed+.16*thrust,780)
      if(h<42)loop('vectorwash',(.36+.45*thrust)*(1-h/42)*spin,.77+.28*thrust,200)
      if(v.cruise&&!v.lunar)loop('cruiserush',.43*speed+.37*(v.orbit||0),.91+.38*(v.orbit||0),520)
    }else{
      const cue=({Anchor:'boat',Bubble:'sub',Meridian:'fusion',Rail:'rail'})[k]||'fortress'
      loop(cue,.34+.23*a,.86+.31*a)
      if(k==='Bubble'&&trim.has(v.id)){
        loop('trimpump',.49,trim.get(v.id).rate,115)
        loop('trimwash',.51,.96,86)
      }
      if(k==='Bubble'&&Number.isFinite(w.caves.roof(v.x,v.y,v.z))&&w.caves.level(v.x,v.y,v.z)>v.y)
        loop('cavewash',.29+.25*a,.86+.29*a,85)
      if(k==='Anchor')loop('wake',.52*a,.82+.26*a)
      if(cue==='fortress'&&!v.air)loop(w.water(v.x,v.z)>v.y+.3?'floatdrive':'tread',.49*a,1.04)
    }
  }
  function pack(p,m,me){
    const load=p.flare ? .92 : Math.min(1,(m.speed||0)/32+.18)
    const at=p.id===me.id?undefined:m.pos
    bed('jet','vehicles',.23+.1*load,.84+.13*load,at,115,!!at,'packwash'+p.id)
    bed('packburn','vehicles',.61+.26*load,1.06+.42*load,at,135,!!at,'pack'+p.id)
    bed('jetsurge','vehicles',.24+.12*load,.9+.16*load,at,80,!!at,'jetcore'+p.id)
  }
  return {reset,sample,scene,vehicle,pack,boots,groundRift:e=>groundRiftSound(e,e.entering)}
}
