import {type Defence,aegisPanel,spinMap} from './aegis-ui'
import {postPanel} from './outpost-ui'
import type {PostView} from './outpost'
import {moonParts,parts} from './modules'
import {fixedGrade,additives,buildCost,forgeRecipe,items,materials,recipes,worldsOf,total,manufactured,type Stock} from './industry'
import {kitIcon as icon,partIcon} from './kit-art'
import {esc,kitFooter,oasisPanel,packPanel,tankerOrder,type OasisKit} from './kit-panels'
import {isRoot,type Loadout} from './shortcuts'
import {heliosPreview} from './helios-view'
import {type YardView} from './shipyard'
import {materialGuide,yardPanel,yardSelection} from './shipyard-ui'
import {industrySound,industryWarm} from './industry-audio'
import type {habitat} from './habitat'
import type {Reading} from './prospect'

type Point={x:number,y:number,z:number}
type Store={id:string,name:string,stock:Stock,canShare?:boolean,shared?:boolean}
export type Manifest={
  aegis?:Defence,
  stock:Stock,stores:Store[],station:boolean,outpost?:PostView,scan?:Reading[],guide?:Reading[],yard?:YardView,hold?:Stock,
  base?:{id:string,owner:string|null,canShare:boolean,shared:boolean,build:boolean}
}
type Options={
  read:()=>Manifest,position:()=>Point,planet:()=>number,
  editor:ReturnType<typeof habitat>,command:(op:string,data:Record<string,unknown>)=>void,
  enter:()=>void,leave:()=>void,canBuild:()=>boolean,canLight:()=>boolean,equipLight:()=>void
  shortcuts:()=>Loadout,assign:(id:string,index:number)=>string,equip:(id:string)=>void
  oasis:()=>OasisKit|undefined,prepareBuild:()=>void,player:()=>string,drag:()=>boolean
}
const name=(id:string)=>items[id]?.name??'Unknown'
function surveyLabel(r:Reading){
  const detail=(r.size??'').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase()
  if(r.item==='timber'&&detail)return esc(detail[0].toUpperCase()+detail.slice(1))
  return [r.depth>0?Math.max(1,Math.round(r.depth))+' m deep':'Surface',esc(detail)].filter(Boolean).join(' · ')
}
function bearing(p:Point,q:Point){
  const dx=q.x-p.x,dz=q.z-p.z
  return ['N','NE','E','SE','S','SW','W','NW'][(8+Math.round(Math.atan2(dx,-dz)*4/Math.PI))%8]+' · '+Math.round(Math.hypot(dx,dz))+' m'
}
export function industryUI(o:Options){
  if(typeof HTMLDialogElement==='undefined')return
  const dialog=document.createElement('dialog'),pin=document.createElement('div')
  dialog.id='industry';pin.id='kitPin';pin.hidden=true
  dialog.setAttribute('aria-label','Inventory and workshop')
  document.body.append(dialog,pin)
  const tabs={pack:'Inventory',craft:'Smelt & craft',build:'Build',scan:'Survey',oasis:'First Oasis',outpost:'Outpost',aegis:'Aegis'}
  let chosen='',dragged='',showHold=false,objective=0
  const key=(id:string)=>o.shortcuts().slots.indexOf(id)+1
  let tab:keyof typeof tabs='pack',selected='',mat='timber',k=1,w=1,l=1,last='',timer=0
  let mark:Reading|undefined,world=-1,readings:Reading[]=[],msg=''
  let shipyard=false,pick=yardSelection()
  function container(state:Manifest){return state.stores.find(v=>v.id===selected)}
  function bags(s=o.read(),build=true){
    const c=container(s),post=o.planet()===7?s.outpost:undefined,list=[s.stock]
    if(post?.ship)list.push(post.ship.hold)
    if(build&&post)list.push(post.supply)
    // Lunar crates remain transfer targets. Only authorised linked outputs
    // may fund construction, and they never pay for a new beacon or smelting.
    if(c&&!(o.planet()===7&&c.id.startsWith('part-')))list.push(c.stock)
    return list
  }
  const lightGuide=()=>'<small>On foot or by jetpack, press '+(key('helios')||'the Helios key')+' and click rock within 24 m. Aim at your light and click to recover it.</small>'
  function guideMarkup(id:string){
    if(id==='helios')return '<div class="kitLampGuide"><img src="'+heliosPreview()+'" alt="Helios triple lens and swivel mount"><strong>Helios floodlight</strong>'+lightGuide()+'</div>'
    return materialGuide(id,icon)
  }
  function render(force=false){
    if(!dialog.open||dragged)return
    const oasis=o.oasis(),loadout=o.shortcuts(),dig=key('excavator'),build=key('build')
    const s=o.read(),c=container(s),p=o.position(),supply=bags(s,tab!=='craft'&&!(tab==='build'&&k===13))
    if(!c)selected=''
    const supplies=(cost:Stock,n=1)=>Object.entries(cost).map(([id,v])=>{
      const amount=v*n,have=total(supply,id),extra=Math.max(0,Math.min(amount,have)-(s.stock[id]??0))
      const ship=s.outpost?.ship,cargo=Math.min(extra,ship?.hold[id]??0),stored=extra-cargo
      return '<span class="'+(have<amount?'kitMissing':'kitHave')+'">'+amount+' '+name(id)+
        (have<amount?' · need '+(amount-have)+' from '+(worldsOf[id]??'the forge'):'')+
        (cargo?' · '+cargo+' from '+esc(ship!.name):'')+(stored?' · '+stored+' from storage':'')+'</span>'
    }).join('  /  ')
    function stacks(stock:Stock,take:boolean){
      return Object.entries(stock).map(([id,n])=>'<div class="kitLine">'+icon(id)+'<strong>'+name(id)+'</strong><b>'+n+'</b>'+
        (c?[1,...n>1?[n]:[]].map(v=>'<button data-move="'+id+'" data-n="'+v+'" data-take="'+Number(take)+'">'+(take?'Take':'Store')+' '+(v===1?1:'all')+'</button>').join(''):'')+'</div>').join('')||'<p>Empty</p>'
    }
    const base=s.base,lunar=o.planet()===7,choices=lunar?moonParts:parts
    const primary=o.drag()?'P':'left click'
    const fieldNotes='<h3>Lunar prospecting</h3><p>Select '+(dig||'the excavator')+' and hold '+primary+' on bare rock to dig. Release, then target a visible seam to mine. Use '+primary+' again to stop.</p><p>The Kestrel uses one beam. A mining ship can work four exposed sections at once. Ship cargo stays in its hold. Your hand cutter fills your pack.</p><p>Each violet ilmenite makes one titanium ingot. Dig four stone and place a stone refinery in Build. Open Outpost for cargo and beacon controls.</p>'
    const built=o.editor.save()
    const local=(part:number)=>built.some(m=>m.hp&&m.k===part&&Math.hypot(m.x-p.x,m.y-p.y,m.z-p.z)<65)
    const next=!local(11)&&!s.station&&total(supply,'timber')<2?'Find a tree with Survey. Select '+(dig||'the excavator')+' and click its trunk. Click again to cancel. Leave the stump to regrow.':
      !local(11)&&!s.station&&total(supply,'stone')<2?'Cut an exposed stone deposit or dig ground for stone.':
      !local(11)&&!s.station?'Choose Build and place a workbench on clear ground. Approach it to smelt.':
      !local(4)&&total(supply,'iron')<2&&total(supply,'ironOre')<4?'Mine the exposed iron near Beacon Falls. Return to the bench with 4 iron ore.':
      !local(4)&&total(supply,'iron')<2?'Smelt iron at a workbench. Make an ingot for the door and one for a lamp.':
      !local(0)?'Place a foundation under the bench. Drag to extend the floor for a crate.':
      !local(4)?'Add a blast door. Rotate with R before you place it.':
      !local(1)||!local(2)?'Close in the other sides and add a ceiling.':
      !local(3)?'Light the workshop with a lamp.':
      !local(12)?'Build a storage crate in the next bay.':'Use Survey to track a new discovery.'
    const kitAction=total(supply,'timber')>=2&&total(supply,'stone')>=2&&!s.station?'<button data-station>Set up workbench</button>':'<button data-tab="scan">Find supplies</button>'
    const station=s.station?'Forge in reach':'No forge nearby'
    let left='',right='',header=''
    if(tab==='pack'){
      const supplyShip=lunar&&!s.hold?s.outpost?.ship:undefined
      const pack=packPanel(s.stock,s.hold??supplyShip?.hold,loadout,oasis,showHold,chosen,supplyShip?.name)
      left=pack.left
      right=pack.detail+(c?'<h3>'+esc(c.name)+'</h3>'+stacks(c.stock,true)+(c.canShare?'<button data-share="store">'+(c.shared?'Make private':'Share locker with crew')+'</button>':'')+
        '<h3>Store from pack</h3>'+stacks(s.stock,false):
        lunar?fieldNotes+'<button data-tab="scan">Survey the Moon</button>':
        '<h3>First shelter</h3><p>'+next+'</p>'+kitAction+'<p>'+(dig?'Press '+dig+' to mine. ':'')+(build?'Use '+build+' for construction. ':'')+'Open this kit with I to check materials or track a signal.</p>')
      if(oasis&&!c)right+='<button class="kitOasis" data-tab="oasis">'+icon('water')+'<span><strong>First Oasis</strong><small>Build a pond and grow a grove</small></span>›</button>'
      if(!showHold&&o.canLight()&&s.stock.helios)right+='<p><button data-light>Equip Helios · '+key('helios')+'</button></p>'
      if(base)right+='<h3>Fortress '+esc(base.id.replace('base-','#'))+'</h3>'+(base.owner?'Raids only while the primary owner is online. Protection extends 12 m beyond the base.':'Protected until a parent assigns an owner.')+(base.canShare?
        '<p><button data-share="base">'+(base.shared?'Lock storage':'Share storage')+'</button> <button data-share="build">'+(base.build?'Stop crew building':'Allow crew building')+'</button></p>':'')
    }else if(tab==='oasis'&&oasis){
      ;({left,right}=oasisPanel(oasis,dig,objective,o.player(),o.drag()))
    }else if(tab==='craft'){
      left=Object.entries(recipes).map(([id,r])=>{
        const [product,quantity]=Object.entries(r.out)[0]
        const ok=s.station&&Object.entries(r.cost).every(([a,n])=>total(supply,a)>=n)
        const boost=forgeRecipe(id,true)
        const bonus=boost?'<button data-recipe="'+id+'" data-boost '+(ok&&total(supply,additives[id])?'':'disabled')+'>'+
          'Use 1 '+name(additives[id])+' → '+boost.out[id]+' '+name(id)+'</button>':''
        const ingredients=boost?Object.entries(r.cost).map(([key,n])=>
          '<button class="kitCost" data-guide="'+key+'">'+icon(key)+' '+name(key)+' '+total(supply,key)+'/'+n+'</button>').join(' '):supplies(r.cost)
        return '<div class="kitLine">'+icon(product)+'<div><button class="kitCost" data-guide="'+id+'">'+name(product)+' × '+quantity+'</button><small>'+ingredients+'</small>'+bonus+'</div><button data-recipe="'+id+'" '+(ok?'':'disabled')+'>'+(manufactured(id)?'Craft':'Smelt')+'</button></div>'
      }).join('')
      right='<h3>'+station+'</h3><p>Use a workbench or board a fortress or mothership. Keep the scanner in your pack to use it.</p><p>'+supplies(buildCost(11,'timber'))+'</p><button data-station>Set up workbench</button><h3>Available</h3>'+Object.keys(items).filter(i=>total(supply,i)).map(i=>'<div>'+total(supply,i)+' × '+name(i)+'</div>').join('')
      right='<div class="kitGuide">'+guideMarkup(pick.material)+'</div>'+(lunar?'<p>Stand beside a stone refinery to smelt. Spend ore from your pack or a nearby authorised hold.</p><button data-station>Build refinery · 4 stone</button>':right)
    }else if(tab==='aegis'){
      ;({left,right}=aegisPanel(s.aegis,p,o.planet(),o.player(),supplies))
    }else if(tab==='outpost'){
      ;({left,right,header}=postPanel(s.outpost,lunar,dig))
    }else if(tab==='build'&&shipyard&&s.yard){
      ;({left,right,header}=yardPanel(s.yard,s.stock,s.hold,pick,esc,icon))
      if(oasis)left=tankerOrder(s.stock,s.yard.present)+left
    }else if(tab==='build'){
      const fixed=fixedGrade(k,lunar)
      const id=fixed||mat,m=materials[id]
      const dimension=(text:string,id:string,n:number)=>'<label>'+text+' <select id="'+id+'">'+[1,2,3,4,5].map(v=>'<option '+(n===v?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'
      left='<button data-tab="aegis">Defence & atmospheric control</button>'+(base?'<small>Nearby fortress '+esc(base.id.replace('base-','#'))+(base.canShare?' · Yours':base.build?' · Crew building':' · Building restricted')+'</small>':'')+
        '<div class="kitSub">'+choices.map((part,i)=>'<button data-build="'+i+'" aria-pressed="'+(k===i)+'">'+part+'</button>').join('')+'</div>'+
        '<h4>'+choices[k]+'</h4><div class="kitGrid">'+(fixed?[fixed]:Object.keys(materials)).map(a=>
          '<button class="kitTile" data-material="'+a+'" aria-pressed="'+(a===id)+'" title="'+materials[a].name+' '+choices[k]+'">'+
          partIcon(k,a,lunar)+'<span>'+materials[a].name+'</span><b>×'+total(supply,a)+'</b></button>').join('')+'</div>'
      right='<h3>'+choices[k]+'</h3><label>Material <select id="kitMaterial" '+(fixed?'disabled':'')+'>'+Object.entries(materials).map(([a,v])=>'<option value="'+a+'" '+(a===id?'selected':'')+'>'+v.name+' · '+total(supply,a)+'</option>').join('')+'</select></label><p>'+m.hp+' strength · '+(m.armor?'Power '+m.armor+'+ to breach':'Any weapon')+'</p>'+
        (k<3?dimension('Width','kitWidth',w):'')+(k===0||k===2?dimension('Length','kitLength',l):'')+
        '<p>'+supplies(buildCost(k,id,undefined,lunar),w*l)+'</p><button id="kitDeploy" '+(o.canBuild()?'':'disabled')+'>Preview on site</button><p>'+(o.canBuild()?
          (k===14?'Find a clear 44 m square within your beacon’s range. Keep the deck within 2 m of the ground. Use V from your ship to land.':
          k>=11?'Drag in 5 cm steps to position. Release to place. Walk up and press E to use.':
          'Drag to extend. Release to pay and place. Match a damaged part to repair it or change material to upgrade.'):'Step out on foot to build.')+'</p>'+(build?'<small>R rotate · PgUp / Dn height · '+build+' finish</small>':'')
      if(s.yard)left='<button class="kitLine" data-yard><strong>Shipyard</strong><span>Miner & tanker · Meridian ›</span></button>'+left
    }else{
      readings=[...s.guide??[],...s.scan??[]]
      left='<h3>Field readings</h3>'+readings.map((v,i)=>'<button class="kitLine" data-pin="'+i+'">'+icon(v.item??'')+'<strong>'+(v.item?name(v.item):'Mineral signal')+'</strong><span>'+bearing(p,v)+' · '+surveyLabel(v)+'</span></button>').join('')
      right='<h3>Mineral scanner</h3><p>Look for exposed faces and cave deposits. Select a reading to track its bearing and depth.</p><button id="kitScan">Scan terrain</button> '+(mark?'<button data-clear>Clear bearing</button>':'')+
        '<p>Handheld · 240 m<br>Vehicle · 820 m<br>Orbital · 5.2 km</p><small>Craft upgrades at a forge. Deep scanning identifies minerals and estimates size.</small>'
    }
    const html='<header><h2>Field kit</h2><span>'+station+'</span><button id="kitClose" aria-label="Close inventory">Close · I</button></header><nav>'+Object.entries(tabs).map(([id,t])=>'<button data-tab="'+id+'" aria-pressed="'+(tab===id)+'">'+t+'</button>').join('')+'</nav>'+
      '<div class="kitSource">'+(header||'<label>'+(lunar?'Storage':'Spend from')+' <select id="kitStore"><option value="">Personal pack'+(lunar?' + authorised supplies':' only')+'</option>'+s.stores.map(v=>'<option value="'+esc(v.id)+'" '+(v.id===selected?'selected':'')+'>'+(lunar?'':'Pack, then ')+esc(v.name)+'</option>').join('')+'</select></label>')+'<span role="status">'+esc(msg)+'</span></div>'+
      '<div class="kitCols"><section>'+left+'</section><section>'+right+'</section></div>'+
      (tab==='pack'?kitFooter(loadout,s.stock,oasis?.roots??{},chosen):'')
    if(html===last||!force&&document.activeElement?.id==='postName')return
    const scroll=Array.from(dialog.querySelectorAll('section'),v=>v.scrollTop)
    const old=document.activeElement as HTMLElement|null
    const focus=old?.outerHTML
    dialog.innerHTML=last=html
    const map=dialog.querySelector<HTMLCanvasElement>('#aegisMap')
    if(map)spinMap(map)
    highlight(pick.material)
    if(!force){
      Array.from(dialog.querySelectorAll('section')).forEach((v,i)=>v.scrollTop=scroll[i]??0)
      Array.from(dialog.querySelectorAll<HTMLElement>('button,select')).find(v=>v.outerHTML===focus)?.focus({preventScroll:true})
    }
  }
  function highlight(id:string){
    const guide=dialog.querySelector('.kitGuide')
    if(!guide)return
    for(const b of dialog.querySelectorAll<HTMLElement>('[data-guide]'))b.classList.toggle('kitPicked',b.dataset.guide===id)
    if(guide.getAttribute('data-item')!==id){
      guide.setAttribute('data-item',id)
      guide.innerHTML=guideMarkup(id)
    }
  }
  function preview(e:Event){
    const id=(e.target as Element).closest<HTMLElement>('[data-guide]')?.dataset.guide
    if(id)highlight(id)
  }
  dialog.addEventListener('pointerover',preview)
  dialog.addEventListener('focusin',preview)
  dialog.addEventListener('pointerout',e=>{
    if((e.target as Element).closest('[data-guide]'))highlight(pick.material)
  })
  dialog.onchange=e=>{
    const el=e.target as HTMLSelectElement
    if(el.id==='kitStore')selected=el.value
    if(el.id==='kitMaterial')mat=el.value
    if(el.id==='kitWidth')w=+el.value
    if(el.id==='kitLength')l=+el.value
    if(el.id==='kitOwner')pick.owner=el.value
    if(el.id==='kitHold')pick.source=el.value
    if(el.id==='kitHull')pick.target=el.value
    render()
  }
  function assign(id:string,index:number){
    msg=o.assign(id,index)
    chosen=''
    render()
  }
  const slotAt=(e:DragEvent)=>(e.target as Element).closest<HTMLElement>('[data-slot]')
  dialog.ondragstart=e=>{
    const id=(e.target as Element).closest<HTMLElement>('[data-shortcut]')?.dataset.shortcut
    if(!id||!e.dataTransfer)return
    dragged=id
    e.dataTransfer.setData('text/plain',id)
    e.dataTransfer.effectAllowed='move'
  }
  dialog.ondragover=e=>{
    const el=slotAt(e)
    if(!dragged||!el)return
    e.preventDefault()
    el.classList.add('kitDrop')
  }
  dialog.ondragleave=e=>slotAt(e)?.classList.remove('kitDrop')
  dialog.ondrop=e=>{
    const el=slotAt(e),id=dragged
    if(!id||!el)return
    e.preventDefault()
    dragged=''
    el.classList.remove('kitDrop')
    assign(id,Number(el.dataset.slot))
  }
  dialog.ondragend=()=>{
    dragged=''
    dialog.querySelectorAll('.kitDrop').forEach(el=>el.classList.remove('kitDrop'))
  }
  function bindable(){
    return chosen&&!showHold&&(o.shortcuts().tools[chosen]||isRoot(chosen)&&o.shortcuts().tools.build)
  }
  dialog.onclick=e=>{
    const btn=(e.target as Element).closest('button')
    if(!btn||btn.disabled)return
    const d=btn.dataset,s=o.read(),base=s.base
    msg=''
    if(btn.id==='kitClose')return dialog.close()
    if(d.sector!==undefined){
      window.dispatchEvent(new CustomEvent('aegis-bearing',{detail:Number(d.sector)}))
      dialog.close();return
    }
    if(d.aegis){
      if(d.aegis==='remove'&&!confirm('Dismantle this equipment? Materials will be spent.'))return
      o.command('aegis',{action:d.aegis,pilot:d.aegis==='invite'?d.target:undefined,
        target:d.aegis==='pump'?d.target:Number(d.target)})
      return
    }
    if(d.post){
      const {post:action,...data}=d
      const args:Record<string,unknown>={...data,action}
      if(action==='rename'){
        const input=dialog.querySelector<HTMLInputElement>('#postName')
        args.name=input?.value
        input?.blur()
      }
      o.command('outpost',args)
      render()
      return
    }
    if(d.tab){shipyard=false;tab=d.tab as keyof typeof tabs;if(tab==='craft')pick.material='helios';render(true);return}
    if(d.bag){showHold=d.bag==='hold';chosen='';render(true);return}
    if(d.item){chosen=chosen===d.item?'':d.item;render();return}
    if(d.defaults!==undefined)return assign('reset',0)
    if(d.unbind!==undefined)return assign('',key(chosen)-1)
    if(d.slot!==undefined){
      if(bindable())return assign(chosen,+d.slot)
      showHold=false;chosen=o.shortcuts().slots[+d.slot];render();return
    }
    if(d.equip){o.equip(d.equip);dialog.close();return}
    if(d.material){mat=d.material;render();return}
    if(d.step!==undefined){objective=+d.step;render();return}
    if(d.oasis){
      o.command('oasis',{action:d.oasis,...(d.pilot?{pilot:d.pilot}:{}),
        ...(d.index!==undefined?{step:d.index===''?null:+d.index}:{})})
      return
    }
    if(d.light!==undefined&&o.canLight()){o.equipLight();dialog.close();return}
    if(d.yard!==undefined){tab='build';shipyard=true;pick=yardSelection();render(true);return}
    if(d.guide){pick.material=d.guide;highlight(d.guide);return}
    if(d.order==='recall'){o.command('recall',{target:d.ship});dialog.close();return}
    if(d.order)o.command(d.order,{owner:d.owner,ship:d.ship,key:d.key})
    if(d.recipe)o.command('craft',{recipe:d.recipe,container:selected,boost:d.boost!==undefined})
    if(d.move)o.command('transferStock',{item:d.move,amount:Number(d.n),take:d.take==='1',container:selected})
    if(d.share==='store')o.command('shareStore',{container:selected,shared:!container(s)?.shared})
    else if(d.share&&base)o.command('shareBase',{base:base.id,shared:d.share==='base'?!base.shared:base.shared,build:d.share==='build'?!base.build:base.build})
    if(d.build!==undefined||d.station!==undefined){tab='build';k=Number(d.build??11);l=w=1}
    if(btn.id==='kitDeploy'&&o.canBuild()){
      o.prepareBuild()
      o.editor.configure(k,fixedGrade(k,o.planet()===7)||mat,w,l)
      dialog.close()
      return
    }
    if(btn.id==='kitScan')o.command('scanOre',{})
    if(d.pin!==undefined){mark=readings[+d.pin];world=o.planet();dialog.close();return}
    if(d.clear!==undefined)mark=undefined
    render()
  }
  function open(section:keyof typeof tabs='pack',store?:string){
    if(dialog.open)return
    industryWarm();industrySound('inventory')
    if(o.editor.enabled){const a=o.editor.settings();k=a.k;mat=a.material;w=a.width;l=a.length}
    else if(o.planet()===7&&mat==='timber')mat='stone'
    if(o.planet()!==7&&k>=parts.length)k=1
    if(store!==undefined)selected=store
    shipyard=false;pick=yardSelection()
    chosen='';showHold=false
    objective=o.oasis()?.activity?.pin??0
    if(section==='craft')pick.material='helios'
    msg='';last='';tab=section;dialog.showModal();o.editor.cancel();o.enter();render(true)
    dialog.querySelector('button')?.focus()
  }
  dialog.onclose=()=>{dragged='';industrySound('inventory');o.leave()}
  window.addEventListener('keydown',e=>{
    if(!dialog.open)return
    e.stopImmediatePropagation()
    if(e.target instanceof HTMLInputElement&&e.code!=='Escape'){
      if(e.code==='Enter'&&!e.repeat&&!e.isComposing)dialog.querySelector<HTMLButtonElement>('[data-post="rename"]')?.click()
      return
    }
    if(tab==='pack'&&/^Digit[1-7]$/.test(e.code)&&bindable()&&!(e.target instanceof HTMLSelectElement)){
      e.preventDefault()
      if(!e.repeat)assign(chosen,+e.code.slice(-1)-1)
    }
    if(e.code==='KeyI'||e.code==='KeyE'||e.code==='Escape'){e.preventDefault();if(!e.repeat)dialog.close()}
  },true)
  function step(){
    if(performance.now()<timer)return
    timer=performance.now()+180
    if(o.planet()===7)o.editor.telemetry(o.read().outpost)
    if(world!==o.planet())mark=undefined
    if(mark){
      const s=o.read(),q=mark
      if(![...s.scan??[],...s.guide??[]].some(r=>r.x===q.x&&r.z===q.z&&r.y===q.y))mark=undefined
    }
    pin.hidden=!mark||dialog.open
    if(mark&&!pin.hidden)pin.textContent=(mark.item?name(mark.item):'Ore')+'  ·  '+bearing(o.position(),mark)+'  ·  '+Math.round(mark.y-o.position().y)+' m vertical'
    render()
  }
  return {open,step,bags,get isOpen(){return dialog.open},get selected(){return selected?container(o.read())?.id??'':''},
    receipt(text:string){msg=text;render()},
    reset(){selected='';mark=undefined;pin.hidden=true;if(dialog.open)dialog.close()}}
}
