// Exercise the same authoritative transfers seen by every family client.
import './fixture.mjs'
import * as T from 'three'
import assert from 'node:assert/strict'
const {Game,firstWorld}=await import('../server/game.mjs')
const {planet}=await import('../server/land.mjs')
const {heavy}=await import('../server/fleet-pose.mjs')
const {firstContact,plasma}=await import('../src/plasma.ts')
const V=T.Vector3

function session(state,ids){
 const game=new Game(state)
 const crew=ids?ids.map(id=>game.connect(id)):['Helm','Rider','Scout'].map((name,i)=>
   game.connect(game.create(name,'#7799bb',i).id))
 const pilot=crew[0],fleet=game.s.fleet,ship=fleet[pilot.id+'-Kestrel']
 function act(op,data={},who=pilot){
   return game.action(who.id,{seq:game.active.get(who.id).seq+1,seat:who.seat,
     epoch:fleet[who.seat]?.epoch,op,...data})
 }
 function board(who){
   Object.assign(who,{planet:ship.planet,x:ship.x,y:ship.y,z:ship.z+4})
   act('board',{target:ship.id},who)
 }
 function step(n){for(let i=0;i<n;i++)game.step()}
 function finish(){
   const {start,duration}=ship.task
   step(start+duration-game.s.tick)
   assert(!ship.task)
 }
 const cargo=()=>Object.values(fleet).filter(c=>c.carrier===ship.id&&heavy(c.kind)).map(c=>c.id).sort()
 const restart=()=>session(structuredClone(game.snapshot()),crew.map(p=>p.id))
 return {game,crew,pilot,ship,fleet,act,board,step,finish,cargo,restart}
}

{
 const s=session(firstWorld()),{ship,crew,fleet,act}=s
 const {nova}=fleet,site={x:0,z:130,y:s.game.world(0).floor(0,130)}
 Object.assign(ship,site,{y:32,air:true})
 Object.assign(nova,site)
 crew.forEach(s.board)
 const before=s.cargo()
 assert.equal(before.length,3)
 act('load',{target:nova.id})
 s.step(34)
 assert(nova.y>site.y&&nova.y<ship.y)
 assert.equal(nova.lock,ship.id)
 assert.deepEqual(s.cargo(),before)
 act('cancel')
 assert.equal(nova.y,site.y)
 assert(!nova.lock&&!nova.carrier)
 act('load',{target:nova.id})
 s.step(34)
 const resumed=s.restart()
 assert.equal(resumed.ship.task.kind,'load')
 assert.equal(resumed.fleet.nova.lock,ship.id)
 resumed.finish()
 const full=[...before,nova.id].sort()
 assert.deepEqual(resumed.cargo(),full)
 for(const p of resumed.crew)assert.equal(p.seat,ship.id)
 assert.equal(resumed.ship.driver,resumed.pilot.id)
 const other=resumed.fleet.anchor,old={...other}
 Object.assign(other,site)
 assert(!resumed.game.frame(resumed.pilot.id).pickups.includes(other.id))
 assert.throws(()=>resumed.act('load',{target:other.id}),/free bay/)
 Object.assign(other,old)

 // An occupied destination on the last tick must leave both bay and helm intact.
 const deploy=()=>resumed.act('deploy',{target:nova.id,enter:true})
 deploy()
 resumed.step(resumed.ship.task.duration-1)
 Object.assign(other,resumed.ship.task.site)
 resumed.finish()
 assert.deepEqual(resumed.cargo(),full)
 assert.equal(resumed.pilot.seat,ship.id)
 assert(!resumed.fleet.nova.lock)
 Object.assign(other,old)
 deploy()
 resumed.finish()
 assert.equal(resumed.pilot.seat,nova.id)
 assert.equal(resumed.fleet.nova.driver,resumed.pilot.id)
 assert.deepEqual(resumed.cargo(),before)
 for(const rider of resumed.crew.slice(1)){
   assert.equal(rider.seat,ship.id)
   const frame=resumed.game.frame(rider.id)
   assert.equal(frame.pilots.find(p=>p.id===resumed.pilot.id).seat,nova.id)
   assert.equal(frame.fleet.find(v=>v.id===nova.id).carrier,null)
 }
 console.log('Three pilots, cancelled lift, mid-transfer restart, full bay and blocked landing PASS')
}

