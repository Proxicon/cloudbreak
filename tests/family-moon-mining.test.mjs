import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks,stripTypeScriptTypes} from 'node:module'
registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL?.endsWith('.ts')&&specifier.startsWith('.')&&!/\.[jt]s$/.test(specifier))specifier+='.ts'
    return next(specifier,context)
  },
  load(url,context,next){
    if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
    return next(url,context)
  }
})
const {Game,firstWorld}=await import('../server/game.mjs')
const {oreHold,spawnMiner}=await import('../server/shipyard.mjs')
const {actionSave,cursors,recoverActions}=await import('../server/action-save.mjs')
const {soloIndustry}=await import('../src/solo-industry.ts')
const {cutterPose}=await import('../src/cutter.ts')
const {followHarvest,harvestTicks}=await import('../src/harvest.ts')
const {TerrainData}=await import('../src/terrain-data.ts')
const {Prospect,replacementDelay}=await import('../src/prospect.ts')
const {validStock,craft,MAX_STACK}=await import('../src/industry.ts')
const {deliver,deliveryPlan,newYard,validYard}=await import('../src/shipyard.ts')

test('ilmenite smelts singly, while mixed orders debit pairs of ordinary ore before ilmenite',()=>{
  const pack={titaniumOre:3,ilmenite:2},hold={titaniumOre:2,ilmenite:6}
  assert.ok(validStock(pack))
  assert.ok(!craft([pack],'ilmenite',false))
  assert.ok(craft([pack],'ilmenite',true))
  assert.deepEqual(pack,{titanium:1,titaniumOre:3,ilmenite:1})
  const paid={titanium:2}
  const row=deliveryPlan(paid,pack,hold).find(r=>r.metal==='titanium')
  assert.deepEqual([row.ready,row.short,row.refine],[6,0,9])
  assert.equal(deliver(paid,pack,hold),6)
  assert.equal(deliver(paid,pack,hold),0)
  assert.deepEqual(pack,{titaniumOre:1,ilmenite:1})
  assert.deepEqual(hold,{ilmenite:3})
  const full={titanium:MAX_STACK,ilmenite:1}
  assert.equal(craft([full],'ilmenite',true),false)
  assert.equal(full.ilmenite,1)
})

function scene(wall=()=>false){
  const d=new TerrainData(-7707,new Float32Array(0))
  const q=new Prospect({data:()=>d,solid:(x,y,z)=>y<=d.height(x,z),wall,blocked:()=>false,
    opened:()=>false,cleared:()=>new Set()})
  const body=q.deposits(2,-90,0).find(b=>b.id==='0,-2')
  return {q,d,body}
}

const vertical=(kind,p)=>cutterPose(kind,p,0,-Math.PI/2)
for(const mode of ['hand','Kestrel','miner'])test('solo lunar '+mode+' mines the same site once, with the correct destination',()=>{
  const {q,d,body}=scene()
  const hand=mode==='hand',miner=mode==='miner',kind=hand?'Pilot':'Kestrel'
  const pos={x:2,z:-90,y:body.y+(hand?8:25)}
  assert.equal(q.guide(pos,0)[0].item,'ilmenite')
  assert.equal(q.target(vertical(kind,{...pos,x:70}),0),undefined,'buried seam')
  assert.ok(q.scan(pos,1,0,true).some(v=>v.item==='titaniumOre'&&v.depth>0))
  assert.ok(q.scan(pos,1,0,true).some(v=>v.item==='ilmenite'))
  assert.ok(body.patches.length>4)
  const model=soloIndustry({baseworks:{charge(){}},industryTime(){},prospect:q,
    strikeResource:(hit,t)=>q.strike(hit,t)},pos,{planet:()=>7,notice(){}})
  const yard=newYard()
  if(miner){yard.active=1;yard.ships.push({hold:{},gear:{}})}
  model.restore({time:0,stock:{},stores:{},yard})
  const first=q.target(vertical(kind,pos),0)
  assert.equal(first.item,'ilmenite')
  assert.match(model.cut(vertical(kind,pos),false),/Click/)
  let h,strokes=0
  do{
    const pose=vertical(kind,pos)
    if(h)assert.equal(followHarvest(pose,h,0),'ready')
    assert.equal(model.cut(pose,!h,true,h?.next??h??first),'cut')
    h=pose.harvest
    const hits=[h,...h.links??[]]
    if(!strokes)assert.equal(hits.length,miner?4:1)
    assert.equal(new Set(hits.map(o=>o.id)).size,hits.length)
    assert.ok(hits.every(o=>o.id.startsWith('0,-2#')))
    assert.ok(++strokes<50)
  }while(!h.finished)
  const amount=body.patches.reduce((n,p)=>n+p.amount,0)
  assert.equal((hand?model.stock:model.hold).ilmenite,amount)
  assert.deepEqual(hand?model.hold:model.stock,{})
  assert.ok(validYard(model.snapshot().yard,validStock))
  assert.equal(q.guide(pos,0).length,0)
  assert.ok(!q.strike(first,0),'stale contact')
  const saved=q.save(),other=scene().q
  other.restore(saved)
  assert.equal(other.target(vertical(kind,pos),0),undefined)
  assert.equal(other.step(replacementDelay-.1),false)
  for(let i=0;i<8&&!other.save().ore.some(m=>m.extra);i++)other.step(replacementDelay+60*i)
  const fresh=other.save().ore.find(m=>m.extra)
  assert.ok(fresh)
  const site=other.deposits(64*fresh.i+32,64*fresh.k+32,56).find(b=>b.i===fresh.i&&b.k===fresh.k)
  assert.equal(site.item,'ilmenite')
  assert.notEqual(site.id,body.id)
  assert.equal(other.guide(pos,replacementDelay).length,0)
  assert.deepEqual(d.edits,{})
})

