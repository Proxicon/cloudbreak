// Aim vertically to exercise the real Titan volley and terrain callbacks on controlled surfaces.
import './replay.mjs'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
const {riverX}=await import('./qa-terrain-data.mjs')
const {breach,route,level}=await import('./qa-tides.mjs')
const q=globalThis.cloudbreakQA,t=q.trip,o=q.ocean,fx=q.orbs
q.reset(2841)
const a=t.state.sea
a.pilot=2;a.mode=2
const play=q.sound.play,send=fx.send,events=[]
q.sound.play=(key,bus)=>events.push([key,bus])
function fire(x,z){
 fx.clear();fx.step(.01,false,false);events.length=0
 const start=Math.max(q.sample(x,z),q.tideWater(x,z))+12
 const burns=a.burns.length,edits=q.state().world.edits,records=q.valley.fires.records,count=records.length
 fx.send=(v,interval)=>{
  assert(v.arc);assert.equal(v.origins.length,6)
  return send({...v,origins:v.origins.map(()=>new Vector3(x,start,z)),target:new Vector3(x,start-30,z)},interval)
 }
 o.fire();fx.send=send
 assert.equal(fx.report().flight.length,6)
 assert.equal(a.burns.length,burns)
 assert.equal(records.length,count)
 for(let i=0;i<60;i++)fx.step(.02,false,false)
 const hits=fx.report().hits
 assert.equal(hits.length,6)
 assert.equal(events.filter(([k])=>k==='titanorb').length,1)
 assert.equal(q.state().world.edits,edits)
 assert.equal(fx.report().flight.length,0)
 assert.equal(a.burns.length,burns,'weapon fires must not create saved takeoff burns')
 const ignited=records.length-count
 if(ignited){
  assert.equal(ignited,1)
  const patch=records.at(-1)
  assert(patch.arc&&Math.abs(patch.end-patch.start-9)<1e-6&&Math.abs(patch.fade-patch.end-90)<1e-6)
 }
 assert.equal(events.filter(([k,b])=>k==='flare'&&b==='environment').length,0)
 assert.equal(events.filter(([k])=>k==='vaporhit').length,hits.filter(h=>h.wet).length)
 return {ignited,wet:hits[0].wet,y:hits[0].point.y}
}
try{
 // Find a real, initially dry plant in the footprint of a moving breach wave.
 const forecast=structuredClone(a.hydro)
 breach(forecast)
 const sites=[]
 for(let z=-400;z<=860;z+=30)for(let dx=70;dx<=340;dx+=18){
  const x=riverX(z)-dx,h=q.sample(x,z)
  if(q.valley.grows(x,z)&&h>q.tideWater(x,z)&&h<19&&Math.abs(q.sample(x-3,z)-h)<1.7)sites.push({x,z,h})
 }
 let plant
 outer:for(let i=1;i<=1150;i++){
  route(forecast,.1)
  if(i%4!==0)continue
  for(const v of sites){
   const crest=level(forecast,0,v.x,v.z,-1000)
   if(crest<v.h+.4||!q.valley.reaches(v.x,v.z,crest))continue
   if(fire(v.x,v.z).ignited){plant={...v,i};break outer}
  }
 }
 assert(plant)
 assert.equal(fire(plant.x,plant.z).ignited,0)
 const rock=fire(0,50)
 assert(!rock.wet&&!rock.ignited)
 const river=fire(riverX(60),60)
 assert(river.wet&&!river.ignited)
 const hydro=a.hydro;breach(hydro)
 for(let i=0;i<plant.i;i++)route(hydro,.1)
 assert(q.tideWater(plant.x,plant.z)>plant.h,'predicted wave must flood the original plant')
 q.valley.fires.step(q.valley.fires.now+.2)
 assert.equal(q.valley.fires.records[0].quenched,q.valley.fires.now)
 const flood=fire(plant.x,plant.z)
 assert(flood.wet&&!flood.ignited)
 console.log('Flame arc on dry ground, duplicate hit, protected pad, river and same plant flooded PASS',{plant,rock,river,flood})
 console.log('One transient patch per volley, six contacts, no excavation or new saved burns PASS')
}finally{q.sound.play=play;fx.send=send}
