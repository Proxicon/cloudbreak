// Pure solo/family rules. No terrain fixture, live server or shared saves.
import test from 'node:test'
import assert from 'node:assert/strict'
import {activeSite,destination,groundRange,newOutposts,padTerrain,postAccess,postBags,
  postBefore,postCanRemove,postCommand,postPlace,postRemove,postView,siteFor,
  tickOutposts,undermines,validOutposts} from '../src/outpost.ts'
import {radii} from '../src/planet-scale.js'

const at=(x=0,z=0,y=0)=>({x,y,z})
const part=(k,x=0)=>({...at(x),k,r:0,hp:100,lunar:true,open:false})
function place(c,k,uid,x){
  const m=part(k,x)
  postBefore(c,m)
  Object.assign(m,{uid,owner:c.actor})
  c.modules.push(m)
  postPlace(c,m)
  return m
}
function setup(){
  const box={},ship={...at(36,0,.18),owner:'ada',id:'miner',name:'Miner',hold:{},landed:true,pad:'pad'}
  const c={actor:'ada',pos:at(),planet:7,modules:[],state:newOutposts(),pack:{},ships:[ship],
    pilots:['ada','ben','cy'].map(id=>({id,name:id})),crate:id=>id==='box'?box:undefined}
  const beacon=place(c,13,'base',0),mill=place(c,11,'mill',6)
  const crate=place(c,12,'box',-6),pad=place(c,14,'pad',36)
  return {c,box,ship,beacon,mill,crate,pad,site:c.state.sites[0]}
}
const cmd=(c,action,args={})=>postCommand(c,{id:'base',action,...args})
const grant=(c,right,pilot='ben')=>cmd(c,'grant',{pilot,right})
const link=(c,part,mode)=>cmd(c,'link',{part,mode})
const industrial=c=>cmd(c,'industrial',{part:'mill'})
const valid=c=>validOutposts(c.state,c.modules,id=>c.pilots.some(p=>p.id===id),id=>c.ships.some(v=>v.id===id))

test('uneven solo frames preserve the same half-second processing clock as family',()=>{
  for(const fps of [10,20,37,60,120]){
    const {c,site}=setup()
    c.pack={iron:4,copper:2}
    industrial(c)
    site.intake.ilmenite=500
    tickOutposts(c,1)
    for(let i=1;i<=120*fps;i++)tickOutposts(c,1+i/fps)
    assert.equal(site.processed,240)
    assert.equal(site.intake.ilmenite,260)
  }
})

test('only the owner can enrol detached starter parts, and a nearby ship needs a confirmed touchdown',()=>{
  const {c,ship,site}=setup()
  const wall={...part(1,12),owner:'ada',uid:'wall'}
  c.modules.push(wall)
  grant(c,'manage')
  assert.throws(()=>cmd({...c,actor:'ben'},'join',{part:'wall'}))
  cmd(c,'join',{part:'wall'})
  assert.equal(siteFor(c.state,wall),site)
  c.pack={iron:4,copper:2}
  industrial(c)
  cmd(c,'filter',{id:ship.id,item:'ilmenite'})
  ship.hold.ilmenite=7
  delete ship.pad
  tickOutposts(c,1)
  assert.equal(ship.hold.ilmenite,7)
  ship.pad='pad'
  tickOutposts(c,2)
  assert.deepEqual(ship.hold,{})
  assert.equal(site.intake.ilmenite,5)
  assert.ok(valid(c))
})

