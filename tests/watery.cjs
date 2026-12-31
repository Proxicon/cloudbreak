const {chromium}=require('playwright'),assert=require('node:assert/strict')
const {GAME='http://127.0.0.1:4831/',WWQA='planning/gelatin/watery/evidence',BLOCK,QUICK,BACKEND='native'}=process.env
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'}),errors=[]
 try{
 const p=await browser.newPage({viewport:{width:1300,height:680}})
 if(BLOCK)await p.route(/flow-worker/,r=>r.abort())
 p.on('pageerror',e=>{console.error(e.message.slice(0,300));errors.push(e.message)})
 p.on('console',m=>{if(['error','warning'].includes(m.type())){if(errors.length<5)console.log(m.text().slice(0,380));if(m.type()==='error'||/invalid|validation error/i.test(m.text()))errors.push(m.text())}})
 await p.addInitScript(()=>localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'balanced',drag:true})))
 await p.goto(GAME+'?qa&renderer='+BACKEND)
 await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:60000})
 await p.click('#play')
 const pose=async(name,v,t=12,delay=1200)=>{
 await p.evaluate(([v,t])=>{let q=cloudbreakQA;q.jumpTo(v[0]-9,v[1]+1,v[2]-12);q.frameView(v);q.setTime(t)},[v,t])
 await p.waitForTimeout(delay)
 await p.screenshot({path:WWQA+'/'+(BLOCK?'blocked-':'')+BACKEND+'-'+name+'.jpg',quality:90})
 }
 console.log(await p.evaluate(()=>{let q=cloudbreakQA;q.reset(2841);return [q.state().pacing.graphics,q.snapshot().seed]}))
 await pose('beach',[2400,2.2,3547,2450,1,3590])
 await pose('falls',[1483,82,-3285,1520,86,-3289])
 if(!QUICK){
 const start=await p.evaluate(()=>{let q=cloudbreakQA;q.jumpTo(0,26,3530);q.frameView([0,202,3410,0,-43,3648]);q.damage(0,3648,145,160);return performance.now()})
 await p.waitForTimeout(3500);await p.screenshot({path:WWQA+'/surge-'+(BLOCK?'local':'worker')+'.jpg'})
 const data=await p.evaluate(async start=>{
  let q=cloudbreakQA,a=[],v=0
  do{
    await new Promise(r=>setTimeout(r,460))
    const f=q.snapshot().world.flood;if(!f)throw Error('no flood')
    v=0;let front=Infinity,centre=0
    for(let i=0;i<f.cells.length;i+=2){const k=f.cells[i],x=(k%8192-4096)*4,z=((k>>13)-4096)*4
     if(Math.abs(x)<=160&&Math.abs(z-3648)<=160&&z<3684+180*Math.sin(x/480)+80*Math.sin(x/127)){v+=16*f.cells[i+1];if(f.cells[i+1]>.02)front=Math.min(front,z);if(x===0&&z===3648)centre=f.cells[i+1]}}
    a.push([(performance.now()-start)/1e3,f.ticks,v/1682020.852,q.tideWater(0,3648),q.state().world.water.engine,front,centre,f.inflow,f.outflow])
  }while(v<.9*1682020.852&&performance.now()-start<41000)
  return a
 },start)
 require('fs').writeFileSync(WWQA+'/flood-'+(BLOCK?'local':'worker')+'.json',JSON.stringify(data))
 console.log(data[0],data.at(-1))
 assert(data.at(-1)[2]>=.9&&data.at(-1)[0]<=30.55&&data.at(-1)[0]>=20)
 }
 assert.equal(errors.length,0)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
