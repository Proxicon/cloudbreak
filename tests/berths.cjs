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

 await qa(()=>{const s=cloudbreakQA.trip.state;s.ride='';s.dock=-1})
 for(let id=0;id<2;id++){
  const result=await qa(async id=>{
   const q=cloudbreakQA,t=q.trip,a=t.ark,s=t.state.sky,f=q.carrierDeck,body=f.root.position
   if(id)t.transferCrew()
   const x=42+id*300
   const tick=(n,code)=>{const k=new Set(code?[code]:[]);for(let i=0;i<n;i++)a.step(.025,k)}
   f.restore({position:[x,18032,-1120],yaw:0,ramp:false})
   Object.assign(s,{fortPlace:0,fortBay:false,flying:true,piloting:true,floating:false})
   a.reset()
   tick(2)
   a.key('KeyL');tick(30)
   const before=body.clone()
   a.key('KeyX')
   const cancelled=!s.route&&body.distanceTo(before)<.01
   a.key('KeyL');tick(700)
   const assisted=s.fortBay&&body.x===x&&body.y===18000
   f.restore({position:[x,18028,-1210],yaw:0,ramp:false})
   s.fortBay=false;s.flying=true
   a.reset();tick(100)
   const open=a.door
   for(let i=0;i<550&&body.z> -1590;i++)tick(1,'KeyW')
   tick(95)
   tick(96,'KeyQ')
   const manual=s.fortBay&&body.x===x&&body.y===18000
   s.piloting=false
   return {id,open,body:body.toArray(),other:t.state.reserve.hull.position,assisted,cancelled,manual,issue:q.checkpointIssue(q.snapshot()),save:await q.saves.save(q.snapshot())}
  },id)
  console.log(result)
  assert.ok(result.cancelled&&result.assisted&&result.manual&&result.save&&result.body[0]!==result.other[0])
 }
 await page.reload();await ready();await page.click('#play')
 const both=await qa(()=>{const q=cloudbreakQA,s=q.trip.state;return [q.snapshot().fortress.position,s.reserve.hull.position,s.bravo,s.reserve.bay,s.sky.fortBay]})
 console.log('reload',both)
 assert.deepEqual(both,[[342,18000,-1606],[42,18000,-1606],true,true,true])
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