test('one haul pays for a refinery, processes mixed ore off-world and funds an upgrade',()=>{
  const {c,box,ship,site}=setup()
  c.pack={iron:1,copper:1}
  ship.hold={iron:2,ironOre:4,ilmenite:3,titaniumOre:6}
  Object.assign(box,{iron:1,copperOre:4,titaniumOre:2})
  const before=structuredClone([c.pack,ship.hold,box,site])
  assert.throws(()=>industrial(c),/copper/)
  assert.deepEqual([c.pack,ship.hold,box,site],before)
  ship.hold.copper=1
  industrial(c)
  assert.throws(()=>industrial(c))
  assert.deepEqual([c.pack,ship.hold,box],[{},{ironOre:4,ilmenite:3,titaniumOre:6},{copperOre:4,titaniumOre:2}])
  assert.throws(()=>cmd(c,'batch',{item:'ironOre',amount:3}))
  assert.throws(()=>cmd(c,'batch',{item:'copperOre',amount:4})) // No crafting from linked crates.
  cmd(c,'batch',{item:'ironOre',amount:4})
  cmd(c,'filter',{id:'miner',item:'ilmenite'})
  c.planet=0
  assert.equal(tickOutposts(c,1),true)
  assert.deepEqual(ship.hold,{titaniumOre:6})
  assert.deepEqual(site.intake,{ironOre:4,ilmenite:3,copperOre:4,titaniumOre:2})
  assert.equal(tickOutposts(c,1.49),false)
  tickOutposts(c,2)
  assert.equal(site.processed,2)
  c.state=JSON.parse(JSON.stringify(c.state))
  assert.ok(valid(c))
  assert.equal(tickOutposts(c,2),false)
  tickOutposts(c,5)
  const restored=c.state.sites[0]
  assert.equal(restored.processed,8)
  assert.deepEqual([restored.intake,restored.ready,box],[{},{},{iron:2,copper:2,titanium:4}])
  c.planet=7
  c.pack={iron:4,copper:1}
  cmd(c,'upgrade')
  assert.equal(restored.tier,1)
  assert.deepEqual([c.pack,box,ship.hold],[{},{},{titaniumOre:6}])
})

test('closed links, takeoff, a full store and a paused or damaged mill conserve stock',()=>{
  const {c,ship,box,site,mill}=setup()
  c.pack={iron:4,copper:2}
  industrial(c)
  ship.hold={ilmenite:2050}
  cmd(c,'filter',{id:'miner',item:'ilmenite'})
  link(c,'pad','off')
  assert.throws(()=>link(c,'pad','output'))
  assert.throws(()=>link(c,'pad','both'))
  tickOutposts(c,1)
  assert.equal(ship.hold.ilmenite,2050)
  link(c,'pad','input')
  ship.landed=false
  tickOutposts(c,2)
  assert.equal(ship.hold.ilmenite,2050)
  ship.landed=true
  box.titanium=999999
  tickOutposts(c,2.5)
  assert.deepEqual([ship.hold,site.intake,site.ready],[{ilmenite:2},{ilmenite:2047},{titanium:1}])
  assert.equal(postCanRemove(c.state,mill),false)
  cmd(c,'run')
  tickOutposts(c,200)
  cmd(c,'run')
  mill.hp=0
  tickOutposts(c,300)
  assert.equal(site.processed,1)
  mill.hp=100
  ship.landed=false
  box.titanium-=2
  tickOutposts(c,300.5)
  assert.deepEqual([box,site.ready,site.intake,ship.hold],[{titanium:999999},{},{ilmenite:2046},{ilmenite:2}])
  tickOutposts(c,900)
  assert.equal(site.processed,62) // Long stalls are capped at 60 additional recipes.
  assert.equal(site.ready.titanium,60)
  assert.ok(valid(c))
})

