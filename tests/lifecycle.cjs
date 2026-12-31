const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs')
const base=process.env.GAME||'http://127.0.0.1:4818/index.html'
const out=process.env.WWQA||'planning/gelatin/globes/evidence'
const backend=process.argv[2]||'native'
const quality=process.argv[3]||'balanced'
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try {
 const page=await browser.newPage({viewport:{width:1100,height:540}})
 const errors=[]
 page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
 page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,220))})
 const qa=(f,v)=>page.evaluate(f,v)
 const ready=()=>page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:180000})
 await page.addInitScript(quality=>localStorage.setItem('cloudbreak-preferences-v1',JSON.stringify({quality,drag:true})),quality)
 await page.goto(base+'?qa&renderer='+backend);await ready()
 if(process.env.FIXTURE){
 const a=await qa(async txt=>{const q=cloudbreakQA; const data=await q.saves.import(new File([txt],'source.json'));q.restore(data);return [q.snapshot().seed,q.snapshot().world.count,await q.saves.save(q.snapshot())]},fs.readFileSync(process.env.FIXTURE,'utf8'))
 console.log('import',a);assert.deepEqual(a,[2841,2351,true])
 }
 await page.click('#play')





 const client=await page.context().newCDPSession(page)
 await qa(()=>{const t=cloudbreakQA.trip;t.board();t.state.flight='hover';t.state.sky.shipBay=false})
 const laps=[]
 for(let lap=0;lap<4;lap++){
   for(const id of [1,2,3,4,5,6,0]){
     const result=await qa(async id=>{
       const q=cloudbreakQA,t=q.trip
       t.travel(id)
       t.ship.set(32800,8500,22900)
       t.state.pitch=-1.36
       for(let frame=0;frame<7;frame++)await new Promise(requestAnimationFrame)
       return [t.planet,q.checkpointIssue(q.snapshot()),await q.save()]
     },id)
     assert.deepEqual(result,[id,'',true])
   }
   await page.waitForTimeout(1700)
   await client.send('HeapProfiler.collectGarbage')
   const {usedSize,embedderHeapUsedSize,backingStorageSize}=await client.send('Runtime.getHeapUsage')
   const scene=await qa(()=>{
     const q=cloudbreakQA,nodes=new Set(),geometries=new Set()
     let globe=0,active=0
     q.scene.traverse(n=>{
       nodes.add(n)
       if(n.geometry)geometries.add(n.geometry)
       if(n.name==='Planet • orbital terrain'){globe++;active+=n.children.length}
     })
     return {nodes:nodes.size,geometries:geometries.size,globe,active,voices:q.audioReport().voices}
   })
   assert.ok(scene.globe===1&&scene.active===96)
   const memory={lap,usedSize,embedderHeapUsedSize,backingStorageSize,...scene}
   laps.push(memory);console.log(JSON.stringify(memory))
 }
 const [warm,last]=[laps[1],laps[3]]
 assert.ok(last.nodes<warm.nodes+700&&last.geometries<warm.geometries+300)
 assert.ok(last.usedSize<warm.usedSize*1.25&&last.backingStorageSize<warm.backingStorageSize*1.25)
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
