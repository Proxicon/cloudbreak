// Shared simulation. All quantities are whole units, distances in metres, time in seconds.
// No client-selected coordinates, balances, grants or elapsed times enter this model.
import type {Module,Position} from './modules'
import type {Stock} from './industry'
import {radii} from './planet-scale.js'

export const tiers=[120,240,500]
export const rights=['visit','operate','build','spend','withdraw','manage'] as const
export type Right=typeof rights[number]
export const ores=['ironOre','copperOre','titaniumOre','ilmenite'] as const
const output=['iron','copper','titanium','titanium']
export const filters=['input','output','both','off'] as const
type Filter=typeof filters[number]
type Link={id:string,mode:Filter}
export type Site={
  id:string,owner:string,name:string,tier:number,members:string[],access:'private'|'invited'|'family',
  grants:Record<string,Right[]>,links:Link[],mill?:string,
  intake:Stock,ready:Stock,clock:number,enabled:boolean,processed:number
}
type CargoGrant={id:string,pilots:string[],unload:string[],site:string}
export type Outposts={
  sites:Site[],selected:Record<string,string>,active:Record<string,string>,cargo:CargoGrant[],source:Record<string,string>
}
export type PostShip=Position&{id:string,owner:string,name:string,landed:boolean,pad?:string|null,hold:Stock}
export type PostContext={
  state:Outposts,modules:Module[],actor:string,pos:Position,planet:number,pack:Stock,
  ships:PostShip[],crate:(uid:string,write?:boolean)=>Stock|undefined,pilots?:{id:string,name:string}[],seated?:boolean
}
export type Destination=Position&{id:string,name:string,pads:(Position&{id:string,r:number})[]}
export const newOutposts=():Outposts=>({sites:[],selected:{},active:{},cargo:[],source:{}})
const MAX=999999, capacity=2048
export const millCost:Stock={iron:4,copper:2}
export const upgrades:Stock[]=[{iron:6,copper:3,titanium:4},{iron:12,copper:6,titanium:12}]
const owns=(o:object,k:string)=>Object.hasOwn(o,k)
const safe=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=96&&!Object.hasOwn(Object.prototype,s)
const dist=(a:Position,b:Position)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const moduleAt=(list:Module[],id?:string)=>id?list.find(m=>m.uid===id):undefined
const live=(list:Module[],id?:string)=>{const m=moduleAt(list,id);return m?.hp?m:undefined}
const count=(bag:Stock)=>Object.values(bag).reduce((a,b)=>a+b,0)
function add(bag:Stock,key:string,n:number){
  const next=(bag[key]??0)+n
  if(next)bag[key]=next
  else delete bag[key]
}
export function groundRange(a:Position,b:Position){
  const r=radii[7],d=Math.sin((a.z-b.z)/(2*r))**2+
    Math.cos(a.z/r)*Math.cos(b.z/r)*Math.sin((a.x-b.x)/(2*r))**2
  return 2*r*Math.asin(Math.sqrt(Math.min(1,Math.max(0,d))))
}
function inside(site:Site,center:Position,at:Position){
  return groundRange(center,at)<=tiers[site.tier]+1e-7
}
function allowed(site:Site,actor:string,right:Right){
  if(site.owner===actor)return true
  if(right==='visit'&&site.access!=='invited')return site.access==='family'
  return owns(site.grants,actor)&&site.grants[actor].includes(right)
}
export function siteFor(state:Outposts|undefined,m:Module){
  return m.uid?state?.sites.find(s=>s.members.includes(m.uid!)):undefined
}
export function postAccess(state:Outposts|undefined,m:Module,actor:string,right:Right){
  const site=siteFor(state,m)
  return site?allowed(site,actor,right):undefined
}
function nearby(c:PostContext){
  if(c.planet!==7)return []
  return c.state.sites.filter(s=>{
    const b=moduleAt(c.modules,s.id)
    return b&&inside(s,b,c.pos)&&rights.some(r=>allowed(s,c.actor,r))
  })
}
export function activeSite(c:PostContext){
  const choices=nearby(c),id=c.state.active[c.actor]
  return choices.find(s=>s.id===id)??(choices.length===1?choices[0]:undefined)
}
function targetOf(site:Site,list:Module[]):Destination|undefined{
  const m=live(list,site.id)
  if(!m)return
  const pads=list.filter(q=>q.k===14&&q.hp&&q.uid&&site.members.includes(q.uid))
    .map(({uid,x,y,z,r})=>({id:uid!,x,y,z,r}))
  return {id:site.id,name:site.name,x:m.x,y:m.y,z:m.z,pads}
}
export function destination(state:Outposts|undefined,modules:Module[]|undefined,actor:string,id?:string){
  const s=state?.sites.find(q=>q.id===(id??state.selected[actor]))
  if(s&&modules&&allowed(s,actor,'visit'))return targetOf(s,modules)
}
function holds(c:PostContext){
  if(c.planet!==7||c.seated)return []
  return c.ships.filter(v=>v.landed&&dist(c.pos,v)<=40&&
    (v.owner===c.actor||c.state.cargo.some(g=>g.id===v.id&&g.pilots.includes(c.actor))))
    .sort((a,b)=>dist(a,c.pos)-dist(b,c.pos)||a.id.localeCompare(b.id))
}
function chosen(c:PostContext,available=holds(c)){
  const id=c.state.source[c.actor]
  return id?available.find(v=>v.id===id):available[0]
}
function linked(c:PostContext,s:Site,role:'input'|'output',write=false){
  const out:Stock[]=[]
  for(const l of s.links)if(l.mode===role||l.mode==='both'){
    const m=live(c.modules,l.id)
    if(m?.k===12){const stock=c.crate(l.id,write);if(stock)out.push(stock)}
  }
  return [...new Set(out)]
}
export function postBags(c:PostContext,kind:'build'|'craft',at?:Position):Stock[]{
  if(c.planet!==7||c.seated)return []
  const ship=chosen(c),bags=ship?[ship.hold]:[]
  const s=kind==='build'&&activeSite(c)
  if(s&&allowed(s,c.actor,'build')&&allowed(s,c.actor,'spend')&&(!at||inside(s,moduleAt(c.modules,s.id)!,at)))
    bags.push(...linked(c,s,'output'))
  return bags
}
function check(ok:unknown,msg:string):asserts ok{if(!ok)throw Error(msg)}
export function postBefore(c:PostContext,m:Module){
  check(c.planet===7&&!c.seated,'Build on the Moon on foot')
  if(m.k===13&&!m.uid){
    check(c.state.sites.length<128,'Beacon limit reached')
    check(!c.state.sites.some(q=>{const b=moduleAt(c.modules,q.id);return b&&groundRange(b,m)<20-1e-7}),'Move the beacon at least 20 m away')
    return
  }
  const existing=siteFor(c.state,m),s=activeSite(c)
  if(existing)check(s===existing,'Choose the matching outpost')
  if(s){
    check(allowed(s,c.actor,'build'),'Building permission required')
    check(inside(s,moduleAt(c.modules,s.id)!,m),'Outside the beacon radius')
  }else{
    check(nearby(c).length<2,'Select one outpost first')
    check(m.k!==14,'Place a beacon and select its outpost first')
  }
}
function join(s:Site,m:Module){
  if(!m.uid||s.members.includes(m.uid))return
  s.members.push(m.uid)
  if(m.k===12||m.k===14)s.links.push({id:m.uid,mode:m.k===12?'both':'input'})
}
export function postPlace(c:PostContext,m:Module){
  if(!m.uid)return
  if(m.k===13){
    const id=m.uid
    const s:Site={id,owner:c.actor,name:'Outpost '+(c.state.sites.length+1),access:'private',tier:0,grants:{},members:[id],links:[],
      intake:{},ready:{},clock:0,enabled:true,processed:0}
    c.state.sites.push(s);c.state.active[c.actor]=id;c.state.selected[c.actor]=id
    return
  }
  const s=activeSite(c)
  if(s&&allowed(s,c.actor,'build')&&inside(s,moduleAt(c.modules,s.id)!,m))join(s,m)
}
export function postCanRemove(state:Outposts|undefined,m:Module){
  const s=siteFor(state,m)
  if(!s)return true
  if(m.uid===s.id)return s.members.length===1
  if(s.mill===m.uid)return !count(s.intake)&&!count(s.ready)
  return true
}
export function postRemove(state:Outposts|undefined,m:Module){
  const s=siteFor(state,m)
  if(!s||!state)return
  if(m.uid===s.id){
    state.sites.splice(state.sites.indexOf(s),1)
    for(const map of [state.active,state.selected])for(const a in map)if(map[a]===s.id)delete map[a]
    for(const g of state.cargo)if(g.site===s.id){g.site='';g.unload=[]}
  }else{
    s.members=s.members.filter(id=>id!==m.uid)
    s.links=s.links.filter(l=>l.id!==m.uid)
    if(s.mill===m.uid)delete s.mill
  }
}
export function padTerrain(m:Module,floor:(x:number,z:number,y:number)=>number){
  for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
    const h=floor(m.x+4.4*i,m.z+4.4*j,m.y+2.1)
    if(!Number.isFinite(h)||h>m.y+.18||m.y-h>2)return false
  }
  return true
}
export function undermines(list:Module[],q:Position&{w?:number,h?:number,d?:number},r=0){
  for(const m of list){
    if(!m.hp||m.k===3||m.k===2)continue
    const y=m.y-q.y,h=q.h??0
    if(y>r+h+4||y< -h-r-.3)continue
    const half=m.k===14?22:m.k>=11?1.6:6
    const x=Math.max(0,Math.abs(m.x-q.x)-half-(q.w??0)),z=Math.max(0,Math.abs(m.z-q.z)-half-(q.d??0))
    if(x*x+z*z<=r*r)return true
  }
  return false
}

