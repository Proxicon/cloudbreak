import {items,worldsOf,type Stock} from './industry'
import {kitIcon} from './kit-art'
import {tankCost,tankCapacity} from './oasis-hardware.js'
import {isRoot,rootName,type Loadout} from './shortcuts'

export type OasisKit={
  pack:number, roots:Stock,
  activity?:{leader:string,counts:number[],pin:number|null},
  crews?:{pilot:string,name:string}[]
}
export const esc=(s:string)=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')
export const litres=(n:number)=>Math.floor(n).toLocaleString('en-US')+' L'
const quantity=(n:number)=>'<b>×'+n.toLocaleString('en-US')+'</b>'
export function shortcutName(id:string,loadout:Loadout){
  return isRoot(id)?rootName(id.slice(5)):loadout.tools[id]??items[id]?.name??'Empty'
}
function shortcutCount(id:string,stock:Stock,roots:Stock){
  return isRoot(id)?roots[id.slice(5)]??0:id==='helios'?stock.helios??0:undefined
}
const draggable=(id:string)=>' data-shortcut="'+id+'" draggable="true"'
export function shortcuts(loadout:Loadout,stock:Stock,roots:Stock,selected:string,edit=false){
  return loadout.slots.map((id,i)=>{
    const name=shortcutName(id,loadout),n=shortcutCount(id,stock,roots)
    const content='<kbd>'+(i+1)+'</kbd>'+(id?kitIcon(id):'')+(n===undefined?'':'<em>'+n+'</em>')
    const title='Slot '+(i+1)+' · '+name
    return edit?'<button data-slot="'+i+'" title="'+title+'" aria-label="'+title+'"'+(id?draggable(id):'')+'>'+content+'</button>':
      '<span aria-current="'+(!!id&&id===selected)+'" aria-label="'+title+'">'+content+'<b>'+name+'</b></span>'
  }).join('')
}
export function kitFooter(loadout:Loadout,stock:Stock,roots:Stock,selected:string){
  const ready=selected&&(isRoot(selected)?loadout.tools.build:loadout.tools[selected])
  return '<div class="kitShortcuts"><div><strong>'+esc(loadout.label)+' shortcuts</strong><small>'+
    (ready?'Place '+shortcutName(selected,loadout)+' with 1–7 or click a slot.':'Drag a tool or root onto a slot.')+'</small></div>'+
    '<div class="kitBar">'+shortcuts(loadout,stock,roots,selected,true)+'</div>'+
    (isRoot(selected)&&loadout.slots.includes(selected)?'<button data-unbind>Clear slot</button>':'')+
    '<button data-defaults>Reset</button></div>'
}
export function packPanel(stock:Stock,hold:Stock|undefined,loadout:Loadout,oasis:OasisKit|undefined,showHold:boolean,chosen:string,supplyShip?:string){
  const hand=!!loadout.tools.build,roots=oasis?.roots??{},bag=showHold?hold:stock
  function tile(id:string,n?:number){
    const name=shortcutName(id,loadout)
    const bind=!showHold&&(loadout.tools[id]||isRoot(id)&&hand)
    return '<button class="kitTile" data-item="'+id+'" aria-pressed="'+(chosen===id)+'" title="'+name+'"'+
      (bind?draggable(id):'')+'>'+kitIcon(id)+'<span>'+name+'</span>'+(n===undefined?'':quantity(n))+'</button>'
  }
  let left='<div class="kitSub"><button data-bag="pack" aria-pressed="'+!showHold+'">Personal pack</button>'+
    '<button data-bag="hold" aria-pressed="'+showHold+'">Ship hold</button>'+
    (oasis?'<small>Backpack '+litres(oasis.pack)+' / 250 L</small>':'')+'</div>'
  if(!showHold){
    left+='<div class="kitGrid kitTools">'+Object.keys(loadout.tools).map(id=>tile(id,shortcutCount(id,stock,roots))).join('')+'</div>'
  }
  const stacks=Object.entries(bag??{}).filter(([id])=>id!=='helios'||!hand||showHold)
  const plantings=Object.entries(roots).filter(([id,n])=>n>0&&isRoot('root:'+id))
  if(!showHold&&plantings.length)left+='<h4>Roots</h4><div class="kitGrid">'+
    plantings.map(([id,n])=>tile('root:'+id,n)).join('')+'</div>'
  if(stacks.length)left+='<h4>'+(showHold?'Cargo':'Supplies')+'</h4><div class="kitGrid">'+
    stacks.map(([id,n])=>tile(id,n)).join('')+'</div>'
  else if(showHold)left+='<p>'+(hold?'This hold is empty.':'Board a Kestrel or Miner to see its cargo.')+'</p>'
  else if(!plantings.length&&!stock.helios)left+='<p>Collect ore, timber and roots to fill your pack.</p>'
  if(showHold&&hold)left+=supplyShip?
    '<p><button data-tab="outpost">Manage supplies · '+esc(supplyShip)+'</button></p>':
    '<p><button data-yard>Deliver at Meridian</button></p>'
  let detail=''
  if(chosen){
    const root=isRoot(chosen),qty=root?roots[chosen.slice(5)]??0:bag?.[chosen]
    const label=shortcutName(chosen,loadout)
    const info=root?'A planted root needs 500 L to mature. Plant on solid ground near a pond or water it by hand.':
      chosen==='excavator'?'Hold its slot number to see tool modes. Right click in Ground mode to repair a breach or raise a bank.':
      chosen==='helios'?'Mount a light on rock or recover one you own.':
      worldsOf[chosen]?'Found on '+worldsOf[chosen]+'.':''
    detail='<div class="kitDetail"><strong>'+kitIcon(chosen)+label+(qty===undefined?'':' · '+qty)+'</strong><small>'+info+'</small>'+
      (root&&!hand?'<small>Step out to plant this root.</small>':'')+
      (!showHold&&(loadout.tools[chosen]||root&&hand)?'<button data-equip="'+chosen+'" '+(root&&!qty?'disabled':'')+'>'+
        (root?'Select to plant':'Equip')+'</button>':'')+'</div>'
  }
  return {left,detail}
}