function crew(){
  const g=new Game(firstWorld()),w=g.world(7)
  const p=g.create('Pilot','#55aabb',0),guest=g.create('Rider','#ffaabe',1)
  spawnMiner(g,p)
  const ship=g.s.fleet[p.id+'-Miner-1']
  Object.assign(ship,{planet:7,x:2,z:-90,y:w.terrain.height(2,-90)+25,yaw:0,docked:null,air:true})
  for(const rider of [p,guest]){
    g.connect(rider.id)
    Object.assign(rider,{planet:7,x:ship.x,z:ship.z,y:ship.y})
    g.board(rider,ship)
  }
  let seq=0
  const action=(pilot,op,data={})=>g.action(pilot.id,{op,planet:7,seq:++seq,seat:ship.id,epoch:ship.epoch,...data})
  action(p,'resume');action(guest,'resume')
  const input=(data={},pilot=p)=>action(pilot,'input',{yaw:0,pitch:0,move:0,lift:0,strafe:0,...data})
  const hit=w.prospect.target(vertical('Kestrel',ship),0)
  assert.equal(hit?.item,'ilmenite')
  const lock={cut:true,cutYaw:0,cutPitch:-Math.PI/2,harvestOnly:true,lockHarvest:hit.id,lockKind:'ore'}
  return {g,w,p,guest,ship,input,lock,action}
}

test('family lunar lock replicates four faces, only the pilot can collect and a recovered action retains the entire yield',()=>{
  const {g,w,p,guest,ship,input,lock}=crew()
  const base=structuredClone(g.s),offsets=cursors(base)
  input(lock,guest);g.step()
  assert.equal(w.prospect.save().ore.length,0)
  const body=w.prospect.deposits(ship.x,ship.z,0)[0]
  input(lock);input()
  g.step()
  for(const pilot of [p,guest]){
    const cutter=g.frame(pilot.id).cutters.find(b=>b.id===ship.id)
    assert.equal(cutter?.harvest?.links?.length,3)
  }
  for(let i=0;i<15*harvestTicks;i++){input();g.step()}
  const expected=body.patches.reduce((n,f)=>n+f.amount,0)
  assert.equal(oreHold(g,ship).ilmenite,expected)
  assert.deepEqual(p.stock,{})
  assert.deepEqual(guest.stock,{})
  assert.equal(w.cells.size,0)
  assert.equal(g.cutters.length,0)
  const recovered=new Game(recoverActions(base,structuredClone(actionSave(g,offsets))))
  assert.equal(oreHold(recovered,ship).ilmenite,expected)
  assert.equal(recovered.world(7).prospect.guide(ship,0).length,0)
})

test('family cancellation, stale targets and changing seats cannot keep a lunar cutter live',()=>{
  const {g,w,p,ship,input,lock}=crew()
  input({...lock,lockHarvest:'1,-2#0'});input();g.step()
  assert.equal(w.prospect.save().ore.length,0)
  for(let i=0;i<harvestTicks;i++)g.step()
  input(lock);input();g.step()
  const wear=w.prospect.save().ore[0].wear
  assert.equal(wear.reduce((s,n)=>s+n,0),4)
  input({cancelHarvest:true})
  for(let i=0;i<harvestTicks*2;i++)g.step()
  assert.deepEqual(w.prospect.save().ore[0].wear,wear)
  input(lock);input();g.step()
  const before=w.prospect.save()
  g.disconnect(p.id)
  for(let i=0;i<harvestTicks*2;i++)g.step()
  assert.deepEqual(w.prospect.save(),before)
  assert.deepEqual(oreHold(g,ship),{})
})

