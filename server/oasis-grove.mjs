import {shapes} from '../src/forest.ts'
import {cutterPose} from '../src/cutter.ts'
import {shield,trace} from './bases.mjs'
import {hour,grace,death,need,maxTrees,maxSoil,validPoint} from './grove-save.mjs'
export {validGrove} from './grove-save.mjs'

const check=(ok,message)=>{if(!ok)throw Error(message)}
const centre=v=>4*Math.floor(v/4)+2
const radius=5
const close=(a,b,r)=>(a.x-b.x)**2+(a.z-b.z)**2<=r*r
function ledger(w){
  if(!w.p.grove){
    w.p.grove={version:1,trees:[],soil:[]}
    w.prospect.setGrove(w.p.grove.trees)
  }
  return w.p.grove
}

// Soil is a visual record only. A wet footprint cannot refill a pack or pay
// for a second tree. Neighbouring sprays update one small patch in place.
function moisten(w,x,z,bank=false){
  const {soil}=ledger(w)
  const same=soil.find(s=>s.bank===bank&&(s.x-x)**2+(s.z-z)**2<3)
  if(same){same.wet=1;return}
  if(soil.length>=maxSoil){
    const old=soil.findIndex(s=>s.wet===0)
    if(old<0)return
    soil.splice(old,1)
  }
  soil.push({x,z,bank,wet:1,wear:.75})
}
export function tendBank(game,planet,x,z){
  moisten(game.world(planet),centre(x),centre(z),true)
}

function outdoors(w,x,z,y){
  return !w.opened(x,z)&&w.ice(x,z)<=y&&w.local.rock.floor(x,z)<=y
}
function exposed(w,x,z,head){
  if(!Number.isFinite(head)||w.ice(x,z)>head||w.local.rock.floor(x,z)>head)return false
  const floor=w.terrain.height(x,z)
  if(!w.opened(x,z))return head>floor
  const mouth=w.passage(x,floor-.01,z)
  return mouth?.top===Infinity&&head>mouth.bottom
}
// Sample actual surface cells. A pressure head underneath solid ground or a
// wet patch painted by the hose is never a source. A raised bank may be two
// metres above the water, but the whole root path must clear that threshold.
export function irrigation(game,w,t,water){
  let best,range=64.000001
  for(let x=centre(t.x)-8;x<=centre(t.x)+8;x+=4)for(let z=centre(t.z)-8;z<=centre(t.z)+8;z+=4){
    const d=(x-t.x)**2+(z-t.z)**2
    if(d>=range)continue
    const y=water.level(game,w.p.id,x,z)
    if(t.y>y+2||!exposed(w,x,z,y))continue
    let clear=true
    for(let i=1;i<8;i++){
      const a=t.x+(x-t.x)*i/8,b=t.z+(z-t.z)*i/8
      if(w.terrain.height(a,b)>y+2&&!w.opened(a,b)||w.ice(a,b)>y+2){clear=false;break}
    }
    if(!clear)continue
    range=d;best={x,y,z}
  }
  return best
}

