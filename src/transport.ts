import * as T from 'three'
import type {State} from './expedition'
import {fleetNames} from './tides'
import {heavyBays} from './garage'
import {clamp} from './terrain-data'

// Positions remain authoritative. Never derive identity from the order of a filtered list.
export const manifest=(s:State)=>s.sea.craft.flatMap((v,i)=>v.place===-1?[i]:[])
export const loadCount=(s:State)=>manifest(s).length+(s.reserve?.machines.filter(v=>v.place===-1).length??0)
export const atvFull=(s:State)=>s.carrier.stowed||s.reserve?.stowed!=null
export const counts=(s:State)=>'Heavy '+loadCount(s)+'/'+heavyBays+' · ATV '+Number(atvFull(s))+'/1 · Treasures '+s.cargo.length+'/3'
export const names=fleetNames.map(n=>n.split(' •')[0])
export const distanceXZ=(a:T.Vector3,b:T.Vector3)=>Math.hypot(a.x-b.x,a.z-b.z)

// Separating axes for the oriented landing envelopes. An end-on cutter needs
// considerably more clearance than two cutters moored side by side.
export function overlaps(i:number,a:T.Vector3,angle:number,j:number,b:T.Vector3,bearing:number){
 const widths=[3.5,3.75,4.4,4.4,12],lengths=[9,7,4.4,4.4,12]
 const extent=(id:number,d:number)=>widths[id]*Math.abs(Math.cos(d))+lengths[id]*Math.abs(Math.sin(d))
 for(const axis of [angle,bearing])for(const t of [axis,axis+Math.PI/2]){
  const gap=Math.abs((a.x-b.x)*Math.cos(t)-(a.z-b.z)*Math.sin(t))
  if(gap>extent(i,angle-t)+extent(j,bearing-t)+.55)return false
 }
 return true
}

export type Rendezvous={
 id:number, passenger:boolean, playerOnly:boolean, stage:'approach'|'align'|'surface'|'rise',
 speed:number,bank:number, elapsed:number, height:number
}
export function approachShip(r:Rendezvous,s:State,ship:T.Vector3,target:T.Vector3,heading:number,ground:number,dt:number){
 const dx=target.x-ship.x,dz=target.z-ship.z,d=Math.hypot(dx,dz)
 const desired=d>13?Math.atan2(-dx,-dz):heading
 const error=Math.atan2(Math.sin(desired-s.yaw),Math.cos(desired-s.yaw))
 const turn=clamp(error,-dt*2.7,dt*2.7)
 s.yaw+=turn
 r.bank=T.MathUtils.damp(r.bank,clamp(error*.42,-.34,.34),6,dt)
 const aligned=Math.max(0,Math.cos(error))
 const speed=Math.min(d>350?335:178,Math.max(85,Math.sqrt(2*150*d)),Math.max(84,d*3))
 r.speed=T.MathUtils.damp(r.speed,speed*(d<30?1:aligned),3.4,dt)
 const clearance=d>36?Math.max(ground+36,target.y+36+Math.min(64,d*.19)):Math.max(ground+12,target.y+29)
 const climb=clearance-ship.y
 ship.y+=clamp(climb,-dt*110,dt*155)
 if(d>0&&(ship.y>=ground+10||d<12)){
  const step=Math.min(1,dt*r.speed/d)
  ship.x+=step*dx;ship.z+=step*dz
 }
 return distanceXZ(ship,target)<2.5&&Math.abs(climb)<2&&Math.abs(error)<.25
}

export type Choice={code:string,label:string,reason?:string}
export type Card={name:string,detail:string,choices:Choice[]}
export function transportPanel(title:string,summary:string,groups:[string,Card[]][]){
 let n=0
 const button=(c:Choice)=>'<button type="button" data-command="'+c.code+'"'+(c.reason?' disabled':'')+'>'+
  (++n<=9?'<kbd>'+n+'</kbd> ':'')+c.label+'</button>'
 return '<small>FLIGHT DECK &nbsp; / &nbsp; TRANSPORT</small><h2 id="book-title">'+title+'</h2>'+
  '<div class="load-count">'+summary+'</div>'+groups.map(([heading,cards])=>
  '<h3>'+heading+'</h3>'+(cards.length?cards.map(card=>'<article><div><strong>'+card.name+'</strong><span>'+
   (card.choices.find(c=>c.reason)?.reason||card.detail)+'</span></div><div class="cargo-actions">'+
   card.choices.map(button).join('')+'</div></article>').join(''):'<p>None</p>')).join('')+
   '<footer>Choose a number or click an action &nbsp; · &nbsp; Esc to return</footer>'
}
