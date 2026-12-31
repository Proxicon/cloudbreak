// Time continuous boosted flight with a real chase camera and normal terrain streaming.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict')
const {WWQA,GAME}=process.env
;(async()=>{
 const b=await chromium.launch({channel:'msedge'}),errors=[],routes=[]
 try{
 const p=await b.newPage({viewport:{width:1912,height:948},deviceScaleFactor:2})
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error'||/validation error|analytic swell/.test(m.text()))errors.push(m.text().slice(0,180))})
 await p.addInitScript(()=>localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'balanced',drag:true})))
 await p.goto(GAME+'?qa')
 await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:85000})
 await p.click('#play')
 await p.evaluate(()=>{const q=cloudbreakQA;q.reset(2841);q.trip.board()})
 for(const [id,angle,pos] of [[0,107,[423,122,4462]],[2,47,[42,281,62]]]){
   await p.evaluate(({id,angle,pos})=>{
    const q=cloudbreakQA,t=q.trip,rand=Math.random
    if(id!==0)try{Math.random=()=>.4000552;t.travel(id)}finally{Math.random=rand}
    const yaw=-angle*Math.PI/180
    Object.assign(t.state,{ride:'ship',dock:-1,flight:'hover',velocity:0,yaw,view:yaw,pitch:-.43})
    t.state.sky.shipBay=false
    t.ship.fromArray(pos)
    document.querySelector('#run-clock').checked=id===2;q.setTime(7.47)
   },{id,angle,pos})
   await p.waitForTimeout(4200)
   await p.keyboard.down('ShiftLeft');await p.keyboard.down('w')
   const data=await p.evaluate(async ()=>{
    const q=cloudbreakQA,t=q.trip,ms=[],ratios=new Set(),start=performance.now(),origin=t.ship.clone(),spectra=new Set()
    let last=start
    while(last-start<10500){
     await new Promise(requestAnimationFrame)
     const now=performance.now()
     ms.push(now-last);last=now
     if(ms.length%15===0){const a=q.state();ratios.add(a.pixelRatio);spectra.add(a.render.ocean)}
    }
    const a=q.state(),count=ms.length
    ms.sort((a,b)=>a-b)
    return {id:t.planet,device:a.pacing.graphics,quality:a.quality,origin:origin.toArray(),end:t.ship.toArray(),distance:t.ship.distanceTo(origin),ratios:[...ratios],spectra:[...spectra],count,fps:1000*count/(last-start),p95:ms[Math.floor(count*.95)],max:ms.at(-1),over50:ms.filter(m=>m>50).length}
   })
   await p.keyboard.up('w');await p.keyboard.up('ShiftLeft')
   console.log(data);routes.push(data)
   fs.writeFileSync(WWQA+'/motion.json',JSON.stringify({routes,errors},null,2))
   await p.screenshot({path:WWQA+'/flight-'+id+'.jpg',scale:'css',quality:92})
   assert.equal(data.id,id);assert(data.distance>950)
   assert.deepEqual(data.spectra,[128]);assert.deepEqual(errors,[])
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