export function tankerOrder(stock:Stock,present:boolean){
  const costs=Object.entries(tankCost)
  const ready=present&&costs.every(([key,n])=>(stock[key]??0)>=n)
  return '<div class="kitDetail"><strong>'+kitIcon('tanker')+'Shared tanker · '+litres(tankCapacity)+'</strong>'+
    '<small>Uses ingots in your personal pack. Reverse a Kestrel or Miner to the rack and press E to link.</small>'+
    costs.map(([id,n])=>'<button class="kitCost" data-guide="'+id+'">'+kitIcon(id)+items[id].name+' '+(stock[id]??0)+'/'+n+'</button>').join(' ')+
    '<div class="kitActions"><button data-oasis="buildTanker" '+(ready?'':'disabled')+'>Build tanker</button></div></div>'
}

const objectives=['Collect five roots','Bring 5,000 L of water','Fill a pond','Plant five roots','Grow five mature trees']
const goals=[5,5000,1,5,5]
function progress(i:number,n:number){
  const count=Math.min(goals[i],Math.floor(n))
  return i===1?litres(count)+' / 5,000 L':count+' / '+goals[i]
}
export function reminder(activity:OasisKit['activity']){
  if(!activity||activity.pin==null)return ''
  const i=activity.pin
  return 'First Oasis · '+objectives[i]+' · '+progress(i,activity.counts[i])
}
export function oasisPanel(oasis:OasisKit,excavator:number,step:number,player?:string,drag=false){
  const a=oasis.activity,crews=oasis.crews??[]
  const key=excavator?'Hold '+excavator:'Hold the excavator key'
  const primary=drag?'Press P':'Left click'
  const hints=[
    'Cut a tree with the excavator. Once it falls, aim at the stump. '+primary+' to collect a root. Bring a mixture or five of a favourite species.',
    'Hover above a river or ocean in either Kestrel. '+key+' and select Water. '+(drag?'Hold P':'Hold left click')+' to fill the tanker first, then the ship. Retract the pipe before you travel.',
    'Dig a small hollow. Ground mode repairs a hole for free and raises a bank for 1 Stone per pulse. In Water mode, hold right click to pour. Press again to use the tanker after the ship empties.',
    'Select a root in your pack on foot. '+primary+' to plant within 8 m of open water and up to 2 m above it. Keep the bank low or extend a shallow channel. Hold E near water or a parked tap to refill.',
    'One hour of irrigation or two 250 L packs grows a tree. '+key+' on foot and choose Water. Right click to spray. The flow splits evenly between growing trees. Keep water within reach after maturity.'
  ]
  const done=goals.filter((n,i)=>(a?.counts[i]??0)>=n).length
  const left='<h3>First Oasis · '+done+' of 5</h3><small>Track your own progress or share it with a crew. Complete the steps in any order.</small>'+
    '<div class="kitSteps">'+objectives.map((title,i)=>{
      const n=a?.counts[i]??0
      return '<button data-step="'+i+'" aria-pressed="'+(step===i)+'"><span>'+(goals[i]<=n?'✓':i+1)+'</span><strong>'+title+
        (a?.pin===i?' · Pinned':'')+'</strong><b>'+progress(i,n)+'</b><progress value="'+n+'" max="'+goals[i]+'"></progress></button>'
    }).join('')+'</div>'
  const team=crews.find(c=>c.pilot===a?.leader)
  const right='<h3>'+objectives[step]+'</h3><p>'+hints[step]+'</p>'+
    (a?'<button data-oasis="pin" data-index="'+(a.pin===step?'':step)+'">'+(a.pin===step?'Hide reminder':'Pin to HUD')+'</button>':
      '<button class="kitStart" data-oasis="start">Start my checklist</button>')+
    '<h3>'+(team?esc(team.name)+'’s crew':a&&player&&a.leader!==player?'Crew checklist':a?'Your checklist':'Play together')+'</h3>'+
    '<small>Share progress with a crew. Your reminder stays personal. All equipment works even without a checklist.</small>'+
    '<div class="kitActions">'+(a&&player&&a.leader!==player?'<button data-oasis="start">Return to my checklist</button>':'')+
    crews.filter(c=>c.pilot!==a?.leader).map(c=>'<button data-oasis="join" data-pilot="'+esc(c.pilot)+'">Join '+esc(c.name)+'</button>').join('')+'</div>'
  return {left,right}
}