// Only a successful charge may change a machine or a beacon. The caller also
// records the signed-in actor's command receipt with the same world revision.
function pay(c:PostContext,cost:Stock,kind:'build'|'craft'){
  const bags=[...new Set([c.pack,...postBags(c,kind)])]
  for(const [k,n] of Object.entries(cost))
    check(bags.reduce((sum,v)=>sum+(v[k]??0),0)>=n,'Need '+n+' '+k)
  for(const [k,n] of Object.entries(cost)){
    let left=n
    for(const b of bags){
      const take=Math.min(left,b[k]??0)
      if(take)add(b,k,-take)
      left-=take
    }
  }
}
function price(ore:string){return ore==='ilmenite'?1:2}
function pilot(c:PostContext,id:unknown):asserts id is string{
  check(safe(id)&&id!==c.actor&&c.pilots?.some(p=>p.id===id),'Select another pilot')
}
function ownPart(c:PostContext,m:Module){
  return c.actor==='solo'||m.owner===c.actor
}
function shell(c:PostContext,site:Site){
  const b=moduleAt(c.modules,site.id)!
  return c.modules.filter(m=>m.uid&&m.k!==13&&inside(site,b,m)&&
    (m.k>=11&&site.members.includes(m.uid)||(site.owner===c.actor&&!siteFor(c.state,m)&&ownPart(c,m))))
}
function mayManage(c:PostContext,s:Site){
  return !c.seated&&allowed(s,c.actor,'manage')&&dist(c.pos,moduleAt(c.modules,s.id)!)<=14
}
function hasMachine(c:PostContext,s:Site){return s.mill&&live(c.modules,s.mill)}
export function postCommand(c:PostContext,m:Record<string,unknown>):string{
  const {state,actor}=c,action=m.action
  const id=typeof m.id==='string'?m.id:''
  check(safe(actor),'Pilot required')
  if(action==='select'){
    if(m.id===''){delete state.selected[actor];return 'Normal Moon arrival'}
    const target=destination(state,c.modules,actor,id)
    check(target,'Destination unavailable')
    state.selected[actor]=id
    return 'Destination · '+target.name
  }
  check(c.planet===7&&!c.seated,'Step out on the Moon')
  if(action==='choose'){
    check(nearby(c).some(q=>q.id===id),'Outside outpost coverage')
    state.active[actor]=id
    return 'Outpost selected'
  }
  if(action==='source'){
    if(!id)delete state.source[actor]
    else{
      check(holds(c).some(v=>v.id===id),'Ship out of range')
      state.source[actor]=id
    }
    return 'Supply ship updated'
  }
  if(action==='unload'||action==='cargo'||action==='filter'){
    const v=holds(c).find(q=>q.id===id&&q.owner===actor)
    check(v,'Approach your landed ship')
    if(action==='unload'){
      const key=m.item,n=Number(m.amount)
      check(safe(key)&&owns(v.hold,key)&&Number.isSafeInteger(n)&&n>0&&v.hold[key]>=n,'Choose a quantity in the hold')
      check((c.pack[key]??0)+n<=MAX,'Pack full')
      add(v.hold,key,-n);add(c.pack,key,n)
      return n+' moved to pack'
    }
    const g=state.cargo.find(q=>q.id===id)??{id,pilots:[],unload:[],site:''} as CargoGrant
    if(action==='cargo'){
      const who=m.pilot
      pilot(c,who)
      g.pilots=g.pilots.includes(who)?g.pilots.filter(k=>k!==who):[...g.pilots,who]
    }else{
      const key=m.item
      const s=activeSite(c)
      check(s&&allowed(s,actor,'visit')&&typeof key==='string'&&ores.some(o=>o===key),'Select a permitted outpost and ore')
      if(g.site!==s.id){g.site=s.id;g.unload=[]}
      g.unload=g.unload.includes(key)?g.unload.filter(k=>k!==key):[...g.unload,key]
    }
    if(!state.cargo.includes(g))state.cargo.push(g)
    return action==='cargo'?'Ship access updated':'Automatic unloading updated'
  }
  const s=activeSite(c)
  check(s&&s.id===id,'Select a nearby outpost')
  if(action==='batch'){
    const mill=hasMachine(c,s),key=m.item,n=Number(m.amount)
    check(mill&&dist(mill,c.pos)<=14&&allowed(s,actor,'operate'),'Approach an authorised industrial refinery')
    check(typeof key==='string'&&ores.some(o=>o===key)&&Number.isSafeInteger(n)&&n>0&&n<=capacity&&n%price(key)===0,'Choose complete recipes')
    check(count(s.intake)+n<=capacity,'Refinery intake full')
    pay(c,{[key]:n},'craft');add(s.intake,key,n)
    return n+' units queued'
  }
  check(mayManage(c,s),'Manage access required within 14 m of the beacon')
  switch(action){
    case 'rename':{
      check(typeof m.name==='string','Name required')
      const name=m.name.trim()
      check(name.length&&name.length<=32&&!/[\x00-\x1f<>]/.test(name),'Use 1–32 printable characters')
      s.name=name;return 'Beacon · '+name
    }
    case 'access':
      check(m.access==='private'||m.access==='invited'||m.access==='family','Invalid visitor policy')
      s.access=m.access;return 'Visitor policy updated'
    case 'grant':{
      const who=m.pilot
      pilot(c,who)
      check(who!==s.owner&&rights.some(r=>r===m.right),'Only the owner controls their own rights')
      const right=m.right as Right
      check(s.owner===actor||right!=='manage'&&allowed(s,actor,right),'Only the owner may delegate additional rights')
      const list=s.grants[who]??[]
      s.grants[who]=list.includes(right)?list.filter(k=>k!==right):[...list,right]
      return 'Pilot permissions updated'
    }
    case 'upgrade':
      check(s.tier<2&&allowed(s,actor,'build'),'Maximum range or missing Build permission')
      pay(c,upgrades[s.tier],'build');s.tier++
      return 'Coverage · '+tiers[s.tier]+' m'
    case 'run':
      check(s.mill,'Upgrade the refinery first')
      s.enabled=!s.enabled
      return s.enabled?'Refinery running':'Refinery paused'
    case 'join':
    case 'link':
    case 'industrial':{
      const part=shell(c,s).find(q=>q.uid===m.part&&q.hp)
      check(part?.uid,'Choose an eligible part inside coverage')
      if(action==='join'){
        check(s.owner===actor&&!siteFor(c.state,part)&&ownPart(c,part),'Choose your own unlinked part')
        join(s,part)
        return 'Part joined to '+s.name
      }
      if(action==='industrial'){
        check(!s.mill&&part.k===11&&allowed(s,actor,'build'),'Select a basic refinery with Build permission')
        pay(c,millCost,'build')
        join(s,part);s.mill=part.uid;s.clock=0
        return 'Industrial refinery ready'
      }
      check(filters.some(f=>f===m.mode),'Choose a link mode')
      check(part.k===12||part.k===14&&(m.mode==='off'||m.mode==='input'),'Choose a crate or pad input')
      join(s,part)
      const l=s.links.find(v=>v.id===part.uid)
      if(l)l.mode=m.mode as Filter
      return 'Outpost link updated'
    }
    default:throw Error('Unknown outpost control')
  }
}

