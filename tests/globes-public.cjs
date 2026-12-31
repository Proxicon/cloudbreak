const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const p=await browser.newPage({viewport:{width:1440,height:780}})
  const errors=[],out=process.env.WWQA,url=process.env.GAME
  p.on('pageerror',e=>errors.push(e.message))
  const visit=async()=>{
   await p.goto(url)
   await p.waitForFunction(()=>document.querySelector('#play')&&!document.querySelector('#play').disabled,null,{timeout:65000})
   const name=await p.locator('#play').innerText()
   await p.click('#play')
   return name
  }
  const start=await visit()
  await p.keyboard.down('w');await p.waitForTimeout(600);await p.keyboard.up('w')
  await p.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('Saved'),null,{timeout:90000})
  const resume=await visit()
  await p.waitForTimeout(2000)
  const data={url,errors,start,resume,entry:await p.locator('script[src]').first().getAttribute('src'),status:await p.locator('#save-status').innerText()}
  await p.screenshot({path:out+'/public-start.jpg'})
  console.log(data)
  fs.writeFileSync(out+'/public-start.log',JSON.stringify(data))
  assert.deepEqual(errors,[])
  assert.ok(resume!==start)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
