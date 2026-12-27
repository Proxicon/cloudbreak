import {test,after} from 'node:test'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {routes} from './landmark-routes.mjs'
import {lithicForms} from '../src/outcrop-data.js'
import {profiles} from '../src/driving.ts'

const fortress=kind=>['Alpha','Bravo','Delta'].includes(kind)
const pose=(site,aft,side=0)=>{
  const {x,z,yaw}=site,c=Math.cos(yaw),s=Math.sin(yaw)
  return {x:x+aft*s+side*c,z:z+aft*c-side*s,yaw}
}
const along=(site,v)=>(v.x-site.x)*Math.sin(site.yaw)+(v.z-site.z)*Math.cos(site.yaw)
const side=(site,v)=>(v.x-site.x)*Math.cos(site.yaw)-(v.z-site.z)*Math.sin(site.yaw)
const round=x=>Math.round(x*100)/100
const results=[]
after(()=>{
  if(process.env.WWQA){
    mkdirSync(process.env.WWQA,{recursive:true})
    writeFileSync(join(process.env.WWQA,'family-landmarks.json'),JSON.stringify(results,null,2))
  }
})

// Only stage the initial spawns. Movement uses the socket command contract
// with a live seat epoch, an opposing passenger input and real 50 ms steps.
function expedition({id,seed}){
  const state=firstWorld()
  if(id)state.planets[id]={...structuredClone(state.planets[0]),id,seed,hydro:undefined}
  const g=new Game(state),w=g.world(id),fleet=g.s.fleet
  const crew=['Scout','Lookout'].map((name,i)=>{
    const p=g.create(name,'#88aacc',i)
    g.connect(p.id)
    return p
  })
  const [pilot,guest]=crew
  function act(p,op,fields={}){
    g.action(p.id,{seq:g.active.get(p.id).seq+1,planet:p.planet,seat:p.seat,epoch:fleet[p.seat]?.epoch,op,...fields})
  }
  const siteAt=({x,z,form})=>{
    const f=w.prospect.formations(x,z,0)[0]
    assert.ok(f&&f.x===x&&f.z===z)
    if(form)assert.equal(lithicForms[f.form].name,form)
    return f
  }
  const log=[]
  function run(kind,site,offset,lane,mode,check){
    const at=pose(site,offset,lane),start=g.s.tick
    const label=id+' '+kind+' '+mode
    const foot=kind==='Pilot',water=site.near,orbit=kind==='Meridian',train=kind==='Rail'
    const key=orbit?'meridian':train?'train':kind==='Base'?'base':'test'
    const old=fleet[key]
    const surface=water?w.surface(at.x,at.z,start):w.floor(at.x,at.z)
    // Flying tours begin on approach, clear of both the starting slope
    // and the landmark. The arch cases exercise takeoff from the ground.
    const overflight=mode==='tour'&&!orbit
    const y=orbit?17980:train?3:overflight?Math.max(surface,w.floor(site.x,site.z))+85:
      surface+(kind==='Kestrel'?(mode==='landing'?85:4):0)
    const v=foot?pilot:{...(old??fleet.nova),id:key,kind,...at,y,planet:id,driver:null,epoch:0,air:kind==='Kestrel'||overflight}
    if(!foot)fleet[key]=v
    if(mode==='wing sweep')v.velocity=370
    if(train)v.route={...old.route,x:v.x,z:v.z,dx:0,dz:-1}
    const riders=foot||kind==='Base'?[pilot]:crew
    for(const [index,p] of crew.entries()){
      const board=!foot&&riders.includes(p)
      const location=board?pose(v,fortress(kind)?34:orbit?140:0,index):pose(site,offset,24*index+lane)
      Object.assign(p,location,{planet:id,y:board?y+(fortress(kind)?16:orbit?20:0):w.floor(location.x,location.z),vy:0,swim:false,jet:false})
      if(kind==='Base'&&!index)Object.assign(p,{x:26.4,y:10,z:-6.15})
      if(board)act(p,'board',{target:key})
      act(p,'resume')
    }
    if(!foot)assert.equal(v.driver,pilot.id,label)
    function input(p,move,lift,extra){
      act(p,'input',{move,lift,strafe:0,yaw:site.yaw,pitch:0,boost:fortress(kind),...extra})
    }
    if(guest.seat)input(guest,-1,-1,{yaw:site.yaw+Math.PI})
    const distance=()=>along(site,v)
    function tick(move=1,lift=0,extra){
      input(pilot,move,lift,extra)
      g.step()
      assert.ok(Number.isFinite(v.x+v.y+v.z+v.yaw),label+' finite pose')
      if(!foot)assert.equal(v.driver,pilot.id,label+' lost driver')
      if(overflight)assert.ok(v.air&&Math.abs(side(site,v))<10,label+' left flight path')
      if(mode==='tour detour')assert.ok(Math.abs(side(site,v)-lane)<1.5,label+' left the lane')
      for(const p of riders){
        assert.equal(p.seat,foot?null:key,label+' seat')
        assert.ok(p.x===v.x&&p.z===v.z&&p.y===v.y&&p.planet===id,label+' lost rider')
      }
      if(train){
        assert.ok(!w.prospect.formations(v.x,v.z,16).length,label+' obstructed track')
      }else if(kind!=='Base'&&!orbit){
        assert.ok(!w.prospect.blocksHull(kind,v.x,v.y,v.z,v.yaw),label+' overlap at '+round(distance()))
        if(water)assert.ok(v.y>w.terrain.height(v.x,v.z),label+' grounded')
        else assert.ok(v.y>=w.floor(v.x,v.z)-.35,label+' forced below ground')
        if(water&&fortress(kind))for(const x of [-50,44])for(const z of [-36,56]){
          const p=pose(v,z,x)
          assert.ok(w.water(p.x,p.z)-w.floor(p.x,p.z)>1.35,label+' hull ran ashore')
        }
      }
    }
    function until(done,move=1,lift=0,max=220,extra){
      let n=0
      while(!done()&&n++<max)tick(move,lift,extra)
      assert.ok(done(),label+' stuck at '+round(distance())+' m, height '+round(v.y))
    }
    const details=check({v,distance,until,tick,label,personal:fleet[pilot.id+'-Kestrel'],
      command:(op,data)=>act(pilot,op,data)})
    const frame=g.frame(guest.id)
    const seen=foot?frame.pilots.find(o=>o.id===pilot.id):frame.fleet.find(o=>o.id===key)
    assert.ok(seen&&seen.x===v.x&&seen.z===v.z&&seen.y===v.y&&seen.planet===id,label+' observer')
    if(!foot)assert.equal(seen.driver,pilot.id,label)
    log.push({kind,mode,x:site.x,z:site.z,yaw:site.yaw,lane:round(lane),
      steps:g.s.tick-start,from:offset,to:round(distance()),...details})
    for(const p of crew)act(p,'rescue')
    if(old)fleet[key]=old
    else delete fleet[key]
  }
  return {w,run,siteAt,log}
}

