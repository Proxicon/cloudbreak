import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {distributor} from '../server/pressure-pool.mjs'
import {receipts,snapshotWriter} from '../server/receipts.mjs'
import {surfaceLink,waterStream} from '../server/water-link.mjs'
import {basin,cell} from '../src/flow.ts'
import {receiveWater} from '../src/crew-water.js'
import {localDrive} from '../src/crew-drive.js'
import {nearby,receiveNearby} from '../src/fluid-link.js'
import {PlanetFluids} from '../src/planet-fluids.js'
import {Game,firstWorld} from '../dist-server/index.mjs'

test('a slow snapshot writer sends only the latest pose and retains a requested full sync',()=>{
  const writes=[],encoded=[]
  const ws={readyState:1,bufferedAmount:0,send(data,options,done){writes.push({data,done})},
    terminate(){this.readyState=3}}
  let tick=0
  const publish=snapshotWriter(ws,full=>{
    encoded.push(tick)
    return {tick,full}
  },()=>0)
  publish(true)
  for(tick=1;tick<=200;tick++)publish(tick===90)
  // The map and the pose can both change after the last tick was requested.
  assert.deepEqual(encoded,[0])
  assert.equal(writes.length,1)
  writes.shift().done()
  assert.deepEqual(writes[0].data,{tick:201,full:true})
  tick++
  publish()
  writes.shift().done()
  assert.deepEqual(writes[0].data,{tick:202,full:false})
  publish()
  ws.readyState=3
  writes.shift().done()
  assert.deepEqual(encoded,[0,201,202])
  assert.equal(writes.length,0)
})

test('only small waiting corrections bypass slow compression within the byte budget',()=>{
  let at=0,size=16384,complete
  const writes=[]
  const ws={readyState:1,bufferedAmount:0,send(data,options,done){
    writes.push(options.compress)
    complete=done
  }}
  const publish=snapshotWriter(ws,()=>'x'.repeat(size),()=>at)
  function next(ms,full=false){publish(full);at+=ms;complete()}
  publish()
  next(40) // On time.
  next(100) // One plain correction. Next allowance at 390 ms.
  next(10)
  next(100) // Too soon to bypass compression.
  size=16385
  next(200) // Too large.
  size=1024
  next(100,true) // Requested full snapshot.
  next(100)
  assert.deepEqual(writes,[true,true,false,true,true,true,true,false])
})

test('a failed snapshot write closes only its own connection',()=>{
  let closed=0,sent=0,complete
  const ws={readyState:1,bufferedAmount:0,send(data,options,done){sent++;complete=done},
    terminate(){closed++;this.readyState=3}}
  const publish=snapshotWriter(ws,()=>1)
  publish()
  publish()
  complete(new Error('write failed'))
  assert.equal(closed,1)
  assert.equal(sent,1)
})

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

test('a live front overtakes an unfinished bank without stale depth replay',()=>{
 const flow=basin(()=>0),land={flow,p:{changes:[]},spills:[]}
 const send=surfaceLink(),cells=[],seen=new Map()
 for(let i=0;i<5000;i++)cells.push(cell(i%100*4,Math.floor(i/100)*4),1)
 flow.restore({ticks:1,cells,sources:[],version:1})
 function receive(tick,x=0){
  const f={tick}
  send(f,land,{x,z:0},tick===0,true)
  for(let i=0;i<f.flood?.cells.length;i+=2)seen.set(f.flood.cells[i],f.flood.cells[i+1])
  return f.flood
 }
 receive(0)
 assert(seen.size<5000)
 const near=cell(0,0),next=cell(396,0)
 assert.equal(seen.get(near),1)
 assert(!seen.has(next))
 flow.receive({ticks:2,cells:new Float64Array([near,0,next,3]),inflow:0,outflow:0})
 assert.equal(receive(2).ticks,2)
 assert.equal(seen.get(near),0)
 receive(4,396)
 assert.equal(seen.get(next),3)
 for(let t=5;t<60;t++){
  const packet=receive(t,396)
  if(packet)assert(packet.cells.length<=480)
  assert.equal(seen.get(near),0)
  assert.equal(seen.get(next),3)
 }
 assert.equal(seen.size,5000)
})

