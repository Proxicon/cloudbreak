// node tests/family-flight-rejoin.mjs after building. Set FLIGHT_PREVIOUS
// to another built checkout to exercise a paired rollback before resuming play.
// Use only fresh private SQLite worlds and a loopback socket.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {randomInt} from 'node:crypto'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename,dirname,join,resolve} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'
import WebSocket from 'ws'
import {receiveWater} from '../src/crew-water.js'
import {receiveSurfaces,surfaceCell} from '../src/orbital-surface.js'
import {token} from '../server/storage.mjs'
import {cell} from '../src/flow.ts'

const port=Number(process.env.FLIGHT_REJOIN_PORT??4963),origin='http://127.0.0.1:'+port
const app=resolve('.'),previous=process.env.FLIGHT_PREVIOUS&&resolve(process.env.FLIGHT_PREVIOUS)
const entry=root=>join(root,'dist-server','index.mjs')
const current=await import(pathToFileURL(entry(app)))
const old=previous?await import(pathToFileURL(entry(previous))):current
const root=mkdtempSync(join(tmpdir(),'flight-rejoin-')),dir=join(root,'live'),paired=join(root,'paired')
const x=-2608,z=1040,key=surfaceCell(x,z),profiles=[]
const stats={joins:0,frames:0,updates:0,largest:0}
let server,error

async function seed(){
  const game=new old.Game(old.firstWorld())
  game.world(7)
  assert(game.world(0).dig(1936,1424,112,32))
  for(const [i,planet] of [0,7].entries()){
    const p=game.create('Scout '+i,'#5599aa',i)
    const hull=game.s.fleet[p.id+'-Kestrel']
    const at={planet,x,y:i?1500:9100,z}
    Object.assign(hull,at,{air:true,ramp:false})
    Object.assign(p,at)
    game.board(p,hull);game.carry(hull)
    profiles.push({id:p.id,planet,device:token(),pin:String(randomInt(1000,10000))})
  }
  const db=old.store(dir,{admin:await old.pinHash(token()),world:game.snapshot()})
  try{
    for(const p of profiles){
      db.approve(p.device,'Disposable '+p.planet)
      db.save(game.snapshot(),{id:p.id,pin:await old.pinHash(p.pin)})
    }
    db.checkpoint()
  }finally{db.close()}
}
function check(build,data,backup){
  const args=[entry(build),...backup?['--backup',backup]:['--check']]
  return JSON.parse(execFileSync(process.execPath,args,{
    env:{...process.env,CLOUDBREAK_DATA:data},stdio:['ignore','pipe','pipe'],encoding:'utf8'
  }))
}
async function start(build,code,data){
  server=await code.run(data,port,origin,{dist:join(build,'dist')})
  const page=await fetch(origin+'/')
  assert(page.ok&&(await page.text()).includes('sky-controls'))
}
async function until(pred,label){
  const deadline=performance.now()+10000
  while(!pred()){
    if(error)throw error
    assert(performance.now()<deadline,label)
    await wait(30)
  }
}
async function joinGame(p,legacy=false){
  const response=await fetch(origin+'/api/login',{method:'POST',headers:{
    origin,'content-type':'application/json',cookie:'device='+p.device
  },body:JSON.stringify({id:p.id,pin:p.pin,version:'local'})})
  assert(response.ok)
  const cookie='device='+p.device+'; '+response.headers.get('set-cookie').split(';')[0]
  await response.json()
  const ws=p.ws=new WebSocket('ws://127.0.0.1:'+port+'/play?v=local',{origin,headers:{cookie}})
  const bodies=new Map(),apply=receiveSurfaces(bodies),liquid=receiveWater()
  let terrain
  p.bodies=bodies
  ws.on('message',raw=>{
    if(ws.readyState!==1||error)return
    try{
      const f=JSON.parse(raw)
      assert(!f.error)
      assert.equal(f.planet,p.planet)
      if(f.map){
        if(f.editOffset===undefined)terrain=f.map
        else {
          assert.equal(f.editOffset,terrain.changes.length)
          if(!f.caveOnly)terrain.changes.push(...f.map.changes)
        }
      }
      if(legacy){assert(!f.orbitalSurface);return}
      const receipt=liquid(f,f.pilots.find(q=>q.id===p.id))
      assert(receipt&&apply(f,terrain))
      stats.frames++
      if(f.orbitalSurface){
        stats.updates++
        stats.largest=Math.max(stats.largest,Buffer.byteLength(JSON.stringify(f.orbitalSurface)))
      }
      if(f.waterUpdate||f.fluidUpdate||f.orbitalSurface)
        ws.send(JSON.stringify({op:'waterAck',protocol:2,update:f.waterUpdate,fluid:f.fluidUpdate,
          surface:f.orbitalSurface?.update,...receipt}))
      if(f.flood)p.local=true
    }catch(e){error=e}
  })
  await once(ws,'message')
  stats.joins++
  if(legacy)assert.equal(terrain.changes.length,1)
  else await until(()=>bodies.get(0)?.ready,'initial snapshot')
}
async function leave(p){
  const closed=once(p.ws,'close')
  p.ws.close();await closed
}
async function stop(){
  await server.close();server=null
  if(error)throw error
}

