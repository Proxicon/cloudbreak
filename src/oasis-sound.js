import {sound} from './audio'

const cues=['oasisdrive','oasispump','oasisflow','oasishose','oasislink','oasisvalve','oasisearth','oasisplant','oasisdraw','oasisgreen']
const hardware=new Set(['tankBuild','tankLink','tankPark','tankValve','shipPump','shipPipe'])
export function hardwareSound(e,f,me){
  if(!hardware.has(e.type))return false
  if(e.planet===f.planet&&f.tick-e.tick<9){
    const local=e.ship&&e.ship===me.seat
    const link=e.type==='tankLink'||e.type==='tankBuild'||e.type==='tankPark'
    sound.play(link?'oasislink':'oasisvalve','vehicles',link?.64:.45,
      (e.open??!!e.mode)?1.1:.84,local?undefined:e,link?145:78)
  }
  return true
}

export function sampleOasis(f,before){
  if(!before||before.planet!==f.planet){sound.warm(cues);return}
  const events=before.industry?.events??[]
  for(const e of f.industry?.events??[]){
    if((e.action==='plant'||e.action==='uproot')&&f.tick-e.tick<9&&!events.some(o=>o.id===e.id))
      sound.play('oasisplant','environment',.65,e.action==='plant'?1:.78,e,45)
  }
  for(const t of f.oasis?.trees??[]){
    if(!t.litres||t.dead)continue
    const old=before.oasis?.trees.find(q=>q.id===t.id)
    if(old&&(!old.litres||old.litres<500&&t.litres===500))sound.play('oasisgreen','environment',.51,old.litres?1.16:1,t,40)
  }
}

export function oasisBeds(f,seat){
  if(!f.oasis)return
  for(const v of f.fleet){
    const pipe=v.pipe
    if(!pipe)continue
    const at=v.id===seat?undefined:v
    if(!pipe.open||pipe.hint==='Lowering pipe')
      sound.bed('oasisdrive','vehicles',.43,pipe.open?.87:1.15,at,115,!!at,'drive'+v.id)
    if(pipe.mode&&pipe.hint!=='Lowering pipe'){
      const pour=pipe.mode==='pour'
      sound.bed('oasispump','vehicles',pour?.29:.48,pour?.75:.95,at,155,!!at,'pump'+v.id)
      if(pour)sound.bed('oasisflow','environment',.65,1,pipe.tip,170,true,'flow'+v.id)
    }
  }
  for(const t of f.oasis.tankers)if(t.open)
    sound.bed('oasisflow','environment',.44,1.17,t,53,true,'tap'+t.id)
  for(const [key,sources] of [['oasishose',f.oasis.sprays],['oasisdraw',f.oasis.refills]])
    for(const q of sources){
      const remote=q.actor!==f.you
      sound.bed(key,'vehicles',.46,1,remote?q:undefined,42,remote,key+q.actor)
    }
}