for(const route of routes)test('two pilots drive the seeded landmark routes on planet '+route.id,()=>{
  const {id,arch,landmark,sea,rail}=route
  const {w,run,siteAt,log}=expedition(route)
  const f=siteAt(arch),tour=siteAt(landmark)
  const pier=side(arch,f.feet[0])
  for(const kind of ['Pilot',...Object.keys(profiles)]){
    run(kind,arch,12,0,'through',({distance,until,v,label})=>{
      // Slow to 9 m/s through the opening and brake before reversing.
      const throttle=kind==='Pilot'?1:9/profiles[kind].speed
      until(()=>distance()<=-10,throttle)
      assert.ok(Math.abs(side(arch,v))<1,label+' missed the opening')
      const forward=round(distance())
      if(v.road)until(()=>Math.abs(v.road.speed)<.1,0,0,100,{brake:true})
      until(()=>distance()>=10,-1)
      assert.ok(Math.abs(side(arch,v))<1,label+' missed the return')
      return {forward}
    })
    // On Inferno the left approach now strikes a basalt boulder before
    // reaching the pier. Drive at the opposite foot to test the arch itself.
    run(kind,arch,12,id===4&&kind!=='Pilot'?-pier:pier,'pier',stopAndBack)
  }
  function stopAndBack({v,distance,tick,until,label}){
    let stationary=0
    for(let i=0;i<160&&stationary<5;i++){
      const before=distance()
      tick()
      stationary=Math.abs(before-distance())<1e-5?stationary+1:0
    }
    const stop=distance()
    const nose=profiles[v.kind]?.halfLength??(fortress(v.kind)?36:v.kind==='Kestrel'?9:v.kind?4.4:.4)
    assert.ok(stationary===5&&stop>nose&&stop<54,label+' missed collision at '+round(stop))
    const q=pose(v,-1)
    assert.ok(w.prospect.blocksHull(v.kind??'Pilot',q.x,v.y,q.z,v.yaw),label+' no obstruction at '+round(stop))
    if(id===6&&v.kind==='Kudu'){
      // A tyre resting on a stone keeps pushing the roof up into the arch.
      for(let i=0;i<20;i++)tick()
      assert.equal(distance(),stop)
      assert.equal(v.road.boulder,1)
      assert.equal(v.road.bump,1)
    }
    until(()=>distance()>stop+4,-1)
    return {stop:round(stop),reverse:round(distance()-stop)}
  }
  for(const kind of ['Sol','Nova','Kestrel','Alpha','Bravo','Delta']){
    const heavy=fortress(kind)
    // Clear the neighbouring gate on planet 3 and the steep rear
    // bogie approach on Ocean World, keeping the pier in the hull's path.
    const trackOffset=id===3?10:id===6?-10:0
    run(kind,arch,heavy?54:20,heavy?trackOffset:0,'stop and fly over',leg=>{
      const result=stopAndBack(leg)
      leg.until(()=>leg.v.y>f.y+f.height+20,0,1)
      if(heavy){
        leg.until(()=>leg.distance()<.5)
        assert.throws(()=>leg.command('land'),/rock formation/)
        assert.ok(leg.v.air&&!leg.v.task)
      }
      leg.until(()=>leg.distance()<(heavy?-65:-16))
      return result
    })
  }
  if(!id)run('Kestrel',arch,9.5,18.5,'wing sweep',({v,command,tick,distance,until})=>{
    // One boost frame clears the entire pier at this speed. Its start
    // and end are clear, but the left wing crosses the support in between.
    for(const d of [9.5,-9.22]){
      const at=pose(arch,d,18.5)
      assert.ok(!w.prospect.blocksHull(v.kind,at.x,v.y,at.z,v.yaw))
    }
    command('flight')
    tick(0,0,{boost:true})
    assert.equal(round(distance()),9.5)
    assert.equal(v.velocity,0)
    command('flight')
    until(()=>distance()>13,-1)
  })
  if(!id)run('Kestrel',arch,0,18.5,'landing',({v,command,distance,until})=>{
    const bed=w.floor(v.x,v.z)
    assert.ok(!w.prospect.obstructs(v.x,bed,v.z,2,4))
    assert.throws(()=>command('land'),/rock formation/)
    assert.ok(v.air&&!v.task)
    until(()=>distance()>24,-1)
    command('land')
    until(()=>!v.task,0)
    assert.ok(!v.air&&Math.abs(w.floor(v.x,v.z)-v.y)<.05)
  })
  if(!id)run('Pilot',arch,21,18.5,'recall',({command,tick,personal:ship})=>{
    const pad=pose(arch,0,18.5)
    assert.ok(w.prospect.blocksHull('Kestrel',pad.x,w.floor(pad.x,pad.z),pad.z,pad.yaw))
    command('recall')
    const {to}=ship.task
    assert.ok(Math.hypot(to.x-pad.x,to.z-pad.z)>1)
    for(let i=0;i<220&&ship.task;i++){
      tick(0)
      assert.ok(!w.prospect.blocksHull(ship.kind,ship.x,ship.y,ship.z,ship.yaw))
    }
    assert.ok(!ship.task&&ship.recalled&&!ship.air)
    assert.deepEqual([ship.x,ship.y,ship.z],[to.x,to.y,to.z])
  })
  // Surveyed tangents around the actual geology tour sites. These run
  // beside the formation, including the granite tor and the sea arch.
  // The positive tangent at the granite tor and an extra metre at the
  // organ pipes clear the tall concretions and basalt respectively.
  const [turn,lane]=[[3,-9],[0,11],[0,8],[3,9],[2,-11],[0,-8],[1,-11]][id]
  const tangent={...landmark,yaw:landmark.yaw+turn*Math.PI/8}
  for(const [kind,profile] of Object.entries(profiles))run(kind,tangent,14,lane,'tour detour',({v,distance,until,label})=>{
    until(()=>distance()<-14,9/profile.speed)
    assert.ok(v.road.grounded&&!v.road.bump,label+' lost traction or struck a rock')
    return {deviation:round(side(tangent,v)-lane)}
  })
  const aircraft=['Kestrel','Meridian','Sol','Nova','Alpha','Bravo','Delta']
  for(const kind of aircraft)run(kind,landmark,70,0,'tour',({v,distance,until,label})=>{
    until(()=>distance()<=0)
    const clearance=v.y-tour.y-tour.height
    assert.ok(clearance>5&&Math.abs(side(landmark,v))<10,label+' missed the summit')
    until(()=>distance()<-65)
    assert.ok(v.y>tour.y+tour.height&&Math.abs(side(landmark,v))<10,label+' overflight')
    return {clearance:round(clearance)}
  })
  if(sea){
    const [x,z]=sea.near
    siteAt({x,z})
    for(const kind of ['Anchor','Bubble','Alpha'])run(kind,sea,30,kind==='Alpha'?40:0,'channel',({v,distance,until,label})=>{
      if(kind==='Bubble')until(()=>v.y< -4,0,-1)
      until(()=>distance()<-30)
      const forward=round(distance())
      if(kind==='Alpha'){
        assert.ok(!v.air&&Math.abs(v.y-w.water(v.x,v.z))<.05,label+' left the water')
        assert.ok(Math.abs(side(sea,v)-40)<.1)
      }else assert.ok(Math.abs(side(sea,v))<9,label+' missed channel')
      until(()=>distance()>5,-1)
      return {forward}
    })
  }
  if(rail){
    run('Rail',rail,72,0,'tracks',({distance,until,tick,v,command})=>{
      until(()=>distance()<-60)
      tick(0,1)
      assert.equal(v.route.speed,0)
      until(()=>distance()>30,-1)
      assert.equal(v.x,rail.x)
      tick(0,1)
      // Run the Home loop via the station controller. No coordinate
      // resets between the manual brake, reverse and these station calls.
      const stops=[]
      for(const [index,x,z] of [[4,-160,148],[1,-160,-7936],[2,8704,-7936],[5,8704,148],[4,-160,148]]){
        command('station',{index})
        until(()=>!v.route.goal,0,0,1300)
        assert.deepEqual([v.x,v.z,v.route.speed],[x,z,0])
        stops.push(index)
      }
      return {stops}
    })
    run('Base',{x:0,z:0,yaw:0},0,0,'fixed controls',({tick,v})=>{
      tick(1,1,{yaw:.5})
      assert.equal(v.aim,.5)
      assert.equal(v.x,0)
      assert.equal(v.z,0)
    })
  }
  results.push({planet:id,seed:route.seed,log})
  console.log('Planet',id,log.length,'routes,',log.reduce((s,l)=>s+l.steps,0),'server ticks')
})

