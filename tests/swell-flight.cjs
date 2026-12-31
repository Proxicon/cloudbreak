// Reproduce the ship views, plus waterline and shoreline detail. Isolated Edge profile.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict')
const {GAME,WWQA,BACKEND='native',QUALITY='balanced',ONLY='',LONG}=process.env
;(async()=>{
 const b=await chromium.launch({channel:'msedge'}),errors=[],runs=[]
 try{
 const p=await b.newPage({viewport:{width:LONG?1912:1400,height:LONG?948:700},deviceScaleFactor:LONG?2:1})
 const ev=(f,a)=>p.evaluate(f,a)
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,400))})
 p.on('console',m=>{if(/error|validation|wgsl|fallback|analytic swell|unavailable/i.test(m.text())||m.type()==='error'){if(errors.length<4)console.log(m.text().slice(0,560));errors.push(m.text().slice(0,260))}})
 await p.addInitScript(quality=>localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality,drag:true})),QUALITY)
 await p.goto(GAME+'?qa&renderer='+BACKEND)
 await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:60000});await p.click('#play')
 await ev(()=>{const q=cloudbreakQA;q.reset(2841);document.querySelector('#run-clock').checked=false;q.trip.board()})
 const shot=async(name,point,angle=0,pitch=.25,hour=7.47,delay=1750)=>{
  if(ONLY&&!new RegExp(ONLY).test(name))return
  await ev(({point,angle,pitch,hour})=>{
   const q=cloudbreakQA,t=q.trip,s=t.state,[x,y,z]=point,yaw=-angle*Math.PI/180
   Object.assign(s,{ride:'ship',dock:-1,flight:'hover',velocity:0,yaw,view:yaw,pitch:-pitch})
   const dir=[-Math.sin(yaw),-Math.cos(yaw)],range=46*Math.cos(pitch)
   const view=point.length===6?point:[x-range*dir[0],y+46*Math.sin(pitch)+2,z-range*dir[1],x,y+6,z]
   if(point.length===6)t.ship.set(x+40,Math.max(y+40,80),z+30)
   else t.ship.set(x,y,z)
   q.setTime(hour);q.frameView(view);q.frames(true)
  },{point,angle,pitch,hour})
  await p.waitForTimeout(delay)
  if(LONG&&delay>1400){await ev(()=>cloudbreakQA.frames(true));await p.waitForTimeout(3700)}
  const v=await ev(()=>{const q=cloudbreakQA,a=q.state(),f=q.frames().sort((a,b)=>a-b)
   return {id:q.trip.planet,quality:a.quality,backend:a.backend,graphics:a.pacing.graphics,spectrum:a.render.ocean,resources:a.memory,frames:f.length,median:f[f.length>>1],p95:f[Math.floor(.95*f.length)],fps:1000*f.length/f.reduce((a,b)=>a+b,0),scale:a.pixelRatio}})
  console.log(name,v.id,v.backend,v.fps.toFixed(1),v.median,v.p95)
  runs.push({name,point,angle,pitch,hour,...v})
  fs.writeFileSync(WWQA+'/flight.json',JSON.stringify({runs,errors},null,2))
  await p.screenshot({path:WWQA+'/'+name+'.jpg',quality:94,scale:'css'})
 }
 await shot('east',[423,122,4462],107,.407,7.47,4200)
 await shot('overhead',[423,122,4462],225,.94)
 await shot('hover',[423,6.6,4462],126,.38)
 await shot('coast',[2415,14,3569,2430,0,3581],0,0,11)
 await shot('surf',[2400,2.3,3563,2470,1,3610],0,0,11)
 await shot('wind',[0,5,5010,100,-26,5130],0,0,11)
 await shot('sea',[0,2.4,5010,50,-9,5120],0,0,9)
 await shot('wide',[0,150,5010,240,0,5280],0,0,11)
 if(!ONLY||['frost','landing','cliff','calving','breaker','surge','impact','shelf','lumina'].some(s=>new RegExp(ONLY).test(s))){
 const a=await ev(()=>{
  const q=cloudbreakQA,t=q.trip,rand=Math.random
  try{Math.random=()=>.4000552;t.travel(2)}finally{Math.random=rand}
  return [t.planet,t.ship.toArray(),q.snapshot().expedition.visit.seed]
 })
 console.log(a)
 await shot('frost',[42,281,62],47,.36,7.47,2000)
 await shot('landing',[42,281,62],232,.44)
 await shot('shelf',[360,155,700],52,.81,11)
 if(!ONLY||/cliff|calving|breaker|surge|impact/.test(ONLY)){
 const [x,z,d,h]=await ev(()=>{const q=cloudbreakQA;let best=0,out=[100,650,1,1]
 for(let z=550;z<1650;z+=8)for(let x=-1280;x<1280;x+=8){
 const h=q.ice.top(x,z);if(!(h>5)||q.bedAt(x,z)>-20)continue
 for(const d of [-1,1]){let clear=0;for(let j=8;j<132;j+=8)if(q.ice.top(x,z+d*j)<0&&q.bedAt(x,z+d*j)<-6)clear++;else break
 if(h*clear>best){out=[x,z,d,h];best=h*clear}}}return out})
 console.log('face',x,z,d,h)
 await shot('cliff',[x+6,6,z+d*72,x,Math.max(6,h*.43),z],0,0,11,2050)
 await ev(([x,z])=>cloudbreakQA.ice.cut(x,z,50),[x,z])
 await shot('calving',[x+6,9,z+d*72,x,6,z],0,0,11,510)
 await shot('breaker',[x+6,7,z+d*72,x,4,z],0,0,11,850)
 await shot('surge',[x+6,7,z+d*72,x,4,z],0,0,11,820)
 await shot('impact',[x+6,7,z+d*72,x,4,z],0,0,11,850)
 }
 if(!ONLY||/lumina/.test(ONLY)){await ev(()=>cloudbreakQA.trip.travel(3));await shot('lumina',[42,281,62],45,.54,10)}
 }
 assert.deepEqual(errors,[])
 if(BACKEND==='native'&&!process.env.BASELINE)for(const v of runs){
   assert.match(v.graphics,/Gelatin WebGPU/)
   if(v.id===0||v.id===2)assert(v.spectrum>1,JSON.stringify(v))
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
