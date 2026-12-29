import {ores,tiers,rights,filters,upgrades,millCost,type PostView} from './outpost'
import {items,stockText,type Stock} from './industry'
import {moonParts} from './modules'

const esc=(s:string)=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const label=(s:string)=>s.charAt(0).toUpperCase()+s.slice(1)
function button(action:string,id:string,text:string,on?:boolean,details:Record<string,string>={}){
  const attrs=Object.entries(details).map(([k,v])=>' data-'+k+'="'+esc(v)+'"').join('')
  return '<button data-post="'+action+'" data-id="'+esc(id)+'"'+attrs+
    (on===undefined?'':' aria-pressed="'+on+'"')+'>'+esc(text)+'</button>'
}
const balance=(bag:Stock)=>Object.keys(bag).length?stockText(bag):'Empty'
const box=(title:string,body:string)=>'<div class="postBox"><h3>'+esc(title)+'</h3>'+body+'</div>'
const row=(title:string,body:string)=>'<div class="postRow"><strong>'+esc(title)+'</strong>'+body+'</div>'
export function postPanel(v:PostView|undefined,lunar:boolean){
  if(!v)return {left:'Waiting for navigation',right:'',header:''}
  const {actor,site:s,ship}=v
  const others=v.pilots.filter(q=>q.id!==actor)
  let left=box('Moon approach',button('select','','Normal arrival',!v.target)+
    v.destinations.map(d=>button('select',d.id,d.name,d.id===v.target?.id)).join('')+
    '<p>Aim at the Moon and engage F. At 1.5 km, press V for assisted landing. An unavailable destination redirects to normal arrival.</p>')
  let right=box('First steps','<p>Land and step out. Use 4 to dig four stone. Build a stone refinery, then smelt local ore. A beacon needs two iron, two copper and one titanium.</p>'+
    '<p>Build close to your landed ship to spend ore and stone directly. Set up a beacon before placing a landing pad.</p>'+
    (lunar?'<button data-build="11">Stone refinery</button><button data-build="13">Beacon</button>':''))
  const header='<strong>'+esc(v.target?.name??'Normal arrival')+' · Moon</strong>'
  if(!lunar)return {left,right,header}
  if(v.local.length>1)left+=box('Build at',v.local.map(a=>button('choose',a.id,a.name,s?.id===a.id)).join(''))
  let cargo=button('source','','Nearest',!v.source)+v.sources.map(q=>button('source',q.id,q.name,q.id===v.source)).join('')
  if(ship){
    cargo+='<p>Pack first, then available supplies from '+esc(ship.name)+'.</p>'
    cargo+=Object.entries(ship.hold).map(([item,n])=>row(n+' × '+items[item].name,ship.own?
      button('unload',ship.id,'Take 1',undefined,{item,amount:'1'})+(n>1?button('unload',ship.id,'Take all',undefined,{item,amount:String(n)}):''):'')).join('')||'<small>Hold empty</small>'
    if(ship.own&&s?.rights.includes('visit'))cargo+='<h4>Unload at '+esc(s.name)+'</h4><small>Select ores for this site’s linked pads. Selecting a different site replaces the previous filter.</small>'+
      ores.map(item=>button('filter',ship.id,items[item].name,ship.unload.includes(item),{item})).join('')
    if(ship.own&&others.length)cargo+='<h4>Allow spending from this ship</h4><small>Access stays active when you sign out. Outpost rights are separate.</small>'+
      others.map(p=>button('cargo',ship.id,p.name,ship.pilots.includes(p.id),{pilot:p.id})).join('')
  }else cargo+='<p>On foot, stand within 40 m of a landed ship you can use.</p>'
  left+=box('Supply ship',cargo)
  if(!s)return {left,right,header}
  const id=s.id
  right=box(s.name,'<strong>'+s.range+' m from beacon · '+tiers[s.tier]+' m radius</strong><p>'+s.rights.map(label).join(' · ')+'</p>'+
    (s.rights.includes('spend')?'<small>Connected supplies · '+balance(v.supply)+'</small>':'')+
    (s.manage?'<div class="postRow"><input id="postName" aria-label="Beacon name" maxlength="32" value="'+esc(s.name)+'">'+button('rename',id,'Rename')+'</div>'+
      (s.tier<2&&s.rights.includes('build')?button('upgrade',id,'Expand to '+tiers[s.tier+1]+' m · '+stockText(upgrades[s.tier])):''):
      '<small>Manage within 14 m of the beacon on foot.</small>'))
  if(s.mill&&(s.operate||s.manage))right+=box('Industrial refinery',row(s.status,s.manage?button('run',id,s.enabled?'Pause':'Resume'):'')+
    '<p>Intake · '+balance(s.intake)+'<br>Pending output · '+balance(s.ready)+'<br>Processed · '+s.processed+'</p>'+
    (s.operate?'<small>Within 14 m of the refinery, queue ore from your pack or supply ship.</small>'+
      ores.map(item=>{
        const unit=item==='ilmenite'?1:2
        return row(items[item].name,[1,10,50].map(n=>button('batch',id,'Queue '+n*unit,undefined,{item,amount:String(n*unit)})).join(''))
      }).join(''):''))
  if(s.manage){
    right+=box('Connected equipment','<small>Distances are from the beacon. Input feeds the refinery. Output receives ingots and supplies construction.</small>'+
      s.parts.map(p=>row((p.id===s.mill?'Industrial refinery':moonParts[p.k])+' · '+p.range+' m · #'+(p.id.startsWith('part-')?p.id.slice(5):p.id.slice(-5)),!p.hp?'Repair required':
        (!p.joined?button('join',id,'Join outpost',undefined,{part:p.id}):'')+
        (p.k===11?(!s.mill&&s.rights.includes('build')?button('industrial',id,'Upgrade · '+stockText(millCost),undefined,{part:p.id}):''):
        p.k<11?'':(p.k===14?['input','off'] as const:filters).map(mode=>button('link',id,label(mode),p.mode===mode,{part:p.id,mode})).join('')))).join(''))
    if(v.pilots.length)right+=box('Beacon and pad access',['private','invited','family'].map(access=>button('access',id,label(access),s.access===access,{access})).join('')+
      '<small>Private is owner only. Invited uses Visit. Family allows all pilots to navigate and land. Other rights stay independent, even offline.</small>'+
      others.filter(p=>p.id!==s.owner).map(p=>row(p.name,rights.filter(r=>actor===s.owner||r!=='manage'&&s.rights.includes(r)).map(right=>
        button('grant',id,label(right),s.grants[p.id]?.includes(right)??false,{pilot:p.id,right})).join(''))).join(''))
  }
  return {left,right,header}
}