test('offline owners retain control of independent visit, build, spend and ship rights',()=>{
  const {c,crate,box,ship}=setup()
  box.iron=6
  ship.hold={stone:2}
  grant(c,'visit')
  const guest={...c,actor:'ben',pack:{}}
  assert.throws(()=>cmd(guest,'select')) // Private overrides a visit grant.
  cmd(c,'access',{access:'invited'})
  cmd(guest,'select')
  assert.equal(destination(c.state,c.modules,'ben').id,'base')
  assert.throws(()=>postBefore(guest,part(0,12)))
  grant(c,'build')
  assert.deepEqual(postBags(guest,'build'),[])
  grant(c,'spend')
  cmd(c,'cargo',{id:'miner',pilot:'ben'})
  // Keep only persisted permissions. The owner need not be in a live session.
  guest.state=structuredClone(c.state)
  guest.pilots=guest.pilots.filter(p=>p.id!=='ada')
  postBefore(guest,part(0,12))
  assert.deepEqual(postBags(guest,'build'),[ship.hold,box])
  assert.deepEqual(postBags(guest,'craft'),[ship.hold])
  assert.equal(postAccess(guest.state,crate,'ben','withdraw'),false)
  assert.equal(postAccess(guest.state,crate,'ben','operate'),false)
  assert.throws(()=>cmd(guest,'unload',{id:'miner',item:'stone',amount:1}))
  assert.throws(()=>cmd(guest,'filter',{id:'miner',item:'ilmenite'}))
  assert.throws(()=>cmd(guest,'rename',{name:'Other'}))
  c.state=guest.state
  grant(c,'visit')
  cmd(c,'cargo',{id:'miner',pilot:'ben'})
  assert.equal(destination(c.state,c.modules,'ben'),undefined)
  assert.deepEqual(postBags(guest,'build'),[box])
  assert.equal(postView(guest).ship,undefined)
  assert.deepEqual(ship.hold,{stone:2})
  cmd(c,'access',{access:'family'})
  assert.ok(destination(c.state,c.modules,'cy','base'))
  assert.equal(postAccess(c.state,crate,'cy','build'),false)
})

test('a manager may delegate only held rights and only near the beacon on foot',()=>{
  const {c,crate}=setup()
  grant(c,'manage')
  grant(c,'operate')
  const guest={...c,actor:'ben',pos:at(14)}
  grant(guest,'operate','cy')
  assert.equal(postAccess(c.state,crate,'cy','operate'),true)
  for(const right of ['build','manage','withdraw'])assert.throws(()=>grant(guest,right,'cy'))
  for(const pilot of ['ada','ben','absent'])assert.throws(()=>grant(guest,'operate',pilot))
  for(const outside of [{pos:at(14.01)},{seated:true},{planet:0}])
    assert.throws(()=>grant({...guest,...outside},'operate','cy'))
  assert.equal(postAccess(c.state,crate,'cy','operate'),true)
})

test('a chosen hold never falls back to another ship and transfers are atomic',()=>{
  const {c,ship}=setup()
  ship.hold={stone:4}
  const other={...ship,id:'scout',x:12,hold:{stone:40}}
  c.ships.push(other)
  assert.equal(postView(c).ship.id,'scout')
  cmd(c,'source',{id:'miner'})
  assert.equal(postBags(c,'craft')[0],ship.hold)
  ship.x=40.01
  assert.deepEqual(postBags(c,'craft'),[])
  ship.x=40
  ship.y=0
  const take=amount=>cmd(c,'unload',{id:'miner',item:'stone',amount})
  for(const n of [-1,0,.5,5])assert.throws(()=>take(n))
  c.pack.stone=999998
  assert.throws(()=>take(2))
  take(1)
  assert.deepEqual([c.pack.stone,ship.hold.stone,other.hold.stone],[999999,3,40])
  cmd(c,'source',{id:''})
  assert.equal(postView(c).ship.id,'scout')
})

test('coverage includes each exact tier radius and wraps the lunar meridian',()=>{
  const {c,box}=setup()
  box.iron=1
  c.pack={iron:18,copper:9,titanium:16}
  for(const r of [120,240,500]){
    if(r!==120)cmd(c,'upgrade')
    const edge=place(c,0,'edge-'+r,r)
    assert.ok(siteFor(c.state,edge))
    assert.ok(valid(c))
    assert.throws(()=>postBefore(c,part(0,r+.001)))
    assert.ok(!postBags(c,'build',at(r+.001)).includes(box))
  }
  assert.throws(()=>cmd(c,'upgrade'))
  const half=Math.PI*radii[7],west=at(-half+9),east=at(half-9)
  assert.ok(Math.abs(groundRange(west,east)-18)<1e-7)
  Object.assign(c.modules[0],west)
  assert.throws(()=>postBefore(c,{...part(13),...east}))
})

