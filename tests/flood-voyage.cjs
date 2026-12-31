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


 const reload=async()=>{await page.reload();await ready();await page.click('#play')}
 const baseData=await qa(async()=>{
   const q=cloudbreakQA,t=q.trip,s=t.state
   s.dock=-1;s.sky.shipBay=false;s.sea.afloat=false
   t.board();s.flight='hover'
   let other=1500
   while(other<8500&&(q.tideWater(other,5700)-q.bed(other,5700)<20||q.bed(other,5700)>=0))other+=80
   const origin=[1000,other].map(x=>q.bed(x,5700))
   t.ship.set(1000,47500,5700);s.deep=false;t.drop()
   for(let i=0;i<40;i++)t.step(.025,new Set())
   t.ship.x=other;s.deep=true;t.drop()
   const ids=s.charges.map(c=>c.deep)
   t.travel(6)
   const x=40002,z=30002,bed=q.bed(x,z)
   const list=[],at=Math.floor((bed-.001)/4)
   for(let j=0;j<8;j++)list.push([10000,at-j,7500,-10000])
   for(let j=1;j<22;j++)list.push([10000+j,at-7,7500,-10000])
   list.push([10025,at-7,7500,-10000])
   q.caves.restore(list)
   t.travel(4)
   return {ids,other,origin,bed,at,count:t.state.charges.length,saved:await q.saves.save(q.snapshot())}
 })
 console.log('outbound',baseData)
 assert.deepEqual(baseData.ids,[false,true]);assert.ok(baseData.origin.every(y=>y<0)&&baseData.count===2&&baseData.saved&&baseData.bed<0)
 await reload()
 const result=await qa(async ({at,other})=>{
   const q=cloudbreakQA,t=q.trip,s=t.state
   const pending=s.charges.length
   const tick=n=>{for(let i=0;i<n;i++)t.step(.04,new Set())}
   tick(2200)
   const remote=s.sea.worlds[6].ground.caves.map(c=>c[3])
   t.travel(0)
   const heights=[1000,other].map(x=>q.bed(x,5700))
   t.travel(6)
   const y=(at-7)*4+.6
   const v=t.ship.clone().set(40074,y,30002)
   const exit=q.caves.exit(v)?.toArray()
   const closed=q.caves.exit(v.clone().set(40102,y,30002))===null
   t.ship.set(39990,65,30002);s.flight='hover';s.ride=''
   q.jumpTo(v.x,y,v.z,-Math.PI/2,-.8)
   t.key('KeyC');tick(600)
   return {pending,heights,left:s.charges.length,wet:remote.filter(h=>h>0).length,closed,exit,position:v.toArray(),afloat:s.sea.afloat,issue:q.checkpointIssue(q.snapshot()),saved:await q.saves.save(q.snapshot())}
 },baseData)
 console.log('re-entry',result)
 assert.ok(result.pending===2&&result.left===0&&result.saved&&result.wet===29&&result.exit&&result.closed&&result.afloat)
 assert.ok(Math.abs(baseData.origin[0]-result.heights[0])<.01&&baseData.origin[1]-result.heights[1]>159)
 await reload()
 const before=await qa(()=>cloudbreakQA.state().at)
 await page.keyboard.press('5')
 await page.keyboard.down('w');await page.waitForTimeout(650);await page.keyboard.up('w')
 const after=await qa(()=>{const q=cloudbreakQA;return [q.state().at,q.habitat.enabled,q.trip.state.sea.afloat]})
 console.log('reload and swim',before,after)
 assert.ok(after[1]&&after[2]&&Math.abs(before[1]-result.position[1])<.5&&Math.abs(after[0][1]-before[1])<.2&&after[0][0]>before[0]+.4)
 await page.screenshot({path:out+'/flooded-drill.jpg',quality:85})
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
