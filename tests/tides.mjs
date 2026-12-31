import './replay.mjs'
import assert from 'node:assert/strict'
const {TerrainData,riverX,damX,damZ,shore,track}=await import('./qa-terrain-data.mjs')
const {route,breach,newSea,dives,wave,level}=await import('./qa-tides.mjs')
const {valid}=await import('./qa-saves.mjs')
const q=globalThis.cloudbreakQA,t=q.trip,o=q.ocean
q.reset(2841)
const data=new TerrainData(2841,new Float32Array(289*265))
let count=0,sea=0
for(let x=-9180;x<9180;x+=48)for(let z=-8440;z<8440;z+=48){count++;if(z>=shore(x)&&data.height(x,z)<.6)sea++}
console.log('Home ocean %',sea/count*100)
assert(sea/count>.23&&sea/count<.27)
let clearance=Infinity
for(let z=damZ+71;z<4900;z+=3){
 const x=riverX(z)
 for(const dx of [-5,0,5]){const depth=.6-data.height(x+dx,z);clearance=Math.min(depth,clearance);assert(depth>.85,'depth '+depth+' at '+z)}
 if(track(x,z).d<8)assert(track(x,z).y>8.5)
}
console.log('course minimum depth',clearance)
for(let i=1;i<=20;i++){
 data.seed=-i*10-6;assert(data.height(42,62)>5)
 for(const [x,z] of dives)assert(data.height(x,z)<-10)
 for(let z=265;z<1740;z+=4)assert(data.height(42,z)<-8)
 data.deform(-42,1710,15,10);assert(data.height(-42,1710)<-265);data.edits={}
}
console.log('20 seeds • dry arrival + dive sites + intact trench')
let reference
for(const rate of [24,144]){
 const d=newSea().hydro;breach(d)
 let max=0,peak=0
 for(let i=0;i<300*rate;i++){
  route(d,1/rate)
  max=Math.max(max,wave(d,60));peak=Math.max(peak,wave(d,2350))
  if(i===rate*10){const back=structuredClone(d);route(back,1);assert(back.stored<=d.stored)}
 }
 assert(d.wave.every(v=>v>=0));assert.equal(d.ticks,3000)
 assert(Math.abs(18e6+d.entered-d.stored-d.exited-d.wave.reduce((a,b)=>a+b,0))<1)
 if(reference)assert.deepEqual(d.wave,reference);reference=d.wave
 console.log(rate,'Hz • peak at base and tunnel',max,peak,'repair',d.repair,'end',d.stored,d.exited)
}
const press=k=>t.key(k)
function travel(i){
 if(!t.state.ride)t.board()
 t.state.flight='hover';t.ship.y=1650
 press('KeyT');press('Digit'+(i+1));assert.equal(t.planet,i)
}
travel(6)
const old=t.state.visit.seed
const s=t.state.sea
s.atvs[0]=6;s.craft[1].place=6
q.damage(42,300,8,2);t.state.visited=[33];t.state.pads=[[42,8,62]]
const first=q.sample(42,300)
t.state.damage['guard1:1']=1
travel(0);assert.equal(s.worlds[6].ground.seed,old)
assert(valid(q.snapshot()))
q.restore(structuredClone(q.snapshot()));travel(6)
assert.equal(t.state.visit.seed,old);assert.equal(t.state.visited[0],33);assert.equal(q.sample(42,300),first)
assert.equal(t.state.pads[0][1],8);assert.equal(t.state.damage['guard1:1'],1)
t.state.sea.craft[1].place=-1
travel(0);travel(6);assert.equal(t.state.visit.seed,old)
t.state.carrier.slot=0;t.state.carrier.stowed=true
t.key('KeyT');t.key('Escape');assert.equal(t.state.visit.seed,old)
travel(0)
const {evacuate}=await import('./qa-regenerate.mjs')
q.restore(evacuate(structuredClone(q.snapshot()),6,q.valley.homeData()))
travel(6);assert.notEqual(t.state.visit.seed,old)
assert(valid(q.snapshot()))
const twin=structuredClone(q.snapshot());const loads=twin.expedition.sea.craft
loads[0].place=-1;assert(valid(twin))
loads[2].place=-1;assert(valid(twin))
loads[3].place=-1;assert(valid(twin))
twin.expedition.reserve.machines[0].place=-1;assert(!valid(twin))
twin.expedition.reserve.machines[0].place=-2
loads[3].place=loads[2].place=-2;assert(!valid(twin))
console.log('One through four heavy loads, fifth and duplicate cradle rejected PASS')
console.log('Parked save + two owners + recall + regeneration PASS')
travel(0);q.reset(2841)
const a=t.state.sea,v=a.craft[0]
Object.assign(v,{place:0,x:damX,z:damZ-102,y:22,yaw:Math.PI})
o.action('Tab','explore',0);o.action('Digit1','explore',0)
o.action('KeyF','explore',0)
const keys=new Set()
let matching=0
function checkLock(){
 o.step(.04,keys)
 if(a.hydro.lock.phase===4){matching++;assert(Math.abs(v.y-a.hydro.lock.height)<.001)}
}
for(let i=0;i<4800;i++)checkLock()
console.log('downstream',q.state().at)
assert(q.state().at[2]>4790)
o.look(-Math.PI,0);o.action('KeyF','explore',0)
for(let i=0;i<4800;i++)checkLock()
console.log('upstream',q.state().at)
assert(q.state().at[2]<-3050)
assert(matching>190);console.log('Level matching frames',matching)
console.log('both lock directions, bridges and ocean PASS')
q.reset(2841)
const pulse=t.state.sea.hydro
breach(pulse)
let garage=-1000,tunnel=-1000
for(let j=0;j<1050;j++){
 route(pulse,.1)
 garage=Math.max(garage,q.tideWater(-20,5));tunnel=Math.max(tunnel,q.tideWater(-160,2360))
}
console.log('peak garage/tunnel',garage,tunnel)
assert(garage>2&&tunnel>1)
assert.equal(pulse.repair,0)
assert(q.tideWater(-20,5)<.7&&q.tideWater(-160,2360)<.7)
q.reset(2841)
const heavy=t.state.sea
o.action('Tab','explore',0);o.action('Digit3','explore',0)
assert.equal(heavy.pilot,2)
const initialHeight=q.state().at[1]
for(let j=0;j<40;j++)o.step(.04,new Set(['Space']))
assert(q.state().at[1]>initialHeight+15)
for(let k=1;k<=3;k++){o.action('Digit'+k,'explore',0);assert.equal(heavy.mode,k-1)}
assert(valid(q.snapshot()))
o.action('KeyP','explore',0)
 for(let n=0;n<1500&&o.phase;n++)o.step(.04,new Set())
