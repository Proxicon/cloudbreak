import {instrument,rail} from './kestrel-panel.js'
import type {DrivePose} from './driving'

type Gauge={label:string,unit:string,value:number,limit:number,detail:string,reading:string,caution?:boolean}
const fixed=(n:number)=>Number.isFinite(n)?n.toFixed(Math.abs(n)<100?1:0):'—'
const bearing=(yaw:number)=>String(((Math.round(-yaw*180/Math.PI)%360)+360)%360).padStart(3,'0')+'°'

// All readings use the interpolated vehicle origin. Orbiting the camera or
// moving between seats must never change the sounder or compass.
export function readGauges(kind:string,speed:number,y:number,yaw:number,bed:number,water:number,road?:DrivePose,elevation?:number){
 const sub=kind==='Bubble',train=kind==='Rail',ship=kind==='Kestrel'||kind==='Miner'
 const velocity=Math.abs(speed)*(road||train?3.6:1)
 const left:Gauge={label:'SPEED',unit:road||train?'KM/H':'M/S',value:velocity,
  limit:road?160:train?400:sub?24:ship?700:100,detail:'HEADING',reading:bearing(yaw)}
 const right:Gauge={label:'ALTITUDE',unit:'M',value:y,limit:kind==='Meridian'?20000:ship?22000:800,
  detail:'STATION',reading:kind.toUpperCase()}
 if(sub){
  const floor=Math.max(0,y-bed)
  Object.assign(right,{label:'DEPTH',value:Math.max(0,water-y),limit:150,detail:'TO FLOOR',
   reading:fixed(floor)+' m',caution:floor<3})
 }else if(kind==='Anchor'||kind==='Sol'||kind==='Nova'){
  const gap=Math.max(0,y-bed)
  Object.assign(right,{label:kind==='Anchor'?'SOUNDING':'CLEARANCE',value:gap,limit:kind==='Anchor'?80:160,
   detail:'ALTITUDE',reading:fixed(y)+' m',caution:kind==='Anchor'&&gap<2})
 }else if(road){
  const loaded=road.travel.reduce((n,_,i)=>n+((road.contacts>>i)&1),0)
  Object.assign(right,{label:'BANK',unit:'DEG',value:road.roll*180/Math.PI,limit:50,
   detail:'CONTACT',reading:loaded+' / '+road.travel.length,caution:!road.grounded})
 }else if(elevation!==undefined){
  Object.assign(right,{label:'ELEVATION',unit:'DEG',value:elevation*180/Math.PI,limit:90,detail:'ALTITUDE',reading:fixed(y)+' m'})
 }
 return [left,right]
}

// Keep the instruments in display pixels instead of projecting near-plane
// meshes through a moving camera. Share the Kestrel's milled console artwork.
export function instruments(anchor:HTMLElement){
 if(typeof document.createElementNS!=='function')return ()=>{}
 const glass=document.createElement('div')
 glass.id='fleet-panel'
 glass.hidden=true
 glass.setAttribute('aria-hidden','true')
 const panel=(side:string,accent:string)=>instrument(side,'',accent,
    '<rect x="-51" y="62" width="102" height="46" rx="6" fill="#06111f" stroke="#4a6873"/>'+
    '<text class="detail" y="77" fill="#aac7d9" font-size="10" letter-spacing="1.2"></text>'+
    '<text class="reading" y="98" fill="'+accent+'" font-size="17" font-weight="700"></text>'+
    '<path d="M-41 116H41M-41 122H41M-41 128H41" stroke="#334958" stroke-width="2"/>','fleet-')
 // Both sets live in one document on the dedicated client.
 glass.innerHTML=rail('left','fleet-')+rail('right','fleet-')+panel('left','#84f6e4')+panel('right','#ffd18a')
 anchor.after(glass)
 const dials=Array.from(glass.querySelectorAll<SVGSVGElement>('.console'),svg=>{
  const get=(c:string)=>svg.querySelector<SVGElement>('.'+c)!
  const label=get('scale-name'),pointer=get('pointer'),unit=get('units'),digits=get('digits'),info=get('detail'),reading=get('reading')
  function set(el:SVGElement,value:string){if(el.textContent!==value)el.textContent=value}
  let angle=Infinity
  return (g:Gauge)=>{
   set(label,g.label);set(unit,g.unit);set(digits,fixed(g.value));set(info,g.detail);set(reading,g.reading)
   reading.classList.toggle('caution',!!g.caution)
   const fraction=Math.min(1,Math.max(-1,g.value/g.limit))
   const next=Math.round(g.unit==='DEG'?fraction*128:-128+256*fraction)
   if(angle!==next){angle=next;pointer.setAttribute('transform','rotate('+next+')')}
  }
 })
 return (kind?:string,speed=0,y=0,yaw=0,bed=0,water=0,road?:DrivePose,elevation?:number)=>{
  if(!kind){if(!glass.hidden)glass.hidden=true;return}
  if(glass.hidden)glass.hidden=false
  if(glass.dataset.vehicle!==kind){
   glass.dataset.vehicle=kind
   glass.classList.toggle('compact',!!road||elevation!==undefined)
  }
  const pair=readGauges(kind,speed,y,yaw,bed,water,road,elevation)
  dials[0](pair[0]);dials[1](pair[1])
 }
}