// The input buffer owns the ore after this function returns. A ship that
// departs before there is capacity keeps the unaccepted remainder.
function feed(s:Site,bag:Stock,keys:readonly string[]){
  let moved=0,room=capacity-count(s.intake)
  for(const key of keys){
    const n=Math.min(bag[key]??0,room)
    if(n>0){add(bag,key,-n);add(s.intake,key,n);room-=n;moved+=n}
  }
  return moved
}
function flush(s:Site,outputs:Stock[]){
  let changed=false
  for(const key of Object.keys(s.ready))for(const dest of outputs){
    const n=Math.min(s.ready[key]??0,MAX-(dest[key]??0))
    if(n>0){add(s.ready,key,-n);add(dest,key,n);changed=true}
  }
  return changed
}
export function tickOutposts(c:PostContext,now:number){
  let changed=false
  for(const s of c.state.sites){
    if(!s.mill)continue
    // Carry fractional time across uneven solo frames. Paused machines
    // advance the clock too, so resuming cannot manufacture backlogged ore.
    const elapsed=s.clock>0?Math.floor((now-s.clock)*2+1e-8):0
    if(s.clock>0&&elapsed<=0)continue
    const turns=Math.min(60,elapsed)
    s.clock=s.clock>0?s.clock+elapsed*.5:now
    if(!s.enabled||!hasMachine(c,s))continue
    const outputs=linked(c,s,'output',true)
    if(flush(s,outputs))changed=true
    if(count(s.ready)>=capacity)continue
    for(const link of s.links){
      const pad=(link.mode==='input'||link.mode==='both')&&live(c.modules,link.id)
      if(!pad||pad.k!==14)continue
      for(const v of c.ships){
        if(!v.landed||v.pad!==link.id||dist(v,pad)>8||!allowed(s,v.owner,'visit'))continue
        const permit=c.state.cargo.find(g=>g.id===v.id&&g.site===s.id)
        if(permit&&feed(s,v.hold,permit.unload))changed=true
      }
    }
    for(const b of linked(c,s,'input'))if(feed(s,b,ores))changed=true
    for(let i=0;i<turns&&count(s.ready)<capacity;i++){
      let recipe=-1
      for(let j=0;j<ores.length;j++){
        const k=(s.processed+j)%ores.length
        if((s.intake[ores[k]]??0)>=price(ores[k])){recipe=k;break}
      }
      if(recipe<0)break
      const key=ores[recipe]
      add(s.intake,key,-price(key));add(s.ready,output[recipe],1)
      s.processed++;changed=true
    }
    if(flush(s,outputs))changed=true
  }
  return changed
}

