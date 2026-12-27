import {sound} from './audio'
import {profiles,type DrivePose,type RoadKind} from './driving'

type Point={x:number,y:number,z:number}
const engines={ATV:'quadload',Kudu:'kududrive',Springbok:'bokdrive',Pangolin:'pangodrive'}
const note={ATV:1.14,Kudu:.86,Springbok:1.09,Pangolin:1}
const unit=(x:number)=>Math.min(1,Math.max(0,x))

export function warmGround(kind:RoadKind){
  sound.warm([engines[kind], 'axlehit','brushhit','tyrerock','tyregrit','tyreskid','roadwet','snowroll',
    'drivelift','climbgrip',...(kind==='Pangolin'?['pwrstart','pwrstop']:['wheelstart','wheelstop'])])
}
export function groundRiftSound(point:Point,entering=true){
  sound.play('roadgate','vehicles',.84,entering?1.06:.83,point,130,0)
}
export function ignition(kind:RoadKind,on:boolean,point?:Point){
  const key=(kind==='Pangolin'?'pwr':'wheel')+(on?'start':'stop')
  sound.play(key,'vehicles',.74,note[kind],point,96)
  if(on)warmGround(kind)
}
export function contactSound(pose:DrivePose,before:Pick<DrivePose,'land'|'bump'|'rock'>,kind:RoadKind,point?:Point){
  if(pose.land>before.land)sound.play('axlehit','vehicles',.82,note[kind],point,88)
  // Consecutive poses may span several physics steps. Play just the latest
  // strike and let the two short gravel tails alternate over the rolling bed.
  if((pose.rock??0)>(before.rock??0)){
    const pace=unit(Math.abs(pose.speed)/profiles[kind].speed)
    sound.play('tyrerock','vehicles',.72+.32*pace,note[kind]*(.96+.14*pace),point,74,.12)
  }
  // Both vehicles carry a collision counter. Coalesce a single pair at the mixer.
  if(pose.bump>before.bump)sound.play('brushhit','vehicles',.84,note[kind],point,92,.12)
}

// Local and remote vehicles use the same load, slip and wheel contacts. One
// slot per layer allows the mixer to fade last frame's surface automatically.
export function driveSound(id:string,kind:RoadKind,d:DrivePose,point?:Point){
  const speed=unit(Math.abs(d.speed)/profiles[kind].speed)
  const run=unit(Math.abs(d.speed)*.28)
  const bed=(layer:string,key:string,gain:number,rate:number,range=98)=>
    sound.bed(key,'vehicles',gain,rate,point,range,!!point,id+'-'+layer)
  const rpm=.76+speed*.52+d.load*.21
  const gain=kind==='Pangolin' ? .65 : kind==='Kudu' ? 1.28 : 1
  bed('motor',engines[kind],gain*(.34+speed*.19+d.load*.46),rpm,185)
  if(kind==='ATV')bed('idle','atv',.23,.85+speed*.28)
  if(!d.grounded){
    bed('air','drivelift',.16+.26*d.load,rpm)
    return
  }
  bed('wheels',d.wet>.12?'roadwet':d.powder?'snowroll':'tyregrit',run*(.27+.23*speed),.77+.49*speed,76)
  bed('slip','tyreskid',d.slip*.51,.84+.38*speed,84)
  const flex=Math.max(...d.travel)-Math.min(...d.travel)
  bed('joints','climbgrip',run*unit(flex*.9+Math.abs(d.pitch)*d.load)*.54,note[kind],55)
}
export function trackSound(id:string,speed:number,load:number,point?:Point){
  const pace=unit(Math.abs(speed)/18)
  sound.bed('trackload','vehicles',.42*pace+.60*unit(load),.71+.34*pace+.13*unit(load),point,220,!!point,id+'-tracks')
}
