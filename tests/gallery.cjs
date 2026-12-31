const {chromium}=require('playwright')
const {pathToFileURL}=require('node:url')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
   const page=await browser.newPage({viewport:{width:1280,height:800}})
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.goto(pathToFileURL(process.env.WWQA+'/gallery.html').href)
   for(const engine of ['native','webgl','compat']){
     await page.selectOption('#engine',engine)
     for(let i=0;i<7;i++){
       await page.locator('button').nth(i).click()
       const shots=await page.evaluate(async()=>{
         const images=[...document.images]
         await Promise.all(images.map(img=>img.decode()))
         return images.length
       })
       assert.equal(shots,13)
     }
   }
   assert.deepEqual(errors,[])
   console.log('21 renderer and world selections with 13 decoded images each')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
