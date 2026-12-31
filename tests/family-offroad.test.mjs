import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {garageKinds} from '../src/garage.ts'
import {freshGeology} from '../src/geology.js'
import {profiles} from '../src/driving.ts'

function ember(kind){
  const state=firstWorld()
  state.planets[1]={id:1,seed:-2001,geology:freshGeology(),changes:[],buildings:[],
    ice:structuredClone(state.planets[0].ice),revision:0}
  let game=new Game(state),land=game.world(1)
  let pilot=game.create('Survey','#7098bc',0)
  game.connect(pilot.id)
  pilot.visits.push(1)
  Object.assign(pilot,{planet:1,x:100,z:-225,y:land.floor(100,-225),yaw:0})
  function act(op,args={}){
    game.action(pilot.id,{op,seq:game.active.get(pilot.id).seq+1,seat:pilot.seat,
      epoch:game.s.fleet[pilot.seat]?.epoch,planet:1,...args})
  }
  act('groundCall',{kind})
  const until=game.s.groundCalls[pilot.id].until
  while(game.s.tick<until)game.step()
  let car=game.s.fleet[pilot.id+'-'+kind]
  Object.assign(pilot,{x:car.x+3,y:car.y,z:car.z})
  act('board',{target:car.id})
  act('resume')
  function drive(move){
    act('input',{move,brake:!move,strafe:0,lift:0,yaw:0})
    game.step()
  }
  function stage(x,z,yaw=0){
    Object.assign(car,{x,z,y:land.floor(x,z),yaw})
    delete car.road
    game.carry(car)
    for(let i=0;i<20;i++)drive(0)
  }
  function traverse(move,end){
    let low=car.y,high=car.y
    // At 30% throttle the Pangolin only makes 4.8 m/s even on flat ground.
    for(let i=0;i<400&&(car.z-end)*move>0;i++){
      drive(move)
      low=Math.min(low,car.y)
      high=Math.max(high,car.y)
    }
    assert.ok((car.z-end)*move<=0,kind+' stopped at '+car.z.toFixed(2)+' en route to '+end)
    assert.equal(car.driver,pilot.id)
    assert.equal(car.road.bump,0,'unexpected wall impact')
    return {low,high}
  }
  return {
    get land(){return land},
    climb(){
      stage(-830,4914)
      const base=car.y
      assert.ok(land.floor(-830,4870)-land.floor(-830,4874)>4)
      const {high}=traverse(1,4862)
      assert.ok(high>base+24,'reach the natural crest')
    },
    excavate(){
      // An unrelated tunnel used to make distant tyre-height slopes count as walls.
      assert.ok(land.drill({x:180,y:land.floor(180,-310)-10,z:-310,pitch:0,yaw:0,power:4}))
      assert.ok(land.cells.size>0)
    },
    crater(){
      stage(100,-232)
      act('fire',{yaw:0,pitch:-.09})
      for(let i=0;i<8;i++)drive(0)
      const crater=land.p.changes.find(e=>!e.drift)
      assert.ok(crater&&crater.depth>10&&Math.abs(crater.z+261)<3)
    },
    cross(){
      const rim=car.y
      const {low}=traverse(.3,-285)
      assert.ok(low<rim-7,'descend into the crater')
      assert.ok(car.y>rim-1,'drive back up the far rim')
    },
    reverse(){
      stage(100,-261)
      const bottom=car.y
      game.disconnect(pilot.id)
      game=new Game(structuredClone(game.snapshot()))
      land=game.world(1)
      pilot=game.connect(pilot.id)
      car=game.s.fleet[car.id]
      assert.equal(car.driver,pilot.id)
      assert.equal(car.y,bottom)
      act('resume')
      traverse(-1,-232)
      assert.ok(car.y>bottom+8,'reverse out of the saved crater')
    },
    rocks(){
      // A 63 cm stone at (163.07, 379.04) lies under just the +X tyres.
      stage(161.67,374.5,Math.PI)
      const axles=car.road.travel.length/2
      const compressed=new Set()
      let tilt=0
      for(let i=0;i<120&&car.z<385;i++){
        drive(.26)
        const {travel,roll}=car.road
        tilt=Math.max(tilt,Math.abs(roll))
        for(let j=0;j<axles;j++)if(travel[j+axles]-travel[j]>.23)compressed.add(j)
      }
      assert.ok(car.z>=385,'drive over the stone')
      assert.deepEqual([...compressed],axles===3?[2,1,0]:[1,0],'each axle rides over it in order')
      assert.ok(tilt>.03,'chassis rolls over the uneven contact')
      const pose=game.frame(pilot.id).fleet.find(v=>v.id===car.id).drive
      assert.ok(pose.rock>=axles,'tyre contacts reach the client')
      assert.equal(pose.bump,0,'no crash')
    }
  }
}

