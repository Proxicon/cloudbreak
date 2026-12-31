import {sound} from './audio'
import type {Harvest} from './harvest'
import type {PostView} from './outpost'

type Point = {x:number, y:number, z:number}
const keys = [
  'aegisfit','aegisstart','aegiscore','aegisoff','aegislock','aegispump','aegisleak','aegisrise','aegisgrid','aegisblock','aegispass',
  'kitclick','oreping','orestrike','oreload','orecrack','oregrab','stardock','starforge',
  'woodstrike','woodfall','oreforge','panelset','panelmend','panelbreak',
  'rockchip','rockbreak','irisopen','irisclose','hoistride','denied',
  'linkpulse','fluxfield','veindraw','woodflux','veinfinish','cauterise','linkoff',
  'helioson','heliosoff','podlock','borespin','borecut','borestop',
  'lunarBeamStart','lunarBeamLoop','lunarBeamHit','lunarBeamStop',
  'padAim','padTouch','padCargo','postBuild','postUpgrade','postBeacon','postAlert',
  'kilnStart','kilnLoad','kilnRun','kilnStop'
]

// The selector is local to the pilot. Only the physical cutter carries
// across a gallery to other pilots.
export function stationSound(mixer:Pick<typeof sound,'play'>){
  mixer.play('podlock','interface',.63,1,undefined,110,.12)
}

export function industryWarm(){
  sound.warm(keys)
}

// Keep a voice per working machine, including another pilot's processor.
export function factorySound(){
  const previous=new Map<string,PostView['machines'][number]>()
  return (machines:PostView['machines'])=>{
    for(const m of machines){
      const last=previous.get(m.id)
      if(m.running&&!last?.running)sound.play('kilnStart','environment',.61,1,m,88)
      if(last&&m.processed>last.processed)sound.play('kilnLoad','environment',.43,1,m,70,.46)
      if(m.running)sound.bed('kilnRun','environment',.49,1,m,86,true,'kiln'+m.id)
      else if(last?.running)sound.play('kilnStop','environment',.55,1,m,78)
      previous.set(m.id,m)
    }
    for(const id of previous.keys())if(!machines.some(m=>m.id===id))previous.delete(id)
  }
}

// One pair of voices per operator. Repeated snapshots of the same stroke
// retune the voices without firing another attack or completion.
export function harvestSound(replicated=false){
  type Beam={id:string,contact:boolean,harvest?:Harvest}
  const active=new Map<string,{hit:Harvest,at?:Point,frame:number,done:boolean}>()
  function complete(wood:boolean,at?:Point){
    sound.play(wood?'cauterise':'veinfinish','combat',.84,1,at,105)
  }
  // On a network a button-up can overtake the last visible cutter pose.
  // The same confirmed event that accounts for the loot closes the sound.
  function finish(e:Point & {action:string,emitter:string,target:string},local:boolean){
    const last=active.get(e.emitter)
    if(last?.hit.id===e.target)last.done=true
    if(last?.hit.links)return
    complete(e.action==='fell',local?undefined:e)
  }
  let frame=0
  function step(beams:Beam[],local:string){
    frame++
    for(const beam of beams){
      const id=beam.id,h=beam.harvest
      if(!beam.contact||!h)continue
      const last=active.get(id),fresh=!last||last.hit.kind!==h.kind||
        last.hit.id!==h.id&&last.hit.next?.id!==h.id
      const at=id===local?undefined:h
      if(h.links){
        // One voice per ship. Retune the bed with real working emitters
        // and play a single impact for a simultaneous stroke.
        if(fresh)sound.play('lunarBeamStart','combat',.78,1,at,115)
        if(fresh||last.hit.id!==h.id||last.hit.health!==h.health)
          sound.play('lunarBeamHit','combat',.52,1,at,105,.1)
        if(!h.finished)sound.bed('lunarBeamLoop','combat',.56+.07*h.links.length,.92+.05*h.links.length,at,105,!!at,'lunar'+id)
        active.set(id,{hit:h,at,frame,done:h.finished})
        continue
      }
      if(fresh)sound.play('linkpulse','combat',.89,1,at,85)
      const done=h.finished||!fresh&&last.done
      if(done){
        if(!replicated&&(fresh||!last.done))complete(h.kind!=='ore',at)
      }else{
        const ore=h.kind==='ore',load=h.progress
        sound.bed('fluxfield','combat',.75+.27*load,.85+.32*load,at,82,!!at,'flux'+id)
        sound.bed(ore?'veindraw':'woodflux','combat',ore?.89:1.43,.88+.27*load,at,75,!!at,'draw'+id)
      }
      active.set(id,{hit:h,at,frame,done})
    }
    for(const [id,q] of active)if(q.frame!==frame){
      if(q.hit.links)sound.play('lunarBeamStop','combat',.68,1,q.at,100)
      else if(!q.done)sound.play('linkoff','combat',.74,1,q.at,75)
      active.delete(id)
    }
  }
  return Object.assign(step,{finish})
}

