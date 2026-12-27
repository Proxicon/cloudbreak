import {sound} from './audio'
import type {Gait} from './gait'

type Position={x:number,y:number,z:number}
const cues=['evaboot','evajoint','evaland','step','grass','steel','powder','paddle','packwater']
export function warmSuit(){sound.warm(cues)}

// Consume the same one-frame contacts as the legs, including in first person.
// The heel and its short piston return share one voice. Keep the surface
// separate so a change from a steel ramp to snow is audible on the next step.
export function suitContact(g:Gait,at?:Position){
  if(!g.step&&!g.impact&&!g.jump&&!g.splash&&!g.stroke)return
  // Let nearby simultaneous contacts share a short cooldown. They must never
  // suppress the wearer's own contact, even when both land in the same frame.
  const limit=at ? .045 : 0
  if(g.splash)return sound.play('packwater','environment',.86,1,at,72,limit)
  if(g.stroke)return sound.play('paddle','environment',.4,1,at,31,limit)
  if(g.jump)return sound.play('evajoint','environment',.27,1.07,at,24,limit)
  const load=Math.min(1,g.speed/9)
  const rate=g.impact?1-.18*g.impact:.91+load*.13+g.step*.025
  const soft=g.surface==='powder'||g.surface==='paddle'
  const gain=g.impact ? .4+.22*g.impact : .32+.13*load
  sound.play(g.surface,'environment',soft?gain*1.17:gain,rate,at,36,limit)
  if(g.impact)sound.play('evaland','environment',.42+.36*g.impact,rate,at,53,limit)
  else sound.play('evaboot','environment',(soft ? .26 : .4)+.11*load,rate,at,34,limit)
}
