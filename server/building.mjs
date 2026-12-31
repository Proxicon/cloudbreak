import {machinery} from './aegis.mjs'
import {ds,slot,gate,moduleBlocked,side,stationConflict,hitsTrunk,control} from '../src/modules.ts'
import {buildCost,spanParts,spend,stockText,missing} from '../src/industry.ts'
import {adjacent,bounds,canBuild,distance,members,shield,trace} from './bases.mjs'
import {activeSite,siteFor,padTerrain,postBefore,postPlace,postCanRemove,postRemove} from '../src/outpost.ts'
import {lunarControl,lunarRight,supply} from './outposts.mjs'
import {parked} from './tanker-fit.mjs'

const check=(ok,msg)=>{if(!ok)throw Error(msg)}
function occupants(g,p){
  const bodies=[...Object.values(g.s.players),...Object.values(g.s.fleet)]
  for(const tank of g.s.tankers??[])if(parked(tank))bodies.push({...tank,kind:'Tanker'})
  for(const v of Object.values(g.s.fleet))for(const site of [v.task?.to,v.task?.site])
    if(site)bodies.push({...site,kind:v.kind,planet:site.planet??v.planet})
  for(const call of Object.values(g.s.groundCalls??{}))bodies.push({...call.site,planet:call.planet,kind:call.kind})
  return bodies.filter(q=>q.planet===p.planet&&!q.seat&&!q.carrier)
}
function clearOf(bodies,part){
  return !bodies.some(q=>{
    const road=q.kind&&q.road
    const fort=['Alpha','Bravo','Delta'].includes(q.kind),ship=q.kind==='Kestrel'
    const r=fort?55:ship?19:q.kind==='Tanker'?4.6:road?2.7:q.kind?3:.4,h=fort?39:ship?15:q.kind==='Tanker'?8:q.kind?5:1.7
    if(part.k===14&&Math.abs(part.x-q.x)<22+r&&Math.abs(part.z-q.z)<22+r&&q.y<part.y+16&&q.y+h>part.y-2)return true
    if((fort||ship)&&distance(bounds(part),{x:q.x,y:q.y+h/2,z:q.z,w:r,d:r,h:h/2})<.2)return true
    if(moduleBlocked([part],q.x,q.y,q.z,r,h))return true
    if(road&&moduleBlocked([part],q.x+.3*road.vx,q.y,q.z+.3*road.vz,r,h))return true
    return part.k===undefined&&Math.abs(part.x-q.x)<2+r&&Math.abs(part.z-q.z)<2+r&&q.y<part.y+.6&&q.y+h>part.y
  })
}

function visible(w,p,part,target=part,at=bounds(part)){
  const from={x:p.x,y:p.y+1.65,z:p.z}
  if(part.k===0||part.k===14||part.k===undefined)at.y=part.y+.65
  // Aim at the exposed underside. The mounting plate overlaps the ceiling.
  if(part.k===3)at.y=part.y+5.3
  const n=Math.ceil(Math.hypot(at.x-from.x,at.y-from.y,at.z-from.z)*2)
  for(let i=1;i<n;i++){
    const t=i/n
    if(w.solid(from.x+(at.x-from.x)*t,from.y+(at.y-from.y)*t,from.z+(at.z-from.z)*t))return false
  }
  const hit=trace(w.p,from,at)
  return !hit||hit.part===target
}
export function visibleControl(w,p,part){
  const at=control(part,p,p.yaw)
  if(at&&visible(w,p,part,part,at))return at
}
export function useModule(g,w,p,m){
  check(!p.seat,'Exit to use construction tools')
  const list=w.p.modules??[],bodies=occupants(g,p)
  const clear=part=>clearOf(bodies,part)
  if(m.op==='useModule'){
    let o,at
    for(const part of list){
      if(!gate(part.k)&&part.k!==9||m.target!==undefined&&m.target!==part.uid)continue
      const point=visibleControl(w,p,part)
      if(point&&(!at||point.score<at.score)){o=part;at=point}
    }
    check(o,'Stand in view of a nearby door or lift')
    // Revoking access cannot strand a diver. The emergency control only
    // admits a pilot from the hall or cycles an occupied lock out to sea.
    const [dx,dz]=ds[o.r]
    const depth=(p.x-o.x)*dx+(p.z-o.z)*dz-6
    const escape=o.pump&&(depth<=-1.08||o.leaf===-1&&Math.abs(depth)<1.08&&Math.abs((p.x-o.x)*dz-(p.z-o.z)*dx)<1.3)
    check(escape||(o.lunar?lunarControl(g,o,p):canBuild(g,g.s.industry.bases[o.base],p.id)),'Door or lift locked')
    if(o.k===6){
      const [a,b]=ds[o.r],u=(p.x-o.x)*a+(p.z-o.z)*b-6
      check(!o.cycle,'Airlock cycling')
      check(clear({...o,leaf:0}),'Step clear of the seal')
      if(Math.abs(u)<1.08&&Math.abs((p.x-o.x)*b-(p.z-o.z)*a)<1.3&&o.leaf){
        o.cycle=-6*o.leaf;o.leaf=0
      }else if(o.pump&&!o.leaf&&((u>0&&(o.fill??0)<5.99)||(u<=0&&(o.fill??0)>.01))){
        o.cycle=u>0?6:-6
      }else o.leaf=o.leaf?0:u>0?1:-1
    }else if(o.k===9){
      const riders=bodies.filter(q=>Math.abs(q.x-o.x)<6&&Math.abs(q.z-o.z)<6&&Math.abs(q.y-o.y-(o.open?6:0))<.7)
      const y=o.y+(o.open?0:6)
      check(riders.includes(p)&&riders.every(q=>!q.kind&&!moduleBlocked(list.filter(t=>t!==o),q.x,y,q.z,.4,1.7)),'Clear the lift')
      o.open=!o.open
      for(const q of riders)q.y=y
    }else{
      check(!o.open||clear({...o,open:false}),'Clear the door')
      o.open=!o.open
    }
    w.graph=undefined;w.p.revision++
    return {at,action:o.pump?'aegislock':o.k===9?'rideLift':o.open||o.leaf?'doorOpen':'doorClose'}
  }
}