test('continuous excavation cannot starve a fragmented pressure layout or the surface',()=>{
 const send=waterStream(),read=receiveWater(),credit=receipts()
 const caves=Array.from({length:5000},(_,i)=>[i%100,0,Math.floor(i/100),i%2+.25])
 const p={revision:1,caves,changes:[]},pilot={x:0,y:0,z:0}
 const flow={ticks:0,nearby:()=>({cells:[cell(0,0),flow.ticks],ticks:flow.ticks}),
  depthAt:k=>k===cell(0,0)?flow.ticks:undefined}
 const land={p,flow,spills:[],knownHeads:new Uint8Array(caves.length).fill(1),wetRevision:1,appended:0}
 let parts=0,surface=0,complete=false
 for(let tick=1;tick<=40;tick++){
  flow.ticks=tick
  const frame={tick}
  if(tick%3===0){
   frame.caveOnly=true
   frame.map={revision:++p.revision};frame.editOffset=0
   caves.push([1,-tick,0,-10000])
   land.appended++
  }
  send(frame,land,pilot,false,true)
  if(!frame.waterPart&&!frame.flood)continue
  assert(!frame.waterDiscard)
  if(frame.waterPart)assert.equal(frame.waterIndex,parts++)
  if(frame.flood&&parts)surface++
  frame.waterBase=credit.base
  frame.waterUpdate=credit.send(8192,!frame.waterPart||!!frame.waterEnd||!!frame.flood)
  const ack=read(frame,pilot)
  assert(ack&&credit.ack(frame.waterUpdate,ack.applied,true))
  if(frame.waterEnd){
   assert.equal(frame.waterRevision,p.revision)
   assert.deepEqual(frame.waterHeads,[.25,1.25])
   assert.equal(frame.waterRuns.length,15000)
   complete=true
   break
  }
 }
 assert(complete&&parts>3&&surface>=2)
 // A change that was not a journal append still invalidates the base.
 const other=waterStream()
 const start={tick:1};other(start,land,pilot,false,true)
 assert(start.waterPart)
 p.revision++
 const next={tick:2};other(next,land,pilot,false,true)
 assert(next.waterDiscard)
})

