// Pass the existing read-only valley export. Do not attach to an existing browser.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict')
const path=require('node:path'),out=path.resolve(process.env.WWQA||'planning/phase-7/7.3/evidence')
fs.mkdirSync(out,{recursive:true})
const url=process.env.GAME||'http://127.0.0.1:4173/index.html'
const fixture=fs.readFileSync(process.argv[2],'utf8'),original=JSON.parse(fixture)
;(async()=>{
 const b=await chromium.launch({channel:'msedge'})
 const errors=[],assets=new Set()
 try{
  const p=await b.newPage({viewport:{width:1360,height:760}})
  p.on('pageerror',e=>errors.push(e.message))
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url())
    if(r.ok()&&/\/assets\/|\/audio\//.test(r.url()))assets.add(new URL(r.url()).pathname)})
  p.on('worker',w=>assets.add(new URL(w.url()).pathname))
  const ev=(fn,arg)=>p.evaluate(fn,arg),key=k=>p.keyboard.press(k),until=f=>p.waitForFunction(f,null,{timeout:90000})
  const ready=()=>until(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
  const load=async()=>{
   await p.reload();await ready()
   const result=await ev(()=>{const q=cloudbreakQA,s=q.state(),t=q.trip
    return {title:document.querySelector('#play').textContent,seed:s.seed,count:q.snapshot().world.count,altitude:t.ship.y,
     mode:t.state.ride,world:t.planet,backend:s.pacing.graphics,player:s.at}})
   console.log(result)
   assert.equal(result.title,'Continue playground')
   assert.equal(result.count,original.world.count);assert.equal(result.seed,original.seed)
   return result
  }
  await p.goto(url+'?qa');await ready()
  assert(await ev(async text=>{const q=cloudbreakQA;q.restore(await q.saves.import(new File([text],'valley.json')));return q.save()},fixture))
  await load();await p.click('#play')
  await p.waitForTimeout(1200)
  await p.screenshot({path:path.join(out,'release-continue.jpg'),quality:90})
  await ev(()=>{const q=cloudbreakQA
   if(q.state().mode==='fortress')q.park()
   if(q.trip.state.ride!=='ship')q.trip.board()
  })
  await p.keyboard.down('Space');await until(()=>cloudbreakQA.trip.ship.y>145);await p.keyboard.up('Space')
  await key('n');await until(()=>cloudbreakQA.ocean.open)
  await key('Escape');await until(()=>!cloudbreakQA.ocean.open&&!cloudbreakQA.state().paused)
  await key('Escape');await p.waitForSelector('#menu[open]');await p.click('#resume')
  await until(()=>!cloudbreakQA.state().paused&&!cloudbreakQA.ocean.open)
  await p.waitForTimeout(500)
  assert(await ev(()=>cloudbreakQA.save()))
  const after=await load();assert.equal(after.mode,'ship');assert(after.altitude>=145)
  await p.click('#play')
  await until(()=>cloudbreakQA.state().world.water.engine==='worker'&&cloudbreakQA.audioReport().voices>0)
  await p.waitForTimeout(900)
  const report=await ev(()=>{const q=cloudbreakQA,s=q.state()
    return {audio:q.audioReport().loops,failed:q.audioReport().failed,water:s.world.water,roll:q.trip.bank,chart:q.trip.menu,book:q.ocean.open}})
  assert(!report.chart&&!report.book&&!report.roll)
  assert.deepEqual(report.failed,[])
  await p.screenshot({path:path.join(out,'release-flight.jpg'),quality:92})
  for(const prefix of ['/assets/terrain-worker-','/assets/flow-worker-','/audio/phase-7/bank.json','/assets/index-'])
    assert([...assets].some(x=>x.startsWith(prefix)),prefix)
  assert([...assets].some(x=>x.endsWith('.ogg')))
  assert.deepEqual(errors,[])
  console.log('Continue, flight, journal, pause, reload, workers and local audio PASS',report)
 }finally{fs.writeFileSync(path.join(out,'served-assets.json'),JSON.stringify({assets:[...assets],errors},null,2));await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
