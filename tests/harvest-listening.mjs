// Run against a staged build only, in a fresh browser profile. See MINING.md.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {basename,dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {installIndustryTap,startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

const out=process.env.WWQA
assert(out,'Set WWQA to an isolated evidence folder')
mkdirSync(out,{recursive:true})
const family=process.argv.includes('family'),music=process.env.MUSIC==='1'
const renderer=process.env.RENDERER??'native',quality=process.env.QUALITY??'balanced'
const prefix=[family?'family':'solo',renderer,quality,music?'music':'effects'].join('-')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
const page=await browser.newPage({viewport:{width:1360,height:768}})
const errors=[],evidence=[]
let dir,server,actor,other,sequence=0
page.on('pageerror',err=>errors.push(err.message))
const wait=ms=>page.waitForTimeout(ms)
const shot=label=>page.screenshot({path:join(out,prefix+'-'+label+'.png')})
const aim=async pitch=>{
  const ray=await page.evaluate(()=>crewReport().ray)
  const movementY=Math.round((Math.asin(ray[1])-pitch)/.0025)
  await page.locator('canvas').first().dispatchEvent('mousemove',{buttons:1,movementY})
  await wait(380)
}
async function familyGame(){
  const {run,firstWorld,Game}=await import('../dist-server/index.mjs')
  const {store,pinHash,token}=await import('../server/storage.mjs')
  const port=Number(process.env.FAMILY_PORT||4896),origin='http://127.0.0.1:'+port
  const g=new Game(firstWorld()),p=g.create('Sampler','#72e3cc',0),guest=g.create('Observer','#69abee',1)
  const device=token(),pin=String(1000+Math.floor(Math.random()*9000))
  dir=mkdtempSync(join(tmpdir(),'cloudbreak-harvest-'))
  const db=store(dir,{admin:await pinHash(token()),world:g.snapshot()})
  try{db.approve(device,'Disposable');db.save(g.snapshot(),{id:p.id,pin:await pinHash(pin)})}
  finally{db.close()}
  server=await run(dir,port,origin,{dist:'dist'})
  actor=server.game.s.players[p.id];other=server.game.s.players[guest.id]
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.goto(origin+'/?qa&renderer='+renderer)
  await page.getByRole('button',{name:'Sampler',exact:true}).click()
  await page.fill('#pin',pin)
  await page.click('#join')
  await page.waitForFunction(()=>window.crewReport?.().position&&document.querySelector('canvas')?.dataset.fps,
    null,{timeout:90000})
}
async function soloGame(){
  const url=new URL(process.env.GAME)
  assert.equal(url.hostname,'127.0.0.1')
  url.search='?qa&renderer='+renderer
  await page.goto(url.href)
  await page.waitForFunction(()=>window.cloudbreakQA&&!document.querySelector('#play').disabled,null,{timeout:90000})
  await page.click('#play')
}
function remote(op,data={}){
  server.game.action(other.id,{op,seq:++sequence,planet:0,seat:null,...data})
}
async function cut(item,x,z,pitch,peer=false){
  const tree=item==='hardwood'||item==='timber'
  const label=(peer?'remote-':'')+item
  if(family){
    const w=server.game.world(0),pose=(v,x,z)=>Object.assign(v,{x,y:w.terrain.height(x,z),z,yaw:0,vy:0})
    if(peer)pose(other,x+1.5,z+.35)
    pose(actor,x,z)
    await page.waitForFunction(([x,z])=>{
      const p=crewReport().position
      return Math.hypot(p[0]-x,p[2]-z)<.1
    },[x,z])
    await aim(pitch)
  }else await page.evaluate(([x,z,pitch])=>{
    const q=cloudbreakQA
    q.jumpTo(x,q.sample(x,z),z,0,pitch)
  },[x,z,pitch])
  await wait(900)
  await page.keyboard.press('4')
  await page.locator('.harvest:visible').waitFor({timeout:6000})
  const text=await page.locator('.harvest').innerText()
  await wait(500)
  await shot(label+'-sight')
  const input={move:0,strafe:0,lift:0,yaw:0,pitch,cut:true}
  if(peer){
    const w=server.game.world(0)
    const target=w.prospect.target((await import('../dist-server/index.mjs')).cutterPose('Pilot',actor,0,pitch),server.game.s.tick/20)
    assert.equal(target.item,item)
    const point=tree?{...target.shape,y:target.shape.y+1}:target
    const dx=other.x-point.x,dz=other.z-point.z
    input.yaw=Math.atan2(dx,dz)
    input.pitch=Math.atan2(point.y-other.y-1.73,Math.hypot(dx,dz))
    Object.assign(input,{lockHarvest:target.id,lockKind:target.kind,harvestOnly:true})
    remote('resume')
  }
  const button=family?'right':'left'
  if(item==='ironOre'){
    await startIndustryTap(page)
    await page.mouse.click(650,370,{button})
    await page.waitForFunction(()=>{
      const scene=window.crewField?.().scene??window.cloudbreakQA.scene
      return scene.userData.harvestPulls.size>0
    },null,{timeout:4000})
    await page.mouse.click(650,370,{button})
    const release=await stopIndustryTap(page,prefix+'-release',['linkpulse','linkoff'],750)
    assert(!release.events.some(e=>e.key==='oregrab'))
    assert(!release.loops.some(key=>/^(draw|flux)/.test(key)))
  }
  const stock=async()=>family?(peer?other:actor).stock[item]??0:
    page.evaluate(key=>cloudbreakQA.industry.read().stock[key]??0,item)
  const before=await stock()
  await page.evaluate(id=>{
    window.harvestIntervals=[];window.lastHarvestFrame=performance.now()
    window.harvestTrack={id,drawn:0,missing:0,finished:false,targets:[],credits:{}}
  },family?(peer?other.id:actor.id):'local')
  await startIndustryTap(page)
  let hold
  try{
    if(peer){
      remote('input',input)
      const neutral={move:0,strafe:0,lift:0,yaw:1,pitch:0,cut:false}
      remote('input',neutral)
      hold=setInterval(()=>remote('input',neutral),90)
    }else await page.mouse.click(650,370,{button})
    await page.waitForFunction(()=>{
      const scene=window.crewField?.().scene??window.cloudbreakQA.scene
      return scene.getObjectByName('Harvest · plasma')?.visible
    },null,{timeout:4000})
    await wait(tree?item==='hardwood'?970:612:item==='ironOre'?405:630)
    await shot(label+'-beam')
    // A credited face is not necessarily the final face. Keep the remote
    // operator and the audio tap alive through the entire uninterrupted cut.
    await page.waitForFunction(()=>window.harvestTrack.finished,null,{timeout:40000})
    await wait(145)
  }finally{
    if(peer){clearInterval(hold);remote('input',{...input,cut:false})}
  }
  const expected=['linkpulse','fluxfield',tree?'woodflux':'veindraw',tree?'cauterise':'veinfinish']
  const mix=await stopIndustryTap(page,prefix+'-'+label,expected,tree?1900:850)
  assert(!mix.loops.some(key=>/^(draw|flux)/.test(key)))
  assert.equal(mix.events.filter(e=>e.key==='linkpulse').length,1,'Exactly one lock attack')
  assert(!mix.events.some(e=>e.key==='linkoff'),'A completed lock must not play a cancellation')
  if(tree)await shot(label+'-stump')
  const earned=(await stock())-before
  assert.ok(earned>0,label+' paid no new material')
  const info=await page.evaluate(()=>{
    const scene=window.crewField?.().scene??window.cloudbreakQA.scene
    const stats=window.crewReport?.()??window.cloudbreakQA.state()
    const timings=window.harvestIntervals.sort((a,b)=>a-b)
    window.harvestIntervals=null
    const {missing,drawn,finished,targets,credits}=window.harvestTrack
    window.harvestTrack=null
    return {backend:stats.backend,frames:timings.length,median:timings[Math.floor(timings.length*.5)],
      p95:timings[Math.floor(timings.length*.95)],cells:stats.cells,missing,drawn,finished,targets,credits,
      pull:scene.userData.harvestPulls.size,stump:scene.children.some(m=>m.visible&&m.name.includes('end grain'))}
  })
  assert.equal(info.pull,0)
  assert.ok(info.drawn>1&&info.finished,label+' must show contact through the last strike')
  assert.equal(info.missing,0,label+' dropped a beam, lost the tip or changed targets')
  assert.equal(mix.events.filter(e=>e.key===(tree?'cauterise':'veinfinish')).length,1,label+' final cue')
  if(tree)assert.equal(info.targets.length,1)
  else{
    assert.deepEqual(Object.keys(info.credits),info.targets,label+' missing a credited face')
    assert.equal(Object.values(info.credits).reduce((sum,n)=>sum+n,0),earned,label+' face yields differ from stock')
    if(item==='granite'||item==='stone')assert.ok(info.targets.length>1,label+' ended at the first face')
  }
  assert.equal(mix.events.filter(e=>e.key==='oregrab').length,peer?0:info.targets.length,label+' pickup cues')
  if(tree)assert(info.stump)
  if(family)assert.equal(info.cells,0)
  assert.deepEqual(errors,[])
  evidence.push({label,text,...info,earned,peak:mix.peak,rms:mix.left,loops:mix.loops})
  console.log(label,JSON.stringify(evidence.at(-1)))
  writeFileSync(join(out,prefix+'-report.json'),JSON.stringify(evidence,null,2))
}
try{
  await installIndustryTap(page)
  await page.addInitScript(({quality,music})=>{
    localStorage.setItem('gelatin-mix-v1',JSON.stringify({music:music?.52:0,previous:.56}))
    localStorage.setItem('gelatin-preferences-v1',JSON.stringify({quality,drag:true,volume:.56}))
    localStorage.setItem('crew-settings',JSON.stringify({quality,drag:true,master:.56}))
    function frame(t){
      if(window.harvestIntervals&&t>window.lastHarvestFrame)window.harvestIntervals.push(t-window.lastHarvestFrame)
      const track=window.harvestTrack
      if(track&&!track.finished){
        const scene=window.crewField?.().scene??window.cloudbreakQA.scene
        track.group??=scene.getObjectByName('Excavator · '+track.id)
        const g=track.group
        const target=g?.userData.harvestTarget
        if(target||track.targets.length){
          if(!g?.parent||!g.children[0].visible||!g.children[2].visible||!target)
            track.missing++
          else{
            const prior=track.targets.at(-1)
            if(target!==prior){
              // Only the explicitly linked next face of this same deposit
              // is a valid handoff. Reacquisition is still a dropped beam.
              if(prior&&(!prior.includes('#')||target!==track.next||track.targets.includes(target)||
                prior.split('#')[0]!==target.split('#')[0]))track.missing++
              track.targets.push(target)
              track.next=undefined
            }
            const hit=scene.userData.harvestPulls?.get(target)?.hit
            if(hit?.health===1){
              track.credits[target]=hit.amount
              track.next=hit.next?.id
            }
            track.drawn++
            track.finished=!!g.userData.harvestFinished
          }
        }
      }
      window.lastHarvestFrame=t
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  },{quality,music})
  if(family)await familyGame()
  else await soloGame()
  await page.waitForFunction(()=>{
    const a=window.crewReport?.().audio??window.cloudbreakQA?.audioReport()
    return a?.active&&a.state==='running'&&a.world>=0
  })
  await cut('ironOre',-38,-96,-.238743)
  await cut('granite',-1454,-114,-.15)
  await cut('hardwood',-798.79646,313.573565,-.129278)
  if(family){server.game.connect(other.id);await page.keyboard.press('1')}
  await cut('timber',-384.171665,279.978258,-.082973,family)
  await cut('stone',29.217587,-83.93944,-.07326,family)
}catch(error){
  console.error(errors,await page.evaluate(()=>{
    const f=window.crewReport?.(),q=window.cloudbreakQA
    return {position:f?.position??q?.state().at,ray:f?.ray,selection:document.querySelector('.harvest')?.innerText,
      tool:document.querySelector('.equipment')?.innerText,cues:(f?.audio??q?.audioReport())?.events.slice(-20).map(e=>e.key)}
  }).catch(()=>null))
  throw error
}finally{
  await browser.close()
  if(server)await server.close()
  if(dir&&dirname(dir)===tmpdir()&&basename(dir).startsWith('cloudbreak-harvest-'))
    rmSync(dir,{recursive:true,force:true})
}