test('a bore exposes titanium without auto-collecting it and the excavated shaft survives a restart',()=>{
  const {g,w,ship,input,lock,p}=crew()
  ship.x=70;ship.y=w.terrain.height(70,-90)+14
  g.carry(ship)
  const sight=()=>w.prospect.target(vertical('Kestrel',ship),g.s.tick/20)
  assert.equal(sight(),undefined)
  const dig={cut:true,cutYaw:0,cutPitch:-Math.PI/2}
  for(let tick=0;tick<24;tick++){input(dig);g.step()}
  assert.ok(w.cells.size>0)
  assert.ok(oreHold(g,ship).stone)
  assert.equal(oreHold(g,ship).titaniumOre,undefined)
  assert.equal(p.stock.stone,undefined)
  input()
  for(let tick=0;tick<40;tick++)g.step()
  const hit=sight()
  assert.equal(hit?.item,'titaniumOre')
  const count=w.cells.size
  input({...lock,lockHarvest:hit.id});input()
  for(let tick=0;tick<14*harvestTicks;tick++)g.step()
  assert.ok(oreHold(g,ship).titaniumOre>0)
  assert.equal(w.cells.size,count)
  const resumed=new Game(structuredClone(g.snapshot()))
  assert.equal(resumed.world(7).cells.size,count)
  assert.deepEqual(oreHold(resumed,ship),oreHold(g,ship))
})

test('an obstruction blocks auxiliary emitters while the primary fills the remaining hold space',()=>{
  const {q,body}=scene((x,y,z)=>y<body.y+8&&Math.hypot(x-2,z+90)>1.1)
  const pos={x:2,z:-90,y:body.y+25},yard=newYard()
  yard.ships.push({gear:{},hold:{ilmenite:MAX_STACK-17}})
  yard.active=1
  const model=soloIndustry({baseworks:{charge(){}},industryTime(){},prospect:q,
    strikeResource:(hit,t)=>q.strike(hit,t)},pos,{planet:()=>7,notice(){}})
  model.restore({time:0,stock:{},stores:{},yard})
  const aim=()=>vertical('Kestrel',pos)
  const first=q.target(aim(),0)
  assert.equal(first.id,'0,-2#0')
  for(let i=0;i<first.max;i++){
    const pose=aim()
    assert.equal(model.cut(pose,!i,true,first),'cut')
    assert.deepEqual(pose.harvest.links,[])
  }
  assert.equal(model.hold.ilmenite,MAX_STACK)
  assert.deepEqual(q.save().ore[0].wear,[first.max])
  assert.equal(q.target(aim(),0),undefined)
})

test('competing family hand cutters pay once into personal packs and do not charge for a lunar building',()=>{
  const g=new Game(firstWorld()),w=g.world(7)
  const crew=[g.create('Dust','#acc333',0),g.create('Ash','#00eeee',1)]
  let seq=0
  const act=(p,op,m)=>g.action(p.id,{seq:++seq,op,planet:7,seat:null,...m})
  const input=(p,m)=>act(p,'input',{move:0,lift:0,strafe:0,yaw:0,pitch:-1.5,...m})
  const site=w.prospect.deposits(2,-90,0)[0]
  for(const p of crew){
    g.connect(p.id)
    Object.assign(p,{planet:7,x:2,z:-90,y:site.y+12,jet:true})
    act(p,'resume')
    const hit=w.prospect.target(vertical('Pilot',p))
    assert.equal(hit.item,'ilmenite')
    input(p,{cut:true,cutYaw:0,cutPitch:-Math.PI/2,harvestOnly:true,lockHarvest:hit.id,lockKind:hit.kind})
    input(p)
  }
  for(let tick=0;tick<34*harvestTicks;tick++){
    for(const p of crew)input(p)
    g.step()
  }
  const total=crew.reduce((n,p)=>n+(p.stock.ilmenite??0),0)
  assert.equal(total,site.patches.reduce((n,f)=>n+f.amount,0))
  for(const p of crew)assert.deepEqual(oreHold(g,g.s.fleet[p.id+'-Kestrel']),{})
  const [pilot]=crew
  pilot.stock.stone=20
  assert.throws(()=>act(pilot,'placeModule',{cmd:'moon-place',rev:g.s.industry.rev}),/construction unavailable/)
  assert.equal(pilot.stock.stone,20)
})
