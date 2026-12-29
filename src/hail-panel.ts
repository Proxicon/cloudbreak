export type HullChoice={id:string,name:string}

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
      const miner=index!==0
      panel.toggleAttribute('data-miner',miner)
      panel.querySelector('strong')!.textContent=hull.name
      panel.querySelector('.hail-caption span')!.textContent=digits(index+1)+' / '+digits(count)
      panel.querySelector('.hail-type')!.textContent=!hull.id?'Build a miner at Meridian':
        miner?'Mining ship  ·  Four extraction beams':'Exploration ship  ·  Vehicle bays'
      panel.querySelector<HTMLElement>('.hail-action')!.hidden=!hull.id
      picture.src=miner?new URL('./calls/miner.png',import.meta.url).href:new URL('./calls/kestrel.png',import.meta.url).href
      panel.hidden=false
    },
    hide(){panel.hidden=true}
  }
}