test('an empty receipt window speeds up a pressure layout and delayed credit restores small fragments',()=>{
 const caves=Array.from({length:8000},(_,i)=>[i%100,0,Math.floor(i/100),i%2+.25])
 const land={p:{revision:1,caves,changes:[]},knownHeads:new Uint8Array(caves.length).fill(1),wetRevision:1,appended:0}
 const send=waterStream(),read=receiveWater(),credit=receipts(),pilot={x:0,y:0,z:0}
 let complete=false
 for(let tick=1;tick<=10;tick++){
  const f={tick}
  assert(credit.available(true))
  send(f,land,pilot,false,true,credit.bytes)
  if(tick===1||tick===3)assert.equal(f.waterPart.length,24576)
  if(tick===2)assert.equal(f.waterPart.length,8192)
  assert(!f.flood)
  f.waterBase=credit.base
  f.waterUpdate=credit.send(f.waterPart.length,!!f.waterEnd)
  const ack=read(f,pilot)
  assert(ack)
  if(tick>1)assert(credit.ack(f.waterUpdate,ack.applied,true))
  if(f.waterEnd){
   assert.equal(f.waterRuns.length,3*caves.length)
   assert.deepEqual(f.waterHeads,[.25,1.25])
   complete=true
   break
  }
 }
 assert(complete)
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

test('two viewers finish pressure updates through repeated surface cuts and appended bores',()=>{
 const caves=Array.from({length:8000},(_,i)=>[i%100,0,Math.floor(i/100),i%2+.4])
 const p={revision:1,caves,changes:[]},pilot={x:120,y:10,z:80}
 const land={p,knownHeads:new Uint8Array(caves.length).fill(1),wetRevision:1,appended:0}
 const viewers=[1,3].map(interval=>({interval,send:waterStream(),read:receiveWater(),credit:receipts(),seen:[]}))
 for(let tick=1;tick<=120;tick++){
   if(tick%4===0){
     p.changes.push({x:140,z:120,radius:12,depth:4})
     caves.push([35,-tick,30,-10000])
     land.appended++
     p.revision+=2
   }
   if(tick===6){
     for(let i=0;i<8000;i++)caves[i][3]+=1
     land.wetRevision++
   }
   for(const v of viewers){
     if(tick%v.interval)continue
     const f={tick}
     v.send(f,land,pilot,false,true)
     if(!f.waterPart&&!f.waterHeads)continue
     f.waterBase=v.credit.base
     f.waterUpdate=v.credit.send(8192,!f.waterPart||!!f.waterEnd)
     const a=v.read(f,pilot)
     assert(a&&v.credit.ack(f.waterUpdate,a.applied,true))
     if(f.waterHeads){
       assert.equal(f.waterRevision,p.revision)
       if(!v.seen.length)assert.equal(f.waterRuns.length,24000)
       v.seen.push(f.waterHeads)
     }
   }
 }
 for(const v of viewers)assert.deepEqual(v.seen,[[.4,1.4],[1.4,2.4]])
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

test('remote thermal detail leaves the mineable floor and checkpoint exact',()=>{
 const a=new PlanetFluids({},4,44000),b=new PlanetFluids({},4,44000)
 const ws={window:true},eye={x:2,z:2}
 const c=a.rock.add(2,2,5.01573,12,false,1.123478,.046713827,.605964)
 const before=structuredClone(a.rock.rows())
 const frame=()=>nearby(a,ws,eye,false,7)
 receiveNearby(b,JSON.parse(JSON.stringify(frame())))
 const s=b.rock.layers[0]
 assert.equal(s.low,c.low);assert.equal(s.rock,c.rock)
 assert.equal(s.depth,1.1235);assert.equal(s.heat,.606)
 assert.deepEqual(a.rock.rows(),before)
 c.depth+=.000001;c.heat+=.000001
 assert.equal(frame(),undefined)
 c.rock+=.000001
 receiveNearby(b,frame())
 assert.equal(s.rock,c.rock)
 c.depth=0;c.heat=0
 receiveNearby(b,frame())
 assert.equal(s.depth,0);assert.equal(s.heat,0)
 assert.equal(a.rock.rows()[0].length,8)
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

test('wheel and track poses stay authoritative while local cutter feedback is immediate',()=>{
 for(const kind of ['ATV','Kudu','Springbok','Pangolin','Alpha','Bravo','Delta']){
  const driver=localDrive(),p={id:1,seat:2,planet:0},v={id:2,driver:1,kind,epoch:3,x:1,y:2,z:3}
  const f={tick:2,planet:0,cutters:[]}
  const moving=new Map([[1,{pos:new Vector3(4,5,6)}],[2,{pos:new Vector3(7,8,9)}]])
  driver.observe(f,p,v)
  driver.input(4,{...drive,cut:true},100)
  const draw=at=>driver.draw(at,.016,f,p,v,moving,()=>assert.fail(kind+' used flat prediction'),()=>({}))
  assert.equal(draw(116)[0].preview,true)
  f.applied={seq:4,tick:2}
  f.confirmed={id:2,epoch:3,press:4,hitTick:2,contact:true}
  driver.observe(f,p,v)
  assert.equal(draw(132)[0].echo,true)
  assert.deepEqual(draw(148),[])
  assert.deepEqual(moving.get(2).pos.toArray(),[7,8,9])
  assert.deepEqual(moving.get(1).pos.toArray(),[4,5,6])
 }
})
