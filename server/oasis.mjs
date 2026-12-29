import {water} from './oasis-water.mjs'
import {fleetAction,fleetFrame,fleetStep,tankerTap,drawTap} from './oasis-fleet.mjs'
import {groveAction,groveFrame,groveStep} from './oasis-grove.mjs'
import {restoreGround} from './oasis-ground.mjs'
import {trace} from './bases.mjs'
import {relative} from './fleet-pose.mjs'
import {tapOffset} from '../src/oasis-hardware.js'

const check=(ok,why)=>{if(!ok)throw Error(why)}
const goals=['roots','water','pond','planted','mature']
export const limits=[5,5000,1,5,5]
const group=(g,id)=>g.s.players[id]?.oasisLeader??id
function credit(g,leader,goal,amount){
  const counts=g.s.players[leader]?.oasisGoals
  if(!counts)return
  const i=goals.indexOf(goal)
  if(i<0||!Number.isFinite(amount)||amount<=0)return
  counts[i]=Math.min(limits[i],counts[i]+Math.floor(amount))
}
export function initOasis(g){
  g.s.tankers??=[]
  g.oasisCrew=id=>group(g,id)
  g.oasisCredit=(id,goal,n)=>credit(g,group(g,id),goal,n)
  g.oasisMature=id=>credit(g,id,'mature',1)
  g.oasisOnline=(planter,leader)=>{
    if(g.active.has(planter))return true
    for(const id of g.active.keys())if(group(g,id)===leader)return true
    return false
  }
}
function activity(g,p,m){
  if(m.action==='start'){
    p.oasisGoals??=[0,0,0,0,0]
    delete p.oasisLeader
  }else if(m.action==='join'){
    const id=m.pilot
    check(typeof id==='string'&&id!==p.id&&g.active.has(id)&&g.s.players[id].oasisGoals&&group(g,id)===id,'Choose an active crew')
    p.oasisLeader=id
  }else{
    check(g.s.players[group(g,p.id)]?.oasisGoals,'Start First Oasis first')
    check(m.step===null||Number.isInteger(m.step)&&m.step>=0&&m.step<5,'Choose a step')
    p.oasisPin=m.step
    return
  }
  p.oasisPin=null
}
function source(g,p,target){
  if(p.seat||p.transit||(p.packL??0)>=250||p.y>8000)return
  const tap=tankerTap(g,p,target)
  if(tap&&tap.waterL>0)return {target:tap.id,...relative(tap,...tapOffset)}
  if(target!=null)return
  const w=g.world(p.planet),eye={x:p.x,y:p.y+1.35,z:p.z}
  // Probe along the pilot's actual heading. The client cannot name a
  // distant source, or take water through a wall or a sealed cave roof.
  const yaw=g.active.get(p.id)?.input?.yaw??p.yaw
  for(const r of [0,.8,1.6,2.4,3.2]){
    const x=p.x-r*Math.sin(yaw),z=p.z-r*Math.cos(yaw),y=water.level(g,p.planet,x,z)
    if(!Number.isFinite(y)||Math.abs(y-p.y)>2.8||Math.hypot(r,y-p.y)>3.6||trace(w.p,eye,{x,y,z}))continue
    let clear=true
    for(let n=1;n<10;n++){
      const t=n/10
      if(w.rock(p.x+(x-p.x)*t,eye.y+(y-eye.y)*t,p.z+(z-p.z)*t)){clear=false;break}
    }
    if(clear)return {x,y,z,target:null}
  }
}
function refill(g,p,a,m){
  check(!p.seat&&!p.transit&&!a.held,'Refill on foot')
  if(g.s.tick<(a.refillAt??0))return false
  const q=source(g,p,m.target)
  check(q&&(m.target??null)===q.target,'Face open water or a parked tap')
  const want=Math.min(25,250-(p.packL??0))
  let amount
  if(q.target!==null){
    amount=drawTap(g,p,q.target,want)
  }else amount=-water.transfer(g,p.planet,q.x,q.y,q.z,-want,'pack')
  if(!amount)return false
  p.packL=(p.packL??0)+amount
  a.refillAt=g.s.tick+4
  a.refilling={...q,actor:p.id,planet:p.planet,tick:g.s.tick}
  return true
}
export function oasisAction(g,p,a,m){
  check(m.planet===p.planet&&typeof m.action==='string','Planet changed')
  // Allow two late ticks between 200 ms pulses. An explicit release ends
  // the effect immediately, except for one visible frame on a quick tap.
  if(m.action==='release'){
    const key=m.mode==='refill'?'refilling':m.mode==='spray'?'spray':m.mode==='restore'?'restoring':null
    if(key&&a[key])a[key].tick=Math.min(a[key].tick,g.s.tick-5)
    return false
  }
  let changed
  if(['start','join','pin'].includes(m.action)){activity(g,p,m);changed=true}
  else{
    check(!p.transit,'Finish the crossing first')
    switch(m.action){
      case 'refill':changed=refill(g,p,a,m);break
      case 'restore':changed=restoreGround(g,p,a,m);break
      case 'plant':case 'spray':changed=groveAction(g,p,m,water);break
      default:changed=fleetAction(g,p,m,water);check(changed!==undefined,'Unknown water control')
    }
  }
  if(changed)g.s.schema=Math.max(8,g.s.schema)
  return changed
}
export function irrigationStep(g){
  if(!groveStep(g,water))return false
  g.s.schema=Math.max(8,g.s.schema)
  return true
}
export function oasisStep(g){
  if(!fleetStep(g,water))return false
  g.s.schema=Math.max(8,g.s.schema)
  return true
}
export function oasisFrame(g,p){
  const leader=group(g,p.id),counts=g.s.players[leader]?.oasisGoals
  const crews=[],refills=[],beams=[]
  for(const [id,a] of g.active){
    const pilot=g.s.players[id]
    if(id!==p.id&&pilot.oasisGoals&&!pilot.oasisLeader)crews.push({pilot:id,name:pilot.name})
    if(a.refilling?.planet===p.planet&&g.s.tick-a.refilling.tick<7&&!pilot.seat&&!a.held)refills.push(a.refilling)
    if(a.restoring?.planet===p.planet&&g.s.tick-a.restoring.tick<7&&a.restoring.id===(pilot.seat??id)&&!a.held)beams.push(a.restoring)
  }
  const refill=source(g,p)
  return {...fleetFrame(g,p,water),...groveFrame(g,p,water),beams,refills,refill:refill?{target:refill.target}:null,
    roots:p.roots??{},pack:p.packL??0,crews,activity:counts?{leader,counts:[...counts],pin:p.oasisPin??null}:null}
}
