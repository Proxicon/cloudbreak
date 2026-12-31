const {chromium}=require('playwright'),assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url')
const base=path.resolve(process.env.WWQA,'..')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const page=await browser.newPage({viewport:{width:1200,height:850}})
  await page.goto(pathToFileURL(path.join(base,'compare.html')).href)
  for(const b of await page.locator('nav button').all()){
   await b.click()
   await page.evaluate(()=>Promise.all(Array.from(document.images,i=>i.decode())))
  }
  await page.getByRole('button',{name:'Orbit',exact:true}).click()
  await page.screenshot({path:path.join(base,'evidence/comparison.jpg'),quality:90})
  const movie=await page.evaluate(async()=>{
   const v=document.querySelector('video')
   await v.play();v.pause();return [v.videoWidth,v.videoHeight]
  })
  assert.ok(movie[0]>0 && movie[1]>0)
  console.log('Movie',movie)
  for(const file of ['shadow','moved']){
   const ratios=[]
   for(const dir of ['before','evidence']){
    const frame=fs.readFileSync(path.join(base,dir,file+'.jpg'))
    ratios.push(await page.evaluate(async data=>{
     const im=new Image()
     im.src='data:image/jpeg;base64,'+data;await im.decode()
     const c=document.createElement('canvas');c.width=im.width;c.height=im.height
     const g=c.getContext('2d');g.drawImage(im,0,0)
     function mean(x){
      const pixels=g.getImageData(x-34,236,68,70).data
      let sum=0
      for(let i=0;i<pixels.length;i+=4)sum+=pixels[i]*.213+pixels[i+1]*.715+pixels[i+2]*.072
      return sum/(pixels.length/4)
     }
     return mean(370)/mean(550)
    },frame.toString('base64')))
   }
   console.log(file,'brightness ratio of diamond to adjacent water, before and after',ratios)
   assert.ok(ratios[1]>.90 && ratios[1]<1.1)
  }
  await page.setViewportSize({width:390,height:760})
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  console.log('Frames, playback and mobile width pass')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
