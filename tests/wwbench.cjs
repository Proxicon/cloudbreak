process.env.WWQA ||= 'planning/phase-6/local-checks';require('node:fs').mkdirSync(process.env.WWQA,{recursive:true})
const {chromium}=require('playwright'),fs=require('fs'),assert=require('assert/strict'),folder=process.env.WWQA+'/',id=process.argv[2]||'new',mode=process.argv[3]||'';
(async()=>{const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});try{
const p=await browser.newPage({viewport:{width:+process.env.WIDTH||960,height:+process.env.HEIGHT||600}}),wait=t=>p.waitForTimeout(t),qa=(f,a)=>p.evaluate(f,a),shot=async n=>{await wait(650);await p.screenshot({path:folder+id+n+'.jpg'})},key=k=>p.keyboard.press(k),errors=[];
p.on('pageerror',e=>{console.error(e);errors.push(e)});p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200))});
await p.goto(`http://127.0.0.1:${process.env.PORT||4173}/index.html?qa&renderer=`+mode);
await p.waitForFunction(()=>window.cloudbreakQA,null,{timeout:60000});await p.click('#play');await wait(800);
await qa(()=>{const q=cloudbreakQA;q.setTime(10);q.trip.key('KeyY');q.trip.state.flight='hover';q.trip.ship.set(685,18,65);q.damage(690,70,51,7);const e=document.getElementById('quality');e.value='ultra';e.dispatchEvent(new Event('change'))})
const samples=[]
for(let res of (mode?[[1920,1080]]:[[3840,2160]])){
 await p.setViewportSize({width:res[0],height:res[1]});await wait(6000)
 for(let run=1;run<=(mode?1:3);run++){
  await qa(()=>{cloudbreakQA.frames(true);cloudbreakQA.trip.ship.set(685,18,65)})
  await wait(14000);await p.keyboard.down('Space');await p.keyboard.down('Shift');await p.keyboard.down('w')
  await wait(1420);await p.keyboard.up('Space');await wait(13000);await p.keyboard.up('w');await p.keyboard.up('Shift')
  await qa(()=>cloudbreakQA.trip.ship.set(642,27,-8));await wait(16000);await qa(()=>cloudbreakQA.trip.ship.set(35,27,87));await wait(15600)
  const stats=await qa(()=>{const q=cloudbreakQA,a=q.frames().sort((a,b)=>a-b),s=q.state();return {build:document.querySelector("script[src]").src,adapter:s.adapter,cells:q.snapshot().world.flood.cells.length/2,memory:s.memory,backend:s.backend,quality:s.quality,scale:s.pixelRatio,fps:1000*a.length/a.reduce((s,t)=>s+t,0),median:a[a.length>>1],p95:a[Math.floor(a.length*.95)],stalls:a.filter(v=>v>50).length,worst:a.at(-1),ticks:q.snapshot().world.flood.ticks}})
  console.log(res,run,stats);samples.push({res,run,...stats});fs.writeFileSync(folder+id+'timing.json',JSON.stringify(samples,null,2))
 }
}
assert.equal(errors.length,0)
}finally{await browser.close()}})()
