import {arc,sector,geo,ray,regions,footprint,costs,crossing} from '../src/aegis.js'
import {ds,face} from '../src/modules.ts'
import {spend,missing,stockText} from '../src/industry.ts'
import {activeSite,tiers} from '../src/outpost.ts'
import {postContext,supply,lunarRight} from './outposts.mjs'
import {bounds,distance,canBuild,trace} from './bases.mjs'
import {cellId,walls} from '../src/cave-water.ts'

const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const range=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const nearby=(a,b,r)=>range(a,b)<=r
const member=(grid,id)=>grid.owner===id||grid.crew.includes(id)
const siteAt=(s,id)=>s.industry.outposts?.sites.find(b=>b.id===id)
const partAt=(w,id)=>w.modules?.find(m=>m.uid===id&&m.hp)
const active=q=>q.on&&!q.wet&&q.tower
const maskOf=a=>a.pairs.reduce((n,q)=>active(q)&&q.linked?n|1<<q.region:n,0)
const validPoint=q=>q&&[q.x,q.y,q.z].every(n=>Number.isFinite(n)&&Math.abs(n)<300000)
export function aegisSchema(s){
  let version=1
  for(const w of Object.values(s.planets)){
    for(const m of w.modules??[])if(m.pump){
      check(m.k===6&&m.pump===true&&(!m.pressure||typeof m.pressure==='string'),'Invalid atmospheric control')
      version=10
    }
    const a=w.aegis
    if(!a)continue
    version=10
    const pilot=id=>typeof id==='string'&&Object.hasOwn(s.players,id)
    const g=a.grid,ids=new Set(),sectors=new Set(),beacons=new Set()
    check(!g||pilot(g.owner)&&Array.isArray(g.crew)&&g.crew.every(pilot)&&typeof g.family==='boolean'&&
      Array.isArray(g.sites)&&g.sites.length===6&&g.sites.every((v,i)=>validPoint(v)&&sector(v,w.id)===i),'Invalid planetary grid')
    check(Array.isArray(a.pairs)&&a.pairs.length<=134,'Invalid installations')
    for(const q of a.pairs){
      check(pilot(q.owner)&&Number.isSafeInteger(q.id)&&q.id>0&&!ids.has(q.id)&&validPoint(q)&&
        Number.isSafeInteger(q.tick)&&typeof q.wet==='boolean'&&(q.site||q.linked===true)&&
        (!q.tower||validPoint(q.tower)&&nearby(q,q.tower,120))&&typeof q.on==='boolean'&&
        (!q.on||q.tower)&&(!q.site||w.id===7&&!beacons.has(q.site)&&siteAt(s,q.site)?.owner===q.owner)&&
        (!q.linked||g&&Number.isInteger(q.region)&&g.sites[q.region]&&!sectors.has(q.region)&&sector(q,w.id)===q.region),
        'Invalid Aegis installation')
      ids.add(q.id)
      if(q.site)beacons.add(q.site)
      if(q.linked)sectors.add(q.region)
    }
  }
  return version
}

