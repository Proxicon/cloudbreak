import assert from 'node:assert/strict'
import {q} from './fixture.mjs'
import {MOON,BELT,lunarAim,MOON_SEED,validLunar} from '../src/lunar.js'

const {cutterPose}=await import('./qa-cutter.mjs')
const {followHarvest}=await import('./qa-harvest.mjs')
const t=q.trip,p=q.navigation.player
function step(n,...codes){
  const keys=new Set(codes)
  for(let i=0;i<n;i++){t.step(.05,keys);q.syncBay()}
}
function look(to){
  const aim=lunarAim(t.planet,t.ship,0,0,t.state.lunar,to)
  t.state.view=t.state.yaw=aim.yaw
  t.state.pitch=Math.min(1.55,aim.pitch)
}
function reload(){
  const save=structuredClone(q.snapshot())
  assert.equal(q.checkpointIssue(save),'')
  q.restore(save)
  return save
}
function fly(){
  for(let n=0;t.state.lunar&&!t.state.lunar.paused&&n<2200;n++)step(1)
  assert.equal(t.state.lunar,null)
  assert.equal(t.state.flight,'hover')
  assert.ok(p.distanceTo(t.ship)<1)
}
q.reset(2841)
t.board()
t.ship.set(0,BELT,0)
Object.assign(t.state,{flight:'cruise',velocity:185})
look(MOON)
step(18)
assert.equal(t.state.lunar,null)
t.look(.5,0);step(1)
assert.equal(t.lunarLock,0)
look(MOON);step(22)
assert.equal(t.state.lunar.leg,'cross')
step(580)
t.key('KeyF')
assert.equal(t.state.lunar.paused,true)
const saved=t.state.lunar.meters
assert.ok(saved>54000&&saved<62000)
step(20)
const checkpoint=reload()
assert.ok(validLunar(t.state.lunar))
assert.equal(t.state.lunar.meters,saved)
checkpoint.expedition.lunar.meters=-2
assert.ok(q.checkpointIssue(checkpoint))
look(0);t.key('KeyF');step(20)
assert.ok(t.state.lunar.meters<saved)
t.key('KeyF');look(MOON);t.key('KeyF')
fly()
assert.equal(t.planet,MOON)
assert.equal(t.state.visit.seed,MOON_SEED)
assert.ok(Math.abs(t.ship.y-q.bed(0,0)-1500)<.01)
t.key('KeyT')
assert.equal(t.menu,'')
reload()
t.key('KeyV')
for(let i=0;i<1800&&t.descending;i++)step(1)
assert.equal(t.state.flight,'park')
t.key('KeyE')
assert.equal(t.state.ride,'')
reload()
t.key('KeyE')
assert.equal(t.state.ride,'ship')
step(14,'Space')
assert.equal(t.state.flight,'hover')
// Work part of a natural seam. Keep this test on the same expedition and
// the same hull through Home, a second lunar visit and unattended recall.
const site=q.valley.prospect.deposits(2,-90,0).find(d=>d.id==='0,-2')
t.ship.set(2,site.y+25,-90)
step(1)
let pulse
for(let i=0;i<12&&!q.industry.hold.ilmenite;i++){
  const pose=cutterPose('Kestrel',t.ship,0,-Math.PI/2)
  if(pulse)assert.equal(followHarvest(pose,pulse,0),'ready')
  const hit=q.valley.prospect.target(pose,0)
  assert.equal(hit?.item,'ilmenite')
  assert.equal(q.industry.cut(pose,!pulse,true,hit),'cut')
  pulse=pose.harvest
}
const haul=q.industry.hold.ilmenite
assert.ok(haul>0&&haul<site.patches.reduce((n,part)=>n+part.amount,0))
const remaining=structuredClone(q.valley.prospect.save().ore)
assert.ok(remaining.length>0)
const checkHaul=()=>{
  assert.equal(q.industry.hold.ilmenite,haul)
  assert.equal(q.industry.stock.ilmenite,undefined)
}
checkHaul()
reload()
checkHaul()
look(0);t.key('KeyF')
fly()
assert.equal(t.planet,0)
assert.equal(t.ship.y,BELT)
reload()
checkHaul()
// Drop over the Home river just before departure. Check the active solver
// 60 m upstream, outside a rain edit but inside the delayed blast.
t.ship.set(660,BELT,0)
q.valley.displace(660,0,0,.01)
assert.ok(q.valley.homeLevel(640,-56)>-1)
t.state.deep=true
t.drop()
look(MOON);t.key('KeyF')
for(let n=0;n<1400&&t.planet===0;n++)step(1)
assert.equal(t.planet,MOON)
assert.equal(t.state.charges.length,1)
fly()
assert.equal(t.state.charges.length,0)
const craterWater=q.valley.homeLevel(640,-56)
assert.ok(craterWater>-160&&craterWater<-55)
assert.deepEqual(q.valley.prospect.save().ore,remaining)
checkHaul()
t.key('KeyV')
for(let i=0;i<1800&&t.descending;i++)step(1)
t.key('KeyE')
t.key('KeyY')
assert.equal(t.planet,0)
assert.equal(q.valley.homeLevel(640,-56),craterWater)
assert.ok(q.valley.bedAt(640,-56)<craterWater)
assert.equal(t.state.sky.shipPlace,MOON)
t.key('KeyC')
step(500);reload()
const left=t.state.lunarRecall.meters
assert.ok(left>48000&&left<72000)
assert.ok(Math.abs(t.ship.y-BELT-left)<.01)
t.key('KeyC')
assert.equal(t.state.lunarRecall.meters,left)
step(850)
assert.equal(t.state.lunarRecall,null)
assert.equal(t.state.sky.shipPlace,0)
assert.equal(t.state.flight,'park')
reload()
checkHaul()
console.log('Solo Moon flight, partial seam, recovery, save and recall passed with',haul,'ilmenite')
process.exit(0)
