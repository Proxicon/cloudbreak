import {asteroidHit,distance,faceAt,findRock,fields,lifetime,nearby,present,slot,sphereHit} from './asteroids.js'
import {rockSweep} from './asteroid-contact.js'
import {cellSize} from './asteroid-cuts.js'

// Fragments and veins are pieces of a fixed ore budget. A set bit means the
// piece has been collected. A destroyed host can still have drifting pieces.
const pi=Math.PI,clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
export const endpoint=(p,yaw,pitch,len)=>({x:p.x-Math.sin(yaw)*Math.cos(pitch)*len,
  y:p.y+Math.sin(pitch)*len,z:p.z-Math.cos(yaw)*Math.cos(pitch)*len})
export const scanFields=(planet,origin)=>fields(planet).map(f=>({
  id:f.id,x:f.x,y:f.y,z:f.z,r:f.r,range:distance(origin,f)
})).sort((a,b)=>a.range-b.range)
// Splitting keeps the original vein and loose ore. A daughter adds one
// unit in its vein and only a medium daughter adds a second loose unit.
// Even breaking every piece of a giant can therefore add at most 30.
export const amount=(b,n)=>b.parent?Number(n===0||n===1&&b.size==='medium'):
  n===5?3:n===0?(b.size==='giant'?9:b.size==='medium'?6:4):n<=2?2:1