// Survey real terrain on the six faces. Prefer usable slopes and keep wet sites wet.
export function survey(w,i){
  let best,score=Infinity
  for(let j=0;j<96;j++){
    const k=j+Math.abs(w.p.seed%997)+13*i
    const d=ray(i,.82*Math.sin(k*3.7),.82*Math.cos(k*7.3))
    const {x,z}=geo(d,w.p.id)
    if(w.terrain.protected(x,z))continue
    const h=w.terrain.height(x,z)
    const slope=Math.max(...ds.map(([a,b])=>Math.abs(w.terrain.height(x+a*40,z+b*40)-h)))
    const cost=slope+Math.abs(h)*.004
    if(cost<score){score=cost;best={x:Math.round(x),y:Math.round(h),z:Math.round(z)}}
  }
  check(best,'Survey unavailable')
  return best
}
function regionFor(grid,q,id){
  const i=sector(q,id)
  check(arc(q,grid.sites[i],id)<=2000,'Build within 2 km of the marked sector site')
  return i
}
// Trace the worker's six-face connectivity back to a commissioned lock.
function controlled(w,q){
  const index=(x,y,z)=>cellId(Math.floor(x/4),Math.floor(y/4),Math.floor(z/4))
  const pumps=new Set(w.p.modules?.filter(m=>m.hp&&m.pump&&m.pressure==='Pressurised')
    .map(m=>index(m.x,m.y+1,m.z)))
  if(!pumps.size)return false
  const blocked=walls(w.p.modules),strides=[160001**2,1,160001]
  const seen=new Set([index(q.x,q.y+1,q.z)])
  for(const id of seen){
    if(pumps.has(id))return true
    if(seen.size>65536)return false
    for(let i=0;i<3;i++)for(const sign of [-1,1]){
      const next=id+sign*strides[i]
      if(!blocked[i].has(Math.min(id,next))&&w.cells.has(next))seen.add(next)
    }
  }
  return false
}
function chamber(w,q){
  if(w.water(q.x,q.z)>w.terrain.height(q.x,q.z)){
    check(controlled(w,q),'Seal an airlock and drain this chamber with atmospheric control')
  }
  for(let x=q.x-30;x<q.x+32;x+=4)for(let z=q.z-30;z<q.z+32;z+=4){
    const c=w.passage(x,q.y+2,z)
    check(!w.terrain.protected(x,z),'Clear the protected landing area')
    check(c&&c.bottom<=q.y+.25&&c.top>=q.y+20,'Clear the 64 × 64 × 20 m hall · check '+x+', '+z)
    check(c.water<=q.y+.1,'Drain the chamber first')
    check(w.terrain.height(x,z)>=c.top+8&&w.rock(x,c.top+1,z)&&w.rock(x,c.top+7.9,z),'Leave 8 m of rock above the hall')
    if(Math.abs(x-q.x)<=24&&Math.abs(z-q.z)<=24)check(c.bottom>=q.y-1,'Level the reactor floor')
  }
}
function chambersWet(w,q){
  for(let x=q.x-22;x<q.x+24;x+=4)for(let z=q.z-22;z<q.z+24;z+=4){
    const cell=w.cells.get(cellId(Math.floor(x/4),Math.floor(q.y/4),Math.floor(z/4)))
    if(cell&&cell[3]>q.y+.1)return true
  }
  return false
}
export function machinery(w,b,r=0){
  return w?.aegis?.pairs.some(q=>distance({...q,y:q.y+8,w:24,d:24,h:8},b)<=r||
    q.tower&&distance({...q.tower,y:q.tower.y+13,w:5,d:5,h:13},b)<=r)
}
function clear(g,w,p,q,core){
  const b={...q,y:q.y+(core?8:13),h:core?8:13,w:core?24:5,d:core?24:5}
  check(!w.terrain.protected(q.x,q.z)&&!machinery(w.p,b)&&
    ![...w.p.buildings,...w.p.modules??[]].some(m=>m.hp&&distance(bounds(m),b)<.2),'Clear the equipment footprint')
  for(const v of [...Object.values(g.s.fleet),...Object.values(g.s.players)])
    if(v.planet===p.planet&&!v.carrier&&!v.seat)check(distance(b,v)>(v.kind?19:.5),'Move clear of the installation')
  const from={x:p.x,y:p.y+1.5,z:p.z},to={...q,y:q.y+2}
  check(!trace(w.p,from,to),'Move into view of the site')
  for(let j=1;j<=32;j++)check(!w.solid(from.x+(to.x-from.x)*j/32,from.y+(to.y-from.y)*j/32,from.z+(to.z-from.z)*j/32),'Clear the approach')
}
export function defenceAction(g,w,p,m,bags){
  const s=g.s,id=p.planet,a=w.p.aegis??{pairs:[]},grid=a.grid
  const ctx=id===7?postContext(g,p):null
  const result=(message,at=p,action='aegisfit')=>{
    s.schema=10;w.p.aegis=a
    return {message,action,at}
  }
  const pay=(kind,q)=>{
    const payment=ctx?[p.stock,...supply(ctx,m,'build',q)]:bags
    const cost=costs[kind]
    check(spend(payment,cost),'Need '+stockText(missing(payment,cost)))
  }
  if(m.action==='start'){
    check(!grid,'Grid already commissioned')
    const sites=regions.map((_,i)=>survey(w,i))
    a.grid={sites,owner:p.id,crew:[],family:true}
    return result('Aegis survey complete',p,null)
  }
  if(m.action==='access'||m.action==='invite'){
    check(grid?.owner===p.id,'Grid owner only')
    if(m.action==='access')grid.family=!grid.family
    else{
      check(typeof m.pilot==='string'&&m.pilot!==p.id&&Object.hasOwn(s.players,m.pilot),'Choose a pilot')
      grid.crew=grid.crew.includes(m.pilot)?grid.crew.filter(x=>x!==m.pilot):[...grid.crew,m.pilot]
    }
    return result('Grid clearance updated',p,null)
  }
  check(!p.seat&&!p.transit,'Exit to build')
  if(m.action==='pump'){
    const lock=partAt(w.p,m.target)
    check(lock?.k===6&&nearby(p,lock,14)&&!lock.pump&&!lock.cycle&&!lock.leaf,'Stand beside a closed airlock')
    check(lock.lunar?lunarRight(g,lock,p,'build'):canBuild(g,s.industry.bases[lock.base],p.id),'Building permission required')
    const bay=w.p.modules.filter(t=>t.hp&&t.base===lock.base&&t.y===lock.y)
    const cap=k=>bay.some(t=>t.k===k&&t.x===lock.x&&t.z===lock.z)
    const wall=r=>bay.some(t=>[1,4,5,6,10].includes(t.k)&&!t.open&&face(t)===face({...lock,r:r%4}))
    check(cap(0)&&cap(2)&&wall(lock.r+1)&&wall(lock.r+3),'Add a floor, roof and two side walls to the entrance')
    check(w.passage(lock.x,lock.y+1,lock.z),'Position the airlock inside the excavated tunnel')
    pay('pump',lock)
    lock.pump=true;lock.pressure='Checking seals';w.p.revision++;w.graph=undefined
    return result('Atmospheric control online',lock,'aegislock')
  }
  if(m.action==='core'||m.action==='local'){
    check(a.pairs.length<134,'Installation limit reached')
    const pos=footprint(p,true),room=w.passage(pos.x,p.y+1,pos.z)
    check(room&&Math.abs(room.bottom-p.y)<4,'Face into an excavated hall from the edge')
    const q={...pos,y:room.bottom,id:s.nextId,owner:p.id,on:false,wet:false,tick:s.tick}
    if(m.action==='local'){
      const site=ctx&&activeSite(ctx)
      check(site&&site.owner===p.id&&partAt(w.p,site.id)&&arc(partAt(w.p,site.id),q,id)<=tiers[site.tier],'Choose your own nearby Moon beacon')
      check(!a.pairs.some(t=>t.site===site.id),'This beacon already has a reactor')
      q.site=site.id
    }else{
      check(grid&&member(grid,p.id),'Join the planetary crew first')
      q.region=regionFor(grid,q,id)
      check(!a.pairs.some(t=>t.linked&&t.region===q.region),'Sector already assigned')
      q.linked=true
    }
    chamber(w,q);clear(g,w,p,q,true);pay('core',q)
    s.nextId++;a.pairs.push(q)
    return result('Reactor online · install emitter within 120 m',q,'aegisstart')
  }
  const q=a.pairs.find(x=>x.id===m.target)
  check(q&&(q.owner===p.id||!q.site&&grid&&member(grid,p.id)),'Installation access required')
  if(m.action==='tower'){
    const pos=footprint(p,false),y=w.terrain.height(pos.x,pos.z),tower={...pos,y}
    if(q.site){
      const site=siteAt(s,q.site),beacon=partAt(w.p,q.site)
      check(beacon&&arc(tower,beacon,id)<=tiers[site.tier],'Stay within the beacon radius')
    }
    check(!q.tower&&nearby(tower,q,120)&&Math.abs(y-p.y)<7,'Use the surface within 120 m of an unpaired reactor')
    for(const [u,v] of ds)check(Math.abs(y-w.terrain.height(pos.x+5*u,pos.z+5*v))<3,'Level the emitter site')
    clear(g,w,p,tower,false);pay('tower',tower)
    q.tower=tower
    return result('Emitter connected · ready to activate',tower)
  }
  check(nearby(p,q.tower??q,q.tower?18:36),'Move closer to the installation')
  if(m.action==='remove'){
    check(!q.on&&q.owner===p.id,'Owner must switch off before dismantling')
    if(q.tower)delete q.tower
    else a.pairs.splice(a.pairs.indexOf(q),1)
    return result('Equipment dismantled',p,'aegisoff')
  }
  const before=maskOf(a)
  if(m.action==='link'){
    check(q.site&&grid&&member(grid,p.id)&&q.owner===p.id&&q.tower,'Local owner and grid membership required')
    const region=regionFor(grid,q,id)
    check(!a.pairs.some(t=>t!==q&&t.linked&&t.region===region),'Sector already assigned')
    q.linked=!q.linked;q.region=region
  }else{
    check(m.action==='toggle'&&q.tower,'Install the emitter first')
    check(q.on||!chambersWet(w,q),'Drain the hall first')
    q.on=!q.on
  }
  q.tick=s.tick
  if(maskOf(a)===63&&before!==63){grid.complete=s.tick;return result('Planetary shield complete',q.tower,'aegisgrid')}
  return result(q.on?'Field online':'Field offline',q.tower,q.on?'aegisrise':'aegisoff')
}
export function checkReactors(g,w){
  if(g.s.tick%10||!w.p.aegis)return
  for(const q of w.p.aegis.pairs){
    const wet=chambersWet(w,q)
    if(wet===q.wet)continue
    q.wet=wet;q.tick=g.s.tick;g.industryDirty=true
  }
}
export function fields(s,w){
  const a=w?.aegis
  if(!a)return []
  const list=[]
  const mask=maskOf(a)
  if(mask)list.push({mask,color:s.players[a.grid.owner].color,planet:w.id,tick:mask===63?a.grid.complete:Math.max(...a.pairs.filter(q=>active(q)&&q.linked).map(q=>q.tick))})
  for(const q of a.pairs)if(q.site&&active(q)&&partAt(w,q.site))
    list.push({...q.tower,planet:w.id,site:q.site,color:s.players[q.owner].color,tick:q.tick})
  return list
}
export function defenceView(g,p){
  const s=g.s,w=s.planets[p.planet],a=w.aegis,grid=a?.grid
  const locks=w.modules?.filter(m=>m.k===6&&m.hp&&nearby(p,m,m.pump?140:14)).map(m=>{const [a,b]=ds[m.r];return {id:m.uid,pressure:m.pressure,r:m.r,cycle:m.cycle,fill:m.fill,x:m.x+5*a+3*b,y:m.y+2,z:m.z+5*b-3*a}})
  const sources=[w]
  if(p.planet===0||p.planet===7)sources.push(s.planets[7-p.planet])
  const visible=sources.flatMap(v=>fields(s,v))
  if(!a&&!visible.length&&!locks?.length)return
  return {fields:visible.map(({site,...f})=>f),locks,
    grid:grid&&{sites:grid.sites,owner:grid.owner,family:grid.family,member:member(grid,p.id),mask:maskOf(a),
      pilots:grid.owner===p.id?g.pilots().filter(q=>q.id!==p.id).map(({id,name})=>({id,name,joined:grid.crew.includes(id)})):undefined},
    pairs:a?.pairs.filter(q=>q.owner===p.id||q.linked||nearby(q,p,700)).map(q=>({...q,site:!!q.site,color:s.players[q.owner].color}))}
}
export function repel(g,v,to,jump=false){
  const s=g.s,w=s.planets[to.planet??v.planet]
  if(!w?.aegis?.pairs.length||Math.min(to.y,v.y)>4000||v.kind!=='Kestrel'&&v.kind!=='Meridian'&&!v.air&&!to.air)return false
  const aboard=new Set([v.id])
  for(const id of aboard)for(const child of Object.values(s.fleet))
    if(child.carrier===id||child.docked===id)aboard.add(child.id)
  const riders=Object.values(s.players).filter(p=>aboard.has(p.seat)).map(p=>p.id)
  const helm=v.driver??v.task?.caller??v.owner
  if(helm)riders.push(helm)
  if(v.task?.operator)riders.push(v.task.operator)
  let contact
  for(const f of fields(s,w)){
    const hit=crossing(jump||v.planet!==w.id?null:v,to,w.id,f)
    if(!hit)continue
    const post=f.site&&siteAt(s,f.site),grid=w.aegis.grid
    const ok=riders.length&&riders.every(id=>post?post.owner===id||post.access==='family'||post.access==='invited'&&post.grants[id]?.includes('visit'):grid.family||member(grid,id))
    contact={hit,ok}
    if(!ok)break
  }
  if(contact){
    const {hit,ok}=contact
    if(!g.aegisHits)g.aegisHits=new Map()
    if((g.aegisHits.get(v.id)??-100)<s.tick-9){
      g.aegisHits.set(v.id,s.tick)
      g.events.push({type:ok?'aegispass':'aegisblock',id:s.nextId++,tick:s.tick,planet:w.id,x:hit.x,y:hit.y,z:hit.z,ship:v.id})
    }
    if(!ok){
      v.velocity=v.vertical=v.side=0;v.cruise=false
      const p=s.players[helm]
      if(p&&(!p.groundNotice||s.tick-(p.groundNotice.tick??-100)>40))p.groundNotice={id:s.nextId++,tick:s.tick,message:'Shield access denied'}
      return true
    }
  }
  return false
}