for(const kind of garageKinds)test(kind+' on Ember',async t=>{
  const route=ember(kind)
  await t.test('climb a natural ridge in a new world',route.climb)
  route.excavate()
  await t.test('climb the same ridge after distant tunnelling',route.climb)
  route.crater()
  await t.test('drive down into the plasma crater and up the other side',route.cross)
  await t.test('resume at the bottom and back out',route.reverse)
  await t.test('articulate each axle over one field rock',route.rocks)
})

test('a cached tyre contact follows clearing, storm erosion, excavations and craters',()=>{
  const {land}=ember('Kudu')
  const rise=(x,z)=>land.rockRise(x,z,land.floor(x,z),.76)
  const spall=()=>rise(163.07,379.04)
  const high=spall()
  assert.ok(high>.62)
  land.cleared.add('40,94')
  assert.equal(spall(),0)
  land.cleared.clear()
  assert.equal(spall(),high)
  // Storms carry soil between two vertices using absolute heights.
  const a=land.terrain.height(160,376),b=land.terrain.height(164,376)
  land.deform(160,376,8,0,[164,376,a-.21,b+.21])
  assert.equal(spall(),0)
  land.deform(160,376,8,0,[164,376,a,b])
  assert.ok(Math.abs(spall()-high)<.001)
  land.append([[40,6,94,-10000]])
  assert.equal(spall(),0)
  assert.ok(rise(169.05,8.95)>.74)
  assert.ok(land.dig(169.05,8.95,13,12))
  assert.equal(rise(169.05,8.95),0)
})

// These lanes use the normal Home seed, terrain and vegetation. Only the
// initial approach pose is staged. Movement comes from actual pilot input.
function homeLane(kind,x,z){
  const g=new Game(firstWorld()),w=g.world(0),p=g.create('Rider','#7098bc',0)
  g.connect(p.id)
  Object.assign(p,{x:252,z:100,y:w.floor(252,100),yaw:0})
  const act=(op,args={})=>g.action(p.id,{op,seq:g.active.get(p.id).seq+1,seat:p.seat,
    epoch:g.s.fleet[p.seat]?.epoch,planet:0,...args})
  act('groundCall',{kind})
  const until=g.s.groundCalls[p.id].until
  while(g.s.tick<until)g.step()
  const v=g.s.fleet[p.id+'-'+kind]
  Object.assign(v,{x,z,y:w.floor(x,z),yaw:Math.PI})
  delete v.road
  Object.assign(p,{x:v.x+3,z,y:v.y})
  act('board',{target:v.id})
  act('resume')
  function drive(move,count=1){
    for(let i=0;i<count;i++){
      act('input',{move,brake:!move,strafe:0,lift:0,yaw:0})
      g.step()
    }
    return v.road
  }
  drive(0,16)
  return {v,g,w,p,drive,pose:()=>g.frame(p.id).fleet.find(q=>q.id===v.id).drive}
}

