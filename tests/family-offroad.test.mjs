import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,firstWorld} from '../dist-server/index.mjs'
import {garageKinds} from '../src/garage.ts'
import {freshGeology} from '../src/geology.js'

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
  for(let i=0;i<40;i++)game.step()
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
