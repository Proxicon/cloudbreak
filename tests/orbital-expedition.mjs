// Input-only timing floor for a practiced route. Pilots have exact aim and
// know which rock to choose. This is deliberately separate from human timing.
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {fields,distance,asteroidHit} from '../src/asteroids.js'
import {deposits,scanFields} from '../src/space-mining.js'

function* fly(g,p,owner,recipe){
  const v=g.s.fleet[p.id+'-Kestrel'],belt=g.s.asteroids
  const pos=()=>p.seat?v:p
  const eye=()=>({x:v.x,y:v.y+2.18,z:v.z})
  const time=()=>g.s.tick/20
  const hold=()=>g.s.industry.yard?.holds[v.id]??{}
  const needed=b=>recipe[b.item]>(hold()[b.item]||0)
  let seq=0,yaw=0,pitch=0
  const act=(op,d={})=>g.action(p.id,{op,seq:++seq,planet:0,seat:p.seat,epoch:g.s.fleet[p.seat]?.epoch,...d})
  const order=(op,ship)=>act(op,{owner:owner.id,ship,cmd:'flight-trial-'+p.slot+'-'+seq,rev:g.s.industry.rev})
  function* step(repeat=1,move=0,lift=0,boost=false){
    for(let i=0;i<repeat;i++){
      if(i%2===0)act('input',{move,strafe:0,lift,boost,yaw,pitch})
      yield
    }
  }
  function look(q,offset=0){
    const a=pos()
    yaw=Math.atan2(a.x-q.x,a.z-q.z)
    pitch=Math.max(-1.5,Math.min(1.5,Math.atan2(q.y-a.y-offset,Math.hypot(q.x-a.x,q.z-a.z))))
  }
  act('resume');act('jet')
  for(let i=0;i<280&&!g.inReach(p,v);i++){
    look(v)
    const dy=v.y-p.y
    yield* step(1,Math.hypot(v.x-p.x,v.z-p.z)>2?1:0,dy>1?1:dy< -1?-1:0,true)
  }
  act('board',{target:v.id})
  assert.equal(Object.keys(hold()).length,0)
  assert.equal(Object.keys(p.stock).length,0)
  yield* step(55,0,1,true)
  act('flight')
  const field=fields(0).find(f=>f.id===scanFields(0,v)[0].id)
  const waypoint={...field,z:field.z+1440}
  for(let i=0;i<1050&&v.y<field.y-180;i++){
    look(waypoint);yield* step(1,0,0,true)
  }
  act('flight')
  yield* step(70)
  assert.ok(distance(v,field)<1700)
  const arrived=time(),tried=new Set()
  function* approach(b){
    for(let i=0;i<660;i++){
      look(b,2.18)
      const dh=Math.hypot(v.x-b.x,v.z-b.z),dy=b.y-v.y-2.18
      const move=dh-b.r-43>Math.max(1,v.velocity**2/264)?Math.min(1,(dh-b.r-43)/32):0
      const vertical=Math.abs(dy)>Math.max(1,(v.vertical||0)**2/84)?Math.sign(dy)*Math.min(1,Math.abs(dy)/15):0
      if(dh<b.r+47&&Math.abs(dy)<4&&Math.abs(v.vertical)<1&&v.velocity<1)return true
      yield* step(1,move,vertical,true)
    }
    return false
  }
  for(let n=0;n<30&&field.rocks.some(needed);n++){
    const choices=field.rocks.filter(b=>b.size!=='giant'&&needed(b)&&!tried.has(b.id)&&
      asteroidHit(0,eye(),b,20,belt)?.rock===b).sort((a,b)=>distance(v,a)-distance(v,b))
    if(!choices.length)break
    const b=choices[0]
    tried.add(b.id)
    if(!(yield* approach(b)))continue
    yield* step(6)
    for(let i=0;i<3&&!belt.sites[b.id]?.face;i++){
      look(b,2.18)
      act('fire',{yaw,pitch,focus:distance(eye(),b)-b.r})
      yield* step(19)
    }
    const m=belt.sites[b.id]
    if(!m?.face)continue
    for(let i=0;i<5;i++){
      const q=deposits(b,m,belt.time).find(x=>x.n===i)
      if(!q)continue
      look(q,2.18)
      act('orbitCut',{yaw,pitch,prefer:q.id})
      yield* step(i?33:72)
    }
  }
  const mined=time()-arrived
  for(const [k,n] of Object.entries(recipe))assert.ok(hold()[k]>=n,k+' short on '+p.name+' · '+JSON.stringify(hold()))
  console.log({name:p.name,arrived,rocks:tried.size,mined,ore:{...hold()}})
  act('dock')
  for(let i=0;i<1800&&!v.docked;i++)yield* step()
  assert.equal(v.docked,g.s.fleet.meridian.id)
  order('deliver',v.id)
  yield* step(2)
  act('exit')
  if(p===owner){
    while(!['iron','copper','titanium'].every(k=>g.s.industry.yard.orders[p.id]?.[k]>0))yield
    order('construct')
    yield* step(2)
    const miner=Object.values(g.s.fleet).find(a=>a.miner)
    assert.equal(miner.owner,p.id)
    order('boardHull',miner.id)
    assert.equal(p.seat,miner.id)
    act('dock')
    for(let i=0;i<600&&(miner.task||miner.docked);i++)yield
    assert.ok(!miner.docked&&!miner.task)
    console.log({firstLaunch:time()})
  }
}
for(const team of [false,true]){
  const g=new Game(firstWorld())
  const players=(team?['One','Two']:['Solo']).map((name,i)=>g.create(name,'#77aadd',i))
  for(const p of players)g.connect(p.id)
  const recipes=team?[{ironOre:56,titaniumOre:16},{copperOre:34}]:[{ironOre:56,copperOre:34,titaniumOre:16}]
  let flights=players.map((p,i)=>fly(g,p,players[0],recipes[i]))
  while(flights.length&&g.s.tick<24000){
    flights=flights.filter(f=>!f.next().done)
    g.step()
  }
  assert.equal(flights.length,0)
  assert.equal(Object.values(g.s.fleet).filter(v=>v.miner).length,1)
}
