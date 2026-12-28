import assert from 'node:assert/strict'
import {test} from 'node:test'
import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
registerHooks({
  resolve(s,c,next){
    if(c.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
    return next(s,c)
  },
  load(url,c,next){
    if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
    return next(url,c)
  }
})
// Compile both branches in this disposable test process. No release build,
// existing database, user name or user credential is involved.
globalThis.__CLOUDBREAK_DEBUG__=true
delete process.env.CLOUDBREAK_DEBUG
const {Game,firstWorld}=await import('../server/game.mjs')
delete globalThis.__CLOUDBREAK_DEBUG__
const release=await import('../server/industry.mjs?disabled')
const {cutterPose}=await import('../src/cutter.ts')
const {items}=await import('../src/industry.ts')
const {validProspect}=await import('../src/prospect-save.ts')
const {validBelt}=await import('../src/asteroids.js')
const {suggestions}=await import('../src/development.ts')
function fixture(){
  const g=new Game(firstWorld()),w=g.world(0),p=g.create('Sampler','#72e3cc',0)
  g.connect(p.id)
  let seq=0
  function send(line,opts={}){
    const message={op:'development',seq:++seq,cmd:String(seq).padStart(32,'0'),rev:g.s.industry.rev,seat:null,planet:0,line,...opts}
    g.action(p.id,message)
    return message
  }
  function move(x,z){Object.assign(p,{x,y:w.terrain.height(x,z),z,yaw:0,vy:0})}
  return {g,w,p,send,move}
}

test('one grant per request, bounded quantities and no grants from stale clients in a release',()=>{
  const {g,w,p,send}=fixture()
  const rows=suggestions()
  for(const id of Object.keys(items))assert(rows.some(r=>r.text==='give '+id+' '))
  const {cmd,rev}=send('give ironOre 50')
  send('give ironOre 50',{cmd,rev})
  assert.deepEqual(p.stock,{ironOre:50})
  assert.equal(g.s.industry.rev,rev+1)
  for(const line of ['give ironOre','give ironOre -1','give ironOre 0','give ironOre 3.2',
    'give ironOre 1e5','give ironOre 999999','give ironOre 1 extra','give __proto__ 1','spawn tree 1',null])
    assert.throws(()=>send(line))
  assert.throws(()=>send('give ironOre 5',{planet:2}),/Planet/)
  assert.throws(()=>send('give ironOre 5',{rev}),/changed/)
  const msg={op:'development',line:'give ironOre 50',cmd:'a'.repeat(32),rev:g.s.industry.rev,planet:0}
  assert.throws(()=>release.industryAction(g,w,p,msg,g.active.get(p.id)),/disabled/)
  assert.deepEqual(p.stock,{ironOre:50})
})

test('spawned roots, mineral faces and formation ledgers survive reconstruction and are harvestable',()=>{
  const {g,w,p,move,send}=fixture()
  move(-1100,-670)
  send('spawn tree oak')
  send('spawn rock ironOre')
  move(-300,-450)
  send('spawn formation gate')
  const save=w.prospect.save()
  assert(validProspect(save))
  const [tree,rock,formation]=save.specimens
  assert.equal(validProspect({...save,specimens:[tree,tree]}),false)
  assert.equal(validProspect({...save,specimens:[{...rock,name:'alloy'}]}),false)
  const fresh=new Game(g.snapshot()).world(0).prospect
  assert(fresh.formations(formation.x,formation.z,4).some(f=>f.x===formation.x&&f.z===formation.z))
  for(const site of [tree,rock]){
    let result
    for(let i=0;i<10;i++){
      const treeTarget=site===tree
      const pos=treeTarget?{...site,z:site.z+3,y:site.y+2}:{...site,y:site.y+6}
      const hit=fresh.target(cutterPose('Pilot',pos,0,treeTarget?0:-Math.PI/2),i)
      assert.equal(hit?.item,treeTarget?'hardwood':'ironOre')
      result=fresh.strike(hit,i)
      if(result.finished)break
    }
    assert(result.finished&&result.amount>0)
  }
  assert(validProspect(fresh.save()))
})

test('ship and orbital spawns keep a pending construction order and use regular save data',()=>{
  const {g,p,send}=fixture()
  const yard=g.s.industry.yard??={version:1,orders:{},holds:{}}
  yard.orders[p.id]={iron:2}
  send('spawn miner')
  assert.deepEqual(yard.orders[p.id],{iron:2})
  assert.equal(Object.values(g.s.fleet).filter(v=>v.miner&&v.owner===p.id).length,1)
  assert.throws(()=>send('spawn asteroid giant iridium'),/22 km/)
  p.y=23000
  send('spawn asteroid giant iridium')
  assert(validBelt(g.s.asteroids))
  assert.equal(g.s.asteroids.extra[0].item,'iridium')
  assert.throws(()=>send('spawn asteroid giant iridium'),/open space/)
})
