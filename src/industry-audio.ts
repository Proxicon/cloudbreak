import {sound} from './audio'

type Point = {x:number, y:number, z:number}
const keys = [
  'kitclick','oreping','orestrike','oreload','orecrack','oregrab',
  'woodstrike','woodfall','oreforge','panelset','panelmend','panelbreak',
  'rockchip','rockbreak'
]

export function industryWarm(){
  sound.warm(keys)
}

// Each stroke has an attack, a brief loaded contact and a natural release.
// No persistent voice can survive the operator leaving the work site.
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
  const timber=/wood|timber|exotic/i.test(material)
  const pitch=material==='basalt'?.85:material==='granite'?.94:material==='obsidian'?1.13:1
  switch(action){
    case 'inventory': ui('kitclick',.48,1.12);break
    case 'deny': ui('kitclick',.51,.68);break
    case 'scan': ui('oreping',.48,.78);break
    case 'collect': ui('oregrab',.4,1.09);break
    case 'transfer': ui('oregrab',.58,.84);break
    case 'mine':
      physical('orestrike',.83,1,86,true)
      physical('oreload',.44,.98,75,true,.38)
      break
    case 'fracture': physical('orecrack',.95,.91,145,true);break
    case 'chipRock': physical('rockchip',.88,pitch,98,true,.13);break
    case 'breakRock': physical('rockbreak',.95,pitch,140,true);break
    case 'wood':
    case 'chop': physical('woodstrike',.89,1,84,true);break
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
