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



 const before=await qa(async()=>{
   const q=cloudbreakQA,t=q.trip
   t.board();t.travel(6)
   const s=t.state
   s.dock=-1;s.flight='hover';s.sky.shipBay=false;s.velocity=0
   let x=12000,z=10000
   for(;x<21000&&q.bed(x*4+2,z*4+2)>-30;x+=250){}
   const bed=q.bed(x*4+2,z*4+2),top=Math.floor((bed-.001)/4)
   const cells=[]
   // Submerged inlet feeds a 200 x 30 x 10 cell gallery beneath the bed.
   const bottom=top-200
   for(let y=top;y>bottom+9;y--)cells.push([x,y,z,.6])
   for(let i=0;i<200;i++)for(let j=0;j<30;j++)for(let k=0;k<10;k++){
     if(cells.length<60000)cells.push([x+i,bottom+k,z+j,.6])
   }
   t.ship.set(x*4,115,z*4)
   const a=performance.now()
   q.caves.restore(cells)
   const b=performance.now()
   q.caves.flow(.2)
   const c=performance.now()
   const issue=q.checkpointIssue(q.snapshot()),saved=await q.saves.save(q.snapshot())
   return {x,z,bottom,bed,issue,saved,meshMs:b-a,flowMs:c-b,saveMs:performance.now()-c}
 })
 console.log('restore',JSON.stringify(before))
 assert.ok(before.saved&&!before.issue&&before.bed<0)
 await page.reload({timeout:120000});await ready();await page.click('#play')
 await page.waitForTimeout(1700)
 const check=await qa(({x,z,bottom})=>{
   const q=cloudbreakQA,t=q.trip
   const a=performance.now(),list=q.caves.save()
   const point=t.ship.clone().set(4*(x+155)+2,bottom*4+2,4*(z+8)+2)
   const route=q.caves.exit(point)
   const exitMs=performance.now()-a
   const full=!q.excavate(point.clone().set(4*(x+250),bottom*4,4*(z+8)),point.clone().set(1,0,0),false)
   const active=list.filter(c=>c[3]>.59).length
   t.travel(1)
   const keys=new Set()
   const times=[]
   for(let i=0;i<100;i++){
     const start=performance.now()
     for(let j=0;j<5;j++)t.step(.04,keys)
     times.push(performance.now()-start)
   }
   times.sort((a,b)=>a-b)
   t.travel(6)
   return {full,active,route:route?.toArray(),exitMs,remoteMedianMs:times[50],remoteP95Ms:times[95],max:times[99],returned:q.caves.save().filter(v=>v[3]>.59).length,issue:q.checkpointIssue(q.snapshot())}
 },before)
 console.log('restored',JSON.stringify(check))
 assert.ok(check.full&&check.route&&check.active===60000&&check.returned===60000&&!check.issue)

 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
