import {strongest} from './scene-audio'
import {sound} from './audio'
import {damX,damZ,riverX,shore,biome} from './terrain-data'

const themes=['home','ember','frost','lumina','inferno','verdara','ocean']
const dam={x:damX,y:10,z:damZ}
const {bed,play}=sound
export function crewSound(){
  let last,hydro,walk=0,seat,spill,spillAt=0
  const strides=new Map()
  function reset(){last=hydro=seat=spill=undefined;spillAt=0;walk=0;strides.clear();sound.charge(0)}
  // Measure travelled metres between authoritative poses. Step cadence
  // stays the same in a hidden cockpit, on a low preset or at high FPS.
  function sample(f,me){
    if(me.seat!==seat){
      const kind=f.fleet.find(v=>v.id===me.seat)?.kind
      const bank=({Sol:'mech servo jet boost titanorb flare',Nova:'mech servo jet boost titanorb flare',
        Anchor:'boat anchororb wake',Kestrel:'lift hover landing boost wingorb orbcast orbfall',
        Bubble:'ballast scan wingorb',Rail:'horn brake clack railorb',ATV:'quad brake wingorb',
        Meridian:'ignite arrive rift skylock'})[kind]||(kind?'gate servo ignite fortorb whine brake':'steel grass jet')
      sound.warm((bank+' vaporhit earthhit blast orbrush').split(' '))
      if(last)play(kind==='ATV'?'quad':kind?'click':'brake','vehicles',.34)
      seat=me.seat
    }
    const before=last
    last=f
    if(!before||before.planet!==f.planet)return
    for(const v of f.fleet){
      const q=before.fleet.find(o=>o.id===v.id)
      if(!q)continue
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
      if(v.kind==='Bubble'&&Math.abs(v.y-q.y)>.15)play('ballast','vehicles',.36,v.y>q.y?1.1:.85,pos,95,1.9)
      if(v.tool!==q.tool)play('servo','vehicles',.38,1.24,pos,90)
      if(v.air!==q.air&&q.air!=null)
        play(v.air?(v.kind==='Kestrel'?'lift':v.kind==='Sol'||v.kind==='Nova'?'boost':'ignite'):v.afloat?'skywash':v.kind==='Kestrel'?'landing':'mech','vehicles',.72,.86,pos,180)
      if(q.boost!==v.boost&&v.boost)play('boost','vehicles',.6,1,pos,220)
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
    if(old.vy< -7){
      play(me.swim?'paddle':me.y>900?'steel':'grass','environment',.65)
      walk=0
      return
    }
    if(Math.abs(old.y-me.y)>21&&me.y>14000)play('lift','vehicles',.64)
    const delta=Math.hypot(old.x-me.x,old.z-me.z)
    if(delta<4)walk+=delta
    if(walk>1.85){
      walk=0
      play(me.swim?'paddle':me.y>9?'steel':me.planet?'step':'grass','environment',.41)
    }
  }
  function scene(f,p,v,inside,wet,h,dt,w){
    const n=f.planet
    sound.score(p.y>5000?'orbit':themes[n],v?.kind==='Kestrel'&&v.air,wet,dt)
    const charge=f.charges?.find(c=>c.id===v?.id)
    sound.charge(charge?Math.min(1,(f.tick-charge.start)/40):0)
    const pilot=f.pilots.find(q=>q.id===f.you)
    const rush=!v&&pilot?.vy< -7?Math.min(1,-pilot.vy/165):0
    bed('wind','environment',wet?.03:Math.min(.94,.16*(f.sky?.wind??1)+rush*.74),.94+rush*.54)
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
      const near=p.y-w.heightAt(p.x,p.z)<55
      if(near&&biome(p.x,p.z)==='Woodland'){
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
      if(p.z>damZ&&p.z<shore(p.x))bed('river','environment',.52,1,{x:riverX(p.z),y:1,z:p.z},174)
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
    if(!v.driver&&!v.route?.calling)return
    const k=v.kind,a=m.walk,p=v.id===me.seat?undefined:m.pos
    const loop=(key,g,rate,range=210)=>bed(key,'vehicles',g,rate,p,range,true,v.id+key)
    if(k==='Sol'||k==='Nova'){
      if(!v.air&&a>.02)loop('servo',.11+.09*a,.68+.16*a,88)
      return
    }
    if(k==='Base')return
    if(k==='Kestrel'){
      if(v.air){
        loop('hover',.48+.14*a,.87+.24*a,315)
        const h=v.y-Math.max(w.water(v.x,v.z),w.bedAt(v.x,v.z))
        if(h>=0&&h<24)loop(w.water(v.x,v.z)>w.bedAt(v.x,v.z)?'wake':'leaf',.3*(1-h/24),1.31,105)
        if(v.cruise)loop('cruise',.52*a,1.08,405)
      }
    }else{
      const cue=({Anchor:'boat',Bubble:'sub',Meridian:'fusion',ATV:'atv',Rail:'rail'})[k]||'fortress'
      loop(cue,.34+.23*a,.86+.31*a)
      if(k==='Anchor')loop('wake',.52*a,.82+.26*a)
      if(k==='ATV'||cue==='fortress'&&!v.air)loop(w.water(v.x,v.z)>v.y+.3?'floatdrive':'tread',.49*a,1.04)
    }
  }
  return {reset,sample,scene,vehicle}
}