export function industrySound(action:string, point?:Point, local=true, material=''){
  // A fortress chase camera can be 125 m behind its operator. Keep the
  // controls audible in that view. Bystanders hear the actual work site.
  const operator=local&&['mine','fracture','chipRock','breakRock','chop','wood','craft','smelt'].includes(action)
  const ui=(key:string,gain:number,rate=1)=>{
    if(local)sound.play(key,'interface',gain,rate,undefined,110,key==='oregrab'?.25:.09)
  }
  const physical=(key:string,gain:number,rate:number,range:number,combat=false,interval=.16)=>{
    if(!point&&!local)return
    sound.play(key,combat?'combat':'environment',gain,rate,operator?undefined:point,range,interval)
  }
  if(action.startsWith('aegis'))return physical(action,.82,1,240)
  if(action==='stardock'||action==='starforge')return ui(action,.65)
  const timber=/wood|timber|exotic/i.test(material)
  const pitch=material==='basalt'?.85:material==='granite'?.94:material==='obsidian'?1.13:1
  switch(action){
    case 'postBuild': physical(action,.95,1,120);break
    case 'postUpgrade': physical(action,.79,1,88);break
    case 'postBeacon': ui(action,.55);break
    case 'padCargo': physical(action,.78,1,100);break
    case 'mountLight': physical('helioson',.9,1,85);break
    case 'recoverLight': physical('heliosoff',.79,1,72);break
    case 'doorOpen': physical('irisopen',.83,1,65);break
    case 'doorClose': physical('irisclose',.87,1,72);break
    case 'rideLift': physical('hoistride',.65,1,60);break
    case 'lockDenied': ui('denied',.56);break
    case 'inventory': ui('kitclick',.48,1.12);break
    case 'deny': ui('kitclick',.51,.68);break
    case 'scan': ui('oreping',.48,.78);break
    case 'collect': ui('oregrab',.4,1.09);break
    case 'transfer': ui('oregrab',.58,.84);break
    case 'mine':
      physical('orestrike',.38,1,86,true)
      physical('oreload',.21,.98,75,true,.38)
      break
    case 'fracture': physical('orecrack',.95,.91,145,true);break
    case 'chipRock': physical('rockchip',.88,pitch,98,true,.13);break
    case 'breakRock': physical('rockbreak',.95,pitch,140,true);break
    case 'wood':
    case 'chop': physical('woodstrike',.45,1,84,true);break
    case 'fall':
    case 'fell': physical('woodfall',1,.96,175);break
    case 'smelt': physical('oreforge',.92,1,74);break
    case 'craft': physical('panelmend',.75,1.22,61);break
    case 'build':
    case 'place': physical('panelset',.9,timber?1.19:.96,120);break
    case 'repair': physical('panelmend',1,.89,68);break
    case 'hit': physical(timber?'woodstrike':'orestrike',.78,.78,112,true);break
    case 'breach': physical('panelbreak',1,timber?1.22:.94,255,true,.32);break
    case 'dismantle': physical('panelset',.78,.74,95);break
  }
}