function consume(bags,cost){
  if(!spend(bags,cost))throw Error('Need '+stockText(missing(bags,cost)))
}
function location(w,part,near){
  const {x,y,z,k}=part
  check(!w.terrain.protected(x,z),'Protected landing area or rail line')
  const door=part.k===6
  const room=w.passage(x,y+.5,z)
  const ground=room?.bottom??w.floor(x,z)
  const roof=room?.top??Infinity
  const box=bounds(part)
  check(!machinery(w.p,box),'Clear the defence installation')
  if(k!==undefined){
    if(part.lunar){
      const dx=Math.max(0,Math.abs(box.x)-box.w),dz=Math.max(0,Math.abs(box.z)-box.d)
      check(Math.hypot(dx,dz)>22||box.y+box.h<w.terrain.height(0,0)-6,'Keep the Moon arrival site clear')
      // Include roots that have not yet sprouted. A later irrigation tick
      // must not grow a tree through an already accepted lunar platform.
      check(!w.p.grove?.trees.some(t=>Math.abs(box.x-t.x)<box.w+1&&Math.abs(box.z-t.z)<box.d+1&&
        t.y<box.y+box.h+2&&t.y>box.y-box.h-2&&!w.opened(t.x,t.z)),'Clear the planted roots first')
      if(k===14){
        check(padTerrain(part,(u,v,h)=>w.passage(u,h,v)?.bottom??w.terrain.height(u,v)),'Choose a level site for the landing pad')
        for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
          const u=x+i*6.4,v=z+j*6.4
          check(!w.prospect.obstructs(u,y+.18,v,4.6,16),'Clear the landing area first')
        }
      }
    }
    const foundation=near.some(m=>m.hp&&(m.k===0||m.k===2||m.k===9)&&m.x===x&&m.z===z&&Math.abs(m.y+(m.k===2?6:0)-y)<.7)
    const frame=near.some(m=>m.hp&&distance(bounds(m),box)<.65)
    check(foundation||frame||Math.abs(ground-y)<=2,'Choose a supported floor')
    check(ground<=y+.8&&roof>=box.y+box.h-.25,'Excavate the whole bay')
    if(k===11||k===12||k>=7&&k<=9)check(!near.some(m=>m.hp&&m.x===x&&m.y===y&&m.z===z&&
      (m.k>=11||m.k>=7&&m.k<=9)),'The centre of this bay is occupied')
    for(const dx of [-.9,0,.9])for(const dz of [-.9,0,.9]){
      const px=box.x+box.w*dx,pz=box.z+box.d*dz
      check(!w.terrain.protected(px,pz),'Protected landing area or rail line')
      if(k!==0&&k!==2&&k!==3&&w.solid(px,Math.max(y+1.7,box.y),pz))throw Error(door?'Clear the airlock':'Excavate the build site')
      if(w.prospect.solid(px,box.y,pz))throw Error('Mine the deposit first')
    }
  }
}
const centre=k=>[7,8,9,11,12].includes(k)
function conflict(a,b){
  if(!a.hp)return false
  if(a.k===14||b.k===14){
    const pad=a.k===14?a:b,other=bounds(pad===a?b:a)
    return Math.abs(pad.x-other.x)<22+other.w&&Math.abs(pad.z-other.z)<22+other.d&&
      other.y+other.h>pad.y-.32&&other.y-other.h<pad.y+16
  }
  if(a.k>=11||b.k>=11)return stationConflict(a,b)
  if(side(a.k)||side(b.k))return side(a.k)&&side(b.k)&&Math.abs(a.y-b.y)<6&&slot({...a,y:b.y})===slot(b)
  if(a.x!==b.x||a.z!==b.z)return false
  if(centre(a.k)&&centre(b.k))return Math.abs(a.y-b.y)<6
  if((a.k===0||a.k===2)&&(b.k===0||b.k===2))return Math.abs((a.y+(a.k===2?6:0))-(b.y+(b.k===2?6:0)))<6
  return a.k===b.k&&Math.abs(a.y-b.y)<6
}
function joined(g,w,p,parts){
  const ids=new Set(),all=members(w.p)
  for(const part of parts){
    check(!shield(g,w.p,bounds(part)),'Base protected · owner offline or unassigned')
    for(const m of all)if(adjacent(m,part))ids.add(m.base)
  }
  const bases=[...ids].map(id=>g.s.industry.bases[id])
  check(bases.every(b=>canBuild(g,b,p.id)),'Building permission required')
  const [base,...merged]=bases
  check(merged.every(b=>b.owner===base.owner),'Cannot join bases with different owners')
  // Do not change membership or permissions until the entire span has
  // passed placement, visibility and payment. Preserve every part and store ID.
  return ()=>{
    if(!base)return createBase(g,p).id
    if(merged.length){
      base.shared=bases.every(b=>b.shared)
      base.build=bases.every(b=>b.build)
      for(const part of all)if(ids.has(part.base))part.base=base.id
      for(const b of merged)delete g.s.industry.bases[b.id]
    }
    return base.id
  }
}
function createBase(g,p,owner=p.id){
  const id='base-'+g.s.nextId++
  return g.s.industry.bases[id]={id,planet:p.planet,owner,shared:false,build:false}
}
function clearPad(g,m){
  if(m?.k===14)check(!Object.values(g.s.fleet).some(v=>v.pad===m.uid||v.task?.pad===m.uid),'Landing pad occupied or reserved')
}
function remove(g,w,p,list,old){
  check(old,'No part here')
  check(!w.p.aegis?.pairs.some(q=>q.site===old.uid),'Dismantle the shield first')
  const b=g.s.industry.bases[old.base]
  const site=old.lunar&&siteFor(g.s.industry.outposts,old)
  check((site?.owner??b?.owner)===p.id&&distance(bounds(old),p)<25,'Only your own nearby parts can be changed')
  if(old.lunar){
    clearPad(g,old)
    check(postCanRemove(g.s.industry.outposts,old),'Remove linked parts or empty the refinery first')
  }else check(!shield(g,w.p,bounds(old)),'Base protected')
  check(visible(w,p,old),'Move into view of the part')
  const store=g.s.industry.stores[old.uid]
  check(!store||!Object.keys(store.stock).length,'Empty the crate before dismantling')
  check(!old.cycle,'Airlock cycling')
  if(old.hp&&(old.k===undefined||[0,2,7,8,9,14].includes(old.k))){
    const box=bounds(old)
    check(!occupants(g,p).some(q=>distance(box,q)<(q.kind?3:.65)),'Move clear of the platform')
  }
  list.splice(list.indexOf(old),1)
  if(old.lunar)postRemove(g.s.industry.outposts,old)
  delete g.s.industry.stores[old.uid]
  if(!members(w.p).some(m=>m.base===old.base))delete g.s.industry.bases[old.base]
  return {action:'dismantle',message:'Part dismantled',at:old}
}
export function buildAction(g,w,p,m,bags,ctx){
  check(!p.seat,'Exit to use construction tools')
  const bodies=occupants(g,p)
  const list=w.p.modules??[],small=w.p.buildings
  if(m.op==='undo')return remove(g,w,p,small,small.at(-1))
  if(m.op==='build'){
    const q={x:p.x-6*Math.sin(p.yaw),z:p.z-6*Math.cos(p.yaw),y:p.y,yaw:p.yaw,planet:p.planet}
    q.y=g.ground(q)
    check(small.length<4096&&Math.abs(q.y-p.y)<6&&q.y>=w.water(q.x,q.z)&&
      !small.some(b=>distance(bounds(b),bounds(q))<.01)&&!list.some(b=>b.hp&&b.k>=11&&stationConflict(b,q))&&clearOf(bodies,q),'Find clear ground')
    location(w,q,[])
    check(visible(w,p,q),'Move into view of the build site')
    const join=joined(g,w,p,[q])
    consume(bags,{stone:1})
    const base=join()
    small.push({...q,id:g.s.nextId++,uid:'part-'+g.s.nextId++,base,owner:p.id,hp:100})
    return {action:'place',message:'Slab placed',at:q}
  }
  if(m.op==='undoModule')return remove(g,w,p,list,list.at(-1))
  const pieces=spanParts(m,!!ctx)
  const near=(part,r)=>Math.hypot(part.x-p.x,part.y-p.y,part.z-p.z)<=r
  check(near(pieces[0],pieces[0].k===14?34:22)&&pieces.every(part=>near(part,72)),'Select a nearby grid space')
  const existing=new Map(list.map(part=>[slot(part),part]))
  if(m.op==='removeModule')return remove(g,w,p,list,existing.get(slot(pieces[0])))
  // A lunar site owns its member IDs, independently of physical contact.
  // A new span gets its own base record so a wall can never merge sites.
  const join=ctx?undefined:joined(g,w,p,pieces)
  const selectedSite=ctx&&activeSite(ctx)
  const selected=existing.get(slot(pieces[0]))
  const cost={},updates=[]
  let additional=0
  for(const part of pieces){
    const old=existing.get(slot(part))
    if(ctx){
      if(old){
        check(lunarRight(g,old,p,'build'),'Building permission required')
        clearPad(g,old)
      }
      postBefore(ctx,old??part)
      for(const other of list)if(other!==old&&adjacent(other,part)){
        const site=siteFor(ctx.state,other)
        check(lunarRight(g,other,p,'build')&&(!site||site===selectedSite&&part.k!==13),'Cannot join another outpost')
      }
    }
    check(!list.some(other=>other!==old&&conflict(other,part)),'Clear the existing part first')
    if(old){
      check(old.k===part.k,'Dismantle the existing part first')
      check(!old.cycle,'Airlock cycling')
    }else{
      additional++
    }
    if(!old?.hp){
      if(part.k>=11){
        check(!hitsTrunk(part,w.prospect.roadTrees(part.x,part.z,2,g.s.tick/20)),'Clear the tree trunk first')
        check(!small.some(b=>b.hp&&stationConflict(part,b)),'Clear the existing slab first')
      }
      location(w,part,list.filter(other=>other!==old&&adjacent(other,part)))
    }
    check(clearOf(bodies,old?{...old,hp:part.hp}:part),'Clear the build site')
    for(const [key,n] of Object.entries(buildCost(part.k,part.material,old,!!ctx)))cost[key]=(cost[key]??0)+n
    updates.push({part,old})
  }
  check(visible(w,p,pieces[0],selected),'Move into view of the build site')
  check(list.length+additional<=4096,'Module storage full')
  if(ctx){
    const siteSpend=pieces[0].k!==13||selected
    const local=siteSpend&&updates.every(({old})=>!old||siteFor(ctx.state,old)===selectedSite)
    bags.splice(1,0,...supply(ctx,m,local?'build':'craft',pieces[0]))
    ctx.modules=list
  }
  consume(bags,cost)
  const id=ctx?(additional?createBase(g,p,pieces[0].k===13?p.id:selectedSite?.owner).id:undefined):join()
  for(const {part,old} of updates){
    // Keep the room water, lock state, builder and crate inventory in place.
    if(old){
      old.material=part.material;old.hp=part.hp
    }else{
      const placed={...part,owner:p.id,base:id,uid:'part-'+g.s.nextId++}
      list.push(placed)
      if(ctx){
        if(placed.k===12)g.s.industry.stores[placed.uid]={stock:{},shared:false}
        postPlace(ctx,placed)
      }
    }
  }
  w.p.modules=list
  return {action:additional?'place':'repair',message:additional?'Construction complete':'Panel restored',at:pieces[0]}
}