{
 const state=firstWorld()
 state.planets[6]=planet(6,-40005536)
 const s=session(state),{ship,pilot,fleet,act}=s
 const ocean=s.game.world(6),sub=fleet[pilot.id+'-Bubble']
 const x=-42
 let z=1710
 while(z>=1200&&ocean.floor(x,z)>-145)z-=5
 assert(z>=1200,'deep ocean site')
 Object.assign(ship,{planet:6,x,y:.6,z,afloat:true})
 s.game.carry(ship)
 s.board(pilot)
 const aboard=s.cargo()
 act('deploy',{target:sub.id,enter:true})
 s.step(1)
 assert(ship.y>.6&&ship.y<2)
 act('cancel')
 assert.deepEqual(s.cargo(),aboard)
 assert.equal(pilot.seat,ship.id)
 act('deploy',{target:sub.id,enter:true})
 s.finish()
 assert.equal(pilot.seat,sub.id)
 assert(!sub.carrier)
 sub.y=-120
 s.game.carry(sub)
 act('retrieve')
 s.step(Math.floor(ship.task.duration*.8))
 assert(sub.y>-120&&sub.y<ship.y)
 assert(!sub.carrier)
 act('cancel')
 assert.equal(sub.y,-120)
 assert.equal(pilot.seat,sub.id)
 act('retrieve')
 s.step(8)
 s.game.disconnect(pilot.id)
 s.step(1)
 assert(!ship.task&&!sub.lock&&!sub.carrier)
 s.game.connect(pilot.id)
 act('retrieve')
 s.finish()
 assert.equal(pilot.seat,ship.id)
 assert.equal(ship.driver,pilot.id)
 assert.deepEqual(s.cargo(),aboard)
 const restored=s.restart()
 assert.equal(restored.pilot.seat,ship.id)
 assert.deepEqual(restored.cargo(),aboard)
 console.log('Floating departure, deep Bubble lift, cancellation, disconnect, retrieval and reload PASS')
}

const impacts=[]
const world={seed:()=>1,heightAt:()=>-8,water:()=>.6,motion:{hit:(...args)=>impacts.push(args)}}
const A=new V(0,16,0),B=new V(200,-24,0)
for(const level of [.6,22,9.1,-7.99]){
 const hit=firstContact({...world,water:()=>level},A,B)
 assert(hit.wet);assert.equal(hit.point.y,level);assert(Math.abs(hit.point.x-Math.max(0,(16-level)*5))<.01)
}
assert(!firstContact(world,A,new V(222,16,0)))
assert(!firstContact({...world,heightAt:x=>x<50?8:-9},A,B).wet)
let edits=0,burns=0
const fx=plasma(new T.Scene(),world,new T.PerspectiveCamera(),()=>{},()=>edits++)
const v={family:'wingorb',origins:[A,A.clone().setX(-3)],target:B,speed:930,size:1,radius:1,depth:1}
fx.send(v,.82);fx.step(.04,false,false)
assert.equal(fx.report().flight.length,2);assert.equal(edits,0)
for(let n=0;n<60;n++)fx.step(.04,true,true)
assert.equal(fx.report().hits.filter(h=>h.wet).length,2);assert.equal(edits,0)
assert.equal(impacts.length,2)
world.water=()=>-1000
for(const extra of [{protected:()=>true},{},{spread:true},{arc:true,ignite:()=>burns++}]){
 fx.send({...v,...extra,speed:930,target:extra.arc?new V(15,-18,0):B},.82)
 for(let n=0;n<80;n++)fx.step(.04,false,false)
}
assert.equal(edits,3);assert.equal(burns,2)
fx.send({...v,target:new V(100,70,0)},.82)
for(let n=0;n<760;n++)fx.step(.04,false,false)
assert.equal(fx.report().flight.length,0);assert.equal(edits,3);assert.equal(fx.report().particles,0)
fx.send(v,.82);world.seed=()=>2;fx.step(.04,false,false)
assert.equal(fx.report().hits.length,0);assert.equal(fx.report().flight.length,0)
// A held frame must not let the server echo restart either barrel.
for(const [id,x] of [[201,-15],[202,15]]){
 const origin=new V(x,160,0),preview=-id
 fx.observe(preview,origin,new V(x,160,-36),v)
 for(let n=0;n<8;n++)fx.step(.05,false,false)
 const z=fx.report().paths.find(p=>p.id===preview).at[2]
 assert(z< -285)
 fx.observe(id,origin,new V(x,160,-180),v,undefined,preview)
 fx.step(.05,false,false)
 assert(fx.report().paths.find(p=>p.id===id).at[2]<=z)
}
assert.equal(fx.report().remote,2)
fx.clear()
console.log('First contact on a 204 m frame, dry ridge, raised flood, deep and 1 cm shallows, paired edits, protection, burn callbacks, expiry, world clear PASS')