function plantSite(g,w,p,yaw,water){
  const x=p.x-3*Math.sin(yaw),z=p.z-3*Math.cos(yaw),y=w.terrain.height(x,z)
  const q={x,y,z,irrigated:false}
  const reject=reason=>({...q,reason})
  if(!validPoint(q)||!Number.isFinite(y)||Math.abs(y-p.y)>3||!outdoors(w,x,z,y)||
    !w.solid(x,y-.08,z)||w.solid(x,y+.15,z)||w.terrain.protected(x,z))return reject('Find firm, open ground')
  if(water.level(g,p.planet,x,z)>y+.02)return reject('Plant above the waterline')
  const eye={x:p.x,y:p.y+1.73,z:p.z}
  if(trace(w.p,eye,q)||shield(g,w.p,q,1,true))return reject('Clear the building first')
  for(let i=1;i<12;i++){
    const u=i/12
    if(w.solid(p.x+(x-p.x)*u,eye.y+(y-eye.y)*u,p.z+(z-p.z)*u))return reject('Move closer to clear soil')
  }
  for(const [a,b] of [[.55,0],[-.55,0],[0,.55],[0,-.55]]){
    if(Math.abs(w.terrain.height(x+a,z+b)-y)>.48||w.opened(x+a,z+b))return reject('Choose a gentler bank')
  }
  if(w.p.grove?.trees.some(t=>close(t,q,2))||w.prospect.roadTrees(x,z,1,g.s.tick/20).length||
    w.prospect.roadStumps(x,z,1,g.s.tick/20).length)return reject('Leave room for the roots')
  if(g.s.tankers?.some(t=>t.planet===p.planet&&Math.abs(t.y-y)<5&&close(q,t,4))||
    [...Object.values(g.s.fleet),...Object.values(g.s.players)].some(a=>a!==p&&a.planet===p.planet&&
    !a.carrier&&Math.abs(a.y-y)<(a.kind?12:3)&&close(q,a,a.kind?6:1.35)))return reject('Move clear of the crew and vehicles')
  q.irrigated=!!irrigation(g,w,q,water)
  return q
}
function plant(g,w,p,m,water){
  const species=m.species
  check(typeof species==='string'&&Object.hasOwn(shapes,species)&&p.roots?.[species]>0,'Choose a root in your pack')
  const q=plantSite(g,w,p,m.yaw,water)
  check(!q.reason,q.reason)
  const sites=ledger(w).trees
  check(sites.length<maxTrees,'Grove full')
  const seed=g.s.nextId++,activityId=g.oasisCrew(p.id)
  const t={...q,id:'grove-'+seed,seed,species,yaw:seed*2.399963%6.283185,
    planterId:p.id,activityId,age:0,litres:0,dry:0,stress:0,wear:0,owed:0,stump:false,dead:false,credited:false}
  sites.push(t)
  if(!--p.roots[species])delete p.roots[species]
  g.oasisCredit(p.id,'planted',1)
  g.industryEvents.push({id:g.s.nextId++,actor:p.id,action:'plant',x:t.x,y:t.y,z:t.z,planet:p.planet,tick:g.s.tick})
  if(g.industryEvents.length>64)g.industryEvents.shift()
  if(q.irrigated)moisten(w,q.x,q.z)
}
export function harvestGrove(game,w,p,hit){
  const sites=w.p.grove?.trees
  const t=sites?.find(t=>t.id===hit.id)
  if(hit.kind==='stump'){
    // Wild stump removal is already durable in Prospect. A cultivated stump
    // is removed from this planet's ledger in the very same accepted strike.
    if(t)sites.splice(sites.indexOf(t),1)
    if(!t?.dead){
      const s=hit.shape.species
      p.roots??={}
      p.roots[s]=(p.roots[s]??0)+1
      game.oasisCredit(p.id,'roots',1)
    }
  }else if(t){
    if(t.dead)sites.splice(sites.indexOf(t),1)
    else Object.assign(t,{litres:0,owed:0,wear:0,stump:true})
  }
}

