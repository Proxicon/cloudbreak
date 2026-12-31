import {test} from 'node:test'
import assert from 'node:assert/strict'
import './fixture.mjs'
import {oasisInput} from '../src/oasis-input.js'

const {hotbar,defaultSlots,assignSlot,validSlots,cycleSlot}=await import('../src/shortcuts.ts')
const {kitIcon,partIcon}=await import('../src/kit-art.ts')
const {kitFooter,packPanel,oasisPanel,reminder}=await import('../src/kit-panels.ts')
const {items,materials}=await import('../src/industry.ts')
const {parts}=await import('../src/modules.ts')
const {specimens}=await import('../src/test-sites.js')

test('seven slots protect every seat action and move a shortcut without touching cargo',()=>{
  const defaults=defaultSlots(true,['Plasma'],true)
  assert.deepEqual(defaults,['gun0','','','excavator','build','helios',''])
  const slots=defaults.slice()
  assert.ok(assignSlot(slots,'root:oak',0))
  assert.deepEqual(slots,['root:oak','gun0','','excavator','build','helios',''])
  assert.ok(assignSlot(slots,'excavator',1))
  assert.equal(cycleSlot(slots,'root:oak',1,()=>true),'excavator')
  assert.equal(cycleSlot(slots,'excavator',-1,()=>true),'root:oak')
  assert.ok(assignSlot(slots,'root:fir',2))
  assert.ok(assignSlot(slots,'root:beech',6))
  assert.ok(!assignSlot(slots,'root:cedar',5))
  assert.ok(assignSlot(slots,'root:cedar',0))
  assert.ok(!assignSlot(slots,'',1))
  assert.ok(assignSlot(slots,'',0))
  assert.ok(validSlots(slots,defaults))
  assert.ok(!validSlots([...slots.slice(0,6),'gun0'],defaults))
  assert.ok(!validSlots([...slots.slice(0,6),'root:unlisted'],defaults))
  const vehicle=defaultSlots(false,['Twin pulse','Terrain cannon','Flame arc'],true)
  assert.deepEqual(vehicle,['gun0','gun1','gun2','excavator','','',''])
  assert.ok(!assignSlot(vehicle,'root:oak',4))
  assert.ok(!validSlots(slots,vehicle))
})

test('personal browser preferences survive seat changes, isolate pilots and reject malformed data',()=>{
  const saved=new Map()
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    setItem:(key,value)=>saved.set(key,value),getItem:key=>saved.get(key)
  }})
  try{
    const bar=hotbar('test')
    bar.profile('pilot','Pilot',['Plasma'],true)
    bar.assign('excavator',1)
    bar.profile('pilot','Kestrel',['Plasma'],true)
    assert.equal(bar.key('excavator'),4)
    bar.assign('excavator',6)
    bar.profile('pilot','Miner',['Fracture cannon'],true)
    assert.equal(bar.key('excavator'),4)
    bar.profile('peer','Pilot',['Plasma'],true)
    assert.equal(bar.key('excavator'),4)
    bar.profile('pilot','Pilot',['Plasma'],true)
    assert.equal(bar.key('excavator'),2)
    const rejoined=hotbar('test')
    rejoined.profile('pilot','Kestrel',['Plasma'],true)
    assert.equal(rejoined.key('excavator'),7)
    for(const key of saved.keys())saved.set(key,'[invalid]')
    rejoined.profile('pilot','Pilot',['Plasma'],true)
    assert.equal(rejoined.key('excavator'),4)
  }finally{delete globalThis.localStorage}
})

test('item, species and part icons are local, and inventory counts come from the displayed bag',()=>{
  const art=[...Object.keys(items).map(kitIcon),...specimens.tree.map(id=>kitIcon('root:'+id))]
  for(const mat of Object.keys(materials)){
    const variants=parts.map((_,k)=>partIcon(k,mat))
    assert.equal(new Set(variants).size,parts.length)
    art.push(...variants)
  }
  for(const icon of art){
    assert.match(icon,/^<svg.*<path.*<\/svg>$/)
    assert.doesNotMatch(icon,/undefined|NaN|href=/)
  }
  const slots=defaultSlots(true,['Plasma'],true)
  assignSlot(slots,'root:oak',1)
  const loadout={label:'On foot',slots,tools:{build:'Build',excavator:'Excavator'}}
  const stock={stone:2245},hold={granite:4},oasis={pack:80,roots:{oak:3}}
  const pack=packPanel(stock,hold,loadout,oasis,false,'root:oak')
  assert.match(pack.left,/×2,245/)
  assert.match(pack.left,/Oak root.*×3/)
  assert.match(pack.detail,/Select to plant/)
  const cargo=packPanel(stock,hold,loadout,oasis,true,'')
  assert.doesNotMatch(cargo.left,/Oak root|Stone/)
  assert.match(cargo.left,/Granite.*×4/)
  const footer=kitFooter(loadout,stock,{},'root:oak')
  assert.match(footer,/Oak root.*<em>0<\/em>/)
  assert.equal((footer.match(/data-slot=/g)??[]).length,7)
})

test('the First Oasis reminder is optional, honours rebinding and escapes crew names',()=>{
  const crews=[{pilot:'peer',name:'Fern <crew>'}]
  const {right}=oasisPanel({crews},7,1)
  assert.match(right,/Hold 7/)
  assert.match(right,/Fern &lt;crew>/)
  assert.match(right,/Start my checklist/)
  const activity={counts:[2,7600,1,4,2],pin:1,leader:'peer'}
  assert.equal(reminder(activity),'First Oasis · Bring 5,000 L of water · 5,000 L / 5,000 L')
  assert.match(oasisPanel({activity,crews},7,1).right,/Hide reminder/)
  assert.equal(reminder({...activity,pin:null}),'')
})

test('E taps never also pump, and a hold cannot be redirected when the nearest target changes',t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const events=[],source={pack:0,refill:{target:'parked'}}
  const input=oasisInput({read:()=>source,active:()=>true,send:(action,data)=>events.push([action,data.target])})
  const use={act:()=>events.push('tap')}
  input.downE(use)
  input.upE()
  input.downE(use)
  t.mock.timers.tick(350)
  t.mock.timers.tick(200)
  source.refill.target='other'
  t.mock.timers.tick(200)
  input.upE()
  input.downE(use)
  input.clear()
  t.mock.timers.tick(400)
  input.upE()
  assert.deepEqual(events,['tap',['refill','parked'],['refill','parked'],['release',undefined]])
})

test('one press starts a single pump lease and releasing the other button leaves it running',t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const events=[],state={pack:25}
  const input=oasisInput({read:()=>state,active:()=>true,aim:()=>({pitch:-.6}),
    send:(action,data)=>events.push([action,data.mode??data.pitch])})
  input.start('pump',2,{mode:'pour'})
  input.start('pump',0,{mode:'fill'})
  t.mock.timers.tick(1000)
  input.end(0)
  assert.deepEqual(events,[['pump','pour']])
  input.end(2)
  input.start('spray',2)
  state.pack=0
  t.mock.timers.tick(200)
  state.pack=250
  t.mock.timers.tick(200)
  assert.deepEqual(events,[['pump','pour'],['pump','stop'],['spray',-.6],['release','spray']])
})
