import {randomUUID,randomInt} from 'node:crypto'
import {Land,planet} from './land.mjs'
import {worlds} from '../src/orbital.ts'
import {canonical,radii} from '../src/globe.ts'
import {deckFloor,rampFit} from '../src/deck.ts'

const values=Object.values
const distance=(a,b)=>a.planet===b.planet?Math.hypot(a.x-b.x,a.z-b.z):Infinity
const pos=({x,y,z,planet,yaw})=>({x,y,z,planet,yaw})
const point=(x,z,planet=0,y=0)=>({x,z,planet,y,yaw:0})
const maxSeats={Kestrel:5,Bubble:5,Sol:2,ATV:2,Meridian:5,Alpha:5,Bravo:5,Rail:5,Anchor:5,Nova:2}
const speed={Kestrel:62,Bubble:13,Sol:10,ATV:21,Meridian:80,Alpha:9,Bravo:9,Rail:18,Anchor:21,Nova:12}
const aircraft=v=>v.kind==='Kestrel'||v.kind==='Meridian'
const fortress=v=>['Alpha','Bravo','Rail'].includes(v.kind)
const craft=(id,kind,location,owner=null)=>({id,kind,...location,owner,driver:null,claimAt:0,carrier:null,items:[],mode:'surface',epoch:0})
const offset=(p,n,angle=0)=>({...pos(p),x:p.x-n*Math.sin(p.yaw+angle),z:p.z-n*Math.cos(p.yaw+angle)})
const check=(ok,msg)=>{if(!ok)throw new Error(msg)}
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const neutral={move:0,strafe:0,lift:0,boost:false}
function hover(v){
  if(v?.kind==='Kestrel')Object.assign(v,{cruise:false,velocity:0,pitch:0,bank:0,rollStart:null})
}
export function firstWorld(){
  return {schema:1,id:randomUUID(),tick:0,planets:{0:planet(0,2841)},players:{},gallery:[],
    nextId:1,bombs:[],fleet:{
      alpha:craft('alpha','Alpha',point(165,10)),bravo:craft('bravo','Bravo',point(-180,-180)),
      rail:craft('rail','Rail',point(-160,148)),meridian:craft('meridian','Meridian',point(42,-1780,0,17980)),
      anchor:craft('anchor','Anchor',point(0,4100,0,.6)),nova:craft('nova','Nova',point(64,8))
    }}
}

