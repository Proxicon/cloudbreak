import type {GarageKind} from './garage'
export type HullChoice={id:string,name:string,ground?:GarageKind,detail?:string}
const portraits={
  Kudu:new URL('./calls/kudu.png',import.meta.url).href,
  Springbok:new URL('./calls/springbok.png',import.meta.url).href,
  Pangolin:new URL('./calls/pangolin.png',import.meta.url).href
}
export function fleetChoices(ships:HullChoice[],garage:{kind:GarageKind,status:string}[]){
  const choices=ships.slice()
  if(ships.length===1)choices.push({id:'',name:'Miner'})
  for(const {kind,status} of garage){
    const available=['Aboard','Stored','Parked'].includes(status)
    const detail=!available?status+'  ·  Unavailable':status==='Aboard'?
      'Aboard Kestrel  ·  Tractor drop':'Kestrel pickup  ·  Tractor drop'
    choices.push({id:available?kind:'',name:kind,ground:kind,detail})
  }
  return choices
}

// Keep the selector in screen space so the vehicle and shortcuts stay legible
// in the external camera, in low light and at reduced render resolution.
export function hailPanel(){
  if(typeof document==='undefined'||!document.body?.append)return
  const panel=document.createElement('div')
  panel.id='hail-screen'
  panel.setAttribute('role','region')
  panel.setAttribute('aria-label','Call a vehicle')
  panel.setAttribute('aria-live','polite')
  panel.hidden=true
  panel.innerHTML=`<div class="hail-caption">VEHICLE RECALL<span></span></div>
    <div class="hail-scan"><img alt="" width="600" height="312"></div>
    <strong></strong><div class="hail-type"></div>
    <div class="hail-keys"><span><kbd>←</kbd> <kbd>→</kbd></span>
    <span class="hail-action"><kbd>E</kbd> Call</span><span><kbd>Esc</kbd> Close</span></div>`
  const picture=panel.querySelector('img')!
  if(!picture)return
  document.body.append(panel)
  const digits=(n:number)=>String(n).padStart(2,'0')
  return {
    show(hull:HullChoice,index:number,count:number){
      const miner=index!==0&&!hull.ground
      panel.toggleAttribute('data-miner',miner)
      panel.querySelector('strong')!.textContent=hull.name
      panel.querySelector('.hail-caption span')!.textContent=digits(index+1)+' / '+digits(count)
      panel.querySelector('.hail-type')!.textContent=hull.detail?hull.detail:!hull.id?'Build a miner at Meridian':
        miner?'Mining ship  ·  Four extraction beams':'Exploration ship  ·  Vehicle bays'
      panel.querySelector<HTMLElement>('.hail-action')!.hidden=!hull.id
      picture.alt=hull.name
      picture.src=hull.ground?portraits[hull.ground]:miner?new URL('./calls/miner.png',import.meta.url).href:new URL('./calls/kestrel.png',import.meta.url).href
      panel.hidden=false
    },
    hide(){panel.hidden=true}
  }
}
