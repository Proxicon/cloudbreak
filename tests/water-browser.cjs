const {chromium}=require('playwright'),fs=require('fs'),assert=require('assert/strict'),folder='planning/phase-5/evidence/',id=process.argv[2]||'new',mode=process.argv[3]||'';
(async()=>{const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});try{
const p=await browser.newPage({viewport:{width:+process.env.WIDTH||960,height:+process.env.HEIGHT||600}}),wait=t=>p.waitForTimeout(t),qa=(f,a)=>p.evaluate(f,a),shot=async n=>{await wait(650);await p.screenshot({path:folder+id+n+'.jpg'})},key=k=>p.keyboard.press(k),errors=[];
p.on('pageerror',e=>{console.error(e);errors.push(e)});p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200))});
await p.goto('http://localhost:4891/?qa&renderer='+mode);
await p.waitForFunction(()=>window.cloudbreakQA,null,{timeout:60000});await p.click('#play');await wait(800);
const check=async()=>qa(()=>{const q=cloudbreakQA,s=q.snapshot();return {level:q.state().at[1],mode:q.state().mode,carrier:s.expedition.carrier,job:s.expedition.rescue,boat:s.expedition.ship,atv:s.vehicles[1],items:s.expedition.cargo.length,slots:s.vehicles.length,loops:q.audioLayers()}})
const until=f=>p.waitForFunction(f,null,{timeout:35000})
for(let full of [false,true]){
 await qa(full=>{
  const q=cloudbreakQA,s=structuredClone(q.snapshot()),z=240,x=660+110*Math.sin(z/310);
  s.vehicles[1]={position:[x,q.sample(x,z)+.07,z],yaw:0,attached:false}
  s.expedition.ship=[x+36,32,z];s.expedition.ride='';s.expedition.flight='hover';
  s.expedition.cargo=[0,1,2];s.expedition.carrier={slot:full?0:-1,stowed:full,rider:1};s.player=s.vehicles[1].position.slice();q.restore(s);
 },full)
 await wait(450);await shot('stall'+full);console.log(await check())
 await key('c');await until(()=>cloudbreakQA.trip.state.rescue?.stage===1)
 await shot('lift'+full);let r=await check();assert.equal(r.mode,'explore');assert(r.level> -1)
 if(full){
  await until(()=>cloudbreakQA.trip.state.rescue?.stage===2)
  await qa(()=>cloudbreakQA.save());await p.reload();await until(()=>window.cloudbreakQA);await p.click('#play')
 }
 await until(()=>!cloudbreakQA.trip.state.rescue)
 await shot('done'+full);r=await check();console.log(r);assert.equal(r.carrier.slot,full?0:1);assert(r.carrier.stowed&&r.slots===6&&r.items===3);assert.equal(r.loops.length,5)
 if(full)assert(r.atv.position[1]>.6)
}
await qa(()=>{const q=cloudbreakQA;q.reset(2841);q.jumpTo(640,16,100,0,-.56);q.damage(720,100,53,9)})
await shot('flow1');await wait(3500);await shot('flow2');
let report=()=>qa(()=>{const q=cloudbreakQA,f=q.snapshot().world.flood;return [f.ticks,f.cells.length,f.cells.reduce((a,v,i)=>i%2?a+v:a,0)]})
const a=await report();console.log(a);assert(a[1]>0);await qa(()=>{const t=cloudbreakQA.trip;t.key('KeyY');t.state.flight='hover';t.ship.y=665;t.key('KeyT');t.key('Digit2')});await wait(5000);let b=await report();console.log(b);assert(b[0]>a[0]+10&&b[2]>a[2]);await qa(()=>cloudbreakQA.save());await p.reload();await until(()=>window.cloudbreakQA);await wait(1500);let c=await report();console.log(c);assert(c[0]>=b[0]&&c[0]<b[0]+9)
await p.click('#play');await qa(()=>{const t=cloudbreakQA.trip;t.ship.y=1650;t.key('KeyT');t.key('Digit1')});await wait(1400);assert((await report())[0]>c[0]);console.log('PASS')
assert.equal(errors.length,0)
}finally{await browser.close()}})()
