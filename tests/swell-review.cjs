// Offline comparison viewer. Check both sides of each pair and decode every clip.
const {chromium}=require('playwright'),assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url'),path=require('node:path')
const folder=path.resolve(process.env.WWQA,'..')
;(async()=>{
 const b=await chromium.launch({channel:'msedge'})
 try{
 const p=await b.newPage({viewport:{width:1500,height:1060}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.goto(pathToFileURL(path.join(folder,'review.html')).href)
 const buttons=p.locator('#views button')
 assert.equal(await buttons.count(),9)
 for(const n of [0,1,2,3,4,5,6,7,8]){
  await buttons.nth(n).click()
  const images=await p.evaluate(()=>Promise.all([...document.querySelectorAll('#pane img')].map(async img=>{await img.decode();return img.naturalWidth})))
  assert.deepEqual(images,[1912,1912])
  if(n===1||n===7)await p.locator('#pane').screenshot({path:path.join(folder,n===1?'compare-ocean.jpg':'compare-ice.jpg'),quality:95})
 }
 const slider=p.locator('#slider')
 await slider.focus();await p.keyboard.press('Home')
 assert.equal(await slider.inputValue(),'0')
 await p.keyboard.press('End')
 assert.equal(await slider.inputValue(),'100')
 for(const video of await p.locator('video').all()){
   await video.scrollIntoViewIfNeeded()
   const check=await video.evaluate(async v=>{
    v.muted=true;await v.play()
    const times=[]
    for(let i=0;i<3;i++){
     await new Promise(r=>setTimeout(r,900))
     times.push(v.currentTime)
    }
    v.pause()
    return [v.src.split('/').pop(),v.videoWidth,v.videoHeight,times,v.getVideoPlaybackQuality().totalVideoFrames]
   })
   console.log(...check)
   assert(check[1]>=800&&check[3].at(-1)>1.9&&check[4]>=25)
   await video.screenshot({path:path.join(folder,check[0]+'-preview.jpg'),quality:86})
 }
 await p.setViewportSize({width:390,height:844})
 assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
 assert.deepEqual(errors,[])
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