export function postView(c:PostContext){
  const {state,actor}=c
  const destinations=state.sites.filter(v=>allowed(v,actor,'visit')&&live(c.modules,v.id)).map(({id,name})=>({id,name}))
  const local=nearby(c),s=activeSite(c),beacon=s&&moduleAt(c.modules,s.id)
  const manage=!!s&&mayManage(c,s),operate=!!s&&allowed(s,actor,'operate')
  const ships=holds(c),ship=chosen(c,ships),own=ship?.owner===actor
  const grant=own&&state.cargo.find(q=>q.id===ship.id)
  const supply:Stock={},outputs:string[]=[]
  if(s&&allowed(s,actor,'spend')&&allowed(s,actor,'build'))for(const link of s.links){
    if((link.mode!=='output'&&link.mode!=='both')||live(c.modules,link.id)?.k!==12)continue
    outputs.push(link.id)
    for(const [key,n] of Object.entries(c.crate(link.id)??{}))add(supply,key,n)
  }
  const machines=c.planet===7?state.sites.flatMap(q=>{
    const m=hasMachine(c,q)
    if(!m||dist(c.pos,m)>400)return []
    return [{x:m.x,y:m.y,z:m.z,id:q.mill!,running:q.enabled&&count(q.ready)<capacity&&ores.some(o=>(q.intake[o]??0)>=price(o)),processed:q.processed}]
  }):[]
  return {
    actor,destinations,outputs,target:destinations.find(d=>d.id===state.selected[actor]),machines,
    pilots:manage||own?c.pilots??[]:[],supply,
    sources:ships.map(v=>({id:v.id,name:v.name})),source:state.source[actor],
    ship:ship?{id:ship.id,name:ship.name,own,hold:ship.hold,pilots:grant?grant.pilots:[],unload:grant&&grant.site===s?.id?grant.unload:[]}:undefined,
    local:local.map(v=>({id:v.id,name:v.name})),
    site:s&&beacon?{id:s.id,name:s.name,tier:s.tier,owner:s.owner,x:beacon.x,y:beacon.y,z:beacon.z,
      range:Math.round(dist(c.pos,beacon)),access:s.access,manage,operate,grants:manage?s.grants:{},
      rights:rights.filter(r=>allowed(s,actor,r)),mill:s.mill,enabled:s.enabled,
      intake:operate||manage?s.intake:{},ready:operate||manage?s.ready:{},processed:s.processed,
      status:!s.enabled?'Paused':!hasMachine(c,s)?'Repair required':count(s.ready)>=capacity?'Output full':
        count(s.ready)?'Waiting for output space':ores.some(k=>(s.intake[k]??0)>=price(k))?'Processing':'Waiting for ore',
      parts:manage?shell(c,s).map(m=>({id:m.uid!,k:m.k,range:Math.round(dist(beacon,m)),hp:m.hp,
        mode:s.links.find(l=>l.id===m.uid)?.mode,joined:s.members.includes(m.uid!)})):[]}:undefined
  }
}
export type PostView=ReturnType<typeof postView>

