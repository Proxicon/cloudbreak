import assert from 'node:assert/strict'
import {test} from 'node:test'
import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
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
const {actionSave,cursors,recoverActions}=await import('../server/action-save.mjs')
const {cutterPose}=await import('../src/cutter.ts')
const {harvestTicks}=await import('../src/harvest.ts')
const {MAX_STACK}=await import('../src/industry.ts')

// Ordinary, unmodified resources on the home seed. The player faces the
// lower trunk or the nearest face of the large surface deposit.
const sites=[
  {name:'Scots pine',item:'timber',health:3,x:-384.171665,z:279.978258,pitch:-.082973},
  // Patch 3 is buried below the hillside. The six exposed patches are in reach.
  {name:'large granite',item:'granite',health:5,x:-1454,z:-114,pitch:-.15,visible:[0,1,2,4,5,6]}
]
function onFoot({x,z,pitch,item,health}){
  const g=new Game(firstWorld()),w=g.world(0),p=g.create('Cutter','#bb8855',0)
  g.connect(p.id)
  let seq=0
  const act=(op,data)=>g.action(p.id,{op,seq:++seq,seat:null,planet:0,...data})
  act('resume')
  Object.assign(p,{x,z,y:w.terrain.height(x,z),yaw:0,vy:0})
  const target=()=>w.prospect.target(cutterPose('Pilot',p,0,pitch),g.s.tick/20)
  const hit=target()
  assert.equal(hit?.item,item)
  assert.equal(hit.health,health)
  const input=data=>act('input',{move:0,strafe:0,lift:0,yaw:0,pitch,cut:false,...data})
  function click(){
    input({cut:true,cutYaw:0,cutPitch:pitch,harvestOnly:true,lockHarvest:hit.id,lockKind:hit.kind})
    const press=seq
    input() // complete mouse-up before the first server step
    return press
  }
  return {g,w,p,target,hit,input,click,act}
}

for(const site of sites)test('one click finishes '+site.name+' through a delayed steering packet',()=>{
  const {g,w,p,hit,input,click,target}=onFoot(site)
  const base=structuredClone(g.s),offsets=cursors(base),press=click()
  // Pause steering for 500 ms when the next two hits are still owed. This
  // exceeds the movement timeout while the pilot is still connected.
  const pause=(hit.health-3)*harvestTicks
  const deposit=site.visible&&w.prospect.deposits(p.x,p.z,24).find(b=>hit.id.startsWith(b.id+'#'))
  const faces=new Map(site.visible?site.visible.map(i=>[deposit.id+'#'+i,deposit.patches[i]]):[[hit.id,hit]])
  const receipts=new Set()
  const maxTicks=[...faces.values()].reduce((n,f)=>n+f.max,0)*harvestTicks
  let saved,earned=0
  for(let t=0;t<maxTicks;t++){
    if(t>0&&(t<=pause||t>=pause+10))input()
    const dirty=g.step()
    if(t===pause)assert.equal(target()?.health,2)
    const beam=g.frame(p.id).cutters.find(c=>c.id===p.id)
    assert.ok(beam?.harvest,'beam dropped at tick '+g.s.tick)
    const h=beam.harvest
    if(t<hit.health*harvestTicks)assert.equal(h.id,hit.id)
    assert.ok(faces.has(h.id),'left the original resource at tick '+g.s.tick)
    assert.equal(h.finished,t>=maxTicks-harvestTicks)
    assert.equal(beam.press,press)
    if(t%harvestTicks===0){
      assert.equal(beam.hitTick,g.s.tick)
      assert.ok(dirty,'each hit must be committed')
      saved=structuredClone(actionSave(g,offsets))
      if(h.health===1){
        assert.ok(!receipts.has(h.id),'duplicate payment for '+h.id)
        receipts.add(h.id)
        earned+=faces.get(h.id).amount
      }
    }
    assert.deepEqual(p.stock,earned?{[site.item]:earned}:{})
  }
  assert.deepEqual(receipts,new Set(faces.keys()))
  for(let i=0;i<2*harvestTicks;i++){
    input()
    g.step()
    assert.equal(g.cutters.length,0)
  }
  assert.deepEqual(p.stock,{[site.item]:earned})
  assert.equal(w.cells.size,0)
  const resumed=new Game(recoverActions(base,saved))
  assert.deepEqual(resumed.s.players[p.id].stock,p.stock)
  const state=resumed.world(0).p.prospect
  if(deposit)assert.deepEqual(state.ore.find(m=>m.i===deposit.i&&m.k===deposit.k)?.wear,[5,4,4,0,4,4,4])
  else assert.ok(state.trees.find(t=>t.id===hit.id)?.cut)
  assert.equal(resumed.active.size,0)
})

test('a full pack blocks the last strike without losing the resource',()=>{
  const {g,p,hit,target,input,click}=onFoot(sites[0])
  p.stock.timber=MAX_STACK
  click()
  for(let i=0;i<=(hit.health-1)*harvestTicks;i++){input();g.step()}
  assert.equal(g.cutters[0]?.blocked,'Inventory full')
  assert.equal(target()?.health,1)
  assert.equal(p.stock.timber,MAX_STACK)
  p.stock.timber-=hit.amount
  for(let i=0;i<harvestTicks;i++){input();g.step()}
  assert.equal(target()?.health,1)
  click()
  for(let i=0;i<2*harvestTicks;i++){input();g.step()}
  assert.equal(p.stock.timber,MAX_STACK)
  assert.notEqual(target()?.id,hit.id)
})

test('stale movement still stops and disconnect ends a locked cut',()=>{
  const {g,p,input,click,hit,target,act}=onFoot(sites[0])
  click()
  input({move:.1})
  for(let i=0;i<harvestTicks;i++)g.step()
  const stopped=p.z
  assert.ok(stopped<sites[0].z)
  g.step()
  assert.equal(p.z,stopped)
  assert.equal(g.cutters[0]?.harvest?.id,hit.id)
  assert.equal(target()?.health,1)
  g.disconnect(p.id)
  for(let i=0;i<harvestTicks;i++)g.step()
  g.connect(p.id)
  act('resume')
  for(let i=0;i<harvestTicks;i++){input();g.step()}
  assert.equal(target()?.health,1)
  assert.deepEqual(p.stock,{})
  assert.equal(g.cutters.length,0)
})
