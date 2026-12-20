const {chromium}=require('playwright'),assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const page=await browser.newPage()
  await page.goto(pathToFileURL('planning/gelatin/landscape/compare.html').href)
  const controls=page.locator('nav button')
  assert.equal(await controls.count(),9)
  for(const tier of ['ultra','balanced']){
    await page.selectOption('select',tier)
    for(const button of await controls.all()){
      await button.click()
      const id=await button.getAttribute('data-id')
      const sources=await page.evaluate(async()=>Promise.all([...document.images].map(async image=>{
        await image.decode()
        return image.getAttribute('src')
      })))
      assert.deepEqual(sources,['evidence','before'].map(dir=>dir+'/'+tier+'-'+id+'.jpg'))
    }
    await page.evaluate(()=>{const img=new Image();img.src=document.querySelector('#surf').href;return img.decode()})
  }
  await page.locator('input').press('End')
  assert.equal(await page.locator('figure').evaluate(e=>e.style.getPropertyValue('--x')),'100%')
  console.log('18 comparison pairs, two shore closeups and slider PASS')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