// Validate references after all visited worlds have been restored. No save
// may refer to a second site's machines or invent a customer or supply ship.
export function validOutposts(state:Outposts,modules:Module[],pilot:(id:string)=>boolean=id=>id==='solo',
  ship:(id:string)=>boolean=()=>true):boolean{
  const object=(o:unknown)=>o!=null&&typeof o==='object'&&!Array.isArray(o)
  const validPilot=(p:string)=>safe(p)&&pilot(p)
  const unique=(a:unknown):a is string[]=>Array.isArray(a)&&new Set(a).size===a.length&&a.every(safe)
  const stock=(a:Stock,keys:readonly string[])=>object(a)&&Object.entries(a).every(([k,n])=>keys.includes(k)&&Number.isSafeInteger(n)&&n>0)&&count(a)<=capacity
  if(!object(state)||!Array.isArray(state.sites)||state.sites.length>128||!Array.isArray(state.cargo))return false
  const part=new Map(modules.filter(m=>m.uid).map(m=>[m.uid!,m]))
  const members=new Set<string>(),sites=new Set<string>(),ships=new Set<string>()
  for(const s of state.sites){
    if(!s||!safe(s.id)||!validPilot(s.owner)||typeof s.name!=='string'||!s.name.trim()||s.name.length>32||/[\x00-\x1f<>]/.test(s.name)||
      !['private','invited','family'].includes(s.access)||![0,1,2].includes(s.tier)||!object(s.grants)||
      !unique(s.members)||!s.members.includes(s.id)||part.get(s.id)?.k!==13||!Array.isArray(s.links)||
      typeof s.enabled!=='boolean'||!Number.isSafeInteger(s.processed)||s.processed<0||!Number.isFinite(s.clock)||s.clock<0||
      !stock(s.intake,ores)||!stock(s.ready,output))return false
    const beacon=part.get(s.id)!
    if(beacon.owner&&beacon.owner!==s.owner)return false
    sites.add(s.id)
    for(const [id,grant] of Object.entries(s.grants))
      if(!validPilot(id)||!unique(grant)||!grant.every(r=>rights.some(k=>k===r)))return false
    for(const id of s.members){
      const m=part.get(id)
      if(!m||members.has(id)||m.k===13&&id!==s.id||!inside(s,part.get(s.id)!,m))return false
      members.add(id)
    }
    if(s.mill!==undefined?(!s.members.includes(s.mill)||part.get(s.mill)?.k!==11):count(s.intake)||count(s.ready))return false
    const links=new Set<string>()
    for(const l of s.links){
      if(!l||links.has(l.id)||![12,14].includes(part.get(l.id)?.k??0)||!filters.includes(l.mode)||!s.members.includes(l.id))return false
      if(part.get(l.id)?.k===14&&l.mode!=='input'&&l.mode!=='off')return false
      links.add(l.id)
    }
  }
  if(modules.some(m=>m.k===13&&(!m.uid||!sites.has(m.uid))))return false
  for(const g of state.cargo){
    if(!g||!safe(g.id)||!ship(g.id)||ships.has(g.id)||!unique(g.pilots)||!g.pilots.every(validPilot)||
      !unique(g.unload)||!g.unload.every(k=>ores.some(o=>o===k))||g.site!==''&&!sites.has(g.site))return false
    ships.add(g.id)
  }
  for(const map of [state.active,state.selected,state.source]){
    if(!object(map)||!Object.entries(map).every(([id,k])=>validPilot(id)&&safe(k)&&(map===state.source?ship(k):sites.has(k))))return false
  }
  return true
}
