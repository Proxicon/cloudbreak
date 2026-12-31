import {replaceStatus} from './status-file.mjs'
import {excavationMemory} from './excavation-memory.mjs'
import {actionSave,cursors} from './action-save.mjs'
import {claimBase,listBases} from './bases.mjs'
import {receipts,snapshotWriter} from './receipts.mjs'
import {waterStream} from './water-link.mjs'
import {localWaterCeiling} from '../src/crew-water.js'
import {orbitalLink} from './orbital-surface.mjs'
import {fleetLink} from '../src/crew-fleet.js'
import {nearby} from '../src/fluid-link.js'
import {localPacket} from './local-water.mjs'
import {waterJobs} from './water-jobs.mjs'
import {wireCaves,caveDelta} from './cave-runs.mjs'
import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {writeFile,rename} from 'node:fs/promises'
import {readFileSync,existsSync,createReadStream,statSync,mkdirSync} from 'node:fs'
import {join,resolve,extname} from 'node:path'
import {pathToFileURL} from 'node:url'
import {WebSocketServer} from 'ws'
import {store,token,digest,pinHash,check} from './storage.mjs'
import {Game,firstWorld} from './game.mjs'
export {Game,firstWorld,waterJobs,store,pinHash}
export {cutterPose} from '../src/cutter.ts'