try{
  await seed()
  const before=check(previous||app,dir,paired)
  assert.deepEqual(check(app,dir),before)
  if(previous){
    // Test the new reader without admitting pilots, then reopen the
    // untouched pre-flight pair. Keep later progress in the live copy.
    await start(app,current,dir);await stop()
    assert.deepEqual(check(previous,paired),before)
    await start(previous,old,paired)
    await joinGame(profiles[0],true);await leave(profiles[0]);await stop()
    stats.rollback=true
  }
  await start(app,current,dir)
  const [near,far]=profiles
  await joinGame(near);await joinGame(far)
  const home=server.game.world(0),level=home.terrain.height(x,z)-15
  const both=fn=>profiles.every(p=>fn(p.bodies.get(0)))
  assert(both(body=>body.changes.length===1&&!body.water.has(key)))
  assert(home.dig(x,z,145,160))
  await until(()=>both(body=>body.changes.length===2),'live cut')
  function transfer(fill){
    for(let i=-160;i<=160;i+=4)for(let j=-160;j<=160;j+=4){
      const a=x+i,b=z+j,depth=home.flow.depthAt(cell(a,b))??0
      const target=fill&&i*i+j*j<145**2?Math.max(0,level-home.terrain.height(a,b)):0
      if(depth!==target)home.flow.exchange(a,b,16*(depth-target))
    }
  }
  transfer(true)
  await until(()=>both(body=>body.water.get(key)?.coverage>.5),'fill')
  await leave(far);await joinGame(far)
  assert(both(body=>body.changes[1].x===x&&body.water.get(key)?.coverage>.5))
  const ship=server.game.s.fleet[near.id+'-Kestrel']
  ship.y=7100;server.game.carry(ship)
  await until(()=>near.local,'preload water before the orbital fade')
  near.local=false
  ship.y=5100;server.game.carry(ship)
  assert(near.bodies.get(0).ready)
  transfer(false)
  await until(()=>near.local,'low altitude flood overlap')
  await until(()=>both(body=>!body.water.has(key)),'dry')
  await leave(far);await leave(near);await stop()
  const after=check(app,dir)
  assert.equal(after.world,before.world);assert.equal(after.schema,before.schema);assert(after.tick>before.tick)
  if(previous)assert.deepEqual(check(previous,dir),after)
  await start(app,current,dir);await joinGame(far)
  const restored=far.bodies.get(0)
  assert.equal(restored.changes.length,2);assert(!restored.water.has(key))
  await leave(far);await stop()
  console.log(JSON.stringify({...stats,schema:after.schema,saved:after.tick,rejoined:true}))
}finally{
  for(const p of profiles)p.ws?.terminate()
  await server?.close()
  if(dirname(resolve(root))===resolve(tmpdir())&&basename(root).startsWith('flight-rejoin-'))
    rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:100})
}
