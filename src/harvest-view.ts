import * as T from 'three'
import {items} from './industry'
import {pulseSeconds,type Harvest} from './harvest'
import type {Hit} from './prospect'
import {harvestArt} from './harvest-art'

const hard=new Set(['oak','burOak','beech','sycamore','riverGum','camelThorn','marula','pohutukawa',
  'rainbowGum','almond','seaGrape','basalt','granite','obsidian','titaniumOre','tungstenOre','cobaltOre'])
const soft=new Set(['willow','spruce','fir','cedar','scotsPine','kapok','datePalm','royalPalm','copperOre'])
export function specimenName(hit:Hit){
  const s=hit.shape
  const name=s.type==='stem'?s.species[0].toUpperCase()+s.species.slice(1).replace(/[A-Z]/g,c=>' '+c.toLowerCase()):items[hit.item].name
  const material=s.type==='stem'?s.species:hit.item
  const hardness=hard.has(material)?'Hard':soft.has(material)?'Soft':'Medium'
  const grade=s.type==='stem'?hardness+' wood':hardness+(hit.rock?' rock':' mineral')
  const label=name+(hit.kind==='stump'?' stump':hit.rock?' '+hit.rock:'')
  const verb=hit.kind==='stump'?'Uproot':hit.kind==='tree'?'Fell':hit.rock==='formation'?'Detach':'Extract'
  return {label,grade,verb}
}

function readout(parent:HTMLElement){
  const panel=document.createElement('div'),title=document.createElement('strong'),grade=document.createElement('span')
  const action=document.createElement('b'),time=document.createElement('span'),track=document.createElement('div')
  const bar=document.createElement('div')
  panel.className='harvest'
  track.append(bar);panel.append(title,grade,track,action,time)
  parent.append(panel);panel.hidden=true
  return (hit?:Hit,progress=0,active=false,age=0)=>{
    panel.hidden=!hit
    if(!hit)return
    const {label,grade:wood,verb}=specimenName(hit)
    title.textContent=label
    grade.textContent=wood
    const remaining=Math.max(0,(hit.health-1)*pulseSeconds-(active?age:0))
    action.textContent=active?hit.health===1?'Complete':verb+' · '+Math.floor(progress*100)+'%':
      'Hold to '+verb.toLowerCase()
    time.textContent=remaining>0?remaining.toFixed(1)+' s':active?'100%':'One hit'
    panel.dataset.kind=hit.kind
    bar.style.transform='scaleX('+progress+')'
  }
}

export function harvestView(scene:T.Scene,camera:T.Camera,parent:HTMLElement){
  const hud=readout(parent),art=harvestArt(scene,camera)
  let selected:Hit|undefined,local=false,now=0
  const recent=new Map<string,{id:string,health:number,start:number,last:number}>()
  function begin(t:number,reduced:boolean,low:boolean){
    now=t;local=false
    art.begin(t,reduced,low)
  }
  function draw(id:string,hit:Harvest,start:T.Vector3,end:T.Vector3,mine:boolean){
    let pulse=recent.get(id)
    if(!pulse||pulse.id!==hit.id||pulse.health!==hit.health){
      pulse={id:hit.id,health:hit.health,start:now,last:now}
      recent.set(id,pulse)
    }
    pulse.last=now
    const age=now-pulse.start
    const progress=hit.progress-(1-Math.min(1,age/pulseSeconds))/hit.max
    if(mine){
      local=true
      hud(hit,hit.finished?1:progress,true,age)
    }
    art.draw(hit,start,end,progress,age,mine)
  }
  function end(){
    for(const [id,q] of recent)if(q.last!==now)recent.delete(id)
    if(!local)hud(selected,selected?1-selected.health/selected.max:0)
    art.end(local?undefined:selected)
  }
  return {aim(hit?:Hit){selected=hit},begin,draw,end,clear(){selected=undefined;recent.clear();hud();art.begin(now,true,true);art.end()}}
}
