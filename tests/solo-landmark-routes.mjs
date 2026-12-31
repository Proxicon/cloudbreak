// Exercise the solo simulation against its own seeded terrain. Fixtures stage
// pilots at each approach. The controllers handle motion on each leg.
// Pass planet IDs to run a subset, or no arguments to play through all seven.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {q} from './fixture.mjs'
import {routes} from './landmark-routes.mjs'
import {lithicForms} from '../src/outcrop-data.js'
const {createDrive,profiles}=await import('./qa-driving.mjs')
const {freshRail}=await import('./qa-tracks.mjs')
const orbital=await import('./qa-orbital.mjs')
const t=q.trip,w=q.valley,r=q.roads,o=q.ocean,f=q.carrierDeck
const dt=1/30,keys=(...buttons)=>new Set(buttons),forward=keys('KeyW'),reverse=keys('KeyS')
const selected=process.argv.slice(2).map(Number)
assert(selected.every(id=>routes.some(r=>r.id===id)),'Unknown route')
const results=[],failures=[]
const want=(condition,label)=>{if(!condition)failures.push([t.planet,label])}
const at=(site,ahead=0,side=0)=>{
  const {x,z,yaw}=site,c=Math.cos(yaw),s=Math.sin(yaw)
  return {x:x-ahead*s+side*c,z:z-ahead*c-side*s,yaw}
}
const progress=(p,site)=>-(p.x-site.x)*Math.sin(site.yaw)-(p.z-site.z)*Math.cos(site.yaw)
const round=n=>Math.round(n*100)/100
function record(kind,route,values){
  assert(Object.values(values).every(Number.isFinite),kind+' non-finite position')
  const metrics=Object.fromEntries(Object.entries(values).map(([k,n])=>[k,round(n)]))
  const row={id:t.planet,seed:w.seed(),kind,route,...metrics}
  console.log(row.id,kind,route,metrics)
  results.push(row)
}
function clear(kind,b,yaw=b.yaw){
  assert([b.x,b.y,b.z,yaw].every(Number.isFinite),kind+' invalid pose')
  assert(!w.prospect.blocksHull(kind,b.x,b.y,b.z,yaw),kind+' penetrated a rock on '+t.planet)
}
function arrive(route){
  const {id,seed}=route
  if(id){
    t.state.sea.pilot=-1
    t.board();t.state.flight='hover';t.state.dock=-1;t.ship.y=1680
    t.key('KeyT');assert.equal(t.menu,'space')
    t.key('KeyF') // Bring Meridian with the Kestrel.
    const random=Math.random
    // Only the first draw selects a save seed. Restore ordinary randomness
    // before this planet's weather and scenery start ticking.
    Math.random=()=>{Math.random=random;return (-seed-id-5)/1e8}
    try{t.key('Digit'+(id+1))}finally{Math.random=random}
  }
  assert.equal(t.planet,id)
  assert.equal(w.seed(),seed)
  assert.equal(t.state.sky.meridian,id)
  q.navigation.setAway(t.away)
  for(let i=0;i<130&&t.state.sky.follow;i++)t.step(dt,keys())
  assert(!t.state.sky.follow)
  t.state.ride=''
  t.state.sea.pilot=-1
  q.syncBay()
  for(const site of [route.arch,route.landmark]){
    const hit=w.prospect.formations(site.x,site.z,1).find(v=>v.x===site.x&&v.z===site.z)
    assert(hit,'Missing formation '+site.form)
    assert.equal(lithicForms[hit.form].name,site.form)
    site.rock=hit
    console.log(id,site.form,hit.y,hit.height,hit.scale)
  }
}
function meridian(){
  // Meridian stays in orbit. Dock from chart altitude, ride both lift
  // stages, inspect the map, then fly the Kestrel out through the door.
  const a=t.state.sky
  t.board()
  t.state.dock=-1;t.state.flight='hover'
  t.ship.set(42,1680,62)
  t.key('KeyM')
  const idle=keys()
  for(let i=0;i<420&&!a.shipBay;i++)t.step(dt,idle)
  assert(a.shipBay,'Meridian docking')
  t.key('KeyE')
  q.navigation.moveTo(t.ship.clone().set(orbital.liftX,orbital.FLOOR,orbital.liftZ))
  t.key('KeyE');t.key('KeyE')
  assert.equal(a.level,2)
  t.key('KeyT');assert.equal(t.menu,'space')
  t.key('Escape');t.key('KeyG')
  t.board()
  t.step(dt,idle) // Release the touchdown interlock before pressing lift.
  for(let i=0;i<35;i++)t.step(dt,keys('Space'))
  assert(!a.shipBay,'Meridian launch')
  t.key('KeyL')
  for(let i=0;i<260&&a.route;i++)t.step(dt,idle)
  assert(!a.route&&!a.shipBay&&!orbital.inBay(t.ship.x,t.ship.y,t.ship.z))
  record('Meridian','dock, bridge and depart',{exitZ:t.ship.z-orbital.CZ})
  t.state.ride=''
}
function scout(site){
  const {x,z,yaw}=at(site,-13)
  q.jumpTo(x,q.sample(x,z),z,yaw)
  const p=q.navigation.player
  for(let i=0;i<140&&progress(p,site)<11;i++)q.navigation.walk(dt,yaw,1,0,false,w.grip(p.x,p.y,p.z))
  const passed=progress(p,site)
  assert(o.action('KeyJ','explore',yaw))
  assert.equal(t.state.sea.pilot,4)
  for(let i=0;i<22;i++)o.step(dt,keys('Space'))
  for(let i=0;i<50&&progress(p,site)>-12;i++)o.step(dt,reverse)
  const back=progress(p,site)
  o.action('KeyJ','explore',yaw)
  record('Pilot','walk and jetpack',{passed,back})
  want(passed>=11&&back<=-12,'walk and jetpack')
}
function mountRoad(kind,start){
  const {x,z,yaw}=start
  q.jumpTo(x,q.sample(x,z),z)
  if(kind==='ATV'){
    t.state.sea.atvs[0]=t.planet
    q.mount(0);q.syncBay()
  }else{
    const row=r.fleet().find(v=>v.kind===kind)
    row.place=t.planet
    row.body=createDrive(kind,x,q.sample(x,z),z,yaw+Math.PI)
    assert(r.mount(kind),'mount '+kind)
  }
  assert(r.move(x,q.sample(x,z),z,yaw+Math.PI))
  assert.equal(r.active().kind,kind)
}
function cars(site){
  const support=lithicForms[site.rock.form].boxes[0][0]*site.rock.scale
  for(const kind of Object.keys(profiles)){
    mountRoad(kind,at(site,-13))
    const place=side=>{
      const {x,z}=at(site,-13,side)
      assert(r.move(x,q.sample(x,z),z,site.yaw+Math.PI))
    }
    function go(towards,target){
      for(let i=0;i<300;i++){
        q.drive(dt,r.active().speed*towards>7?0:towards,0)
        clear(kind,r.active())
        if(progress(r.active(),site)*towards>=target*towards)break
      }
      return progress(r.active(),site)
    }
    const end=go(1,11),back=go(-1,-10)
    record(kind,'arch',{end,back})
    want(end>=11&&back<=-10,kind+' crossing')
    place(support)
    const hit=go(1,1),withdrawn=go(-1,-10)
    record(kind,'pillar',{hit,withdrawn})
    want(hit< -3.6&&hit> -11&&withdrawn<=-10,kind+' pillar and reverse')
    const park=at(site,-30,24+9*Object.keys(profiles).indexOf(kind))
    r.move(park.x,q.sample(park.x,park.z),park.z,0)
    q.jumpTo(park.x,q.sample(park.x,park.z),park.z)
  }
}
function board(id){
  assert(o.action('Tab','explore',0))
  assert(o.action('Digit'+(id+1),'explore',0))
  assert.equal(t.state.sea.pilot,id)
}
function boats(site){
  const [nx,nz]=site.near
  assert(w.prospect.formations(nx,nz,2).some(v=>v.x===nx&&v.z===nz),'Missing coastal formation')
  const {x,z,yaw}=at(site,-55)
  for(let id=0;id<2;id++){
    const kind=id?'Bubble':'Anchor',boat=t.state.sea.craft[id]
    Object.assign(boat,{x,z,yaw,place:t.planet,y:w.water(x,z)})
    board(id)
    const sea=boat.y
    if(id)for(let i=0;i<12;i++)o.step(dt,keys('KeyQ'))
    const dive=sea-boat.y
    if(id)want(dive>2.5,'submarine dive')
    for(let i=0;i<250&&progress(boat,site)<48;i++)o.step(dt,forward)
    const end=progress(boat,site)
    for(let i=0;i<250&&progress(boat,site)>-25;i++)o.step(dt,reverse)
    const back=progress(boat,site)
    record(kind,'channel',{end,back,dive})
    want(end>=48&&back<=-25,kind+' channel')
    t.state.sea.pilot=-1;o.reset()
  }
  const surface=w.water(site.x,site.z)
  t.ship.set(site.x,surface+20,site.z)
  Object.assign(t.state,{dock:-1,flight:'hover',yaw,view:yaw,velocity:0})
  t.board()
  assert(o.action('KeyL','explore',yaw),'Kestrel landing request')
  for(let i=0;i<30;i++){
    t.step(dt,keys());o.step(dt,keys())
  }
  const depth=surface-w.heightAt(site.x,site.z)
  want(t.state.sea.afloat&&Math.abs(t.ship.y-surface)<.25,'Kestrel water landing')
  o.action('Space','explore',yaw)
  record('Kestrel','float and lift',{depth,lift:t.ship.y-surface})
  want(!t.state.sea.afloat&&t.ship.y-surface>3,'Kestrel lift off water')
  t.state.ride=''
}
function mechs(site){
  for(let id=2;id<4;id++){
    const kind=id===2?'Sol':'Nova',v=t.state.sea.craft[id]
    const {x,z,yaw}=at(site,-17)
    Object.assign(v,{x,z,yaw,place:t.planet,y:w.heightAt(x,z)})
    board(id)
    for(let i=0;i<70;i++)o.step(dt,forward)
    clear(kind,v)
    const stop=progress(v,site)
    for(let i=0;i<52;i++)o.step(dt,reverse)
    const back=progress(v,site)
    for(let i=0;i<24;i++)o.step(dt,keys('Space'))
    for(let i=0;i<65&&progress(v,site)<18;i++)o.step(dt,forward)
    const end=progress(v,site)
    record(kind,'ground and flight',{stop,back,end})
    want(stop> -15&&stop< -5&&back<stop-6&&end>=18,kind+' ground and flight')
    t.state.sea.pilot=-1;o.reset()
  }
}
function fly(site,low){
  const {x,z,yaw}=at(site,-36)
  t.ship.set(x,w.heightAt(x,z)+5.1,z)
  if(!low)t.ship.y=Math.max(t.ship.y,site.rock.y+site.rock.height)+28
  Object.assign(t.state,{dock:-1,flight:'hover',yaw,view:yaw,velocity:0,pitch:0})
  t.board()
  const controls=low?keys('KeyW','KeyQ'):forward
  for(let i=0;i<48;i++){
    t.step(dt,controls)
    clear('Kestrel',t.ship,t.state.yaw)
  }
  const stop=progress(t.ship,site)
  if(low){
    for(let i=0;i<26;i++)t.step(dt,reverse)
    const back=progress(t.ship,site)
    record('Kestrel','low flight',{stop,back})
    want(stop< -8&&back<stop-12,'Kestrel low altitude collision')
  }else{
    record('Kestrel','overflight',{end:stop})
    want(stop>25,'Kestrel overflight')
  }
  t.state.ride=''
}
function assist(site){
  t.ship.set(site.x,site.rock.y+site.rock.height+30,site.z)
  Object.assign(t.state,{dock:-1,flight:'hover',yaw:site.yaw,view:site.yaw,velocity:0})
  t.board()
  t.key('KeyL')
  const started=t.descending
  const idle=keys()
  for(let i=0;i<230&&t.descending;i++){
    t.step(dt,idle)
    clear('Kestrel',t.ship,t.state.yaw)
  }
  assert(!t.descending,'unresolved assisted descent')
  const separation=Math.hypot(t.ship.x-site.x,t.ship.z-site.z)
  // Only densely forested Verdara has no legal pad in the search radius.
  // A blanket refusal to land must fail on every clear site.
  if(!started){
    assert.equal(t.planet,5)
    assert.equal(t.state.flight,'hover')
    assert.equal(separation,0)
  }else{
    assert.equal(t.state.flight,'park')
    assert(separation>site.rock.radius)
  }
  record('Kestrel','assisted '+t.state.flight,{separation,rise:t.ship.y-site.rock.y})
  t.state.ride=''
}
function rail(site){
  const {x,z}=at(site,-155),rail=t.state.rail
  Object.assign(rail,freshRail(),{x,z,dx:0,dz:-1})
  t.state.ride='train'
  for(let i=0;i<300&&progress(rail,site)<165;i++)t.step(dt,forward)
  const end=progress(rail,site)
  for(let i=0;i<100&&rail.speed;i++)t.step(dt,keys('Space'))
  record('Rail','express',{end,brakedSpeed:rail.speed})
  want(end>=165&&!rail.speed,'rail grade and braking')
  t.state.ride=''
}
function tour(site){
  // Follow the nearest dry line tangent to the original tour landmark.
  // Survey the start and the exit before choosing which side to skirt.
  const paths=[]
  for(let i=0;i<16;i++){
    const orientation={...site,yaw:site.yaw+i*Math.PI/8}
    const track=at(orientation,0,site.rock.radius+5)
    const samples=Array.from({length:15},(_,n)=>at(track,n*2-14))
    const height=samples.map(p=>q.sample(p.x,p.z))
    if(samples.some((p,n)=>w.water(p.x,p.z)>height[n]+.15))continue
    paths.push({track,grade:Math.max(...height)-Math.min(...height)})
  }
  paths.sort((a,b)=>a.grade-b.grade)
  if(!paths.length){want(false,'No dry landmark detour');return}
  const {track}=paths[0],start=at(track,-13)
  for(const [i,kind] of Object.keys(profiles).entries()){
    mountRoad(kind,start)
    const b=r.active()
    for(let j=0;j<210&&progress(b,track)<12;j++){
      q.drive(dt,b.speed>7?0:1,0)
      clear(kind,b)
    }
    record(kind,'tour '+site.form,{end:progress(b,track),x:track.x,z:track.z,yaw:track.yaw})
    want(progress(b,track)>=12,kind+' landmark detour on '+site.form)
    const park=at(track,-30,24+9*i)
    r.move(park.x,q.sample(park.x,park.z),park.z,0)
    q.jumpTo(park.x,q.sample(park.x,park.z),park.z)
  }
  for(let id=2;id<4;id++){
    const kind=id===2?'Sol':'Nova',v=t.state.sea.craft[id]
    const {x,z,yaw}=at(site,-26)
    Object.assign(v,{x,z,yaw,place:t.planet,y:Math.max(w.heightAt(x,z),w.water(x,z))})
    board(id)
    for(let i=0;i<90&&v.y<site.rock.y+site.rock.height+14;i++)o.step(dt,keys('Space'))
    overflight(site,kind,v,24,()=>o.step(dt,forward))
    t.state.sea.pilot=-1;o.reset()
  }
}
function overflight(site,kind,b,exit,step){
  const top=site.rock.y+site.rock.height
  let clearance=b.y-top
  assert(progress(b,site)< -exit)
  for(let i=0;i<90&&progress(b,site)<exit;i++){
    step()
    clear(kind,b,b.yaw??f.root.rotation.y)
    clearance=Math.min(clearance,b.y-top)
  }
  record(kind,'over '+site.form,{end:progress(b,site),clearance})
  want(progress(b,site)>=exit&&clearance>0,kind+' overflight on '+site.form)
}
function fortress(site,kind,landmark){
  const sky=t.state.sky
  const side=t.planet===3?10:t.planet===6?-10:0
  const {x,z,yaw}=at(site,-54,side)
  const b=f.root.position
  Object.assign(sky,{fortPlace:t.planet,floating:false,flying:false,piloting:false,fortBay:false})
  f.orbit(false)
  w.prepare(x,z)
  f.restore({position:[x,q.sample(x,z),z],yaw,ramp:false})
  const drive=dir=>{
    f.step(dt,dir,0,!dir,0,[],false,t.away)
    clear(kind,b,f.root.rotation.y)
  }
  for(let i=0;i<155;i++)drive(1)
  const stop=progress(b,site)
  for(let i=0;i<110;i++)drive(-1)
  const back=progress(b,site)
  record(kind,'tracks',{stop,back})
  want(stop> -53&&stop< -35&&back<stop-6,kind+' tracks')
  f.park()
  // Lift from the reverse position, clear the span and fly beyond it.
  q.navigation.moveTo(t.ark.station())
  t.key('KeyE')
  assert(sky.piloting,kind+' flight controls')
  t.key('Space')
  const idle=keys()
  for(let i=0;i<205;i++)t.step(dt,idle)
  const rise=b.y-site.rock.y
  for(let i=0;i<80&&progress(b,site)<58;i++)t.step(dt,forward)
  record(kind,'launch and flight',{rise,end:progress(b,site)})
  want(sky.flying&&rise>site.rock.height&&progress(b,site)>=58,kind+' flight')
  for(let i=0;i<80;i++)t.step(dt,idle)
  // Continue under the active crew at cruise height above the tour site.
  const approach=at(landmark,-89)
  w.prepare(approach.x,approach.z)
  const cruise=Math.max(landmark.rock.y+landmark.rock.height,w.heightAt(approach.x,approach.z))+68
  f.restore({position:[approach.x,cruise,approach.z],yaw:approach.yaw,ramp:false})
  overflight(landmark,kind,b,80,()=>t.step(dt,forward))
  for(let i=0;i<80;i++)t.step(dt,idle)
  sky.piloting=sky.flying=false
  f.park()
}
function secondFortress(site,landmark){
  // Change crew through the same transfer command as the deck terminal.
  // Keep the off-duty ship and crew clear of the test approach.
  const s=t.state
  q.snapshot()
  const other=s.reserve
  Object.assign(other,{place:t.planet,wet:false,bay:false})
  const {x,z}=at(site,-330)
  other.hull.position=[x,w.heightAt(x,z),z]
  const wait=at(site,380)
  f.root.position.set(wait.x,q.sample(wait.x,wait.z),wait.z)
  t.transferCrew()
  assert(s.bravo,'transfer to Bravo')
  fortress(site,'Bravo',landmark)
  t.transferCrew()
  assert(!s.bravo,'transfer to Alpha')
}
function beach(){
  // Ocean World's beach landing lane is wide enough for the complete
  // mobile deck. Keep Kestrel on its pad through both transitions.
  const b=f.root.position,sky=t.state.sky
  Object.assign(sky,{fortPlace:6,flying:false,floating:true})
  Object.assign(t.state,{dock:0,flight:'park'})
  f.restore({position:[42,-.75,341],yaw:0,ramp:false})
  w.prepare(42,237)
  const drive=dir=>{
    f.step(.045,dir,0,!dir,0,[],false,true)
    t.step(.045,keys())
    assert(t.ship.distanceTo(f.pad(0).point)<.025,'parked ship slipped off deck')
  }
  for(let i=0;i<278;i++)drive(1)
  for(let i=0;i<27;i++)drive(0)
  const land=b.z,high=b.y
  for(let i=0;i<475;i++)drive(-1)
  for(let i=0;i<27;i++)drive(0)
  record('Alpha','beach',{landZ:land,landY:high,seaZ:b.z,seaY:b.y})
  want(land<117&&high>3&&b.z>256&&Math.abs(b.y+.75)<.2,'Ocean World beach')
}
q.fortress();q.park()
for(const route of structuredClone(routes)){
  if(selected.length&&!selected.includes(route.id))continue
  arrive(route)
  meridian()
  scout(route.arch)
  cars(route.arch)
  tour(route.landmark)
  mechs(route.arch)
  fly(route.arch,true)
  fly(route.landmark,false)
  assist(route.arch)
  if(route.sea)boats(route.sea)
  if(route.rail)rail(route.rail)
  fortress(route.arch,'Alpha',route.landmark)
  secondFortress(route.arch,route.landmark)
  if(route.id===6)beach()
}
if(process.env.WWQA){
  mkdirSync(process.env.WWQA,{recursive:true})
  writeFileSync(join(process.env.WWQA,'solo-landmarks.json'),JSON.stringify({routes,results,failures},null,2))
}
assert.deepEqual(failures,[])
console.log('Passed',results.length,'solo route checks')
