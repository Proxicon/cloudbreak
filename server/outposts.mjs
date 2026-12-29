import {newOutposts,postAccess,postBags,postView,siteFor} from '../src/outpost.ts'
import {ds,gate} from '../src/modules.ts'

// Do not create a yard, hold or outpost just by inspecting the HUD. Each
// eligible stock object is the one owned by the current server checkpoint.
export function postContext(g,p){
  const {industry,fleet,planets,players}=g.s
  const modules=planets[7]?.modules??[]
  const ships=[]
  for(const v of Object.values(fleet)){
    if(v.kind!=='Kestrel'||v.planet!==7)continue
    let landed=!v.air&&!v.spool&&!v.carrier&&!v.docked&&!v.task&&!v.lunar&&!v.lock&&!v.inLock
    // A nearby landed ship can supply a player on foot. Only a completed
    // touchdown, bound to this pad, authorises automatic unloading.
    if(!p&&!v.pad)landed=false
    if(landed&&v.pad){
      const pad=modules.find(m=>m.uid===v.pad&&m.k===14&&m.hp)
      landed=!!pad&&v.x===pad.x&&v.z===pad.z&&Math.abs(v.y-pad.y-.18)<.001
    }
    ships.push({id:v.id,owner:v.owner,name:v.miner?'Miner '+v.serial:'Kestrel',
      x:v.x,y:v.y,z:v.z,pad:v.pad,landed,hold:industry.yard?.holds[v.id]??{}})
  }
  return {state:industry.outposts??newOutposts(),modules,actor:p?.id??'',pos:p??{x:0,y:0,z:0},
    seated:!!p?.seat,planet:p?.planet??7,pack:p?.stock??{},ships,
    crate:(id,write=false)=>{
      if(write&&!industry.stores[id]&&modules.some(m=>m.uid===id&&m.k===12))
        industry.stores[id]={stock:{},shared:false}
      return industry.stores[id]?.stock
    },
    pilots:p?Object.values(players).map(({id,name})=>({id,name})):undefined}
}

export function savePosts(g,ctx){
  g.s.industry.outposts=ctx.state
  g.s.schema=Math.max(g.s.schema,8)
}

// The ship quoted to a builder may have taken off without changing the
// inventory revision. Never substitute a different hull on confirmation.
export function checkShip(ctx,m){
  if((postView(ctx).ship?.id??'')!==(m.supplyShip??''))throw Error('Ship supply changed · check and confirm again')
}
export function supply(ctx,m,kind,at){
  checkShip(ctx,m)
  return postBags(ctx,kind,at)
}

export function lunarRight(g,m,p,right){
  return postAccess(g.s.industry.outposts,m,p.id,right)??m.owner===p.id
}

// Revocation must not trap people on the inside of a door, between the
// airlock leaves or on a raised lift. This exception grants no other access.
export function lunarControl(g,m,p){
  if(lunarRight(g,m,p,'operate'))return true
  if(m.k===9)return !!m.open&&Math.abs(p.y-m.y-6)<.7&&Math.abs(p.x-m.x)<6&&Math.abs(p.z-m.z)<6
  if(!gate(m.k))return false
  if(m.k===6){
    const [a,b]=ds[m.r]
    if(Math.abs((p.x-m.x)*a+(p.z-m.z)*b-6)<1.1&&Math.abs((p.x-m.x)*b-(p.z-m.z)*a)<1.3)return true
  }else if(m.open)return false
  const state=g.s.industry.outposts,site=siteFor(state,m)
  return g.s.planets[7].modules.some(q=>q.hp&&q.k===0&&Math.abs(q.x-p.x)<6&&Math.abs(q.z-p.z)<6&&
    Math.abs(q.y-p.y)<3.5&&(site?siteFor(state,q)===site:q.owner===m.owner))
}
