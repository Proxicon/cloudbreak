const {chromium}=require('playwright'),assert=require('node:assert/strict')
const dir=(process.env.WWQA||'planning/gelatin/evidence')+'/'
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 const preset=process.env.QUALITY||'ultra'
 try{
 const p=await browser.newPage({viewport:{width:1440,height:810}})
 const errors=[]
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack)})
 p.on('console',m=>{if(['error','warning'].includes(m.type())&&errors.length<8){console.log(m.text().slice(0,330));if(m.type()==='error')errors.push(m.text())}})
 await p.addInitScript(q=>localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:q,drag:true})),preset)
 await p.goto((process.env.GAME||'http://127.0.0.1:4193/index.html')+'?qa')
 await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled||!document.querySelector('#render-error').hidden,null,{timeout:30000})
 if(!await p.evaluate(()=>!!window.cloudbreakQA))throw Error(await p.innerText('#render-error'))
 assert.match(await p.evaluate(()=>cloudbreakQA.state().pacing.graphics),/Gelatin WebGPU/)
 await p.click('#fly-falls')
 async function grab(key,frame){
  if(frame) await p.evaluate(v=>{const q=cloudbreakQA;q.trip.ship.set(v[0],v[1]+50,v[2]);q.frameView(v);q.setTime(11)},frame)
  await p.waitForTimeout(2350)
  console.log(key,await p.evaluate(()=>{let s=cloudbreakQA.state();return [s.pacing.fps,s.pixelRatio,s.render.triangles,s.render.ocean,...s.camera.map(Math.round)]}))
  await p.screenshot({path:dir+preset+'-'+key+'.jpg',quality:92})
 }
 await grab('fly')
 await p.addStyleTag({content:'body > :not(#world),#world > :not(#canvas-host){display:none!important}'})
 await grab('cascade',[1448,80,-3279,1520,86,-3289])
 await grab('falls',[1581,99,-3304,1617,102,-3309])
 await grab('coast',[2400,2.2,3547,2450,1,3590])
 await grab('aerial',[2350,316,3920,2470,0,3655])
 await grab('shore',[2340,8,3710,2470,3,3625])
 await grab('wash',[2400,1.72,3562,2455,0.3,3599])
 await grab('dive',[2260,-5,3890,2240,-3,3840])
 assert.equal(errors.length,0)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
