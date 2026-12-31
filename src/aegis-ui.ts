import {rangeBearing,radii} from './globe'
import {regions,ray,costs,footprint,sector} from './aegis.js'
import {esc} from './kit-panels'
import type {Stock} from './industry'
type Point={x:number,y:number,z:number,yaw?:number}
type Pair=Point&{id:number,site:boolean,region:number,linked:boolean,tower?:Point,owner:string,wet:boolean,on:boolean}
export type Defence={pairs?:Pair[],locks?:{id:string,pressure?:string}[],grid?:{
  sites:Point[],owner:string,family:boolean,member:boolean,mask:number,pilots?:{id:string,name:string,joined:boolean}[]
}}
const button=(action:string,text:string,id:string|number='')=>'<button data-aegis="'+action+'" data-target="'+id+'">'+text+'</button>'
const pin=(id:number)=>'<button data-sector="'+id+'">Set bearing</button>'
export function aegisPanel(a:Defence|undefined,p:Point,id:number,actor:string,supplies:(s:Stock)=>string){
  const g=a?.grid,here=sector(p,id),count=g?.sites.filter((_,i)=>g.mask&1<<i).length??0
  let left='<h3>Planetary grid · '+count+' / 6</h3>'
  if(!g)left+='<p>Survey this world to locate six reactor sites. Each connected sector becomes protected airspace.</p>'+button('start','Start planetary survey')
  else{
    left+='<canvas width="360" height="180" id="aegisMap" data-mask="'+g.mask+'" style="position:static;inset:auto;width:100%;height:auto;display:block;pointer-events:none" aria-label="Rotating sector coverage"></canvas>'
    g.sites.forEach((site,i)=>{
      const {range}=rangeBearing(p.x,p.z,site.x,site.z,radii[id])
      left+='<div class="kitLine"><strong>'+regions[i]+(here===i?' · here':'')+'</strong><small>'+((g.mask&1<<i)?'Online':(range/1000).toFixed(1)+' km')+'</small>'+pin(i)+'</div>'
    })
    left+='<p>Build within 2 km of the marker, inside its sector. '+(g.member?'You can build.':'Ask the owner to invite you.')+'</p>'
    if(g.owner===actor){
      left+='<h4>Flight clearance</h4>'+button('access',g.family?'Family · restrict to crew':'Crew · open to family')
      for(const q of g.pilots??[])left+='<div class="kitLine">'+esc(q.name)+button('invite',q.joined?'Remove from crew':'Invite to crew',q.id)+'</div>'
    }
  }
  const centre=footprint(p,true),tower=footprint(p,false)
  let right='<h3>Defence installations</h3><p>Stand at the hall entrance facing inward. Centre 28 m ahead on the nearest cardinal axis · X '+centre.x+' Z '+centre.z+'. Clear 64 × 64 × 20 m with 8 m of rock overhead.</p><p>'+supplies(costs.core)+'</p>'
  if(g?.member)right+=button('core','Build sector reactor')
  if(id===7)right+=button('local','Build at own Moon beacon')
  for(const q of a?.pairs??[]){
    if(q.owner!==actor&&(q.site||!g?.member))continue
    const at=q.tower??q
    const d=Math.round(Math.hypot(at.x-p.x,at.z-p.z,at.y-p.y))
    right+='<h4>'+(q.site?'Outpost':regions[q.region])+' · '+d+' m · '+(q.wet?'Flooded':q.on?'Online':'Standby')+'</h4>'
    if(!q.tower)right+='<p>Surface or seabed within 120 m · 10 m ahead at X '+tower.x+' Z '+tower.z+'</p><p>'+supplies(costs.tower)+'</p>'+button('tower','Build emitter',q.id)
    else{
      right+=button('toggle',q.on?'Shut down':'Activate field',q.id)
      if(q.site&&g?.member)right+=button('link',q.linked?'Unlink from grid':'Link to grid',q.id)
    }
    if(!q.on&&q.owner===actor)right+=button('remove','Dismantle '+(q.tower?'emitter':'reactor'),q.id)
  }
  right+='<h3>Atmospheric control</h3><p>In a tunnel build a foundation, ceiling, two sides and an outward-facing airlock. Seal gaps to the sea. Stand beside the closed lock to install a pump.</p><p>'+supplies(costs.pump)+'</p>'
  for(const lock of a?.locks??[])right+=lock.pressure?'<p>'+esc(lock.pressure)+'</p>':button('pump','Install & drain',lock.id)
  return {left,right}
}
export function spinMap(canvas:HTMLCanvasElement){
  const ctx=canvas.getContext('2d')!,mask=Number(canvas.dataset.mask)
  function draw(now:number){
    if(!canvas.isConnected)return
    const t=now*.00022,c=Math.cos(t),s=Math.sin(t)
    ctx.clearRect(0,0,360,180)
    for(let f=0;f<6;f++)for(let u=-1;u<.99;u+=.2)for(let v=-1;v<.99;v+=.2){
      let visible=0
      ctx.beginPath()
      for(const [i,j] of [[0,0],[1,0],[1,1],[0,1]]){
        const [x,y,z]=ray(f,u+i*.2,v+j*.2),r=84/Math.hypot(x,y,z),d=z*c-x*s
        visible+=d*.94+y*.34
        ctx.lineTo(180+r*(x*c+z*s),90+r*(y*.94-d*.34))
      }
      if(visible<0)continue
      ctx.closePath()
      ctx.fillStyle=mask&1<<f?'#39d3c8':'#1e4052'
      ctx.strokeStyle=u===-1||v===-1?'#95ddd5':'#102f40'
      ctx.fill();ctx.stroke()
    }
    requestAnimationFrame(draw)
  }
  requestAnimationFrame(draw)
}
