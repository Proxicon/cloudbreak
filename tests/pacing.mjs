import assert from 'node:assert/strict'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const src=stripTypeScriptTypes(fs.readFileSync('src/pacing.ts','utf8'))
const {frameBudget,sceneDetail}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))
for(const q of ['balanced','high','ultra','low']){
 for(let level=0;level<=4;level++){
   const detail=sceneDetail(q,level)
   assert.equal(detail.light,q==='low'||level>0)
   assert.equal(detail.road,q==='low'?.55:1-.12*level)
   assert.equal(detail.wash,q==='low'?.3:1-.16*level)
   assert.equal(detail.urgent,false,'stable detail has no repeated urgent cuts')
   assert.equal(sceneDetail(q,level,level-1).urgent,level>=2,'first downgrade eases, further cuts are immediate')
   assert.equal(sceneDetail(q,level,level+1).urgent,false,'grass always eases back')
 }
 const ctrl=frameBudget()
 const frames=(ms,n)=>{for(let i=0;i<n;i++)ctrl.sample(ms,q)}
 for(let i=0;i<40;i++){
   ctrl.sample(15,q,false)
   ctrl.sample(15,q,true)
 }
 assert.equal(ctrl.fps,33.3,'count submitted frames, including the wait for space on the GPU')
 ctrl.sample(2000,q,false)
 ctrl.reset(0)
 frames(16,75)
 assert.equal(ctrl.fps,62.5,'reset discards any deferred interval')
 ctrl.reset(0)
 frames(2000,1)
 frames(16,90)
 assert.equal(ctrl.level,0,'isolated hitch')
 frames(2000,2)
 assert.equal(ctrl.level,2,'slow frames must count')
 assert.ok(sceneDetail(q,ctrl.level,0).urgent,'a severe jump skips the easing window')
 assert(ctrl.fps>0&&ctrl.fps<2)
 frames(250,8)
 assert.equal(ctrl.level,4,'bounded degradation')
 ctrl.reset()
 assert.equal(ctrl.level,4,'resume preserves detail level')
 frames(16,300)
 assert.equal(ctrl.level,4,'no rapid oscillation')
 frames(16,110)
 assert.equal(ctrl.level,3,'recover one step at a time')
 frames(16,1600)
 assert.equal(ctrl.level,0,'recover fully')
 ctrl.reset(0)
 frames(50,25)
 assert.equal(ctrl.level,1,'react to sustained moderate load')
 ctrl.reset(0)
 for(let i=0;i<10;i++){frames(50,7);frames(180,1)}
 assert(ctrl.level>=2,'intermittent stalls do not mask sustained low FPS')
 ctrl.reset(0)
 frames(420,1)
 frames(16,90)
 frames(420,1)
 assert.equal(ctrl.level,1,'clusters of long hitches among fast frames')
 ctrl.reset(0)
 frames(0,4)
 frames(NaN,4)
 frames(2000,1)
 ctrl.reset()
 frames(2000,1)
 assert.equal(ctrl.level,0,'separate slow frames across pause')
}
const river={vertices:0}
const wet=frameBudget(river)
function backlog(preset,active=true){
 for(let i=0;i<40;i++){
   if(active)river.vertices+=1024
   wet.sample(15,preset,false)
   wet.sample(15,preset,true)
 }
}
wet.reset(1)
backlog('balanced',false)
assert.equal(wet.level,1,'dry scene retains normal budget')
for(let i=0;i<40;i++){river.vertices++;wet.sample(30,'balanced')}
assert.equal(wet.level,1,'CPU work without a busy GPU does not trigger river scaling')
backlog('balanced')
assert.equal(wet.level,2,'active water and sustained GPU backpressure lower render scale')
backlog('balanced')
assert.equal(wet.level,2,'water pressure alone cannot force minimum detail')
for(let i=0;i<360;i++){river.vertices++;wet.sample(20,'balanced')}
assert.equal(wet.level,2,'avoid repeated scale changes during a wave')
for(let i=0;i<360;i++)wet.sample(20,'balanced')
assert.equal(wet.level,1,'full resolution returns after the wave')
for(const q of ['low','high']){
 wet.reset(1)
 backlog(q)
 assert.equal(wet.level,1,'respect other presets')
}
console.log('Adaptive resolution, river backpressure, rescue, hysteresis and recovery across all presets PASS')