assert.equal(t.state.ride,'ship')
o.action('Tab','explore',0);o.action('Digit4','explore',0)
assert.equal(heavy.pilot,3)
o.action('KeyY','explore',0);assert.equal(t.state.ride,'ship')
console.log('both mechs • three tools • lift + park • rescue PASS')
q.reset(2841)
o.action('KeyJ','explore',0)
assert.equal(t.state.sea.pilot,4)
for(let j=0;j<42;j++)o.step(.04,new Set(['Space','KeyW']))
assert(q.state().at[1]>17)
const flight=structuredClone(q.snapshot())
q.restore(flight);assert.equal(t.state.sea.pilot,4)
o.action('KeyY','explore',0);assert.equal(t.state.ride,'ship')
console.log('jetpack • save in flight and rescue PASS')


q.reset(2841)
const garden=t.state.sea,sol=garden.craft[2]
for(let z=670;z<780;z+=7){
 const x=382,ground=q.sample(x,z)
 if(q.tideWater(x,z)>ground||Math.abs(ground-q.sample(x-3,z))>1.6)continue
 Object.assign(sol,{x,z,y:ground})
 o.action('Tab','explore',0);o.action('Digit3','explore',0)
 o.step(.04,new Set(['Space']))
 if(garden.burns.length)break
 o.action('KeyP','explore',0)
 for(let n=0;n<1500&&o.phase;n++)o.step(.04,new Set())
}
assert(garden.burns.length>0)
for(let i=0;i<112;i++)o.render(.1,true,true,true)
const burns=garden.burns
assert(burns.length>1&&burns.length<=50)
const edge=Math.max(...burns.map(v=>Math.hypot(v.x-v.origin[0],v.z-v.origin[1])))
assert(edge<=11)
console.log('Burns',burns.length,'maximum offset',edge)
const savedGarden=structuredClone(q.snapshot())
assert(valid(savedGarden))
q.restore(savedGarden)
for(let i=0;i<300;i++)o.render(1,true,true,true)
assert.equal(t.state.sea.burns.length,0)
t.state.sea.burns.push({x:riverX(-2740),z:-2740,t:0,origin:[riverX(-2740),-2740],place:0})
o.render(.1,true,true,true)
assert(t.state.sea.burns[0].t>=10)
console.log('Launch ignition, bounded fire, recovery after reload, extinguishing PASS')
q.reset(2841)
for(const dest of [1,2,3,4,5,6,0]){travel(dest);assert(valid(q.snapshot()))}
console.log('Seven destinations PASS')
for(const [index,place] of [[2,3],[3,4]]){
 q.reset(2841)
 const s=t.state.sea
 Object.assign(t.state.carrier,{slot:1,stowed:true})
 o.action('Tab','explore',0);o.action('Digit'+(index+1),'explore',0)
 o.action('KeyC','explore',0)
 for(let i=0;i<1500&&o.phase;i++)o.step(.04,new Set())
 assert.equal(s.craft[index].place,-1)
 travel(place);assert.equal(t.state.carrier.slot,1)
 assert(valid(q.snapshot()))
}
console.log('Both heavy suits in transit with occupied ATV bay PASS')
