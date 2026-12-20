// One quiet minute followed by ten busy minutes in a fresh, throwaway browser profile.
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict')
const folder=path.resolve(process.env.WWQA||'planning/phase-7/evidence')
fs.mkdirSync(folder,{recursive:true})
;(async()=>{
 const b=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']})
 const p=await b.newPage({viewport:{width:960,height:600}})
 const errors=[],samples=[]
 p.on('pageerror',e=>errors.push(e.message))
 const ev=(f,v)=>p.evaluate(f,v),wait=ms=>p.waitForTimeout(ms),key=k=>p.keyboard.press(k)
 const collect=async route=>{
  const data=await ev(()=>{
   const q=cloudbreakQA,a=q.audioReport(),f=q.frames(true).sort((x,y)=>x-y)
   return {t:performance.now(),peak:a.peak,bytes:a.peakBytes,loops:a.loops,theme:a.theme,world:a.world,
    p95:f[Math.floor(f.length*.95)],failed:a.failed,events:a.events.slice(-15).map(e=>e.key)}
  })
  samples.push({route,...data})
  fs.writeFileSync(path.join(folder,'soak.json'),JSON.stringify({errors,samples},null,1))
  assert.equal(errors.length,0);assert.equal(data.failed.length,0);assert(data.bytes<=96*1048576&&data.peak<=32)
 }
 try{
  await p.goto((process.env.GAME||'http://127.0.0.1:4173/index.html')+'?qa&renderer=webgl')
  await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  await p.click('#play')
  await ev(()=>cloudbreakQA.relocateFortress(660,196,0))
  const start=Date.now()
  while(Date.now()-start<60000){await wait(2000);await collect('idle')}
  assert(samples.some(s=>s.theme==='home')&&samples.some((s,i)=>i>14&&!s.theme))
  console.log('idle PASS')
  const routeStart=Date.now()
  const names=['fortress','river','rail','ship','dive','Sol','Nova','coast','valley','dam']
  for(let i=0;i<10;i++){
    const end=routeStart+(i+1)*60000,name=names[i]
    await p.keyboard.up('w');await p.keyboard.up('Shift')
    await ev(i=>{
      const q=cloudbreakQA,t=q.trip,s=t.state
      s.ride='';s.sea.pilot=-1;s.flight='park';s.rail.speed=0
      q.jumpTo(4,4.2,77)
      if(i===0){q.relocateFortress(660,196,0);q.aim(0,-.32)}
      if(i===1)q.jumpTo(720,3,60,1.6,-.3)
      if(i===2){s.ride='train';s.rail.speed=27}
      if(i===3){t.key('KeyY');s.flight='hover';t.ship.y=60}
      if(i===7)q.jumpTo(49,4,4000)
      if(i===9)q.jumpTo(625,22,-2150)
    },i)
    if(i>=4&&i<=6){await key('Tab');await key(String(i-2));await wait(400)}
    if(i===4){await p.keyboard.down('q');await wait(1250);await p.keyboard.up('q')}
    if([2,3,5,6,8].includes(i))await p.keyboard.down('w')
    if(i===9){await key('u');await key('i')}
    let j=0
    while(Date.now()<end){
      if(i===0){await p.mouse.wheel(0,100);await p.mouse.down();await wait(460);await p.mouse.up()}
      if(i===1&&j%3===0)await ev(j=>cloudbreakQA.damage(723+(j%5)*4,62-j*3,42,9),j)
      if(i===2){await key('r');await p.mouse.click(480,300);if(j%6===0)await key('h')}
      if(i===3&&j%4===0){await key('f');await key('k')}
      if(i===4&&j%2===0)await key('r')
      if(i===5||i===6){await key(''+(j%3+1));await p.mouse.click(480,300);if(j%5===0){await p.keyboard.down('Space');await wait(550);await p.keyboard.up('Space')}}
      if(i===7){if(j%4===0)await p.keyboard.down('w');else if(j%4===2)await p.keyboard.up('w')}
      if(i===8){if(j%6===0)await key('1');await p.mouse.click(480,300)}
      if(i===9&&j%3===0)await key('o')
      await wait(1750);await collect(name);j++
    }
    console.log(name,'PASS')
  }
  fs.writeFileSync(path.join(folder,'soak-result.json'),JSON.stringify({idleMs:routeStart-start,busyMs:Date.now()-routeStart,samples:samples.length,peak:Math.max(...samples.map(v=>v.peak)),bytes:Math.max(...samples.map(v=>v.bytes)),errors},null,2))
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