test('boulders block the original granite tor, basalt bridge and organ pipe approaches',()=>{
  for(const [id,kind,bridge] of [[2,'ATV',false],[4,'Kudu',true],[4,'Kudu',false]]){
    const route=routes[id],{w,run,siteAt}=expedition(route)
    const site=bridge?route.arch:{...route.landmark,yaw:route.landmark.yaw+(id===2?0:Math.PI/4)}
    const lane=bridge?side(site,siteAt(site).feet[0]):id===2?-8:-10
    const profile=profiles[kind]
    run(kind,site,bridge?12:14,lane,'boulder approach',({v,tick,until,distance,label})=>{
      const throttle=bridge?1:9/profile.speed
      tick(throttle)
      until(()=>v.road.boulder>0&&v.road.speed===0,throttle)
      const stop=distance(),q=pose(v,-.08)
      assert.ok(w.rockRise.blocked(q.x,v.y,q.z,v.yaw,profile),label+' missed the boulder')
      assert.ok(!w.prospect.blocksHull(kind,q.x,v.y,q.z,v.yaw),label+' reached the landmark first')
      for(let i=0;i<10;i++)tick(throttle)
      assert.ok(Math.abs(distance()-stop)<.02,label+' pushed through the boulder')
      until(()=>distance()>stop+3,-1)
      return {stop,reverse:distance()-stop}
    })
  }
})

test('loaded approaches stop before the wing intersects an arch on an unoccupied planet',()=>{
  const {arch}=routes[0],at=pose(arch,0,18.5)
  const seed=new Game(firstWorld()),pilot=seed.create('Scout','#88aacc',0)
  const key=pilot.id+'-Kestrel',bed=seed.world(0).floor(at.x,at.z)
  const from={...at,planet:0,y:bed+35},to={...from,y:bed}
  // A once-valid checkpoint may contain a landing that was already in
  // progress when collision only checked the centre under the gear.
  for(const kind of ['land','recall']){
    const saved=structuredClone(seed.snapshot())
    Object.assign(saved.fleet[key],from,{air:true,task:{kind,start:0,duration:80,from,to}})
    const g=new Game(saved),v=saved.fleet[key],q=g.world(0).prospect
    for(let i=0;i<80&&v.task;i++){
      g.step()
      assert.ok(!q.blocksHull(v.kind,v.x,v.y,v.z,v.yaw))
    }
    assert.ok(!v.task&&!v.recalled&&v.air&&v.y>bed+2&&v.y<from.y)
    for(const item of Object.values(saved.fleet))if(item.carrier===key)
      assert.deepEqual([item.x,item.y,item.z],[v.x,v.y,v.z])
  }
})