// Water-filling allocation. As each tree finishes, split its unneeded share
// again among unfinished neighbours. A partial final litre is shared too.
function distribute(g,trees,available,natural){
  let pending=trees
  while(available>1e-9&&pending.length){
    const share=available/pending.length,next=[]
    for(const t of pending){
      const used=Math.min(share,need-t.litres,natural?t.owed:Infinity)
      if(used<=0)continue
      t.litres+=used
      available-=used
      if(natural)t.owed=Math.max(0,t.owed-used)
      else t.owed=Math.min(t.owed,need-t.litres)
      if(t.stump&&t.litres>=45){t.stump=false;t.wear=0}
      if(t.litres>=need-1e-8){
        t.litres=need;t.owed=0
        if(!t.credited){t.credited=true;g.oasisMature(t.activityId)}
      }else if(!natural||t.owed>1e-9)next.push(t)
    }
    pending=next
  }
}
function aim(w,p,yaw,pitch){
  const a=cutterPose('Pilot',p,yaw,pitch)
  const dx=a.dx*a.flat,dz=a.dz*a.flat
  const eye={x:p.x,y:p.y+a.eye,z:p.z}
  const from={x:p.x+.31*Math.cos(yaw)+.65*dx,y:p.y+1.28+.65*a.dy,z:p.z-.31*Math.sin(yaw)+.65*dz}
  // A young trunk on the near bank can occupy the reticle while the
  // ground ray runs beyond the far wall. Wet the base of the first visible
  // stem instead. Don't let the changing crown capture a sweeping aim.
  let stem,range=a.reach
  if(a.flat>.001)for(const t of w.p.grove?.trees??[]){
    const u=t.x-p.x,v=t.z-p.z,d=(u*a.dx+v*a.dz)/a.flat
    if(d<.25||d>=range||Math.abs(u*a.dz-v*a.dx)>.65)continue
    const h=eye.y+d*a.dy-t.y
    if(h<0||h>Math.min(2.5,Math.max(.72,shapes[t.species][0]*t.litres/need)))continue
    stem=t;range=d
  }
  for(let d=.25;d<=a.reach;d+=.25){
    const hit=stem&&d>=range
    const x=hit?stem.x:p.x+d*dx,z=hit?stem.z:p.z+d*dz,y=w.terrain.height(x,z)
    if(!hit&&eye.y+a.dy*d>y)continue
    if(!outdoors(w,x,z,y)||trace(w.p,eye,{x,y,z}))return
    return {from,x,y,z}
  }
}
function sprayTargets(w,hit){
  return w.p.grove?.trees.filter(t=>!t.dead&&close(t,hit,radius)&&Math.abs(t.y-hit.y)<=2&&
    !trace(w.p,{...hit,y:hit.y+.7},{x:t.x,y:t.y+.7,z:t.z}))??[]
}
export function groveAction(game,p,msg,water){
  const a=game.active.get(p.id)
  check(a&&!p.seat&&!p.transit&&!a.held&&p.planet===msg.planet,'Use the field kit on foot')
  check(Number.isFinite(msg.yaw)&&Number.isFinite(msg.pitch??0)&&Math.abs(msg.pitch??0)<=Math.PI/2,'Check your aim')
  const w=game.world(p.planet),tick=game.s.tick
  if(msg.action==='plant'){
    check(tick>=(a.plantAt??0),'Finish planting first')
    plant(game,w,p,msg,water)
    a.plantAt=tick+6
    return true
  }
  check(msg.action==='spray','Choose a grove action')
  if(tick<(a.sprayAt??0))return false
  check(p.packL>0,'Fill your backpack first')
  const q=aim(w,p,msg.yaw,msg.pitch??0)
  check(q,'Aim the hose at open ground within 24 m')
  check(!shield(game,w.p,q,.2),'Base protected')
  const trees=sprayTargets(w,q)
  const litres=Math.min(10,p.packL)
  p.packL-=litres
  moisten(w,q.x,q.z)
  for(const t of trees){
    t.dry=0
    moisten(w,t.x,t.z)
  }
  distribute(game,trees.filter(t=>t.litres<need),litres,false)
  a.sprayAt=tick+4
  a.spray={...q,actor:p.id,planet:p.planet,tick}
  return true
}