test('overlap requires a choice and cannot transfer a part from a different outpost',()=>{
  const {c,crate}=setup()
  assert.throws(()=>postBefore(c,part(13,19.99)))
  const second=place(c,13,'other',20)
  delete c.state.active.ada
  assert.equal(activeSite(c),undefined)
  assert.throws(()=>postBefore(c,part(0,12)))
  cmd(c,'choose',{id:'other'})
  assert.throws(()=>postBefore(c,crate))
  c.pos=at(20)
  assert.throws(()=>cmd(c,'link',{id:'other',part:'box',mode:'output'}))
  assert.equal(siteFor(c.state,crate).id,'base')
  assert.equal(postCanRemove(c.state,second),true)
  postRemove(c.state,second)
  c.modules.splice(c.modules.indexOf(second),1)
  assert.equal(activeSite(c).id,'base')
  assert.equal(c.state.selected.ada,undefined)
  assert.ok(valid(c))
})

test('checkpoint validation rejects stale links, wrong owners, invalid jobs and forged grants',()=>{
  const {c}=setup()
  c.pack={iron:4,copper:2}
  industrial(c)
  grant(c,'build')
  cmd(c,'filter',{id:'miner',item:'ilmenite'})
  cmd(c,'source',{id:'miner'})
  assert.ok(valid(c))
  for(const mutate of [
    s=>s.members.push('box'),s=>s.members.push('missing'),s=>s.owner='ben',
    s=>s.links.push(s.links[0]),s=>s.links[0].mode='invalid',s=>s.links[0].id='mill',
    s=>s.links.find(l=>l.id==='pad').mode='output',
    s=>s.mill='box',s=>s.ready={iron:2049},s=>s.ready={ironOre:2},s=>s.intake={iron:1},
    s=>s.intake={ilmenite:1.5},s=>s.clock=Infinity,s=>s.processed=-1,s=>s.tier=3,
    s=>s.grants.absent=['build'],s=>s.grants.ben.push('build'),s=>s.grants.ben=['owner'],
    (_,v)=>v.cargo[0].site='missing',(_,v)=>v.cargo[0].unload=['iron'],
    (_,v)=>v.cargo.push(v.cargo[0]),(_,v)=>v.source.ada='absent',(_,v)=>v.active.ada='missing',
    (_,v)=>v.selected.absent='base',(_,v)=>v.sites.length=0
  ]){
    const state=structuredClone(c.state)
    mutate(state.sites[0],state)
    assert.equal(valid({...c,state}),false,String(mutate))
  }
})

test('landing deck checks include the corners and cave guards protect supports, allowing deep tunnels',()=>{
  const pad=part(14),base=part(0),beacon=part(13)
  assert.ok(padTerrain(pad,()=>-2))
  for(const bad of [NaN,-2.01,.19])
    assert.equal(padTerrain(pad,(x,z)=>x===22&&z===-22?bad:0),false)
  for(const [m,half] of [[pad,22],[base,6],[beacon,1.6]]){
    const edge={...at(half+2,half+2,-6),w:2,d:2,h:2}
    assert.equal(undermines([m],edge),true)
    assert.equal(undermines([m],{...edge,y:-20}),false)
    assert.equal(undermines([m],at(half+3,0,-2),3),true)
    assert.equal(undermines([m],at(half+3.1,0,-2),3),false)
    assert.equal(undermines([{...m,hp:0}],edge),false)
  }
  assert.equal(undermines([part(2),part(3)],at()),false)
})
