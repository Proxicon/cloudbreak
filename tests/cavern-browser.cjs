// Compare the same dry gallery in a disposable profile on a staged build.
// GAME and WWQA select the staged URL and capture folder. Use LIGHTS=1
// for the wall and ceiling floodlights and MATRIX=1 for every preset.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {GAME,WWQA,MATRIX,LIGHTS,BASELINE}=process.env
const renderer=process.argv[2]||'native'
assert.ok(GAME&&WWQA)
fs.mkdirSync(WWQA,{recursive:true})

function survey(){
  const q=cloudbreakQA,s=q.snapshot(),X=1120,Z=1104
  // Preserve the actual Home surface around a wide shaft. A gallery under
  // its eastern lip reaches a blind chamber behind two stepped shoulders.
  const cells=[]
  for(let i=-16;i<16;i++)for(let k=-32;k<34;k++){
    const x=X+i*4,z=Z+k*4
    const shaft=Math.hypot(i+3.5,k+18.5)<10
    const shoulder=Math.max(0,Math.abs(i+.5)-10)
    const pier=shoulder&&((k>1&&k<5)||(k>15&&k<18))
    if(pier&&shoulder>2)continue
    const bottom=-34+Math.floor(shoulder*1.8)+(pier?8:0)
    const high=shaft?Math.ceil(Math.max(q.sample(x,z),q.sample(x+4,z),q.sample(x,z+4),q.sample(x+4,z+4))/4):-10-Math.floor(shoulder)
    for(let y=bottom;y<high;y++)cells.push([x/4,y,z/4,-10000])
  }
  s.world.caves=cells
  s.world.count++
  s.player=[X,-135,Z+18]
  q.restore(s)
  document.querySelector('#run-clock').checked=false
  q.setTime(12.5)
  return cells.length
}

async function capture(browser,quality){
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  page.setDefaultTimeout(120000)
  const errors=[],prefix=renderer+'-'+quality+'-cavern-',rows=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{
    if(m.type()==='error'||/GPUValidationError|WebGPU unavailable|shader error/i.test(m.text()))
      errors.push(m.text().slice(0,500))
  })
  try{
    await page.addInitScript(quality=>localStorage.setItem('gelatin-preferences-v1',
      JSON.stringify({quality,drag:true,fog:45,reducedFlash:true})),quality)
    await page.goto(GAME+'?qa&renderer='+renderer)
    await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:120000})
    const cells=await page.evaluate(survey)
    console.log(prefix,cells,'excavated cells')
    await page.click('#play')
    await page.waitForFunction(()=>{
      const q=cloudbreakQA,shells=q.scene.children.filter(o=>o.material===q.caves.stone)
      return shells.length>0&&shells.every(o=>o.geometry.attributes.color)
    },null,{timeout:90000})
    const mouth=[16,-87,-12,-20,-31,-80,73],room=[-7,-97,27,14,-107,106,69]
    const views=[['opening',mouth,12.5],['strata',[27,-104,13,-42,-98,-51,72],12.5],
      ['room',room,12.5]]
    if(LIGHTS&&!BASELINE)views.push(['helios',room,12.5,1],['array',room,12.5,3],
      ['near',[3.52,-41.62,86.34,4,-40.42,86,51],12.5,3],['removed',room,12.5,0])
    views.push(['dusk',mouth,23])
    for(const [name,view,hour,n] of views){
      await page.evaluate(([view,hour,n])=>{
        const q=cloudbreakQA,X=1120,Z=1104
        if(n!=null){
          q.helios.sync([
            {x:X+4,y:-40,z:Z+86,nx:0,ny:-1,nz:0,planet:0},
            {x:X+64,y:-82,z:Z+92,nx:-1,ny:0,nz:0,planet:0},
            {x:X-32,y:-40,z:Z+44,nx:0,ny:-1,nz:0,planet:0}
          ].slice(0,n))
        }
        q.setTime(hour)
        view[0]+=X;view[2]+=Z;view[3]+=X;view[5]+=Z
        q.frameView(view)
        q.frames(true)
      },[view,hour,n])
      // Gelatin refreshes sky exposure every 12 frames.
      await page.waitForFunction(n=>cloudbreakQA.frames().length>=n,
        name==='dusk'||name==='opening'?16:8)
      const png=await page.screenshot({path:path.join(WWQA,prefix+name+'.png')})
      const stats=await page.evaluate(async encoded=>{
        const q=cloudbreakQA,s=q.state(),frames=q.frames().sort((a,b)=>a-b)
        const img=await createImageBitmap(await (await fetch('data:image/png;base64,'+encoded)).blob())
        const ctx=new OffscreenCanvas(80,40).getContext('2d')
        ctx.drawImage(img,240,160,800,400,0,0,80,40)
        img.close()
        const data=ctx.getImageData(0,0,80,40).data
        let sum=0,bright=0
        for(let i=0;i<data.length;i+=4){
          const luma=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2]
          sum+=luma
          if(luma>240)bright++
        }
        return {mean:sum/3200,white:bright/3200,cam:s.camera,backend:s.backend,graphics:s.pacing.graphics,
          quality:s.quality,scale:s.pixelRatio,hour:s.hour,frames:frames.length,median:frames[frames.length>>1],
          p95:frames[Math.floor(.95*frames.length)],geometries:s.memory.geometries}
      },png.toString('base64'))
      rows.push({name,...stats})
      console.log(prefix+name,stats.graphics,stats.mean.toFixed(1),stats.white.toFixed(3))
      assert.equal(stats.quality,quality)
    }
    const by=Object.fromEntries(rows.map(r=>[r.name,r]))
    fs.writeFileSync(path.join(WWQA,prefix+'report.json'),JSON.stringify({cells,rows,errors},null,2))
    assert.deepEqual(errors,[])
    if(!BASELINE){
      assert.ok(by.opening.mean>by.dusk.mean+5)
      if(LIGHTS){
        assert.ok(by.helios.mean>by.room.mean+2,'one unit must light the chamber')
        assert.ok(by.array.mean>by.helios.mean&&by.array.white<.015,'overlap must preserve detail')
        assert.ok(Math.abs(by.room.mean-by.removed.mean)<5,'removal must restore darkness')
      }
    }
  }finally{await page.close()}
}
;(async()=>{
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
  try{
    for(const preset of MATRIX?['low','balanced','high','ultra']:[process.argv[3]||'balanced'])await capture(browser,preset)
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