test('Home boulder lifts every chassis and loads the uphill wheels in order',()=>{
  for(const kind of garageKinds){
    const cfg=profiles[kind],n=cfg.axles.length
    const {v,w,drive,pose}=homeLane(kind,854.11-cfg.track,477)
    const compressed=new Set()
    let lift=0,tilt=0,pitch=0
    for(let i=0;i<160&&v.z<497;i++){
      const b=drive(5/cfg.speed)
      lift=Math.max(lift,b.y-w.floor(b.x,b.z))
      pitch=Math.max(pitch,Math.abs(b.pitch))
      tilt=Math.max(tilt,Math.abs(b.roll))
      for(let j=0;j<n;j++){
        if(b.travel[n+j]-b.travel[j]>.27)compressed.add(j)
        // Independent wheel-to-world transform for the +X tyre. A 1.45 m
        // boulder is much higher than the old one-radius suspension bump.
        const hub=cfg.radius+b.travel[j+n],u=cfg.track,k=cfg.axles[j]
        const h=hub*Math.cos(b.roll)-u*Math.sin(b.roll)
        const x=b.x+u*Math.cos(b.roll)+hub*Math.sin(b.roll)
        const z=b.z+k*Math.cos(b.pitch)-h*Math.sin(b.pitch)
        const y=b.y+h*Math.cos(b.pitch)+k*Math.sin(b.pitch)-cfg.radius
        assert.ok(y>=w.rockRise.plate(x,z,cfg.radius,true)-.045,kind+' tyre inside the rock')
      }
    }
    assert.ok(v.z>=497&&lift>.65&&tilt>.24&&pitch>.16,kind+' climb')
    assert.deepEqual([...compressed],n===3?[2,1,0]:[1,0])
    assert.ok(pose().boulder>=n&&pose().bump===0)
    assert.ok(Math.abs(v.y-w.floor(v.x,v.z))<.12)
    if(kind==='Pangolin'){
      for(let i=0;i<155&&v.z>=481;i++)drive(-.4)
      assert.ok(v.z<481&&pose().boulder>=n*2)
    }
  }
})

test('a tall rock or mature oak stops a Pangolin once and permits reversing',()=>{
  for(const [x,z,contact,limit] of [[843.94753,288,'boulder',292.25],[-798.79646,296,'trunk',304.60]]){
    const {v,drive,pose}=homeLane('Pangolin',x,z)
    drive(1,80)
    assert.ok(Math.abs(v.z-limit)<.15)
    assert.equal(pose().speed,0)
    assert.equal(pose()[contact],1)
    assert.equal(pose().bump,0)
    drive(-1,45)
    assert.ok(v.z<z)
  }
})

test('a Kudu balanced on its skid plate can restart slowly in either direction',()=>{
  const z=251.402657
  for(const sign of [-1,1]){
    const {v,drive,w}=homeLane('Kudu',807.364953,z)
    const b=drive(0,40)
    assert.ok(b.grounded&&b.y>w.floor(b.x,b.z)+.75)
    assert.ok(Math.abs(b.z-z)<.1)
    for(let i=0;i<160&&sign*(v.z-z)<4;i++)drive(sign*.1)
    assert.ok(sign*(v.z-z)>=4&&v.road.contacts)
  }
})

test('flattening a young birch reaches nearby pilots and survives restart without awarding timber',()=>{
  const {v,g,w,p,drive,pose}=homeLane('Pangolin',-733.937405,356)
  const peer=g.create('Walker','#7098bc',0)
  g.connect(peer.id)
  Object.assign(peer,{x:v.x+9,z:v.z,y:v.y})
  const stock=structuredClone(p.stock)
  const trees=()=>g.frame(peer.id).industry.prospect.trees
  assert.equal(trees().length,0)
  for(let i=0;i<110&&v.z<376;i++)drive(1)
  assert.ok(v.z>=376)
  assert.equal(pose().sapling,1)
  assert.ok(trees()[0].crushed)
  assert.deepEqual(p.stock,stock)
  const saved=structuredClone(g.snapshot()),copy=new Game(saved)
  assert.deepEqual(copy.world(0).prospect.save().trees,w.prospect.save().trees)
  assert.equal(copy.world(0).prospect.roadTrees(v.x,368.44,.1,copy.s.tick/20).length,0)
})