function bankStep(g,w,s,water){
  // A planted or sprayed bank stays damp while a surface cell can feed it.
  const y=w.terrain.height(s.x,s.z)
  const fed=s.bank?exposed(w,s.x,s.z,water.level(g,w.p.id,s.x,s.z)):
    !!irrigation(g,w,{x:s.x,z:s.z,y},water)
  s.wet=fed?1:Math.max(0,s.wet-1/grace)
  // Scars recover more slowly than the immediate darkening of damp soil.
  s.wear=Math.max(0,Math.min(1,s.wear+(s.wet>.5?-1/480:2/grace)))
}
export function groveStep(game,water){
  const second=game.s.tick%20===0
  if(!second&&!game.irrigationPending)return false
  game.irrigationPending=false
  let changed=false
  for(const w of game.land.values()){
    const grove=w.p.grove
    if(!grove||!second&&!w.irrigationPending)continue
    w.irrigationPending=false
    const groups=new Map()
    for(const t of grove.trees){
      const y=w.terrain.height(t.x,t.z)
      if(t.y!==y){t.y=y;changed=true}
      if(t.dead)continue
      if(!second&&!t.owed)continue
      changed=true
      if(second)t.age++
      const source=outdoors(w,t.x,t.z,y)&&irrigation(game,w,t,water)
      t.irrigated=!!source
      if(!source){
        if(!second)continue
        if(t.dry<grace||game.oasisOnline(t.planterId,t.activityId))t.dry++
        if(t.dry>=death){t.dead=true;t.stress=1;t.owed=0;continue}
      }else{
        if(t.dry||!t.litres)moisten(w,t.x,t.z)
        t.dry=0
        if(t.litres<need){
          if(second)t.owed=Math.min(need-t.litres,t.owed+need/hour)
          const key=source.x+','+source.z
          const group=groups.get(key)??{source,trees:[],litres:0}
          group.trees.push(t)
          group.litres+=t.owed
          groups.set(key,group)
        }
      }
      if(second)t.stress=Math.max(Math.min(.99,.96*t.dry/grace),t.stress-1/300)
    }
    // The water ledger accepts whole litres. Persist fractions on the
    // growing trees, aggregate equal claims, and only apply accepted draws.
    for(const {source,trees,litres} of groups.values()){
      const finishing=trees.every(t=>t.litres+t.owed>=need-1e-8)
      // Equal shares can leave half a litre due at two different mouths.
      // Carry the paid fraction between draws so only one litre is debited.
      const paid=grove.paidFraction??0
      const unpaid=Math.max(0,litres-paid)
      const due=finishing?Math.ceil(unpaid-1e-8):Math.floor(unpaid+1e-8)
      if(!due&&!paid)continue
      const drawn=due?-water.transfer(game,w.p.id,source.x,source.y,source.z,-due,'irrigate'):0
      if(due&&!drawn&&water.busy?.(game,w.p.id)){
        // Retry the same debt at the next free worker boundary. Never
        // advance growth, drought or soil wear twice for the same second.
        game.irrigationPending=w.irrigationPending=true
        continue
      }
      const available=paid+drawn
      if(available>0)distribute(game,trees,available,true)
      grove.paidFraction=available-litres>1e-8?available-litres:0
      if(drawn<due)for(const t of trees)t.owed=Math.min(t.owed,1)
    }
    if(second)for(const s of grove.soil){
      const wet=s.wet,wear=s.wear
      bankStep(game,w,s,water)
      if(s.wet!==wet||s.wear!==wear)changed=true
    }
  }
  return changed
}

export function groveFrame(game,p,water){
  const w=game.world(p.planet),a=game.active.get(p.id),origin=game.s.fleet[p.seat]??p
  const trees=[],soil=[],sprays=[]
  for(const t of w.p.grove?.trees??[])if(close(origin,t,1600)){
    const {planterId,activityId,credited,owed,...publicTree}=t
    trees.push(publicTree)
  }
  for(const s of w.p.grove?.soil??[])if(close(origin,s,160))soil.push(s)
  for(const active of game.active.values()){
    const q=active.spray
    if(q?.planet===p.planet&&!active.held&&!game.s.players[q.actor]?.seat&&game.s.tick-q.tick<5&&close(origin,q,160))sprays.push(q)
  }
  let risk
  for(const land of game.land.values())for(const t of land.p.grove?.trees??[]){
    if(t.dead||t.dry<grace||risk&&risk.remaining<=death-t.dry)continue
    if(t.planterId===p.id||t.activityId===game.oasisCrew(p.id)){
      risk={x:t.x,z:t.z,planet:land.p.id,remaining:death-t.dry}
    }
  }
  let plantHere,sprayHere
  if(a&&!p.seat&&!p.transit){
    if(p.roots&&Object.keys(p.roots).length)plantHere=plantSite(game,w,p,a.input?.yaw??p.yaw,water)
    if(p.packL){
      const hit=a.spray?.planet===p.planet&&game.s.tick-a.spray.tick<5?a.spray:
        aim(w,p,a.input?.cutYaw??a.input?.yaw??p.yaw,a.input?.cutPitch??a.pitch??0)
      if(hit)sprayHere={...hit,targets:sprayTargets(w,hit).length}
    }
  }
  return {trees,soil,sprays,plantHere,sprayHere,risk}
}