const insist=(ok,msg='Request rejected')=>{if(!ok)throw Error(msg)}
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.ogg':'audio/ogg','.json':'application/json','.webp':'image/webp','.svg':'image/svg+xml','.jpg':'image/jpeg','.wasm':'application/wasm','.woff2':'font/woff2'}
const limits=new Map()
function limit(id,n,period=60000){
  let item=limits.get(id)
  if(!item||item.until<Date.now())limits.set(id,item={count:0,until:Date.now()+period})
  insist(++item.count<=n,'Too many attempts. Please wait.')
}
function label(s){
  insist(typeof s==='string'&&/^[\p{L}\d _-]{1,20}$/u.test(s)&&s.trim().length,'Use 1 to 20 letters or digits')
  return s.trim()
}
export async function run(dir,port,origin,options={}){
  const external=new URL(origin),secure=external.protocol==='https:'
  insist(external.origin===origin&&(secure||['127.0.0.1','localhost'].includes(external.hostname)),'Use HTTPS for LAN play')
  // A temporary LAN preview can share the HTTPS host without accepting the
  // root game's credentials. All deployments use the same client bundle.
  const preview=options.preview===true
  insist(!preview||secure,'Preview requires HTTPS')
  const mount=preview?'/__flood-preview/':'/'
  const prefix=preview?'__Secure-flood-':options.localRequest?'cloudbreak-local-'+port+'-':''
  function cookies(req){
    const values={}
    for(const pair of (req.headers.cookie||'').split(/; */)){
      const [name,value]=pair.split('=')
      if(name===prefix+'device')values.device=value
      if(name===prefix+'session')values.session=value
    }
    return values
  }
  const db=store(dir),initial=db.read()
  // Preserve the complete pre-upgrade SQLite database including pilots.
  // Never serve a writable world until VACUUM and the rename have succeeded.
  const copies=initial.schema<5?['before-industry.sqlite']:[]
  if(initial.schema<8)copies.push('before-oasis.sqlite')
  if(!initial.industry?.yard&&Object.keys(initial.players).length)copies.push('before-asteroid-mining.sqlite')
  if(initial.schema<6)copies.push('before-geology.sqlite')
  if(initial.schema<7)copies.push('before-moon.sqlite')
  if(initial.schema<9&&Object.keys(initial.players).length)copies.push('before-moon-bases.sqlite')
  if(initial.schema<4)copies.push(initial.schema<3?'before-planet-fluids.sqlite':'before-ground-fleet.sqlite')
  for(const file of copies){
    const backup=join(dir,file)
    if(existsSync(backup))continue
    const temp=backup+'.'+token()+'.tmp'
    try{db.backup(temp);await rename(temp,backup)}
    catch(error){db.close();throw error}
  }
  let base=cursors(initial),serial=0
  const game=new Game(initial),sessions=new Map(),clients=new Map()
  const control=options.control||dir,flag=name=>join(control,name)
  const version=options.version||'local'
  insist(/^[a-zA-Z0-9_.-]{1,96}$/.test(version),'Invalid build identifier')
  let stopped=false,busy=0,emptySince=0,late=0,maxMs=0,saved=0,frozen=false,saveMs=0
  const start=performance.now(),firstTick=game.s.tick
  // Retain one bounded set of peaks per reporting interval. These are
  // aggregate durations only. No per-pilot state goes into diagnostics.
  let peaks={},lastBroadcast
  function peak(name,ms){
    if(ms>(peaks[name]||0))peaks[name]=Math.ceil(ms*100)/100
  }
  function windowPeaks(){
    const sample=peaks
    peaks={}
    return sample
  }
  let closing=false,apiDrained
  const blocked=()=>closing||stopped||frozen||existsSync(flag('closed'))
  let draining=0
  const waterStatus=()=>{
    const solvers=[...game.land.values()].flatMap(w=>w.solver?[w.solver.stats()]:[])
    const pending=solvers.reduce((n,w)=>n+w.pending,0)
    const elapsedMs=draining?Math.round(performance.now()-draining):0
    const stalled=solvers.some(w=>w.pending&&Date.now()-w.lastProgress>30000)
    return {pending,elapsedMs,stalled,solvers}
  }
  const foreground=new Int32Array(new SharedArrayBuffer(4))
  function persist(write){
    const before=performance.now()
    Atomics.store(foreground,0,1)
    try{
      write()
      saved=game.s.tick;saveMs=performance.now()-before
      peak('commitMs',saveMs)
    }catch(e){
      stopped=true
      // No queued writer may encode an uncommitted seat or reward.
      for(const ws of clients.values())ws.terminate()
      console.error('Save failed. Stopping simulation.',e.code)
      throw e
    }finally{
      Atomics.store(foreground,0,0)
      Atomics.notify(foreground,0)
    }
  }
  function save(profile){
    persist(()=>db.action(actionSave(game,base),++serial,profile))
  }
  function flush(){
    persist(()=>db.save(game.snapshot()))
    base=cursors(game.s)
  }
  // Only one full checkpoint can be in flight. Capturing its cursor here
  // keeps all subsequent action saves independent of the worker's latency.
  let worker,writing,dirty=false
  const sent=new Map(),topology=new Map()
  function writer(){
    if(!worker){
      worker=new Worker(new URL('./checkpoint.mjs',import.meta.url),{workerData:{dir,foreground}})
      worker.on('message',m=>{
        base=writing
        writing=undefined
        if(m.tick>saved){saved=m.tick;saveMs=m.ms}
      })
      worker.on('error',err=>{
        stopped=true
        console.error('Checkpoint failed',err.code)
        throw err
      })
    }
    return worker
  }
  function caveBatch(id,w){
    const epoch=w.p.caveEpoch??0,reset=topology.get(id)!==epoch
    const delta=caveDelta(w.p.caves,reset?0:sent.get(id)??0,w.unsavedHeads)
    if(reset){delta.reset=true;topology.set(id,epoch)}
    sent.set(id,w.p.caves.length)
    return delta
  }
  function periodic(){
    if(writing){dirty=true;return}
    dirty=false
    writing=cursors(game.s)
    // Transfer large numeric buffers rather than cloning every JS number.
    // The worker restores plain arrays to preserve the on-disk save format.
    const transfer=[]
    const planets={}
    for(const [id,w] of game.land){
      const copy=planets[id]={...w.p,fluids:undefined}
      if(w.local.water.size){
        const {rows,...state}=localPacket(w.local)
        const {injected,mined}=w.local.rock
        copy.fluids={version:1,...state,injected,mined,lava:w.local.rock.rows(),water:rows}
        transfer.push(rows.buffer)
      }else copy.fluids=w.local.save()
      if(w.flow){
        copy.flood=w.flow.packet()
        transfer.push(copy.flood.cells.buffer)
        copy.streams=w.streams.save()
        for(const key of ['cells','momentum']){
          const data=Float64Array.from(copy.streams[key])
          copy.streams[key]=data;transfer.push(data.buffer)
        }
      }
      if(copy.caves?.length||copy.caveEpoch){
        const delta=caveBatch(id,w)
        copy.caves=delta
        transfer.push(delta.runs.buffer,delta.heads.buffer)
      }
    }
    writer().postMessage({snapshot:{...game.s,planets},through:serial},transfer)
  }
  function drop(id){
    const ws=clients.get(id)
    if(!ws)return
    clients.delete(id)
    game.disconnect(id)
    if(!clients.size)emptySince=Date.now()
    // Record departure, including any seat reservation, even when the
    // socket closes before the browser's Save and exit request arrives.
    if(!stopped)save()
    ws.terminate()
  }
  function invalidate(filter){
    for(const [k,s] of sessions)if(filter(s)){sessions.delete(k);drop(s.id)}
  }
  function cookie(res,name,value,seconds){
    res.setHeader('Set-Cookie',prefix+name+'='+value+'; HttpOnly; SameSite=Strict; Path='+mount+'; Max-Age='+seconds+(secure?'; Secure':''))
  }
  async function api(req,res,path){
    insist(req.headers.origin===origin&&req.headers['content-type']==='application/json')
    let body=''
    for await(const part of req){body+=part;insist(body.length<2048)}
    const data=JSON.parse(body),{device,session}=cookies(req)
    const allowed=()=>db.validDevice(device)
    if(path==='status'){
      const maintenance=blocked(),water=waterStatus()
      const stage=maintenance?(water.stalled?'stalled':frozen?'installing':'draining'):
        existsSync(flag('retrying'))?'retrying':existsSync(flag('pending'))?'waiting':'open'
      return {approved:allowed(),pilots:allowed()?game.pilots():[],maintenance,version,
        stage,pending:water.pending,seconds:Math.floor(water.elapsedMs/1000)}
    }
    insist(!blocked(),'Maintenance in progress')
    if(path==='logout'){
      const leaving=sessions.get(session)
      invalidate(s=>s===leaving)
      cookie(res,'session','',0);return {}
    }
    if(path==='login'){
      insist(allowed()&&typeof data.id==='string'&&/^\d{4}$/.test(data.pin)&&typeof data.pin==='string','Check pilot and PIN')
      limit('device'+device,12);limit('pilot'+data.id,6)
      insist(data.version===version,'New version available. Reload this page.')
      const pin=db.pin(data.id)
      insist(pin&&await check(data.pin,pin)&&allowed()&&!blocked(),'Check pilot and PIN')
      insist(!clients.has(data.id)&&![...clients.values()].some(ws=>ws.device===device),'Already flying')
      invalidate(s=>s.id===data.id||s.device===device)
      const key=token()
      sessions.set(key,{device,id:data.id,until:Date.now()+8*3600000})
      cookie(res,'session',key,28800);return {id:data.id}
    }
    insist(path==='admin'&&typeof data.password==='string'&&data.password.length>=12,'Parent passphrase required')
    limit('admin',20)
    insist(await check(data.password,db.admin)&&!blocked(),'Check parent passphrase')
    if(data.op==='approve'){
      insist(!allowed(),'Device approved')
      const key=token()
      db.approve(key,label(data.name));cookie(res,'device',key,31536000)
    }else if(data.op==='revoke'){
      db.revoke(data.id);invalidate(s=>digest(s.device)===data.id)
    }else if(data.op==='claimBase'){
      claimBase(game.s,data.base,data.id);save();broadcast()
    }else if(data.op==='recover'){
      game.recover(data.id);save()
    }else if(['create','reset'].includes(data.op)){
      insist(typeof data.pin==='string'&&/^\d{4}$/.test(data.pin),'Enter four digits')
      const pin=await pinHash(data.pin)
      insist(!blocked())
      if(data.op==='create'){
        insist(/^#[0-9a-f]{6}$/i.test(data.color)&&[0,1].includes(data.suit),'Invalid suit')
        const p=game.create(label(data.name),data.color,data.suit)
        save({id:p.id,pin})
      }else{
        insist(Object.hasOwn(game.s.players,data.id))
        invalidate(s=>s.id===data.id);save({id:data.id,pin})
      }
    }
    return {devices:db.devices(),pilots:game.pilots(),bases:listBases(game.s),recoverable:Object.values(game.s.fleet).filter(v=>v.carrier&&!v.owner).map(v=>v.id)}
  }
  const http=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
    try{
      insist(req.url.startsWith(mount))
      if(preview)req.url=req.url.slice(mount.length-1)
      if(req.url==='/health'&&req.method==='GET'){
        res.writeHead(stopped?503:200,{'Content-Type':'application/json'})
        return res.end(JSON.stringify({version,tick:game.s.tick,open:!blocked()}))
      }
      insist(req.headers.host===external.host)
      if(options.localRequest?.(req,res))return
      if(req.method==='POST'&&req.url.startsWith('/api/')){
        busy++
        try{
          const reply=await api(req,res,req.url.slice(5))
          res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(reply))
        }finally{
          busy--
          if(!busy)apiDrained?.()
        }
        return
      }
      if(req.url==='/favicon.ico'){res.writeHead(204);return res.end()}
      const url=req.url.split('?')[0]
      insist(req.method==='GET'||req.method==='HEAD')
      if(['/gelatin','/gelatin/','/gelatin/index.html'].includes(url)){
        res.writeHead(302,{Location:mount+'index.html'+req.url.slice(url.length)})
        return res.end()
      }
      const file=url==='/'||url==='/index.html'?'crew.html':url.slice(1)
      insist((file==='crew.html'||/^(assets|audio|textures|vendor|licenses)\/[a-zA-Z0-9_./-]+$/.test(file))&&!file.includes('..'))
      const src=join(options.dist||'dist',file),size=statSync(src).size
      if(file==='crew.html'){
        let page=readFileSync(src,'utf8').replace('<head>',`<head><meta name="cloudbreak-build" content="${version}">`)
        if(preview)page=page.replace('<title>Cloudbreak · Home Fleet</title>','<title>Cloudbreak · Flood preview</title>')
          .replace('Crew access','Temporary LAN preview')
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':Buffer.byteLength(page)})
        return res.end(req.method==='HEAD'?undefined:page)
      }
      res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Content-Length':size})
      if(req.method==='HEAD')return res.end()
      createReadStream(src).on('error',()=>res.destroy()).pipe(res)
    }catch(e){
      if(res.headersSent)return res.destroy()
      res.writeHead(400,{'Content-Type':'application/json'})
      res.end(JSON.stringify({error:e.code||e instanceof SyntaxError?'Request failed':e.message.slice(0,80)}))
    }
  })
  const wss=new WebSocketServer({noServer:true,maxPayload:2048,perMessageDeflate:{
    // Keep a private dictionary for this pilot's repeated world frames.
    // Login, session credentials and device cookies stay on the HTTP path.
    serverNoContextTakeover:false,clientNoContextTakeover:true,concurrencyLimit:2,
    zlibDeflateOptions:{level:3}
  }})
  function broadcast(){
    if(!clients.size){lastBroadcast=undefined;return}
    const started=performance.now()
    if(lastBroadcast!==undefined)peak('broadcastGapMs',started-lastBroadcast)
    lastBroadcast=started
    // Only synchronous writes share this pass's public vehicle poses.
    // A queued writer will build its next snapshot from the latest state.
    const frames=new Map()
    for(const ws of clients.values())ws.publish(false,frames)
    peak('broadcastMs',performance.now()-started)
  }
  function snapshot(ws,force,frames){
    if(ws.resync&&game.s.tick>=ws.nextSync)force=true
    if(force){
      ws.resync=false
      ws.nextSync=game.s.tick+10
    }
    const zone=game.zone(game.s.players[ws.id])
    let publicFleet=frames?.get(zone)
    const f=game.frame(ws.id,publicFleet?.fleet),p=game.s.planets[f.planet]
    if(frames&&!publicFleet){
      publicFleet={fleet:f.fleet,wire:f.fleet.map(v=>JSON.stringify(v))}
      frames.set(zone,publicFleet)
    }
    const land=game.world(p.id),pilot=game.s.players[ws.id]
    const travel=ws.planet!==p.id
    const reset=force||travel||ws.caveEpoch!==p.caveEpoch||ws.edits>p.changes.length||ws.caves>(p.caves?.length??0)
    ws.caveEpoch=p.caveEpoch
    // A full anchor list on join, travel or revision only. Absolute times
    // keep unchanged patches ageing without per-frame particle traffic.
    if(!reset&&ws.fireRevision===land.fires.revision)delete f.fires
    ws.fireRevision=land.fires.revision
    // Ballistic paths do not turn in flight. Keep new shots at full rate,
    // then stagger corrections at 5 Hz. Impacts are still sent immediately.
    if(!reset)f.bombs=f.bombs.filter(b=>b.mode!=='plasma'||f.tick-b.launch<4||(f.tick+b.id)%4===0)
    if(!reset&&ws.scanTick===f.industry.scanTick){
      delete f.industry.scan
      delete f.industry.guide
    }
    ws.scanTick=f.industry.scanTick
    const resources=f.industry.prospect
    if(!reset&&ws.resources===resources)delete f.industry.prospect
    else ws.resources=resources
    ws.fleet(f,reset,publicFleet?.wire)
    if(reset||ws.rev!==p.revision){
      const {flood,caves=[],ramps=[],streams,fluids,prospect,grove,fillHistory,...full}=p
      // Skip unrelated map and building work only if every revision since
      // this socket's last delivery was an append. Mixed changes stay atomic.
      const delta=!reset&&(ws.caves<caves.length||ws.grades<ramps.length)&&ws.edits===p.changes.length&&
        p.revision-ws.rev===land.appended-ws.appended
      const map=delta?{seed:p.seed,revision:p.revision}:full
      // The protection map is immutable. Send it once, then only the new
      // terrain edit range, with a separate generator and erosion revision.
      if(!delta){
        if(!reset)delete map.geology
        map.generator=p.geology.version
        map.erosion=p.geology.revision
      }
      if(!delta)map.buildings=p.buildings.filter(b=>b.hp)
      if(delta)f.caveOnly=true
      ws.appended=land.appended
      const gradeOffset=reset?0:ws.grades||0
      if(ramps.length>gradeOffset)map.ramps=ramps.slice(gradeOffset)
      ws.grades=ramps.length
      const offset=reset?0:ws.caves||0
      if(!reset){
        f.editOffset=ws.edits
        map.changes=p.changes.slice(ws.edits)
      }
      ws.edits=p.changes.length
      f.offset=offset
      if(caves.length-offset>(delta?12:1024)){
        Object.assign(f,wireCaves(caves,offset))
      }else f.excavations=caves.slice(offset)
      ws.caves=caves.length
      f.map=map
      ws.planet=p.id;ws.rev=p.revision
    }
    // Keep the terrain and controls independent of each viewer's bulk
    // credit. A map replacement supersedes partial data in both streams.
    const high=pilot.y>=localWaterCeiling
    if(reset||high!==ws.high){
      if(ws.window||travel||high!==ws.high)ws.wet.clear()
      ws.melt.clear()
      ws.high=high;ws.liquid=null;ws.water=null;ws.liquidTick=-Infinity
      f.streamReset=true
    }
    if(!high&&ws.melt.available(ws.window)&&(reset||!ws.liquid||ws.liquid.waiting.size&&ws.liquidTick!==f.tick||f.map||f.tick-ws.liquidTick>=(ws.window?2:6))){
      ws.liquidTick=f.tick
      const origin=game.s.fleet[pilot.seat]??pilot
      const packet=nearby(land.local,ws,origin,reset,p.revision)
      if(packet){
        f.fluids=packet
        f.fluidBase=ws.melt.base
        f.fluidUpdate=ws.melt.send(JSON.stringify(packet).length)
      }
    }
    if((!f.map||f.caveOnly)&&f.tick-ws.hydroTick>=40){
      ws.hydroTick=f.tick
      f.hydro=p.hydro
      if(p.ice.floes.length)f.ice=p.ice
    }
    if(reset)ws.hydroTick=f.tick
    if(!high&&ws.wet.available(ws.window)){
      ws.water??=waterStream()
      ws.water(f,land,pilot,reset,ws.window,ws.wet.bytes)
      if(f.flood||f.waterHeads||f.waterPart||f.tributaries){
        f.waterBase=ws.wet.base
        const size=JSON.stringify([f.flood,f.spills,f.waterPart,f.waterHeads,f.waterRuns,f.tributaries]).length
        f.waterUpdate=ws.wet.send(size,!f.waterPart||!!f.waterEnd||!!f.flood)
      }
    }
    if(ws.window&&land.waterSample)f.waterSample=land.waterSample
    ws.surfaces.publish(f,game.land,pilot,force||reset&&!travel)
    f.saved=saved;f.you=ws.id;f.queued=existsSync(flag('pending'))
    if(f.queued&&existsSync(flag('retrying')))f.retrying=true
    return JSON.stringify(f)
  }
  http.on('upgrade',(req,socket,head)=>{
    socket.on('error',()=>socket.destroy())
    const {device,session}=cookies(req),s=sessions.get(session)
    if(blocked()||req.url!==mount+'play?v='+version||req.headers.origin!==origin||req.headers.host!==external.host||
       !s||s.device!==device||s.until<Date.now()||!db.validDevice(device)||clients.has(s.id))return socket.destroy()
    wss.handleUpgrade(req,socket,head,ws=>{
      ws.id=s.id;ws.device=device;ws.lastPong=performance.now();ws.wet=receipts();ws.melt=receipts()
      ws.fleet=fleetLink()
      ws.surfaces=orbitalLink()
      ws.publish=snapshotWriter(ws,(force,frames)=>snapshot(ws,force,frames),performance.now.bind(performance),
        ms=>peak('socketMs',ms))
      game.connect(s.id);clients.set(s.id,ws);emptySince=0
      ws.on('pong',()=>{ws.lastPong=performance.now()})
      ws.on('close',()=>{if(clients.get(s.id)===ws)drop(s.id)})
      ws.on('error',()=>{if(clients.get(s.id)===ws)drop(s.id);else ws.terminate()})
      // Only the newest steering state is used on a fixed step. A stalled
      // connection can deliver seconds of old poses together. Never let
      // those spend the action allowance, or a sync loop rebuild maps per packet.
      let until=0,packets=0,commands=0,syncs=0
      ws.on('message',buf=>{
        if(clients.get(s.id)!==ws||stopped)return
        if(s.until<=Date.now())return drop(s.id)
        try{
          const now=performance.now()
          if(now>=until){until=now+1000;packets=commands=syncs=0}
          if(++packets>512)return ws.close(1008,'Excess traffic')
          const msg=JSON.parse(buf)
          if(msg.protocol===2)ws.window=true
          if(msg.op==='waterAck'){
            if(msg.update)ws.wet.ack(msg.update,msg.applied,ws.window)
            if(msg.fluid)ws.melt.ack(msg.fluid,msg.local,ws.window)
            if(msg.surface)ws.surfaces.ack(msg.surface)
            return
          }
          if(msg.op==='sync'){
            ws.resync=true
            if(++syncs<=2)ws.publish(true)
            return
          }
          if(msg.op!=='input'&&msg.op!=='hold'&&msg.op!=='resume'&&++commands>45){
            if(commands===46)ws.send(JSON.stringify({error:'Actions arriving too quickly. Release and try again.'}))
            return
          }
          const changed=game.action(s.id,msg)
          peak('actionMs',performance.now()-now)
          if(changed){
            if(msg.op==='scanOre'||game.active.get(s.id)?.replayed===msg.seq){ws.publish(false,new Map());return}
            if(['fire','drop','arm','tool','lights','dig','sky','jet','flight','roll','appearance'].includes(msg.op)||
              msg.op==='oasis'&&['pump','refill','spray','restore'].includes(msg.action))dirty=true
            else save()
            broadcast()
          }
        }catch(e){
          if(ws.readyState===1)ws.send(JSON.stringify({error:e instanceof SyntaxError||e instanceof TypeError?'Invalid message':e.message}))
        }
      })
      ws.publish(true)
    })
  })
  const heartbeat=setInterval(()=>{
    // Compiling fallback shaders and loading a large world can delay
    // pongs for several intervals. Explicit close still releases the seat
    // immediately, and the short input expiry remains independent.
    const now=performance.now()
    for(const ws of clients.values()){
      if(now-ws.lastPong>24000)drop(ws.id)
      else if(ws.readyState===1)ws.ping()
    }
    for(const [key,s] of sessions)if(s.until<Date.now()){sessions.delete(key);drop(s.id)}
    for(const [key,v] of limits)if(v.until<Date.now())limits.delete(key)
  },4000)
  // A checkpoint can put the disk under writeback pressure for seconds.
  // Never block the simulation on the one-second status heartbeat. Keep
  // one atomic publisher and sample fresh state after a slow write.
  let publishing,requested=false
  async function publish(){
    const file=flag('status.json')
    while(requested){
      requested=false
      await writeFile(file+'.tmp',JSON.stringify({version,world:game.s.id,players:clients.size,busy,emptySince,excavation:excavationMemory(),
      at:Date.now(),water:waterStatus(),tick:game.s.tick,saved,maxMs,late,saveMs,peaks:windowPeaks(),frozen,firstTick,uptime:performance.now()-start,rss:process.memoryUsage().rss,closed:blocked(),failed:stopped}))
      await replaceStatus(file)
    }
    publishing=undefined
  }
  function report(){
    requested=true
    return publishing??=publish().catch(err=>{
      stopped=true
      console.error('Status write failed',err.code)
      throw err
    })
  }
  let next=performance.now()+50,heartbeatAt=0
  function advance(){
    if(stopped)return
    // Close admissions, let in-flight requests settle, then park at a durable step.
    if(!clients.size&&existsSync(flag('closed'))){
      const now=performance.now()
      if(!draining){draining=now;heartbeatAt=0}
      // No new simulation steps while parked. Polling the login page
      // must not restart the clock or extend the water queue.
      if(!frozen&&!busy&&!writing&&![...game.land.values()].some(w=>w.solver?.busy)){
        flush();db.checkpoint();frozen=true;heartbeatAt=0
      }
      if(now>=heartbeatAt){heartbeatAt=now+1000;report()}
      return
    }
    if(draining){draining=0;frozen=false;next=performance.now()+50;report()}
    // A WebSocket in CLOSING has stopped accepting controls. Do not
    // leave its seats or forts exposed during the close handshake.
    for(const [id,ws] of clients)if(ws.readyState!==1)drop(id)
    let n=0
    while(performance.now()>=next&&n++<5){
      const start=performance.now()
      // Bound idle work to three batches per worker so a later release
      // can drain. Keep joins and the heartbeat live. Once a pilot joins
      // the normal 20 Hz loop takes over without a burst of missed ticks.
      if(!clients.size&&[...game.land.values()].some(w=>{
        const s=w.solver?.stats()
        return s&&s.pending>=(s.capacity??12)
      })){
        next=start+50
        if(start>=heartbeatAt){heartbeatAt=start+1000;report()}
        return
      }
      if(start-next>50)late++
      peak('lateMs',start-next)
      for(const w of game.land.values()){
        if(!w.solver&&game.s.tick>=(w.restartWaterAt??0)&&w.cells.size>=16384&&[0,2,6].includes(w.p.id))w.solver=waterJobs(w)
      }
      // Commit hits, inventory and automatic seat changes before exposing
      // the corresponding frame. Movement never queues behind serialization
      // of the whole map on the periodic worker.
      const due=game.step()
      if(game.oasisDirty)dirty=true
      peak('simulationMs',performance.now()-start)
      if(due)save()
      next+=50
      // A slow step must not suppress every correction in a catch-up
      // batch. Send a committed pose once a full interval has elapsed.
      const now=performance.now()
      if(n===5||now<next||lastBroadcast===undefined||now-lastBroadcast>=50)broadcast()
      if(game.s.tick%200===0||dirty&&!writing&&game.s.tick%40===0){
        const checkpoint=performance.now()
        periodic()
        peak('captureMs',performance.now()-checkpoint)
      }
      maxMs=Math.max(maxMs,performance.now()-start)
      if(game.s.tick%20===0)report()
    }
  }
  try{
    await new Promise((ok,fail)=>http.once('error',fail).listen(port,options.bind||'127.0.0.1',ok))
    // Bind before changing the database. A second launch on the service
    // port must never mistake an active writer's action for crash recovery.
    // Fold recovered actions and legacy room identifiers into the base
    // before accepting another action against it.
    if(db.startPlay()||copies.length)flush()
    // Seed the writer before the first pilot can connect. The first
    // autosave in a deep world should only pack new cuts and head changes.
    for(const [id,w] of game.land)if(w.p.caves?.length>=16384){
      const initial=caveBatch(id,w)
      writer().postMessage({id,initial},[initial.runs.buffer,initial.heads.buffer])
    }
    await report()
  }catch(error){
    clearInterval(heartbeat)
    await worker?.terminate()
    http.close();db.close()
    throw error
  }
  next=performance.now()+50
  // Schedule from the fixed simulation deadline, not the finish of the
  // last callback. Yield to sockets between batches of five late ticks.
  let clock
  function schedule(){
    const delay=draining?50:Math.max(1,Math.ceil(next-performance.now()))
    clock=setTimeout(()=>{
      advance()
      if(!stopped)schedule()
    },delay)
  }
  schedule()
  return {game,async close(){
    closing=true
    clearTimeout(clock);clearInterval(heartbeat)
    for(const id of clients.keys())drop(id)
    // A proxy can leave a partial request open after the last pilot
    // disconnects. Don't let it hold the checkpoint until systemd kills
    // the process. Already accepted admin operations must still finish.
    await new Promise(ok=>{
      const grace=setTimeout(()=>http.closeAllConnections(),1500)
      http.close(()=>{clearTimeout(grace);ok()})
    })
    if(busy)await new Promise(ok=>{apiDrained=ok})
    await Promise.all([...game.land.values()].map(w=>w.solver?.close()))
    if(worker){
      const exit=once(worker,'exit')
      worker.postMessage(null)
      await exit
    }
    if(!stopped){
      // A maintenance freeze has already drained every writer, saved the
      // full world and verified it on disk. Taking a second snapshot here
      // can exhaust the heap on a heavily excavated world. An ordinary
      // shutdown (including a thawed game at the same tick) still saves.
      const verified=frozen&&saved===game.s.tick
      if(!verified)flush()
      db.endPlay()
      db.checkpoint({verify:!verified})
      await report()
    }else process.exitCode=1
    db.close()
  }}
}
async function main(){
  process.umask(0o077)
  const env=process.env,port=Number(env.PORT||4190)
  insist(env.CLOUDBREAK_DATA,'Set CLOUDBREAK_DATA to a private directory')
  const dir=resolve(env.CLOUDBREAK_DATA)
  if(process.argv.includes('--init')){
    insist(env.CLOUDBREAK_ADMIN?.length>=12,'Choose a parent passphrase of at least 12 characters')
    const db=store(dir,{admin:await pinHash(env.CLOUDBREAK_ADMIN),world:firstWorld()})
    db.checkpoint();db.close();return
  }
  if(process.argv.includes('--check')||process.argv.includes('--backup')){
    const db=store(dir)
    let state=db.read()
    if(process.argv.includes('--backup')){
      const to=resolve(process.argv[process.argv.indexOf('--backup')+1])
      mkdirSync(to,{recursive:true,mode:0o700})
      db.backup(join(to,'family.sqlite'))
      const copy=store(to)
      const snapshot=copy.read()
      insist(snapshot.id===state.id&&snapshot.tick>=state.tick&&snapshot.tick<=db.read().tick,'Backup mismatch')
      state=snapshot
      copy.close()
    }
    db.close()
    // The updater compares the stored checkpoint across releases. Game
    // validates it and migrates only the in-memory copy during inspection.
    const schema=state.schema
    new Game(state)
    console.log(JSON.stringify({world:state.id,tick:state.tick,schema}))
    return
  }
  const bind=env.CLOUDBREAK_BIND||'127.0.0.1'
  insist(bind==='127.0.0.1'||env.CLOUDBREAK_ORIGIN?.startsWith('https://'),'Configure internal HTTPS first')
  const server=await run(dir,port,env.CLOUDBREAK_ORIGIN||'http://127.0.0.1:'+port,
    {bind,version:env.CLOUDBREAK_VERSION,control:env.CLOUDBREAK_CONTROL,preview:env.CLOUDBREAK_PREVIEW==='1'})
  console.log('Cloudbreak listening on port',port)
  let exiting=false
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{
    if(exiting)return
    exiting=true;await server.close()
  })
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main()
