import * as T from 'three'
import {items} from './industry'
import {pulseSeconds,type Harvest} from './harvest'
import type {Hit} from './prospect'
import {harvestArt} from './harvest-art'

const hard=new Set(['oak','burOak','beech','sycamore','riverGum','camelThorn','marula','pohutukawa',
  'rainbowGum','almond','seaGrape','basalt','granite','obsidian','ilmenite','titaniumOre','tungstenOre','cobaltOre'])
const soft=new Set(['willow','spruce','fir','cedar','scotsPine','kapok','datePalm','royalPalm','copperOre'])
export function specimenName(hit:Hit){
  const s=hit.shape
  const name=s.type==='stem'?s.species[0].toUpperCase()+s.species.slice(1).replace(/[A-Z]/g,c=>' '+c.toLowerCase()):items[hit.item].name
  const material=s.type==='stem'?s.species:hit.item
  const hardness=hard.has(material)?'Hard':soft.has(material)?'Soft':'Medium'
  const grade=s.type==='stem'?hardness+' wood':hardness+(hit.rock?' rock':' mineral')
  const label=hit.rock==='pebble'&&hit.item==='stone'?'Loose stone':
    name+(hit.kind==='stump'?' stump':hit.rock?' '+hit.rock:'')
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
    const links=(hit as Harvest).links
    grade.textContent=links?wood+' · '+(1+links.length)+(links.length?' beams':' beam'):wood
    const interval=(hit as Harvest).interval??pulseSeconds
    const remaining=Math.max(0,(hit.health-1)*interval-(active?Math.min(age,interval):0))
    const next=active&&(hit as Harvest).next
    action.textContent=next?'Next section':active?hit.health===1?'Complete':verb+' · '+Math.floor(progress*100)+'%':
      'Click to '+verb.toLowerCase()
    time.textContent=next?'Click to cancel':active&&hit.health>1?remaining.toFixed(1)+' s · Click to cancel':remaining>0?remaining.toFixed(1)+' s':active?'100%':'One hit'
    panel.dataset.kind=hit.kind
    bar.style.transform='scaleX('+progress+')'
  }
}

export function harvestView(scene:T.Scene,camera:T.Camera,parent:HTMLElement){
  const hud=readout(parent),art=harvestArt(scene,camera)
  let selected:Hit|undefined,local=false,now=0
  const recent=new Map<string,{hit:Harvest,nozzle:T.Vector3,start:number,last:number}>()
  const tip=new T.Vector3()
  function begin(t:number,reduced:boolean,low:boolean){
    now=t;local=false
    art.begin(t,reduced,low)
  }
  function draw(id:string,hit:Harvest,start:T.Vector3,end:T.Vector3,mine:boolean){
    let pulse=recent.get(id)
    if(!pulse||pulse.hit.id!==hit.id||pulse.hit.health!==hit.health||pulse.hit.kind!==hit.kind){
      pulse={hit,nozzle:start.clone(),start:now,last:now}
      recent.set(id,pulse)
    }
    pulse.nozzle.copy(start)
    pulse.last=now
    const age=now-pulse.start
    // The first stroke lands immediately. Interpolate the remaining
    // intervals and reserve completion for the confirmed final strike.
    const progress=hit.finished||hit.next?1:Math.min(.99,(hit.max-hit.health+Math.min(1,age/(hit.interval??pulseSeconds)))/(hit.max-1))
    if(mine){
      local=true
      hud(hit,progress,true,age)
    }
    art.draw(hit,start,end,progress,age,mine)
  }
  // A receipt can arrive after the active-beam packet, or instead of
  // it when a pilot lets go between snapshots. Finish the observed
  // resource only. Never recreate a lost beam, grant loot or replay on join.
  function finish(e:{emitter:string,target:string,x:number,y:number,z:number}){
    const pulse=recent.get(e.emitter)
    if(!pulse||pulse.hit.id!==e.target||pulse.hit.finished)return
    pulse.start=performance.now()*.001
    pulse.hit={...pulse.hit,x:e.x,y:e.y,z:e.z,progress:1,health:1,finished:true}
  }
  function end(){
    for(const [id,q] of recent){
      if(q.last===now)continue
      const age=now-q.start
      if(q.hit.finished&&age<pulseSeconds)art.draw(q.hit,q.nozzle,tip.copy(q.hit),1,age,false)
      else if(now-q.last>.65)recent.delete(id)
    }
    if(!local)hud(selected,selected?1-selected.health/selected.max:0)
    art.end(local?undefined:selected)
  }
  return {aim(hit?:Hit){selected=hit},begin,draw,end,finish,clear(){selected=undefined;recent.clear();hud();art.begin(now,true,true);art.end()}}
}