export class Game {
  constructor(state){
    this.s=state
    this.active=new Map()
    this.land=new Map()
    this.events=[]
    for(const p of values(state.planets))this.land.set(p.id,new Land(p))
    for(const v of values(state.fleet)) {
      check(Object.hasOwn(maxSeats,v.kind)&&this.land.has(v.planet),'Invalid fleet')
      hover(v)
      if(v.driver){v.driver=null;v.claimAt=state.tick+300;v.epoch++}
    }
  }
  snapshot(){
    for(const w of this.land.values())w.snapshot()
    return this.s
  }
  world(id){
    if(!this.land.has(id)){
      check(Number.isInteger(id)&&id>0&&id<worlds.length,'Unknown planet')
      const p=planet(id,-randomInt(1,10000001)*10-id)
      this.s.planets[id]=p
      this.land.set(id,new Land(p))
    }
    return this.land.get(id)
  }
  occupants(v){return values(this.s.players).filter(p=>p.seat===v.id&&this.active.has(p.id))}
  parked(v){return !v.carrier&&!this.occupants(v).length&&!v.driver}
  pilots(){return values(this.s.players).map(({id,name,color,suit,mark})=>({id,name,color,suit,mark}))}
  home(p){
    const a=this.s.fleet.alpha
    const spot=offset(a,-34-2*Math.floor(p.slot/3))
    const side=1.48*.84+[0,-1.35,1.35][p.slot%3]
    spot.x+=Math.cos(a.yaw)*side
    spot.z-=Math.sin(a.yaw)*side
    spot.y=a.y+16
    if(a.planet===0&&distance(a,point(165,10))<2)return spot
    const base=point(15+p.slot*2,33)
    base.y=this.ground(base)
    return base
  }
  freePort(id){
    const w=this.world(id)
    for(let n=0;n<100;n++){
      const q=point(8+32*(n%4),77+35*Math.floor(n/4),id)
      q.y=Math.max(w.floor(q.x,q.z),w.water(q.x,q.z),0)+(id?145:0)
      if(!values(this.s.fleet).some(v=>!v.carrier&&distance(q,v)<28))return q
    }
    throw Error('No clear landing area')
  }
  create(name,color,suit){
    const slot=values(this.s.players).length
    check(slot<16,'Pilot roster full')
    check(!values(this.s.players).some(p=>p.name.toLowerCase()===name.toLowerCase()),'Call sign taken')
    const id=randomUUID(),p={id,name,color,suit,slot,mark:slot+1,seat:null,beacon:null,visits:[0],cooldown:0,discoveries:[]}
    Object.assign(p,this.home(p))
    const ship=craft(id+'-Kestrel','Kestrel',this.freePort(0),id)
    this.s.fleet[ship.id]=ship
    for(const kind of ['Bubble','Sol','ATV']){
      const v=craft(id+'-'+kind,kind,pos(ship),id)
      v.carrier=ship.id;this.s.fleet[v.id]=v
    }
    this.s.players[id]=p
    return p
  }
  safe(q,p){
    if(!q||!this.land.has(q.planet))return false
    const w=this.world(q.planet),floor=this.ground(q)
    return Math.abs(floor-q.y)<2&&floor>=w.water(q.x,q.z)-.05&&!values(this.s.players).some(b=>b!==p&&this.active.has(b.id)&&distance(b,q)<1)
  }
  ground(q){
    let y=this.world(q.planet).floor(q.x,q.z)
    for(const v of values(this.s.fleet)){
      if(!fortress(v)||distance(v,q)>94)continue
      const c=Math.cos(v.yaw),s=Math.sin(v.yaw)
      const x=((q.x-v.x)*c-(q.z-v.z)*s)/.84,z=(q.x-v.x)*s+(q.z-v.z)*c
      if(z>=55&&x>-31&&x<-19){
        const w=this.world(q.planet)
        const fit=rampFit(v.x-21*c+55*s,v.y+3,v.z+21*s+55*c,v.yaw,(a,b)=>w.floor(a,b))
        if(z<=55+fit.reach)y=Math.max(y,v.y+3+fit.incline*(z-55))
      }else y=Math.max(y,v.y+deckFloor(x,z,q.y-v.y))
    }
    for(const b of this.s.planets[q.planet].buildings)if(Math.abs(b.x-q.x)<2&&Math.abs(b.z-q.z)<2)y=Math.max(y,b.y+.6)
    return y
  }
  rescue(p){
    p.seat=null
    Object.assign(p,this.safe(p.beacon,p)?pos(p.beacon):this.home(p))
  }
  connect(id){
    const p=this.s.players[id]
    check(p&&!this.active.has(id),'Pilot already active')
    const v=this.s.fleet[p.seat]
    if(v&&!v.carrier&&this.occupants(v).length<maxSeats[v.kind]){
      Object.assign(p,pos(v))
      if(!v.driver&&v.last===id){v.driver=id;v.epoch++;v.claimAt=0}
    }else{
      p.seat=null
      if(!this.safe(p,p))this.rescue(p)
    }
    this.active.set(id,{seq:0,until:0,held:true,input:neutral})
    return p
  }
  disconnect(id){
    const p=this.s.players[id],v=this.s.fleet[p?.seat]
    if(!this.active.delete(id))return
    if(v?.driver===id){
      hover(v)
      v.last=id;v.driver=null;v.claimAt=this.s.tick+300;v.epoch++
    }
  }
  take(p,v){
    check(!v.driver&&this.s.tick>=v.claimAt,'Pilot seat reserved')
    v.driver=p.id;v.last=p.id;v.epoch++;v.claimAt=0
  }
  inReach(p,v){
    if(p.seat||!v||v.carrier||v.planet!==p.planet)return false
    const dock=!p.planet&&distance(p,this.home(p))<60&&v&&!v.planet
    const shuttle=dock&&(v.kind==='Kestrel'&&distance(v,point(42,77))<165&&v.y<45||
      v.kind==='Meridian'&&distance(v,point(42,-1780))<100&&v.y>1500)
    return shuttle||distance(p,v)<(fortress(v)?85:aircraft(v)?42:14)&&Math.abs(p.y-v.y)<(fortress(v)?30:20)
  }
  boarding(p){
    // Offer only seats the server can actually grant. Prefer a nearby craft
    // over a shuttle, then the pilot's own docked Kestrel over the fortress.
    const rank=v=>fortress(v)?3:distance(p,v)<(aircraft(v)?42:14)?0:v.owner===p.id?1:2
    return values(this.s.fleet).filter(v=>this.inReach(p,v)&&this.occupants(v).length<maxSeats[v.kind]&&
      (v.driver||this.occupants(v).length||(!v.owner||v.owner===p.id)&&
        (!v.claimAt||v.last===p.id||this.s.tick>=v.claimAt)))
      .sort((a,b)=>rank(a)-rank(b)||distance(p,a)-distance(p,b)).map(v=>v.id)
  }
  board(p,v){
    check(this.inReach(p,v),'Move closer to board')
    check(this.occupants(v).length<maxSeats[v.kind],'Full')
    if(!v.driver&&(!v.owner||v.owner===p.id)&&(!v.claimAt||v.last===p.id||this.s.tick>=v.claimAt)){
      if(v.last===p.id)v.claimAt=0
      this.take(p,v)
    }else check(v.driver||this.occupants(v).length,'Wait for the owner')
    p.seat=v.id;Object.assign(p,pos(v))
  }
  exit(p,v){
    const rest=this.occupants(v).filter(q=>q!==p)
    if(v.driver===p.id){
      hover(v)
      v.driver=null;v.last=null;v.claimAt=0;v.epoch++
    }
    p.seat=null
    const q=offset(v,fortress(v)?-36:aircraft(v)?-14:-7)
    p.vy=0
    q.y=this.ground(q)
    const water=this.world(q.planet).water(q.x,q.z)
    if(q.y<water-1&&Math.abs(v.y-water)<6)Object.assign(p,q,{y:water-.8})
    else if(Math.abs(v.y-q.y)>25||q.y<water-1)this.rescue(p)
    else Object.assign(p,q)
    if(!rest.length)v.claimAt=0
  }
  carry(v){
    for(const p of values(this.s.players))if(p.seat===v.id){
      Object.assign(p,pos(v))
      if(!p.visits.includes(v.planet))p.visits.push(v.planet)
    }
    for(const c of values(this.s.fleet))if(c.carrier===v.id)Object.assign(c,pos(v))
  }
  recall(p,ship,w){
    check(this.parked(ship)&&(!ship.claimAt||ship.last===p.id||ship.claimAt<=this.s.tick),'Ship occupied or reserved')
    // Try the marked aft pad first, then open ground around the caller.
    const candidates=[]
    for(const fort of values(this.s.fleet)){
      if(!fortress(fort)||distance(p,fort)>55||Math.abs(p.y-fort.y-16)>11)continue
      const pad=offset(fort,-34)
      pad.x+=22.68*Math.cos(fort.yaw);pad.z-=22.68*Math.sin(fort.yaw);pad.y+=16
      if(distance(p,pad)>16&&distance(p,pad)<40)candidates.push({q:pad,fort})
    }
    for(const r of [21,32,40])for(let i=0;i<16;i++){
      candidates.push({q:offset(p,r,(i%2?-1:1)*Math.ceil(i/2)*Math.PI/8)})
    }
    for(const {q,fort} of candidates){
      if(values(this.s.fleet).some(v=>v!==ship&&v!==fort&&!v.carrier&&distance(v,q)<(fortress(v)?68:aircraft(v)?32:18)))continue
      if([...this.active.keys()].some(id=>distance(this.s.players[id],q)<14))continue
      if(!fort){
        q.y=Math.max(w.floor(q.x,q.z),w.water(q.x,q.z))
        if(Math.abs(q.y-p.y)>=19||[0,1,2,3].some(i=>{
          const r=offset(q,10,i*Math.PI/2)
          return Math.abs(Math.max(w.floor(r.x,r.z),w.water(r.x,r.z))-q.y)>3
        }))continue
      }
      hover(ship);Object.assign(ship,q,{last:null,claimAt:0});this.carry(ship)
      ship.recalled=this.s.nextId++
      return
    }
    throw Error('No room to land here. Move into the open.')
  }
  collect(p){
    const item=this.items(p.planet).find(t=>distance(t,p)<5&&Math.abs(t.y-p.y)<5)
    if(!item)return undefined
    const ship=this.s.fleet[p.id+'-Kestrel']
    if(ship.planet!==p.planet)return 'Press C to bring your Kestrel here'
    if(ship.items.length>=3)return 'Cargo full · Land near Home to unload'
    ship.items.push(item.id);p.discoveries.push(item.id)
    return null
  }
  fire(p,v,m){
    check(!v||v.driver===p.id,'Driver only')
    check(this.s.tick>=p.cooldown,'Weapon cooling')
    const t=v||p,yaw=m.yaw??t.yaw,pitch=m.pitch??0
    check(Number.isFinite(yaw)&&Number.isFinite(pitch)&&Math.abs(pitch)<=1.5,'Invalid aim')
    const power=!v?4:fortress(v)?36:18
    const start={...pos(t),yaw:yaw%(Math.PI*2),y:t.y+(!v?1.6:fortress(v)?30:v.kind==='Kestrel'?5:3)}
    const speed=v?420:220
    this.s.bombs.push({...start,mode:'plasma',id:this.s.nextId++,power,sub:false,
      pitch,velocity:speed,remaining:v?1500:300})
    p.cooldown=this.s.tick+(v?12:7)
  }
  action(id,m){
    const a=this.active.get(id),p=this.s.players[id],s=this.s
    check(a&&Number.isSafeInteger(m.seq)&&m.seq>a.seq,'Old message')
    a.seq=m.seq
    const v=s.fleet[p.seat],w=this.world(p.planet),at=m.target&&Object.hasOwn(s.fleet,m.target)?s.fleet[m.target]:null
    const sameSeat=(m.seat??null)===p.seat&&(!v||m.epoch===v.epoch)
    // A few samples can already be in flight while a seat change is saving.
    // Discard them without moving the new vehicle or interrupting the HUD.
    if(!sameSeat&&m.op==='input')return false
    check(sameSeat,'Seat changed')
    if(m.op==='input'){
      check([m.move,m.strafe,m.lift,m.yaw,m.pitch??0].every(Number.isFinite),'Invalid controls')
      if(a.held||v&&v.driver!==id)return false
      a.until=s.tick+7
      a.input={move:clamp(m.move,-1,1),strafe:clamp(m.strafe,-1,1),lift:clamp(m.lift,-1,1),yaw:m.yaw%(Math.PI*2),pitch:clamp(m.pitch??0,-1.5,1.5),boost:m.boost===true}
      return false
    }
    if(!['fire','drop','arm','roll'].includes(m.op)){a.input=neutral;a.until=0}
    if(m.op==='hold'||m.op==='resume'){
      a.held=m.op==='hold'
      if(a.held&&v?.driver===id)hover(v)
      return false
    }
    if(m.op==='savePoint'&&!v){
      check([0,1].includes(m.slot)&&this.safe(p,p),'Choose a safe warp point')
      p.points??=[null,null];p.points[m.slot]=pos(p)
    }else if(m.op==='returnPoint'&&!v){
      const q=p.points?.[m.slot]
      check([0,1].includes(m.slot)&&q?.planet===p.planet&&this.safe(q,p),'Warp point unavailable')
      Object.assign(p,q)
    }else if(m.op==='fire')this.fire(p,v,m)
    else if(m.op==='board')this.board(p,at)
    else if(m.op==='exit'&&v)this.exit(p,v)
    else if(m.op==='take'&&v)this.take(p,v)
    else if(m.op==='rescue'){
      if(v)this.exit(p,v)
      this.rescue(p)
    }else if(m.op==='recall'&&!v){
      this.recall(p,s.fleet[id+'-Kestrel'],w)
    }else if(m.op==='beacon'&&!v){
      check(this.safe(p,p),'Choose dry ground')
      p.beacon=p.beacon&&distance(p,p.beacon)<3?null:pos(p)
    }else if(m.op==='collect'&&!v){
      const reason=this.collect(p)
      check(reason===null,reason||'Move within 5 m of a relic')
    }else if(m.op==='build'&&!v){
      const q=offset(p,6);q.y=this.ground(q)
      check(q.y>=w.water(q.x,q.z)&&!w.p.buildings.some(b=>distance(b,q)<4),'Find clear ground')
      w.p.buildings.push({...q,id:s.nextId++,owner:id});w.p.revision++
    }else if(m.op==='undo'&&!v){
      const b=w.p.buildings.at(-1)
      check(b&&b.owner===id&&distance(b,p)<25,'Only your latest nearby placement can be undone')
      w.p.buildings.pop();w.p.revision++
    }else if(m.op==='dig'&&!v){
      check(s.tick>=p.cooldown,'Tool charging')
      const q=offset(p,11)
      check(p.planet||distance(q,point(15,33))>24,'Home landing area')
      if(!w.cut(q.x,q.z,13))w.dig(q.x,q.z,9,6)
      p.cooldown=s.tick+7
    }else{
      check(v&&v.driver===id,'Driver only')
      if(m.op==='flight'&&v.kind==='Kestrel'){
        if(v.cruise)hover(v)
        else v.cruise=true
        return false
      }else if(m.op==='roll'&&v.kind==='Kestrel'){
        check(m.direction===1||m.direction===-1,'Invalid roll')
        check(v.y>Math.max(w.floor(v.x,v.z),w.water(v.x,v.z))+18,'Climb above 18 m to roll')
        check(v.rollStart==null||s.tick-v.rollStart>=22,'Already rolling')
        v.rollStart=s.tick;v.rollDirection=m.direction
        return false
      }else if(m.op==='warp'){
        check(aircraft(v)&&v.y>=1500&&p.planet!==m.planet,'Climb to 1,500 m and select another world')
        check(Number.isInteger(m.planet)&&m.planet>=0&&m.planet<worlds.length,'Unknown planet')
        const q=this.freePort(m.planet)
        if(v.kind==='Meridian')q.y=17980
        hover(v);Object.assign(v,q);v.transfer=s.nextId++;v.epoch++;this.carry(v)
      }else if(m.op==='land'&&v.kind==='Kestrel'){
        check(!values(s.fleet).some(o=>o!==v&&!o.carrier&&distance(v,o)<(fortress(o)?68:22)),'Landing area occupied')
        hover(v);v.y=Math.max(w.water(v.x,v.z),w.floor(v.x,v.z));this.carry(v)
        if(!p.planet&&distance(v,point(42,62))<140)s.gallery.push(...v.items.splice(0))
      }else if(m.op==='load'&&v.kind==='Kestrel'){
        check(at&&this.parked(at)&&distance(at,v)<24&&Math.abs(at.y-v.y)<18&&(!at.owner||at.owner===id)&&!aircraft(at)&&!fortress(at),'Vehicle unavailable')
        const light=at.kind==='ATV'
        check(values(s.fleet).filter(o=>o.carrier===v.id&&(o.kind==='ATV')===light).length<(light?1:3),'Bay full')
        at.carrier=v.id;this.carry(v)
      }else if(m.op==='deploy'&&v.kind==='Kestrel'){
        check(at&&at.carrier===v.id,'Bay empty')
        const q=offset(v,17),ground=w.floor(q.x,q.z),water=w.water(q.x,q.z)
        const boat=['Anchor','Bubble'].includes(at.kind)
        check(Math.abs(v.y-Math.max(ground,water))<17&&(boat?water-ground>3:ground>=water),'Land near a suitable deployment site')
        check(!values(s.fleet).some(o=>!o.carrier&&distance(o,q)<8),'Bay blocked')
        Object.assign(at,q,{carrier:null,y:boat?water:ground})
      }else if(m.op==='arm'&&['surface','seabed'].includes(m.mode))v.mode=m.mode
      else if(m.op==='gate'&&!p.planet&&Math.hypot(v.x-660,v.z+2048)<350){w.p.hydro.gate=1;w.p.hydro.gateTime=60}
      else if(m.op==='drop'){
        check(s.tick>=p.cooldown,'Weapon cooling')
        check(v.kind==='Kestrel','Kestrel only')
        const q=pos(v),power=70
        check(p.planet||distance(q,point(15,33))>power+15,'Home landing area')
        p.cooldown=s.tick+16
        s.bombs.push({...q,id:s.nextId++,y:v.y+3,mode:v.mode,power,sub:false,velocity:28})
      }else throw Error('Action unavailable')
    }
    return true
  }

