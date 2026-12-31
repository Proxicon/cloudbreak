const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs')
const base=process.env.GAME||'http://127.0.0.1:4818/index.html'
const out=process.env.WWQA||'planning/gelatin/globes/evidence'
const backend=process.argv[2]||'native'
const quality=process.argv[3]||'balanced'
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try {
 const page=await browser.newPage({viewport:{width:1280,height:620}})
 const errors=[]
 page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
 page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,220))})
 const qa=(f,v)=>page.evaluate(f,v)
 const ready=()=>page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:60000})
 await page.addInitScript(quality=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true})),quality)
 await page.goto(base+'?qa&renderer='+backend);await ready()
 if(process.env.FIXTURE){
 const a=await qa(async txt=>{const q=cloudbreakQA; const data=await q.saves.import(new File([txt],'source.json'));q.restore(data);return [q.snapshot().seed,q.snapshot().world.count,await q.saves.save(q.snapshot())]},fs.readFileSync(process.env.FIXTURE,'utf8'))
 console.log('import',a);assert.deepEqual(a,[2841,2351,true])
 }
 await page.click('#play')



 const reload=async()=>{assert.ok(await qa(()=>cloudbreakQA.save()));await page.reload({timeout:120000});await ready();await page.click('#play')}
 const station=await qa(()=>{
   const q=cloudbreakQA,t=q.trip,s=t.state,r=s.rail
   s.ride='train';s.view=0;s.pitch=-.08
   Object.assign(r,{x:-160,z:7936,dx:0,dz:-1,speed:0,calling:false,turn:0})
   const legs=[],keys=new Set()
   let tunnel=false,water=false
   for(const goal of [[-160,148],[-160,-7936],[-160,148]]){
     r.goal=goal
     for(let n=0;n<12000&&r.goal;n++){
       t.step(.04,keys)
       if(Math.abs(r.z+600)<3)tunnel=true
       if(r.z>4200&&q.tideWater(r.x,r.z)>q.bed(r.x,r.z))water=true
     }
     legs.push([r.x,r.z])
   }
   return {legs,tunnel,water,edits:q.snapshot().world.count}
 })
 console.log('rail',station)
 assert.deepEqual(station.legs,[[-160,148],[-160,-7936],[-160,148]])
 assert.ok(station.water&&station.tunnel)
 const east=await qa(async()=>{
   const q=cloudbreakQA,t=q.trip,s=t.state
   s.ride='';t.board()
   t.ship.set(0,430,0)
   Object.assign(s,{flight:'hover',view:-Math.PI/2,yaw:-Math.PI/2,pitch:0,velocity:185,dock:-1})
   s.sky.shipBay=false;t.key('KeyF')
   const keys=new Set()
   let travelled=0,n=0,last=0,land=false
   while(n++<61000){
     t.step(.04,keys)
     const x=t.ship.x
     travelled+=x-last+(x<last-100000?333000:0)
     last=x
     if(n%400===0)await new Promise(requestAnimationFrame)
     if(travelled>350000&&q.bed(x,0)>40)land=true
     if(land&&q.bed(x,0)<-45&&q.bed(x+50,0)<-45&&q.bed(x-50,0)<-45)break
   }
   t.key('KeyF')
   for(let i=0;i<50;i++)t.step(.04,keys)
   t.key('KeyL')
   for(let i=0;i<1200&&s.flight!=='park';i++)t.step(.04,keys)
   return {travelled,land,mode:s.flight,afloat:s.sea.afloat,at:t.ship.toArray()}
 })
 console.log('flight',east)
 assert.ok(east.travelled>333000&&east.land&&east.mode==='park'&&east.afloat)
 const works=await qa(()=>{
   const q=cloudbreakQA,t=q.trip,s=t.state,keys=new Set(),site=t.ship.clone()
   const x=Math.round((site.x+48)/12)*12,z=12
   const bed=q.bed(x,z),y=Math.floor((bed-40)/6)*6
   const vector=(a,b,c)=>site.clone().set(a,b,c)
   const down=vector(0,-1,0),across=vector(1,0,0)
   for(let h=bed+1;h>y-6;h-=6)q.excavate(vector(x,h,z),down,false)
   q.excavate(vector(x,y+4,z),across,true)
   q.excavate(vector(x+16,y+4,z),across,true)
   // This accelerated loop skips the normal world update. Advance the
   // finite ocean before the cave pressure step, just as in a game frame.
   const ocean=q.fluids(),hour=q.state().hour
   let seconds=q.weatherTime()
   const tick=n=>{for(let j=0;j<n;j++){
     ocean.step(.04,seconds+=.04,hour)
     t.step(.04,keys)
   }}
   tick(4200)
   const wet=q.caves.level(x,y+1,z)
   // Load the expedition's cargo. The editor still checks clearance
   // and charges each foundation, wall and ceiling against this pack.
   const cargo=q.industry.snapshot()??{stock:{},time:0,stores:{}}
   const timber=Math.max(14,cargo.stock.timber??0)
   cargo.stock.timber=timber
   q.industry.restore(cargo)
   const room=q.habitat
   room.key('Digit5')
   function place(){
     const a=vector(x+12,y+1,z),before=room.save().length
     const preview=room.update(a,across,q.caves.floor)
     let notice=''
     room.place(a,message=>{notice=message})
     if(room.save().length!==before+1)throw Error(preview+' · '+notice)
   }
   place();room.key('BracketRight')
   for(let i=0;i<4;i++){place();room.key('KeyR')}
   room.key('BracketRight');place();room.key('Digit5')
   if(timber-(q.industry.read().stock.timber??0)!==14)throw Error('Unexpected room material cost')
   tick(240)
   const dry=room.dry(x+24,y+1,z)
   s.ride='';s.flight='hover';t.ship.set(x-100,80,z);s.sea.afloat=false
   q.jumpTo(x+2,y+1,z+2,0,0)
   t.key('KeyC');tick(640)
   return {x,y,z,wet,dry,pickup:s.sea.afloat,cells:q.caves.save().length,parts:room.save().length,edits:q.snapshot().world.count,issue:q.checkpointIssue(q.snapshot())}
 })
 console.log('construction',works)
 assert.ok(works.wet>0&&works.dry&&works.pickup&&works.parts===6&&works.cells>0&&!works.issue)
 await reload()
 const dock=await qa(()=>{
   const q=cloudbreakQA,t=q.trip,s=t.state,p=t.ship,keys=new Set()
   q.jumpTo(p.x+6,-.71,p.z)
   t.board()
   s.flight='hover';s.sea.afloat=false
   p.set(42,18400,-50)
   t.key('KeyM')
   for(let i=0;i<590;i++)t.step(.025,keys)
   return [s.sky.shipBay,s.flight]
 })
 console.log('Meridian',dock);assert.ok(dock[0])
 await reload()
 const returns=await qa(({x,y,z})=>{
   const q=cloudbreakQA,t=q.trip,s=t.state
   const places=[]
   s.ride='';s.sky.level=0
   for(let i=0;i<4;i++){t.transferCrew();places.push([s.bravo,t.planet])}
   return {places,hangar:s.sky.shipBay,wet:q.caves.level(x,y+1,z),dry:q.habitat.dry(x+24,y+1,z),cells:q.caves.save().length,edits:q.snapshot().world.count,issue:q.checkpointIssue(q.snapshot())}
 },works)
 console.log('return',returns)
 assert.deepEqual(returns.places,[[true,0],[false,0],[true,0],[false,0]])
 assert.ok(returns.hangar&&returns.wet>0&&returns.dry&&returns.cells===works.cells&&returns.edits===works.edits&&!returns.issue)

 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
