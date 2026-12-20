// Measure the two areas that the reservoir stress test doesn't traverse.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs')
const {WWQA,GAME}=process.env
assert(WWQA&&GAME)
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 const reports=[]
 try{
  for(const quality of ['balanced','ultra']){
   const p=await browser.newPage({viewport:{width:1528,height:685},deviceScaleFactor:2.5})
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,240))})
   await p.addInitScript(q=>localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:q,drag:true})),quality)
   await p.goto(GAME+'?qa&falls')
   await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled)
   await p.click('#fly-falls')
   for(const [view,pose] of Object.entries({flight:null,cascade:[1448,80,-3279,1520,86,-3289],beach:[2400,2.3,3563,2470,1,3610],swell:[42,20,1540,120,0,1660],glacier:[0,55,720,0,0,650]})){
    await p.evaluate(({view,v})=>{
     const q=cloudbreakQA
     if(view==='swell')q.trip.travel(6)
     if(view==='glacier'){
       q.trip.travel(2)
       let x=0
       while(x<8000&&(q.ice.top(x,650)<1||q.bedAt(x,650)>-60))x+=10
       v[0]=v[3]=x
     }
     if(v){q.trip.ship.set(v[0],v[1]+50,v[2]);q.frameView(v)}
     document.querySelector('#run-clock').checked=!v
     q.setTime(v?11:15)
    },{view,v:pose})
    await p.waitForTimeout(2600)
    const data=await p.evaluate(async view=>{
     const q=cloudbreakQA,ms=[],ratios=new Set(),start=performance.now()
     let last=start
     if(view==='glacier'){const x=q.trip.ship.x;q.ice.cut(x,650,17);q.ice.pressure(x,650,56)}
     for(let i=0;i<180;i++){
      await new Promise(requestAnimationFrame)
      const now=performance.now()
      ms.push(now-last);last=now
      if(i%10===9)ratios.add(q.state().pixelRatio)
     }
     const s=q.state()
     return {fps:+(ms.length*1000/(last-start)).toFixed(1),p95:+ms.sort((a,b)=>a-b)[Math.ceil(ms.length*.95)-1].toFixed(1),
       max:ms.at(-1),memory:s.memory,ratios:[...ratios],triangles:s.render.triangles,quality:s.quality,device:s.pacing.graphics,edits:q.snapshot().world.count}
    },view)
    assert.equal(data.quality,quality)
    assert.match(data.device,/Gelatin WebGPU/)
    assert(data.triangles>0)
    assert.deepEqual(errors,[])
    console.log(quality,view,data.fps,data.p95,data.ratios)
    reports.push({view,...data})
    fs.writeFileSync(WWQA+'/landscape-timing.json',JSON.stringify(reports,null,2))
    await p.screenshot({path:WWQA+'/display-'+quality+'-'+view+'.jpg',quality:94})
   }
   await p.close()
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
