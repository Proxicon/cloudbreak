import {specimens} from './test-sites.js'

export type Slots=string[]
export type Loadout={slots:Slots,tools:Record<string,string>,label:string}
export const rootName=(species:string)=>species[0].toUpperCase()+species.slice(1).replace(/[A-Z]/g,s=>' '+s.toLowerCase())+' root'
export const isRoot=(id:string)=>id.startsWith('root:')&&specimens.tree.includes(id.slice(5))

// References only. Quantities always come from the current authoritative frame.
export function defaultSlots(hand:boolean,weapons:string[],cutter:boolean){
  return ['gun0',weapons[1]?'gun1':'',weapons[2]?'gun2':'',cutter?'excavator':'',hand?'build':'',hand?'helios':'','']
}
export function validSlots(slots:unknown,defaults:Slots):slots is Slots{
  return Array.isArray(slots)&&slots.length===7&&slots.every(id=>typeof id==='string'&&
    (!id||defaults.includes(id)||defaults.includes('build')&&isRoot(id))&&(!id||slots.indexOf(id)===slots.lastIndexOf(id)))&&
    defaults.every(id=>!id||slots.includes(id))
}
// Keep essential actions reachable even when all slots are occupied.
// Dropping a new root onto a tool moves the tool to an open slot.
export function assignSlot(slots:Slots,id:string,index:number){
  if(!Number.isInteger(index)||index<0||index>=7)return false
  const from=slots.indexOf(id),old=slots[index]
  if(id===''){
    if(!isRoot(old))return false
  }else if(from>=0)slots[from]=old
  else{
    if(!slots.includes('build')||!isRoot(id))return false
    if(old&&!isRoot(old)){
      const spare=slots.indexOf('')
      if(spare<0)return false
      slots[spare]=old
    }
  }
  slots[index]=id
  return true
}

export function hotbar(prefix:string){
  let key='',defaults:Slots=[],loadout:Loadout={slots:[],tools:{},label:''}
  function profile(pilot:string,seat:string,weapons:string[],cutter:boolean){
    const next=prefix+'-shortcuts-v1-'+pilot+'-'+seat
    if(key===next)return
    key=next
    const hand=seat==='Pilot'
    defaults=defaultSlots(hand,weapons,cutter)
    const tools:Record<string,string>={}
    weapons.forEach((name,i)=>{tools['gun'+i]=name})
    if(cutter)tools.excavator='Excavator'
    if(hand){tools.build='Build';tools.helios='Helios'}
    let slots=defaults.slice()
    try{
      const saved=JSON.parse(localStorage.getItem(key)??'null')
      if(validSlots(saved,defaults))slots=saved
    }catch{/* Storage may be disabled. Keep the session layout. */}
    loadout={slots,tools,label:hand?'On foot':seat}
  }
  function assign(id:string,index:number){
    if(id==='reset')loadout.slots=defaults.slice()
    else if(!assignSlot(loadout.slots,id,index))return 'Choose a free slot or replace another root.'
    try{localStorage.setItem(key,JSON.stringify(loadout.slots))}
    catch{return 'Layout changed for this session. Browser storage is unavailable.'}
    return id==='reset'?'Default shortcuts restored.':id?'Slot '+(index+1)+' assigned.':'Slot cleared.'
  }
  return {profile,assign,read:()=>loadout,key:(id:string)=>loadout.slots.indexOf(id)+1}
}

export function cycleSlot(slots:Slots,current:string,direction:number,available:(id:string)=>boolean){
  let index=slots.indexOf(current)
  if(index<0&&direction<0)index=0
  for(let n=0;n<slots.length;n++){
    index=(index+(direction>0?1:-1)+slots.length)%slots.length
    const id=slots[index]
    if(id&&available(id))return id
  }
}