  items(id){
    const w=this.world(id),taken=new Set([...this.s.gallery,...values(this.s.fleet).flatMap(v=>v.items)])
    return [[-124,96],[205,-163],[424,314]].map(([x,z],i)=>({
      ...point(x,z,id,Math.max(w.floor(x,z),w.water(x,z))+1),id:id+'-'+i,index:i
    })).filter(q=>!taken.has(q.id))
  }
  recover(id){
    const v=this.s.fleet[id],parent=this.s.fleet[v?.carrier]
    check(v&&!v.owner&&parent&&this.parked(parent)&&!this.active.has(parent.owner),'Shared vehicle in use')
    const q=v.kind==='Anchor'?point(0,4100,0,.6):this.freePort(0)
    check(!values(this.s.fleet).some(o=>!o.carrier&&distance(q,o)<12),'Berth blocked')
    Object.assign(v,q,{carrier:null})
    this.s.recovery={vehicle:v.id,from:parent.id,tick:this.s.tick}
  }
  motion(p,v,a){
    const t=v||p,w=this.world(t.planet),drive=a&&!a.held&&a.until>=this.s.tick?a.input:neutral
    const air=v&&aircraft(v),boat=['Anchor','Bubble'].includes(v?.kind)
    const yaw=drive.yaw??t.yaw,c=Math.cos(yaw),sn=Math.sin(yaw)
    const dt=.05,rate=dt*(v?speed[v.kind]:5)*(drive.boost?(air?3:1.65):1)/Math.max(1,Math.hypot(drive.move,drive.strafe))
    let dx=rate*(c*drive.strafe-sn*drive.move),dz=-rate*(sn*drive.strafe+c*drive.move),climb=drive.lift*rate
    if(v?.kind==='Kestrel'){
      // The helm sends intent at 20 Hz. Never coast on a stale control stream.
      if(!a||a.held||a.until&&a.until<this.s.tick)hover(v)
      const cruise=v.cruise&&drive!==neutral
      const turn=Math.atan2(Math.sin(yaw-v.yaw),Math.cos(yaw-v.yaw))/dt
      v.bank=clamp(turn*.3-(cruise?0:drive.strafe*.16),-.41,.41)
      v.pitch=cruise?drive.pitch:0
      const speed=cruise?(drive.boost?390:185)*(1+.8*drive.move):(drive.boost?147:64)*drive.move
      v.velocity=cruise?(v.velocity||0)+(speed-(v.velocity||0))*dt*2:speed
      const side=cruise?0:drive.strafe*60,forward=v.velocity*Math.cos(v.pitch)
      dx=dt*(c*side-sn*forward);dz=-dt*(sn*side+c*forward)
      climb=dt*(v.velocity*Math.sin(v.pitch)+drive.lift*(drive.boost?260:112))
    }
    const q={...pos(t),...canonical(t.x+dx,t.z+dz,radii[t.planet]),yaw}
    const floor=v?w.floor(q.x,q.z):this.ground(q),water=w.water(q.x,q.z)
    if(air){
      const base=Math.max(water,v.kind==='Kestrel'?this.ground(q):floor)
      const clearance=v.kind==='Kestrel'?(v.cruise||drive.move||drive.strafe||drive.lift||t.y>base+2?5:0):(t.y>floor+2?2:0)
      q.y=clamp(t.y+climb,base+clearance,22000)
      if(!a||a.held)q.y=Math.max(q.y,t.y,water+1)
    }else if(boat){
      const bottom=w.terrain.height(q.x,q.z)
      if(water-bottom<1.5)return
      const top=floor>bottom?Math.min(water,floor-5):w.surface(q.x,q.z,this.s.tick)
      if(top-bottom<1.5)return
      if(v.kind==='Anchor'&&floor>bottom)return
      q.y=v.kind==='Bubble'?clamp(t.y+drive.lift*rate,bottom+1,top):top
    }else if(v){
      if(water-floor>1||floor-t.y>4)return
      q.y=floor
    }else{
      if(floor>t.y+1.6)return
      const surface=Math.max(floor,water-1.15)
      p.vy=t.y<=surface+.01?(drive.lift>0?6:0):Math.max(-38,(p.vy||0)-dt*18)
      q.y=Math.max(surface,t.y+dt*p.vy)
    }
    if(!air&&(boat||!v&&water>floor+1)&&(!v||a&&!a.held)){
      const current=(x,z)=>{const h=w.water(x,z);return h<=-1000?water:h}
      q.x+=dt*clamp((current(q.x-4,q.z)-current(q.x+4,q.z))*2,-2,2)
      q.z+=dt*clamp((current(q.x,q.z-4)-current(q.x,q.z+4))*2,-2,2)
    }
    if(v&&fortress(v)){
      for(const id of this.active.keys()){
        const b=this.s.players[id]
        if(!b.seat&&distance(b,v)<78&&b.y>=v.y+2.9&&Math.abs(b.y-this.ground(b))<1){
          const theta=q.yaw-v.yaw,u=b.x-v.x,k=b.z-v.z
          if(Math.abs(deckFloor((u*Math.cos(v.yaw)-k*Math.sin(v.yaw))/.84,u*Math.sin(v.yaw)+k*Math.cos(v.yaw),b.y-v.y)+v.y-b.y)>1)continue
          b.x=q.x+Math.cos(theta)*u+Math.sin(theta)*k;b.z=q.z-Math.sin(theta)*u+Math.cos(theta)*k;b.y+=q.y-v.y
        }
      }
    }
    Object.assign(t,q)
    if(v)this.carry(v)
  }
  impact(b){
    const w=this.world(b.planet)
    if(b.mode==='plasma'&&b.remaining!=null){
      // Sweep in short segments so a fast shot cannot tunnel through a ridge.
      const length=Math.min(b.remaining,b.velocity*.05),n=Math.ceil(length/2)
      for(let i=0;i<n;i++){
        const r=length/n
        b.x-=r*Math.cos(b.pitch)*Math.sin(b.yaw);b.z-=r*Math.cos(b.pitch)*Math.cos(b.yaw)
        b.y+=r*Math.sin(b.pitch);b.remaining-=r
        if(b.y<=Math.max(w.floor(b.x,b.z),w.water(b.x,b.z)))break
        if(i===n-1)return b.remaining<.001
      }
      if(!b.planet&&distance(b,point(15,33))<=b.power+15)return true
    }else{
      b.velocity=b.sub?23:Math.min(265,b.velocity+2.4);b.y-=b.velocity*.05
    }
    const ground=w.terrain.height(b.x,b.z),floor=w.floor(b.x,b.z),water=w.water(b.x,b.z)
    const deep=b.mode==='seabed'&&water>ground+.5
    if(b.y>Math.max(ground,water,floor))return false
    if(deep&&!b.sub){
      if(floor>ground)w.cut(b.x,b.z,14)
      b.sub=true;b.y=water-.25
    }
    if(deep&&b.y>ground+.6)return false
    const steam=b.mode==='plasma'&&water>floor
    if(deep||(!steam&&!w.cut(b.x,b.z,b.power)&&ground>=water))w.dig(b.x,b.z,b.power,b.power*.62)
    this.events.push({...b,y:deep?ground:Math.max(floor,water),type:steam?'steam':deep?'depth':'impact',tick:this.s.tick})
    return true
  }
  step(){
    this.s.tick++
    let collected=false
    if(this.s.tick%2===0)for(const w of this.land.values())w.step()
    for(const v of values(this.s.fleet)){
      if(v.carrier)continue
      if(v.driver||aircraft(v)||v.kind==='Anchor')this.motion(null,v,this.active.get(v.driver))
    }
    for(const [id,a] of this.active){
      const p=this.s.players[id]
      if(!p.seat){
        this.motion(p,null,a)
        if(!a.held&&this.s.tick%2===0){
          const reason=this.collect(p)
          a.pickup=reason
          if(reason===null)collected=true
        }
      }else a.pickup=null
    }
    this.events=this.events.filter(e=>this.s.tick-e.tick<20)
    this.s.bombs=this.s.bombs.filter(b=>!this.impact(b))
    return collected
  }
  frame(id){
    const p=this.s.players[id],here=q=>q.planet===p.planet
    return {tick:this.s.tick,planet:p.planet,ack:this.active.get(id).seq,
      pilots:[...this.active.keys()].map(k=>this.s.players[k]).filter(here).map(q=>q===p?q:{...pos(q),id:q.id,name:q.name,color:q.color,suit:q.suit,mark:q.mark,seat:q.seat}),
      pickup:this.active.get(id).pickup,boardable:p.seat?[]:this.boarding(p),fleet:values(this.s.fleet).filter(here),items:this.items(p.planet),gallery:this.s.gallery,
      events:this.events.filter(here),bombs:this.s.bombs.filter(here)}
  }
}
