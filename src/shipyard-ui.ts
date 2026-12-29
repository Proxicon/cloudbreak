import {items,recipes,stockText,worldsOf,type Stock} from './industry'
import {equipment,deliveryPlan,funded,type Gear,type YardView} from './shipyard'

type Format=(s:string)=>string
export const yardSelection=()=>({owner:'',source:'',target:'hand',material:'iron'})
type Selection=ReturnType<typeof yardSelection>
const sites:Record<string,string>={
  iron:'near Beacon Falls on Home',copper:'in the Riverlands or along Sunrise Coast on Home',
  titanium:'on Ember or the Moon',nickel:'under the Frostfall seabed',
  tungsten:'at least 8 m underground on Inferno',cobalt:'on the deep seabed of Ocean World',
  manganese:'in wet areas on Verdara',crystal:'in the lowlands of Lumina'
}

export function materialGuide(id:string,icon:Format){
  if(!Object.hasOwn(items,id))return ''
  const recipe=recipes[id],ore=id+'Ore'
  const name=items[id].name
  const method=id==='ilmenite'?
    'Find violet ilmenite on the Moon. Expose buried faces with the excavator, then click a face to mine it. Smelt 1 ilmenite into 1 titanium ingot.':
    items[ore]?
    'Use the cutter '+sites[id]+'. '+
      (['iron','copper','titanium'].includes(id)?'Or scan above Home, fracture an asteroid and beam the exposed seam or drifting pieces. ':'')+
      'Refine 2 ore into 1 ingot at a workbench. '+(id==='titanium'?'One lunar ilmenite also makes 1 titanium ingot. ':'')+
      'Meridian refines on delivery.':
    ['vanadium','iridium'].includes(id)?
      'Land on a giant asteroid, enter the cavern on foot and use the hand cutter on a glowing vein. Save this element or spend it on a bonus or upgrade.':
    recipe?'Use a workbench to combine '+stockText(recipe.cost)+' for '+stockText(recipe.out)+'. '+
      Object.keys(recipe.cost).map(k=>items[k].name+' · '+worldsOf[k]).join(' / '):
      'Use the cutter '+(sites[id]??worldsOf[id]??'on an exposed seam')+'.'
  return '<strong>'+icon(id)+name+'</strong><p>'+method+'</p>'
}

export function yardPanel(y:YardView,pack:Stock,current:Stock|undefined,pick:Selection,esc:Format,icon:Format){
  const order=y.orders.find(v=>v.owner===pick.owner)??y.orders[0]
  const sources=y.ships.filter(v=>v.unload)
  const selected=pick.source==='pack'?undefined:sources.find(v=>v.id===(pick.source||y.source))??sources[0]
  const hold=selected?.hold??(!y.present?current:undefined)
  const rows=deliveryPlan(order.paid,pack,hold),credit=rows.reduce((sum,row)=>sum+row.ready,0)
  const button=(text:string,op:string,enabled:boolean,ship='',key='')=>
    '<button data-order="'+op+'" data-ship="'+esc(ship)+'" data-owner="'+esc(order.owner)+'" data-key="'+key+'" '+(enabled?'':'disabled')+'>'+text+'</button>'
  const option=(value:string,name:string,match?:string)=>'<option value="'+esc(value)+'" '+(match===value?'selected':'')+'>'+esc(name)+'</option>'
  const owners=y.orders.map(v=>option(v.owner,v.name,order.owner)).join('')
  const store=sources.map(v=>option(v.id,'Pack + '+v.name,selected?.id)).join('')+option('pack','Pack only',selected?'':'pack')
  const source='<label>Deliver from <select id="kitHold">'+store+'</select></label>'
  const header=y.present?source:'<b>Dock at Meridian to deliver</b>'
  const orderHead='<h3>Mining ship</h3><label>Build for <select id="kitOwner">'+owners+'</select></label>'
  const materials=rows.map(r=>{
    const status=r.short?r.short+' short':r.ready?'Ready':'Paid'
    return '<button class="kitLine kitMetal" data-guide="'+r.metal+'">'+icon(r.metal)+
      '<div><strong>'+items[r.metal].name+'</strong><small>'+r.delivered+' / '+r.required+' delivered · '+r.bars+
      ' in stock</small><small>'+r.raw+' raw ore'+(r.ilmenite?' + '+r.ilmenite+' ilmenite':'')+' → '+r.refine+' ingots</small></div>'+
      '<span class="'+(r.short?'kitMissing':'kitHave')+'">'+status+
      (r.ready?'<small>'+r.ready+' to deliver</small>':'')+'</span></button>'
  }).join('')
  const fundedOrder=funded(order.paid)
  const action=button('Deliver'+(credit?' · '+credit+' ingots':''),'deliver',y.present&&!!credit,selected?.id)+
    ' '+button('Construct','construct',y.present&&fundedOrder)
  const left=orderHead+materials+'<div class="kitActions">'+action+'</div>'+
    '<small>Meridian uses ingots first, then pairs of ore, then 1 ilmenite per titanium ingot. Surplus stays aboard.</small>'
  let right='<div class="kitGuide">'+materialGuide(pick.material,icon)+'</div>'
  if(hold)right+='<h3>'+(selected?esc(selected.name):'Ship')+' hold</h3><small>'+(stockText(hold)||'Empty')+'</small>'+
    (selected?.own&&Object.keys(hold).length?button('Move remaining cargo to pack','takeCargo',true,selected.id):'')
  if(y.calls?.length)right+='<h3>Personal fleet</h3>'+y.calls.map(v=>button('Recall '+esc(v.name),'recall',true,v.id)).join('')
  const ships=y.ships.filter(h=>h.own&&(h.stowed||!y.solo||h.unload))
  if(y.present&&ships.length){
    right+='<h3>Meridian berths</h3>'+ships.map(v=>'<div class="kitLine"><strong>'+esc(v.name)+
      '<small>'+(v.id===y.seated?'Current ship':v.stowed?'Stowed':v.free?'Docked':'In use')+'</small></strong>'+
      (v.id===y.seated?'':button('Board','boardHull',y.board&&v.free,v.id))+
      (!y.solo&&!v.stowed&&v.id!==y.seated?button('Stow','stow',y.board&&v.free,v.id):'')+'</div>').join('')+
      (!y.board?'<small>'+(y.solo?'Park your ship on Meridian to switch.':'Step onto the hangar deck to board an empty ship.')+'</small>':'')
  }
  const target=ships.find(h=>h.id===pick.target),gear=target?.gear??y.hand
  right+='<h3>Equipment</h3><label>Fit to <select id="kitHull">'+option('hand','Handheld',target?'':'hand')+
    ships.map(v=>option(v.id,v.name,target?.id)).join('')+'</select></label><small>Uses your personal pack at Meridian.</small>'
  for(const k of Object.keys(equipment) as (keyof Gear)[]){
    const e=equipment[k],canFit=y.present&&!gear[k]&&Object.entries(e.cost).every(([id,n])=>(pack[id]??0)>=n)
    right+='<div class="kitLine"><div><strong>'+e.name+'</strong><small>'+e.description+'</small>'+
      (gear[k]?'':Object.entries(e.cost).map(([id,n])=>'<button data-guide="'+id+'" class="kitCost">'+icon(id)+
        ' '+items[id].name+' '+(pack[id]??0)+'/'+n+'</button>').join(''))+'</div>'+
      button(gear[k]?'Fitted':'Fit','fit',canFit,target?.id??'hand',k)+'</div>'
  }
  return {left,right,header}
}
