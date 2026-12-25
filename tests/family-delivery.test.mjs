import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {distributor} from '../server/pressure-pool.mjs'
import {receipts} from '../server/receipts.mjs'
import {receiveWater} from '../src/crew-water.js'
import {localDrive} from '../src/crew-drive.js'
import {nearby,receiveNearby} from '../src/fluid-link.js'
import {PlanetFluids} from '../src/planet-fluids.js'
import {Game,firstWorld} from '../dist-server/index.mjs'

test('joining two galleries does not restart an unrelated pressure volume',()=>{
 const lanes=Array.from({length:3},()=>({ids:[]}))
 const send=distributor(lanes)
 const rows=Array.from({length:10000},(_,i)=>[i,0,0,2])
 rows.push([0,0,30,1],[2,0,30,2])
 send(rows)
 rows.push([1,0,30,-10000])
 const {updates}=send(rows)
 assert.equal(updates[0].reset,false)
 assert.equal(updates[0].runs,undefined)
 assert.equal(lanes[0].ids.length,10000)
 assert.equal(updates[1].reset,true)
 assert.equal(updates[2].reset,true)
 assert.deepEqual(lanes[1].ids,[10000,10001,10002])
 assert.equal(lanes[2].ids.length,0)
})

test('part credit is distinct from acceptance of a complete version',()=>{
 const w=receipts()
 const a=w.send(8192,false)
 assert(!w.ack(a,a,true))
 assert(w.ack(a,0,true))
 const b=w.send(8192,true)
 assert(!w.ack(a,b,true))
 const c=w.send(60*1024,true)
 assert(!w.available(true))
 assert(w.ack(c,c,true))
 assert.equal(w.bytes,0)
 assert(!w.ack(b,b,true))
 const stale=w.send(10);w.clear()
 assert(w.send(10)>stale)
 assert(!w.ack(stale,stale,true))
})

test('partial layout, wrong base and missing part recover on a new map',()=>{
 const r=receiveWater(),p={y:0}
 const part={waterPart:'{"waterHeads":[',waterVersion:1,waterIndex:0,waterBase:0,waterUpdate:1}
 const end={waterPart:'2],"waterVersion":1}',waterEnd:true,waterVersion:1,waterIndex:1,waterBase:0,waterUpdate:2}
 assert.equal(r(part,p).applied,0)
 assert.equal(r({...end,waterIndex:2},p),false)
 assert.equal(r({...part,streamReset:true},p).applied,0)
 assert.equal(r({...end},p).applied,2)
 assert.equal(r({waterBase:1},p),false)
 assert.equal(r({fluidBase:1},p),false)
 assert.equal(r({map:{},waterBase:0,fluidBase:0},p).local,0)
 assert.equal(r(end,p),false)
})

test('the far edge survives a snapped origin and velocity-only changes preserve links and saved rows',()=>{
 const a=new PlanetFluids({},4,44000),b=new PlanetFluids({},4,44000),ws={}
 const s=a.rock.add(402,2,5,12,false,1)
 a.rock.add(406,2,5,12,false,1)
 const sync=x=>receiveNearby(b,nearby(a,ws,{x,z:2},false,1))
 sync(47)
 const ref=b.rock.layers[0]
 assert.equal(ref.links.length,1)
 s.u=1.5;s.v=-.1;sync(47)
 assert.equal(ref,b.rock.layers[0])
 assert.equal(ref.u,1.5);assert.equal(ref.v,-.1)
 assert.equal(a.rock.rows()[0].length,8)
 sync(49)
 assert.equal(b.rock.layers.length,2)
 sync(1600)
 assert.equal(b.rock.layers.length,0)
})

test('a crowded shore sends bounded patches and eventually delivers the outer ring',()=>{
 const a=new PlanetFluids({height:()=>1,raw:()=>1},6,44000)
 const b=new PlanetFluids({},6,44000),ws={melt:receipts()}
 for(let j=-30;j<=30;j++)for(let i=-30;i<=30;i++)a.ensure(i*4+2,j*4+2)
 for(let t=0;t<40&&b.water.size!==a.water.size;t++){
  const packet=nearby(a,ws,{x:0,z:0},false,1)
  assert(JSON.stringify(packet).length<32768)
  receiveNearby(b,packet)
 }
 assert.equal(a.water.size,b.water.size)
 assert.equal(ws.liquid.waiting.size,0)
})

const drive={move:1,strafe:0,yaw:0,pitch:0,lift:0,boost:false}
test('fixed tick application and the leading edge survive a tap released before the tick',()=>{
 const game=new Game(firstWorld()),p=game.create('Fixture','#6688ab',0)
 game.connect(p.id)
 game.action(p.id,{op:'resume',seq:1})
 game.action(p.id,{op:'input',seq:2,...drive,cut:true})
 game.action(p.id,{op:'input',seq:3,...drive,cut:false})
 assert.equal(game.frame(p.id).ack,3)
 assert.equal(game.frame(p.id).applied,undefined)
 game.step()
 const f=game.frame(p.id)
 assert.equal(f.applied.seq,3)
 assert.equal(f.applied.tick,f.tick)
 assert.equal(f.cutters[0].press,2)
 game.step()
 assert.equal(game.frame(p.id).cutters.length,0)
})

test('next frame motion and beam predict no impact, respect walls and reset on handover',()=>{
 const driver=localDrive(),p={id:1,x:0,y:0,z:0,planet:0},m={pos:new Vector3()}
 const moving=new Map([[1,m]]),f={tick:2,planet:0,cutters:[]}
 driver.observe(f,p)
 driver.input(4,{...drive,cut:true},100)
 const draw=(at,open)=>driver.draw(at,.016,f,p,null,moving,()=>open,()=>({}))
 const preview=draw(116,true)
 assert(m.pos.z<0)
 assert(preview[0].preview&&!preview[0].contact)
 assert.equal(p.z,0)
 draw(132,false)
 assert.equal(m.pos.z,0)
 f.applied={seq:4,tick:2}
 f.cutters=[{id:1,press:4,contact:true,hitTick:2}]
 driver.observe(f,p)
 assert.deepEqual(draw(148,true),f.cutters)
 assert.equal(driver.stats.depth,0)
 driver.input(5,drive,150)
 f.cutters=[]
 driver.observe(f,{...p,seat:2},{epoch:2,driver:3})
 assert.deepEqual(draw(164,true),[])
 assert.equal(driver.stats.depth,0)
})
