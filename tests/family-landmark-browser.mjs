// Two real WebSocket clients. The fixture moves the parked test vehicle to
// each new approach. Only browser key presses move it across the landmark.
import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as sleep} from 'node:timers/promises'
import {firstWorld,Game,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'
import {routes} from './landmark-routes.mjs'

const port=Number(process.env.FAMILY_PORT||4296),url='http://127.0.0.1:'+port
const out=process.env.WWQA,renderer=process.env.FAMILY_RENDERER||'webgl'
const dir=mkdtempSync(join(tmpdir(),'ford-arch-')),errors=[],results=[]
const crew=[]
let browser,server
async function until(test,what,timeout=15000){
  const start=Date.now()
  while(!await test()){
    if(Date.now()-start>timeout)throw Error('Timed out '+what)
    await sleep(20)
  }
}
async function joinPilot({name,pin,device}){
  const page=await browser.newPage({viewport:{width:1152,height:648}})
  page.on('pageerror',e=>errors.push(e.message))
  await page.context().addCookies([{name:'device',value:device,url,httpOnly:true,sameSite:'Strict'}])
  await page.goto(url+'/?qa&renderer='+renderer)
  await page.getByRole('button',{name,exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,null,{timeout:100000})
  return page
}
function park(game,v,route){
  const {arch:{x,z,yaw},id}=route
  // Approach from the uphill half of the lane. The ATV rolls downhill
  // between the outbound pass and the reversing manoeuvre on a camber.
  const w=game.world(id),c=Math.cos(yaw),s=Math.sin(yaw)
  const grade=(w.floor(x+1.5*c,z-1.5*s)-w.floor(x-1.5*c,z+1.5*s))/3
  const lane=Math.max(-.95,Math.min(.95,7*grade))
  const a=x+16*s+lane*c,b=z+16*c-lane*s
  assert.equal(w.terrain.seed,route.seed)
  Object.assign(v,{planet:id,x:a,z:b,y:w.floor(a,b),yaw,carrier:null})
  delete v.road
  for(const [i,c] of crew.entries()){
    const p=game.s.players[c.id]
    if(p.seat)assert.equal(p.seat,v.id)
    const dx=p.seat?0:i?3:-3
    Object.assign(p,{planet:id,x:a+dx*Math.cos(yaw),z:b-dx*Math.sin(yaw),y:v.y,yaw,vy:0})
    if(!p.visits.includes(id))p.visits.push(id)
  }
}
async function waitForArch(page,{x,z,form}){
  await page.waitForFunction(({x,z,form})=>{
    const pos=crewReport().position
    if(!pos||Math.hypot(pos[0]-x,pos[2]-z)>22)return false
    return crewField().scene.children.some(m=>{
      if(!m.visible||!m.name.startsWith('Prospecting · rock '+form+' '))return false
      const a=m.instanceMatrix.array
      for(let i=0;i<m.count*16;i+=16)if(Math.hypot(a[i+12]-x,a[i+14]-z)<.01)return true
      return false
    })
  },{x,z,form},{timeout:60000})
}
try{
  if(out)mkdirSync(out,{recursive:true})
  const seed=firstWorld()
  for(const {id,seed:n} of routes)if(id)seed.planets[id]={...structuredClone(seed.planets[0]),id,seed:n,hydro:undefined}
  const game=new Game(seed)
  for(const [i,name] of ['Rover','Surveyor'].entries()){
    const p=game.create(name,'#87aecd',i)
    crew.push({name,id:p.id,device:token(),pin:String(1000+Math.floor(9000*Math.random()))})
  }
  const vehicle=crew[0].id+'-ATV'
  park(game,game.s.fleet[vehicle],routes[0])
  const db=store(dir,{admin:await pinHash(token()),world:game.s})
  try{
    for(const [i,c] of crew.entries()){
      db.approve(c.device,'Route fixture '+i)
      db.save(game.s,{id:c.id,pin:await pinHash(c.pin)})
    }
  }finally{db.close()}
  server=await run(dir,port,url,{dist:'dist'})
  const g=server.game,v=g.s.fleet[vehicle]
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  const driver=await joinPilot(crew[0])
  await driver.keyboard.press('e')
  await until(()=>v.driver===crew[0].id,'boarding as driver')
  const passenger=await joinPilot(crew[1])
  await passenger.keyboard.press('e')
  await until(()=>crew.every(c=>g.s.players[c.id].seat===vehicle),'boarding as passenger')
  await driver.bringToFront()
  for(const route of routes){
    const {id,arch}=route
    if(id)park(g,v,route)
    console.log('Loading',id,arch.form)
    await driver.keyboard.down('Space')
    await Promise.all([driver,passenger].map(p=>waitForArch(p,arch)))
    const report={id,form:arch.form,backend:await driver.evaluate(()=>crewReport().backend)}
    const distance=()=>-(v.x-arch.x)*Math.sin(arch.yaw)-(v.z-arch.z)*Math.cos(arch.yaw)
    const offset=()=>Math.abs((v.x-arch.x)*Math.cos(arch.yaw)-(v.z-arch.z)*Math.sin(arch.yaw))
    const read=()=>Math.round(distance()*100)/100
    report.start=read()
    assert.ok(report.start< -12)
    const start=g.s.tick
    const drive=async(key,direction)=>{
      await driver.keyboard.up('Space')
      let crossed=false,held=false,peak=0
      const trace=[]
      try{
        await until(async()=>{
          assert.equal(v.driver,crew[0].id)
          assert.ok(crew.every(c=>g.s.players[c.id].seat===vehicle))
          assert.ok(!g.world(id).prospect.blocksHull('ATV',v.x,v.y,v.z,v.yaw),'pillar contact')
          if(trace.at(-1)?.tick!==g.s.tick)trace.push({tick:g.s.tick,metres:read(),side:+offset().toFixed(3),speed:+v.road.speed.toFixed(2)})
          if(Math.abs(distance())<2){
            crossed=true
            peak=Math.max(peak,offset())
            assert.ok(peak<1,'missed arch centre on '+id+' by '+peak)
          }
          if(distance()*direction>=9)return true
          // Modulate the accelerator and come to rest before changing
          // direction. A full-speed reversal drifts on the ice.
          const gas=v.road.speed*direction<(held?6:4)
          if(gas!==held)await driver.keyboard[gas?'down':'up'](key)
          held=gas
          return false
        },key+' on '+id)
      }finally{await driver.keyboard.up(key)}
      assert.ok(crossed,'no frame through centre')
      await driver.keyboard.down('Space')
      await until(()=>Math.abs(v.road?.speed)<.18,'braking')
      const stop=g.s.tick
      await passenger.waitForFunction(({stop,x,z})=>{
        const {tick,position:p}=crewReport()
        return tick>=stop&&p&&Math.hypot(p[0]-x,p[2]-z)<1.5
      },{stop,x:v.x,z:v.z},{timeout:20000})
      report[key]={peak:+peak.toFixed(3),samples:trace.length}
      if(out)writeFileSync(join(out,'family-'+id+'-'+key+'.json'),JSON.stringify(trace))
      return read()
    }
    if(out)await driver.screenshot({path:join(out,'family-'+id+'.jpg'),quality:88})
    report.forward=await drive('w',1)
    report.reverse=await drive('s',-1)
    await driver.keyboard.up('Space')
    report.ticks=g.s.tick-start
    results.push(report)
    console.log(JSON.stringify(report))
    if(out)writeFileSync(join(out,'family-browser.json'),JSON.stringify(results,null,2))
  }
  // Return to Home for the long-distance pickup that once clipped the
  // departure pier. Stage both ends, then use only crew controls.
  const home=routes[0],{x,z,yaw}=home.arch,world=g.world(0)
  const point=d=>({x:x+d*Math.sin(yaw),z:z+d*Math.cos(yaw),yaw})
  const ship=g.s.fleet[crew[0].id+'-Kestrel']
  const bay=point(12.5),stop=point(-460)
  await driver.keyboard.down('Space')
  park(g,v,{...home,arch:point(-476)})
  Object.assign(ship,bay,{y:world.floor(bay.x,bay.z),air:false})
  g.carry(ship)
  const see=(page,q)=>page.waitForFunction(({x,z})=>{
    const p=crewReport().position
    return p&&Math.hypot(p[0]-x,p[2]-z)<5
  },q,{timeout:30000})
  await Promise.all([driver,passenger].map(page=>see(page,stop)))
  await passenger.keyboard.press('e')
  await until(()=>!g.s.players[crew[1].id].seat,'passenger exit before pickup')
  await driver.bringToFront()
  await driver.keyboard.press('c')
  await until(()=>ship.task?.kind==='retrieve','tractor dispatch')
  await driver.keyboard.up('Space')
  const path=[]
  await until(()=>{
    assert.ok(!world.prospect.blocksHull(ship.kind,ship.x,ship.y,ship.z,ship.yaw),'pickup hit bridge')
    if(g.s.tick!==path.at(-1)?.tick)path.push({tick:g.s.tick,x:ship.x,y:ship.y,z:ship.z})
    return !ship.task
  },'return to ship')
  assert.equal(v.carrier,ship.id)
  assert.equal(v.lock,undefined)
  assert.equal(ship.driver,crew[0].id)
  assert.equal(g.s.players[crew[0].id].seat,ship.id)
  assert.equal(g.s.players[crew[1].id].seat,null)
  const done=g.s.tick
  await driver.waitForFunction(({done,y})=>{
    const r=crewReport()
    return r.tick>=done&&r.position?.[1]>y-4
  },{done,y:ship.y},{timeout:15000})
  if(out){
    writeFileSync(join(out,'family-pickup.json'),JSON.stringify(path))
    await driver.screenshot({path:join(out,'family-pickup.jpg'),quality:88})
  }
  console.log('Home pickup complete',path.length,'samples')
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}
