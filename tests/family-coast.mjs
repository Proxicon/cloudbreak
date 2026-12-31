// Run after pnpm run build. This test creates a private, disposable SQLite world.
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync,statSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {randomInt} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import WebSocket from 'ws'
import {run,firstWorld} from '../dist-server/index.mjs'
import {store,pinHash,token} from '../server/storage.mjs'
import {PlanetFluids} from '../src/planet-fluids.js'
import {receiveNearby} from '../src/fluid-link.js'

const port=4299,origin='http://127.0.0.1:'+port,version='coast'
const seconds=Number(process.env.COAST_SECONDS||120)
assert(seconds>=30&&seconds<=1800)
const dir=mkdtempSync(join(tmpdir(),'coast-')),password=token()
const world=firstWorld()
for(const id of [2,6])world.planets[id]={id,seed:-84477230-id,changes:[],buildings:[],
 ice:structuredClone(world.planets[0].ice),revision:0}
const db=store(dir,{admin:await pinHash(password),world})
db.close()
const pilots=[],errors=[]
let server,held=0
async function post(s,path,data){
 const r=await fetch(origin+'/api/'+path,{method:'POST',headers:{origin,'content-type':'application/json',cookie:s.cookie||''},body:JSON.stringify(data)})
 assert.equal(r.status,200,path)
 const cookie=r.headers.get('set-cookie')?.split(';')[0]
 if(cookie)s.cookie=(path==='login'?s.device+'; ':'')+cookie
 return r.json()
}
function travel(s,id,x,z){
 const w=server.game.world(id),p=server.game.s.players[s.id]
 Object.assign(p,{planet:id,x,z,y:w.floor(x,z)+.1,vy:0,swim:false})
 if(!p.visits.includes(id))p.visits.push(id)
}
async function connect(s){
 const ws=s.ws=new WebSocket(origin.replace('http:','ws:')+'/play?v='+version,{origin,headers:{cookie:s.cookie}})
 let view,last,serial=0
 ws.on('message',raw=>{
  if(ws.readyState!==1)return
  try{
   const f=JSON.parse(raw)
   if(f.error)throw Error('unexpected server message')
   const now=performance.now()
   if(last)s.gaps.push(now-last)
   last=now
   if(f.map)s.rev=f.map.revision
   if(f.fluids){
    assert.equal(f.fluids.revision,s.rev)
    if(!view||view.id!==f.planet){
     assert(f.fluids.reset)
     view=new PlanetFluids({},f.planet,server.game.world(f.planet).local.radius)
    }
    if(f.fluids.reset)s.resets++
    receiveNearby(view,f.fluids)
    s.packets++;s.bytes+=Buffer.byteLength(JSON.stringify(f.fluids))
    if(s.hold)held++
   }
   if(f.fluidUpdate){assert(f.fluidUpdate>serial);serial=f.fluidUpdate}
   if(f.waterUpdate||f.fluidUpdate){
    const ack={op:'waterAck',update:f.waterUpdate,fluid:f.fluidUpdate}
    if(s.hold&&ack.fluid){s.pending=ack.fluid;ack.fluid=-1}
    ws.send(JSON.stringify(ack))
   }
   s.frames++
  }catch(e){if(!errors.length)errors.push(e.message.slice(0,110))}
 })
 await once(ws,'message')
 assert.equal(ws.extensions,'permessage-deflate')
}
async function disconnect(s){
 const ws=s.ws
 s.wire+=ws._socket.bytesRead
 ws.close();await once(ws,'close')
}
try{
 server=await run(dir,port,origin,{version})
 for(let i=0;i<3;i++){
  const s={frames:0,wire:0,gaps:[],packets:0,resets:0,bytes:0}
  pilots.push(s)
  const name='Coast '+i,pin=String(randomInt(1000,10000))
  await post(s,'admin',{password,op:'approve',name});s.device=s.cookie
  const created=await post(s,'admin',{password,op:'create',pin,name,color:'#4488cc',suit:i%2})
  s.id=created.pilots.find(p=>p.name===name).id
  await post(s,'login',{id:s.id,pin,version})
  travel(s,i===2?6:2,2+4*i,2)
  await connect(s)
 }
 const g=server.game,start=g.s.tick,begin=performance.now()
 const north=g.world(2),sea=g.world(6)
 const samples=[],steps=[],step=g.step.bind(g)
 g.step=()=>{const t=performance.now(),r=step();steps.push(performance.now()-t);return r}
 for(let i=0;i<seconds;i++){
  if(i===4){
   pilots[0].hold=true
   const patch=north.local.ensure(2,2)
   patch.pack+=.01;north.local.precipitation+=.16
  }
  if(i===7){
   assert(pilots[0].pending,'Expected one update while holding receipts')
   const a=pilots[0];a.hold=false
   if(a.pending)a.ws.send(JSON.stringify({op:'waterAck',fluid:a.pending}))
  }
  if(i%6===1){
   const x=(i-1)*10+6
   for(const w of [north,sea])w.dig(x,42,26,14)
   const c=north.local.ensure(x,42)
   c.pack+=.01;north.local.precipitation+=.16
   north.local.thaw(c,.005)
   travel(pilots[1],2,x,2);travel(pilots[2],6,x,2)
  }
  if(i===12){await disconnect(pilots[1]);await wait(300);await connect(pilots[1])}
  if(i===17)travel(pilots[0],6,8,2)
  if(i===23)travel(pilots[0],2,2,2)
  if(i%10===9)pilots[1].ws.send('{"op":"sync"}')
  await wait(Math.max(0,begin+1000*(i+1)-performance.now()))
  const h=JSON.parse(readFileSync(join(dir,'status.json')))
  assert(!h.failed&&!h.water.stalled);samples.push(h)
 }
 const duration=(performance.now()-begin)/1000,rate=(g.s.tick-start)/duration
 const pct=(a,n)=>+a.sort((x,y)=>x-y)[Math.floor(a.length*n)].toFixed(2)
 for(const s of pilots)await disconnect(s)
 const end=g.s.tick
 await wait(1800)
 assert(g.s.tick>end)
 await server.close();server=null
 const check=store(dir),state=check.read();check.close()
 assert(state.tick>=end)
 assert.equal(state.schema,6)
 for(const w of [north,sea])assert.deepEqual(state.planets[w.p.id].fluids,w.local.save())
 console.log(JSON.stringify({seconds,duration,rate,held,stepP95:pct(steps,.95),stepP99:pct(steps,.99),slowSteps:steps.filter(x=>x>50).length,stepMax:Math.max(...steps),
  saved:state.tick,sqlite:statSync(join(dir,'family.sqlite')).size,cells:[north,sea].map(w=>w.local.water.size),
  status:((({maxMs,saveMs,late,rss})=>({maxMs,saveMs,late,rss}))(samples.at(-1))),
  clients:pilots.map(s=>({frames:s.frames,gap95:pct(s.gaps,.95),gap99:pct(s.gaps,.99),gapMax:Math.max(...s.gaps),resets:s.resets,packets:s.packets,
   fluidBps:Math.round(s.bytes/duration),wireBps:Math.round(s.wire/duration)})),errors},null,2))
 assert.equal(held,1,'A stalled receipt must not queue more fluid updates')
 assert.deepEqual(errors,[]);assert(rate>19);assert(pilots.every(s=>s.resets>=2&&s.frames>seconds*18))
}finally{
 for(const s of pilots)s.ws?.terminate()
 await server?.close()
 rmSync(dir,{force:true,recursive:true})
}
