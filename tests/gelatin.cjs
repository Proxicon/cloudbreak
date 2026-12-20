const {chromium}=require('playwright')
const dir='planning/gelatin/evidence/'
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
 const p=await browser.newPage({viewport:{width:1180,height:650}})
 const errs=new Set()
 const issue=m=>{if(!errs.has(m)&&errs.size<15){console.log(m.slice(0,530));errs.add(m)}}
 p.on('pageerror',e=>issue(e.stack))
 p.on('console',m=>{if(['warning','error'].includes(m.type()))issue(m.text())})
 await p.addInitScript(q=>localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:q,drag:true})),process.env.QUALITY||'balanced')
 await p.goto((process.env.GAME||'http://127.0.0.1:4193/index.html')+'?qa')
 await p.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled||!document.querySelector('#render-error').hidden,null,{timeout:25000})
 if(!await p.evaluate(()=>!!window.cloudbreakQA))throw Error(await p.innerText('#render-error'))
 await p.click('#play')
 async function grab(key,ms=1200){
  await p.waitForTimeout(ms)
  console.log(key,await p.evaluate(()=>{let s=cloudbreakQA.state();return [s.backend,s.pacing,s.render,s.at,s.camera]}))
  await p.screenshot({path:dir+key+'.jpg',quality:91})
 }
 await grab('start')
 await p.keyboard.press('y')
 await grab('ship')
 if(!process.env.SHORT){
 await p.keyboard.press('e')
 await p.evaluate(()=>cloudbreakQA.jumpTo(2400,9,3710,Math.PI,-.17))
 await grab('coast',2400)
 await p.evaluate(()=>cloudbreakQA.jumpTo(682,12,470,.23,-.3))
 await grab('river',2000)
 await p.evaluate(()=>cloudbreakQA.damage(726,430,72,38))
 await grab('breach',2800)
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
