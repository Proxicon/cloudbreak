import assert from 'node:assert/strict'
import {test} from 'node:test'
import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import {Support} from '../server/support.mjs'
import {freshGeology} from '../src/geology.js'

registerHooks({
  resolve(s,ctx,next){
    if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
    return next(s,ctx)
  },
  load(url,ctx,next){
    if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
    return next(url,ctx)
  }
})
const {TerrainData}=await import('../src/terrain-data.ts')
const {Game,firstWorld}=await import('../server/game.mjs')
const {Land,planet}=await import('../server/land.mjs')

test('Home shares raw terrain corners while edits, alternate generators and replacement geology stay live',t=>{
  const d=new Land(planet(0,2841),{mirror:true}).terrain
  const ref=new TerrainData(d.seed,d.home)
  const raw=t.mock.method(TerrainData.prototype,'raw')
  const initial=d.raw(1280,1548)
  assert.equal(d.raw(1280,1548),initial)
  assert.equal(raw.mock.callCount(),1)
  raw.mock.restore()
  for(const [x,z] of [[1280,1548],[-804,460],[.125,-.5],[-9216,-8448],[9216,8448],[9220,8448]]){
    for(const flags of [[],[true],[false,true],[false,false,true],[]])
      assert.equal(d.raw(x,z,...flags),ref.raw(x,z,...flags))
  }
  for(const terrain of [d,ref]){
    terrain.deform(1280,1548,9,6)
    terrain.deform(1280,1548,12,0,[1284,1548,17.5,13.25])
  }
  assert.equal(d.height(1280,1548),17.5)
  assert.equal(d.height(1282,1549),ref.height(1282,1549))
  assert.equal(d.raw(1280,1548),initial)
  for(const terrain of [d,ref])terrain.restoreGeology({...freshGeology(),version:0})
  assert.notEqual(d.raw(1280,1548),initial)
  assert.equal(d.raw(1280,1548),ref.raw(1280,1548))
})

test('indexed crater checks preserve full-scan collapse order and include the exact outer edge',()=>{
  function scene(distant){
    const support=new Support({height:()=>12})
    // Two disconnected caps in reverse spatial order. The second is
    // exactly radius + 9 metres from the impact centre.
    for(const x of [2,-3]){
      support.record([x,0,-1])
      for(const [i,k] of [[1,0],[-1,0],[0,1],[0,-1]])
        for(const y of [1,2])support.record([x+i,y,-1+k])
    }
    for(let i=0;i<distant;i++)support.record([i+400,-11,200])
    return support
  }
  const impact={x:8,z:-2,radius:9}
  const expected=scene(0).loose(null,impact)
  assert.deepEqual(expected.falls.map(c=>c.x),[10,-10])
  const large=scene(4096)
  const values=large.columns.values.bind(large.columns)
  let visited=0
  large.columns.values=function*(){for(const col of values()){visited++;yield col}}
  assert.deepEqual(large.loose(null,impact),expected)
  assert.equal(visited,0,'no iteration over remote shafts')
})

test('two held excavators and repeated bank cuts match uncached terrain and water',()=>{
  function run(reference){
    const game=new Game(firstWorld()),land=game.world(0)
    if(reference)land.terrain.raw=TerrainData.prototype.raw
    const crew=[0,1].map(i=>{
      const p=game.create('Pilot '+i,'#ff7755',i),x=807,z=480+8*i
      game.connect(p.id)
      Object.assign(p,{x,z,y:land.floor(x,z),yaw:Math.PI/2})
      const act=(op,data={})=>game.action(p.id,{op,seq:game.active.get(p.id).seq+1,seat:null,planet:0,...data})
      act('resume')
      return act
    })
    const contacts=[]
    for(let tick=0;tick<40;tick++){
      for(const act of crew)act('input',{yaw:Math.PI/2,pitch:-.68,move:.4,strafe:0,lift:0,cut:true})
      if(tick%16===8)crew[1]('dig')
      game.step()
      for(const c of game.cutters)if(c.contact&&c.hitTick===game.s.tick)contacts.push([tick,c.strike])
    }
    assert.equal(contacts.filter(([tick])=>tick===0).length,2)
    assert.equal(land.p.changes.length,2)
    assert(land.flow.wetCount>0)
    return {contacts,caves:land.p.caves,ramps:land.p.ramps,flood:land.flow.snapshot(),edits:land.terrain.edits}
  }
  assert.deepEqual(run(false),run(true))
})
