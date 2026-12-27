import './replay.mjs'
import assert from 'node:assert/strict'
const {valid}=await import('./qa-saves.mjs')
const {profiles:{ATV}}=await import('./qa-driving.mjs')
const q=globalThis.cloudbreakQA, f=q.fortressObj,t=q.trip
q.reset(2841)
function approach(i,pad,angle=0,x=0,z=13) {
 q.park()
 const v=q.vehicles[i], r=v.root
 const goal=pad<0?{point:t.ship.clone().set(42,q.sample(42,62),62),yaw:0}:f.pad(pad)
 t.ship.copy(goal.point)
 Object.assign(t.state,{ride:'',flight:'park',dock:pad,yaw:goal.yaw,carrier:{slot:-1,rider:-1,stowed:false}})
 q.valley.prepare(t.ship.x,t.ship.z)
 q.syncBay()
 q.mount(i)
 r.position.copy(t.port(x,z))
 r.position.y+=.07
 r.rotation.y=goal.yaw+Math.PI+angle
 return r
}
for(const pad of [0,1,-1]){
 for(const i of [4,0,3,1,5,2]){
  f.root.rotation.y=pad===1?.55:0
  const r=approach(i,pad,(i%2?1:-1)*.065,(i%2?1:-1)*.65)
  const trace=[],wheels=[]
  let contacts=0
  for(let n=0;n<120&&!t.state.carrier.stowed;n++){
   q.drive(1/60,1,0)
   if(n%4===0&&!t.state.carrier.stowed){
    wheels.push(q.vehicles[i].wheels.map((w,j)=>{
     const pos=w.getWorldPosition(r.position.clone())
     const a=t.local(pos),d=t.deck(pos)
     if(!process.env.BASELINE74&&Number.isFinite(d)){
      const body=q.roads.active(),gap=pos.y-ATV.radius-d
      assert.equal(w.children[0].geometry.parameters.radiusTop,ATV.radius)
      assert.equal(w.position.y,ATV.radius+body.travel[j])
      if(body.contacts&(1<<j)){
       contacts|=1<<j
       assert(Math.abs(gap)<.035,'grounded tyre must follow the ramp')
      }else{
       // The front axle briefly unloads as the rear reaches the crest.
       assert.equal(body.travel[j],-ATV.travel)
       assert(gap>=-.035&&gap<ATV.travel,'unloaded tyre clears the deck at full droop')
      }
     }
     return a.toArray().map(x=>+x.toFixed(3))
    }))
   }
   if(n%6===0)trace.push(t.local(r.position).toArray().map(x=>+x.toFixed(3)))
  }
  console.log(JSON.stringify({pad,atv:i+1,secured:t.state.carrier.stowed,at:t.local(r.position).toArray(),trace:trace.slice(0,8),wheels,blocked:t.obstructed()}))
  if(!process.env.BASELINE74){
   assert.equal(contacts,15,'all four tyres must contact the ramp')
   assert(t.state.carrier.stowed);assert.equal(t.state.carrier.slot,i)
   assert(valid(q.snapshot()));assert(!t.obstructed())
  }
  t.state.carrier.stowed=false;t.state.carrier.slot=-1;r.position.copy(t.port(24,25))
 }
}
if(!process.env.BASELINE74){
 const r=approach(5,1,0,0,10.75)
 assert(t.obstructed())
 for(let n=0;n<60;n++)q.drive(1/60,-1,0)
 assert(t.local(r.position).z>12);assert(!t.obstructed())
 console.log('All six ATVs, both pads, ground and reverse from old gap PASS')
 const staged=approach(4,0,0,0,10.75)
 q.dismount();assert.equal(q.rampBlocker(),4)
 const jam=structuredClone(q.snapshot());q.restore(jam);assert.equal(q.rampBlocker(),4)
 t.board();t.step(.04,new Set(['Space']));assert.equal(t.state.flight,'park');assert(!t.closing)
 q.ocean.action('KeyH','explore',0);assert(!q.ocean.open);assert(!t.state.carrier.stowed)
 t.state.ride='';q.mount(4)
 for(let j=0;j<70;j++)q.drive(.016,-1,0)
 assert(t.local(staged.position).z>11)
 q.dismount();q.mount(4)
 for(const v of t.state.sea.craft)v.place=-1
 for(let j=0;j<190&&!t.state.carrier.stowed;j++)q.drive(.016,1,0)
 assert(t.state.carrier.stowed);assert.equal(t.state.carrier.slot,4)
 t.board()
 for(let j=0;j<60;j++)t.step(.025,new Set(['Space']))
 assert.equal(t.state.flight,'hover')
 t.ship.y=1650;t.key('KeyT');t.key('Digit7');assert.equal(t.planet,6)
 q.restore(structuredClone(q.snapshot()))
 assert.deepEqual(t.state.sea.craft.map(v=>v.place),[-1,-1,-1,-1])
 assert.deepEqual(t.state.carrier,{slot:4,stowed:true,rider:-1})
 Object.assign(t.state,{flight:'park',ride:'',yaw:0,dock:-1})
 t.ship.set(42,q.sample(42,62),62)
 q.syncBay();q.driveOut()
 assert.equal(q.state().vehicleSlot,4)
 for(let n=0;n<100;n++)q.drive(1/60,1,0)
 assert(t.local(staged.position).z>11)
 assert.deepEqual(t.state.sea.atvs,[0,0,0,0,6,0])
 assert(valid(q.snapshot()))
 console.log('Reload jam, H and Space block, mounted reverse, Heavy 4/4 takeoff, travel, restore, V exit, six accounted for PASS')
 q.reset(2841)
 const loose=approach(4,0,.03,.7,12)
 Object.assign(t.state.carrier,{slot:0,stowed:true})
 q.syncBay()
 for(let j=0;j<90;j++)q.drive(1/60,1,0)
 assert.equal(t.state.carrier.slot,0);assert(t.local(loose.position).z>=10.49)
 assert(Math.abs(loose.rotation.y-t.state.yaw-Math.PI-.03)<.001)
 console.log('Occupied bay keeps ATV 1 and leaves ATV 5 steering unchanged PASS')
}
