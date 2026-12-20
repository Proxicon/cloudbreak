// Recreate flight, shoreline edits and the orbital approach on a disposable playground.
const {chromium}=require('playwright'),assert=require('node:assert/strict')
const dir=process.env.WWQA+'/', mode=process.env.MODE||'', preset=process.env.QUALITY||'ultra'
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const page=await browser.newPage({viewport:{width:1080,height:540}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text())})
  await page.addInitScript(q=>localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality:q,drag:true})),preset)
  await page.goto(process.env.GAME+'?qa&renderer='+mode)
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled||!document.querySelector('#render-error').hidden,null,{timeout:60000})
  if(!await page.evaluate(()=>!!window.cloudbreakQA))throw Error(await page.innerText('#render-error'))
  const backend=await page.evaluate(()=>cloudbreakQA.state().pacing.graphics)
  console.log(backend)
  if(!mode)assert.match(backend,/Gelatin WebGPU/)
  await page.click('#fly-falls')
  await page.addStyleTag({content:'body > :not(#world),#world > :not(#canvas-host){display:none!important}'})
  async function grab(key,frame,ms=1450){
   await page.evaluate(v=>{const q=cloudbreakQA;q.trip.ship.set(v[0],v[1]+44,v[2]);q.frameView(v);q.setTime(12)},frame)
   await page.waitForTimeout(ms)
   console.log(key,await page.evaluate(()=>{const s=cloudbreakQA.state();return [s.pacing.fps,s.render.triangles,...s.camera.map(Math.round)]}))
   await page.screenshot({path:dir+(mode?mode+'-':'')+key+'.jpg',quality:93})
  }
  await grab('islands',[400,248,3590,560,0,4300],2800)
  await grab('beach',[2400,5,3551,2460,1,3590])
  const cut=[2370,127,3440,2400,0,3536]
  await grab('before-cut',cut)
  await page.evaluate(()=>cloudbreakQA.damage(2400,3524,78,58))
  await grab('inlet',cut,4900)
  const levels=await page.evaluate(()=>[3488,3500,3524,3540,3580].map(z=>[z,cloudbreakQA.bed(2400,z),cloudbreakQA.tideWater(2400,z)]))
  console.log('inlet levels',levels)
  assert.ok(levels[1][2]>levels[1][1])
  await grab('reservoir',[639,140,-2940,775,0,-3310],2500)
  await grab('gap',[278,330,-1100,278,0,640])
  await grab('shadow',[720,457,-3100,580,0,-2970])
  await grab('moved',[646,457,-3066,506,0,-2936])
  await grab('ridge',[1430,457,-3120,1450,70,-4120],3400)
  if(mode){
    await grab('orbit',[1840,1780,-3620,1500,630,-2000])
    assert.deepEqual(errors.slice(0,3),[])
    return
  }
  await grab('falls',[1581,99,-3304,1617,102,-3309])
  for(const y of [480,750,950,1160,1340,1500,1780,2400,3500,1270,540]){
   const tilt=Math.max(0,y-1200)*.59
   await grab('flight-'+y,[1840,y,-3620,1500,y-1150,-2000-tilt],850)
  }
  {
    await grab('matching-orbit',[1840,1780,-3620,1500,630,-2000])
    await grab('camera-edge',[9010,2040,8310,9230,0,8720])
    await grab('filling',[2400,146,3410,2400,0,3524],2350)
    await page.waitForFunction(()=>cloudbreakQA.tideWater(2400,3500)>.54,null,{timeout:100000})
    await grab('filled',[2400,146,3410,2400,0,3524],2350)
    await grab('settled',cut)
    console.log('later level',await page.evaluate(()=>cloudbreakQA.tideWater(2400,3500)))
  }
  // Repeat with the gameplay camera and actual boost controls. At 1,500 m
  // the old orbit trigger forcibly pitched up when looking slightly down.
  await page.evaluate(()=>{
    const q=cloudbreakQA,t=q.trip
    q.frameView(null);t.ship.set(1430,457,-3120)
    Object.assign(t.state,{flight:'hover',pitch:-.24,yaw:0,view:0,dock:-1})
  })
  await page.waitForTimeout(1800)
  const snap=name=>page.screenshot({path:dir+'pilot-'+name+'.jpg',quality:93})
  await snap('ridge')
  await page.keyboard.down('ShiftLeft')
  await page.keyboard.down('w')
  await page.waitForFunction(()=>cloudbreakQA.trip.ship.z< -3830)
  await page.keyboard.up('w')
  await snap('forest')
  await page.keyboard.down('Space')
  await page.waitForFunction(()=>cloudbreakQA.trip.ship.y>=1530)
  assert.equal(await page.evaluate(()=>cloudbreakQA.trip.state.pitch),-.24)
  await page.evaluate(()=>cloudbreakQA.trip.look(0,.86))
  await page.waitForFunction(()=>cloudbreakQA.trip.ship.y>=1780)
  await page.keyboard.up('Space')
  await snap('orbit')
  await page.keyboard.down('q')
  await page.waitForFunction(()=>cloudbreakQA.trip.ship.y<485)
  await page.keyboard.up('q')
  await page.keyboard.up('ShiftLeft')
  await snap('return')
  const end=await page.evaluate(()=>{
    const q=cloudbreakQA,s=q.state()
    return {altitude:q.trip.ship.y,trees:q.scene.children.filter(o=>o.name==='Distant treetops').length,
      terrain:s.world.tiles,edits:s.world.edits,water:s.world.water}
  })
  console.log('manual controls',end)
  assert.ok(end.trees>0&&end.trees<=169)
  assert.equal(end.edits,1)
  assert.deepEqual(errors.slice(0,3),[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