const fullMask=b=>b.parent?(b.size==='medium'?3:1):31
export const veinRadius=b=>Math.min(b.r*.23,8)
export const beamRange=(hand,miner,mods)=>(hand?24:miner?300:200)*mods.reach
export function emitter(pos,hand){
  const n=hand&&pos.bootSurface
  return n?{x:pos.x+n.x*1.55,y:pos.y+n.y*1.55,z:pos.z+n.z*1.55}:
    {x:pos.x,y:pos.y+(hand?1.55:2.18),z:pos.z}
}
// The chase camera can be behind a fully upgraded collector. Its sight line
// only nominates a piece. The emitter still enforces reach and line of sight.
export const surveyRange=650
export function rarePosition(b){
  return {x:b.x+b.r*(slot.back+.017),y:b.y+b.r*slot.bed+2.25,z:b.z}
}
const free=(b,n,m)=>n===5?!m?.rare:!!m?.face&&!(m.mask&(1<<n))
function piece(b,m,n,point,kind,item=b.item){
  return {id:b.id+':'+n,host:b.id,n,...point,kind,item,amount:amount(b,n),r:kind==='vein'?veinRadius(b):kind==='rare'?2.5:n===0?2.5:1.7}
}
export function deposits(b,m,time){
  const list=[]
  if(b.size==='giant'&&!m?.until&&free(b,5,m))
    list.push(piece(b,m,5,rarePosition(b),'rare',b.seed%2?'iridium':'vanadium'))
  if(!m?.face)return list
  const face=faceAt(b,m),dx=face.x-b.x,dy=face.y-b.y,dz=face.z-b.z
  const yaw=Math.atan2(dz,dx),pitch=Math.atan2(dy,Math.hypot(dx,dz))
  const age=Math.max(0,time-m.open)
  for(let n=0;n<5;n++){
    if(!free(b,n,m)||!amount(b,n))continue
    if(n===0&&!m.until){
      list.push(piece(b,m,n,face,'vein'));continue
    }
    const a=n*pi*.5+b.seed%13+age*.065
    const fly=1-Math.exp(-age*1.65)
    const h=(4+fly*(n===0?7:13+4*Math.sin(age*.35+n)))*Math.sign(n||1)
    const side=(n?9+4*fly:1)*Math.sin(a),v=(n?9+4*fly:1)*Math.cos(a)
    const forward=h*Math.cos(pitch)-v*Math.sin(pitch)
    list.push(piece(b,m,n,{x:face.x+forward*Math.cos(yaw)-side*Math.sin(yaw),
      y:face.y+h*Math.sin(pitch)+v*Math.cos(pitch),z:face.z+forward*Math.sin(yaw)+side*Math.cos(yaw)},'fragment'))
  }
  return list
}
export function pieces(planet,origin,range,state){
  const out=[]
  for(const b of nearby(planet,origin,range+40,state,true))out.push(...deposits(b,state.sites[b.id],state.time))
  return out
}
export function aimOre(planet,state,origin,to,range,hand,preferred){
  const len=distance(origin,to)
  if(!len)return null
  const hit=asteroidHit(planet,origin,to,0,state)
  let pick=null,best=Infinity
  for(const p of pieces(planet,origin,range,state)){
    if((p.kind==='rare')!==hand||distance(p,origin)>range+p.r)continue
    const ray=sphereHit(origin,to,p,p.r+.45)
    if(!ray||hit&&ray[0]>hit.t+.15/len)continue
    if(p.id===preferred)return p
    if(ray[0]>=best)continue
    pick=p;best=ray[0]
  }
  // Any visible part of an opened rock can start a pull on its exposed face.
  if(!pick&&!hand&&hit&&hit.t*len<=range){
    const p=deposits(hit.rock,state.sites[hit.rock.id],state.time).find(o=>o.kind==='vein')
    if(p&&distance(origin,p)<=range+p.r&&clear(planet,state,origin,p))pick=p
  }
  return pick
}
function clear(planet,state,from,p){
  const hit=asteroidHit(planet,from,p,0,state)
  return !hit||distance(from,p)*(1-hit.t)<=p.r+.25
}
const emptySite=()=>({hits:0,mask:0,open:0,until:0,rare:0})
export function drillHit(planet,state,from,to){
  let best
  for(const rock of nearby(planet,from,distance(from,to),state)){
    if(!sphereHit(from,to,rock,rock.r*1.16))continue
    const hit=rockSweep(rock,from,to,state)
    if(hit&&(!best||hit.t<best.t))best={...hit,rock}
  }
  return best
}
const drillTarget=(s,a,yaw,pitch)=>{
  const hit=drillHit(a.planet,s,a.origin,endpoint(a.origin,yaw,pitch,a.range))
  if(!hit)return
  const {rock:b,x,y,z,normal}=hit
  const cell=['x','y','z'].map(k=>Math.floor((hit[k]-b[k]-.025*normal[k])/cellSize))
  return {id:b.id+'@'+cell,host:b.id,kind:'bore',x,y,z,cell,item:b.item,amount:1}
}
export function nearBody(b,actors,clearance){
  return actors.some(o=>o.planet===b.planet&&distance(o,b)<b.r*1.19+clearance)
}
export function operator(owner,planet,pos,ship,epoch,miner,mods,occupied){
  const hand=!ship
  return {owner,key:[owner,planet,ship,epoch].join('/'),source:ship||owner,planet,hand,miner,occupied,pos,
    origin:emitter(pos,hand),range:beamRange(hand,miner,mods),speed:mods.speed}
}
export function fracture(state,b,at,heavy,actors){
  if(b.parent)b=findRock(b.planet,b.id,state)
  if(!b||!present(b,state))return
  const m=state.sites[b.id]??=emptySite()
  const threshold=b.size==='giant'?7:b.size==='medium'?4:2
  if(m.hits>=threshold&&nearBody(b,actors,22)){
    return 'Pilot or ship on this section'
  }
  m.hits+=heavy?3:1
  if(!m.face&&m.hits>=threshold){
    m.face={x:at.x,y:at.y,z:at.z};m.open=state.time
    if(b.parent)m.offset={x:at.x-b.x,y:at.y-b.y,z:at.z-b.z}
    return 'Fractured · 4 to extract ore'
  }
  if(m.hits>=threshold*2){
    m.until=state.time+lifetime[b.size]
    if(b.size!=='small')m.split=state.time
    return b.size==='giant'?'Shattered · 5 medium asteroids exposed':
      b.size==='medium'?'Shattered · 4 small asteroids exposed':'Shattered · collect drifting ore'
  }
  return m.face?'Vein exposed · 4 to extract':'Fracturing · '+Math.round(100*m.hits/threshold)+'%'
}
export function recoverSites(s,actors){
  for(const [id,m] of Object.entries(s.sites)){
    // Descendants share the root's recovery. They cannot refill on their
    // own shorter timers or survive as duplicate ore inside a new host.
    if(id.includes('/'))continue
    if(!(m.until&&m.until<=s.time||m.refill&&m.refill<=s.time||m.rare&&m.rare<=s.time))continue
    const b=id.startsWith('test')?s.extra.find(v=>v.id===id):findRock(+id[0],id)
    if(!b||nearBody(b,actors,2600))continue
    if(m.until?m.until<=s.time:m.refill&&m.refill<=s.time){
      if(m.split!==undefined){
        for(const key of Object.keys(s.sites))if(key.startsWith(id+'/'))delete s.sites[key]
        delete m.split
      }
      Object.assign(m,emptySite(),{rare:m.rare})
      delete m.face;delete m.refill;delete m.cuts;delete m.offset
    }
    if(!m.until&&m.rare<=s.time)m.rare=0
    if(!m.rare&&!m.hits&&!m.cuts?.length)delete s.sites[id]
  }
}
// Active pulls are session-only, never persisted. An interrupted beam leaves
// its piece in the world. Only arrival consumes a piece and adds to the hold.
export class Extractors{
  locks=new Map()
  drills=new Map()
  drilling(owner){return this.drills.has(owner)}
  stopDrilling(owner){
    const d=this.drills.get(owner)
    if(d?.completed)this.drills.delete(owner)
    else if(d)d.held=false
  }
  aimDrill(owner,yaw,pitch){
    const d=this.drills.get(owner)
    if(d?.held&&Number.isFinite(yaw)&&Number.isFinite(pitch)){d.yaw=yaw;d.pitch=pitch}
  }
  auto=new Map()
  serial=0
  pulling(owner){
    for(const pull of this.locks.values())if(pull.owner===owner)return true
    return false
  }
  cancel(owner){
    this.drills.delete(owner)
    this.auto.delete(owner)
    for(const [id,v] of this.locks)if(v.owner===owner)this.locks.delete(id)
  }
  toggle(state,actor,yaw,pitch,preferred,held=false){
    const {owner,origin,planet,miner,range,hand}=actor
    if(this.auto.has(owner)||this.pulling(owner)){
      this.cancel(owner);return 'Extraction off'
    }
    const to=endpoint(origin,yaw,pitch,range+10)
    const p=aimOre(planet,state,origin,to,range,hand,preferred)
    if(this.drilling(owner))return 'Drilling'
    if(hand&&!p){
      const target=drillTarget(state,actor,yaw,pitch)
      if(!target)return 'Aim at rock within '+Math.round(range)+' m'
      if(actor.full?.(target))return 'Storage full'
      this.drills.set(owner,{owner,key:actor.key,source:actor.source,planet,slot:0,seq:++this.serial,
        // Planetary terrain cutters pulse once per three 20 Hz steps.
        target,origin,yaw,pitch,held,start:state.time,seconds:.15/actor.speed})
      return 'Drilling · hold to tunnel'
    }
    if(p&&actor.full?.(p))return 'Storage full'
    if(miner){
      this.auto.set(owner,{key:actor.key,start:{...origin},planet})
      if(p?.kind!=='vein')return 'Collectors active · click to stop'
    }
    if(!p){
      const hit=asteroidHit(planet,origin,endpoint(origin,yaw,pitch,500),0,state)
      return hit&&!state.sites[hit.rock.id]?.face&&!hand?'Fracture the rock with plasma first':'Aim at ore within '+Math.round(range)+' m'
    }
    if(this.locks.has(p.id))return miner?'Collectors active · vein in use':'Another beam is collecting that piece'
    this.attach(actor,p,0,state.time)
    return miner?'Extracting · collectors active':'Extracting'
  }
  attach(a,p,slot,time){
    const seconds=p.kind==='vein'?3.2:p.kind==='rare'?2.6:1.3
    this.locks.set(p.id,{owner:a.owner,key:a.key,source:a.source,planet:a.planet,slot,seq:++this.serial,
      target:p,start:time,seconds:seconds/a.speed})
  }
  step(s,getActor,credit,notice){
    for(const [owner,d] of this.drills){
      const a=getActor(owner)
      if(!a?.hand||a.key!==d.key){this.drills.delete(owner);continue}
      d.origin=a.origin
      const target=drillTarget(s,a,d.yaw,d.pitch)
      if(!target||target.host!==d.target.host){this.drills.delete(owner);continue}
      // A new face (including a competing pilot's breakthrough) must
      // receive a full cut of its own. Never pay twice for the same cell.
      if(d.target.id!==target.id){
        if(!d.held){this.drills.delete(owner);continue}
        d.start=s.time
      }
      d.target=target
      if(s.time+1e-8<d.start+d.seconds)continue
      const m=s.sites[target.host]??=emptySite()
      const cuts=m.cuts??[]
      const rock=findRock(d.planet,target.host,s)
      if(a.blockDrill?.(target,rock)){
        this.drills.delete(owner);notice(owner,'Clear the landing area before drilling');continue
      }
      if(cuts.length>=512||cuts.some(c=>String(c)===String(target.cell))){
        this.drills.delete(owner)
        notice(owner,cuts.length>=512?'Tunnel limit reached':'Aim deeper into rock')
        continue
      }
      if(!credit(a,target)){
        this.drills.delete(owner);notice(owner,'Storage full');continue
      }
      cuts.push(target.cell)
      d.completed=true
      m.cuts=cuts
      m.refill=s.time+lifetime[rock.size]
      const next=d.held&&drillTarget(s,a,d.yaw,d.pitch)
      if(next&&next.host===target.host){d.target=next;d.start=s.time}
      else this.drills.delete(owner)
    }
    for(const [id,pull] of this.locks){
      const a=getActor(pull.owner),p=pull.target,b=findRock(pull.planet,p.host,s),m=s.sites[p.host]
      const current=b&&deposits(b,m,s.time).find(q=>q.id===id)
      if(!a||a.key!==pull.key||!current||current.kind!==p.kind||
         distance(current,a.origin)>a.range+current.r+2||!clear(a.planet,s,a.origin,current)){
        this.locks.delete(id);continue
      }
      pull.target=current
      if(s.time-pull.start<pull.seconds)continue
      this.locks.delete(id)
      if(!credit(a,current)){
        this.cancel(a.owner);notice(a.owner,'Storage full');continue
      }
      const site=s.sites[p.host]??=emptySite()
      if(p.n===5)site.rare=s.time+lifetime.rare
      else{
        site.mask|=1<<p.n
        if(!site.until){
          site.refill=s.time+lifetime[b.size]
          if(site.mask===fullMask(b)&&!a.occupied(b)&&b.size!=='giant')site.until=site.refill
        }
      }
    }
    for(const [owner,auto] of this.auto){
      const a=getActor(owner)
      if(!a||!a.miner||a.key!==auto.key||distance(auto.start,a.origin)>2600){
        this.cancel(owner);continue
      }
      const held=new Set([...this.locks.values()].filter(p=>p.owner===owner).map(p=>p.slot))
      if(held.size>=4)continue
      const queue=pieces(a.planet,a.origin,a.range,s).filter(p=>p.kind==='fragment'&&!this.locks.has(p.id)&&
        distance(a.origin,p)<=a.range&&clear(a.planet,s,a.origin,p)).sort((p,q)=>distance(p,a.origin)-distance(q,a.origin))
      for(let slot=0;slot<4&&queue.length;slot++)if(!held.has(slot))this.attach(a,queue.shift(),slot,s.time)
    }
  }
  frame(planet){
    return [...this.locks.values(),...this.drills.values()].filter(v=>v.planet===planet)
  }
}
export function spawnRock(state,planet,at,size,item='ironOre'){
  if(state.extra.length>=150)throw Error('Test object limit reached')
  const r=size==='giant'?200:size==='medium'?74:24
  const id='test'+(++state.serial)
  const b={id,field:id,planet,...at,r,size,item,seed:state.serial*89}
  state.extra.push(b);return b
}
