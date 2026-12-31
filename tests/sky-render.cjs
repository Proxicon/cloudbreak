// Exercise the same poses on every renderer with a disposable per-renderer context.
const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict')
const dir=process.env.WWQA,game=process.env.GAME
assert(dir&&game)
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'}),reports=[],errs=[]
 try{
 for(const renderer of process.env.NATIVE_ONLY==='1'?['native']:['native','compat','webgl']){
  const p=await browser.newPage({viewport:{width:1200,height:680}})
  const ev=(fn,a)=>p.evaluate(fn,a),wait=t=>p.waitForTimeout(t)
  p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,180))})
  await p.addInitScript(()=>localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:'balanced',drag:true,fog:10})))
  await p.goto(game+'?qa&renderer='+renderer)
  await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:95000})
  await p.click('#play')
  for(const quality of ['balanced','high','ultra','low']){
   if(quality!=='balanced'){
    await p.keyboard.press('Escape');await p.waitForSelector('#menu[open]')
    await p.selectOption('#quality',quality)
    await p.click('#resume')
   }
   await wait(450)
   for(const pose of ['orbit','hangar','sea']){
    await ev(({pose,quality})=>{
     const q=cloudbreakQA,t=q.trip,f=q.carrierDeck
     const change=quality==='high'||quality==='low'
     document.querySelector('#run-clock').checked=change
     q.setTime(quality==='ultra'?20:11)
     if(pose==='orbit'){
      t.board();t.ship.set(-595,1760,-27);Object.assign(t.state,{flight:'hover',yaw:-.35,view:-.35,pitch:.16,dock:-1})
     }
     if(pose==='hangar'){
      t.state.ride='';t.state.sky.shipBay=true;t.state.flight='park';t.ship.set(136,1720,-1472)
      t.state.sky.fortBay=true;f.orbit(true);f.root.position.set(42,1720,-1606)
      q.jumpTo(136.12,1788,-1504,.76,-.38);t.state.sky.level=1
     }
     if(pose==='sea'){
      t.state.sky.fortBay=false;t.state.sky.level=0;t.state.sky.shipBay=false
      f.orbit(false);f.root.position.set(660,-.75,5120)
      q.jumpTo(...t.ark.station().toArray());t.key('KeyE')
      t.state.sky.flying=true;f.root.position.y=48
     }
    },{pose,quality})
    await wait(900)
    if(pose==='sea')await p.keyboard.down('a')
    const data=await ev(async()=>{
     const q=cloudbreakQA,h=q.state().pacing.shadowRefreshes,start=performance.now(),ms=[]
     let last=start
     for(let i=0;i<26;i++){await new Promise(requestAnimationFrame);let now=performance.now();ms.push(now-last);last=now}
     const x=q.state(),s=q.scene.children.find(o=>o.name==='Clouds, canyon haze and sky')
     return {backend:x.backend,device:x.pacing.graphics,quality:x.quality,frames:ms.length,median:ms.sort((a,b)=>a-b)[13],p95:ms[24],shadows:x.pacing.shadowRefreshes-h,cast:s.children.find(o=>o.isDirectionalLight).castShadow,resource:x.memory,render:x.render}
    })
    if(pose==='sea')await p.keyboard.up('a')
    await p.screenshot({path:dir+'/'+renderer+'-'+quality+'-'+pose+'.jpg',quality:94})
    console.log(renderer,quality,pose,data.backend,data.median,data.p95)
    reports.push({renderer,pose,...data})
    fs.writeFileSync(dir+'/sky-render.json',JSON.stringify({reports,errs},null,2))
    assert.equal(data.quality,quality);assert.equal(data.cast,quality!=='low')
    if(pose==='sea'){
     if(quality==='low')assert.equal(data.shadows,0);else assert(data.shadows>0)
     await ev(()=>{const q=cloudbreakQA,t=q.trip;t.state.sky.flying=t.state.sky.piloting=false;q.carrierDeck.recover();q.jumpTo(4,4.2,77)})
    }
   }
  }
  await p.close()
 }
 assert.deepEqual(errs,[])
 }finally{await browser.close()}
})()
