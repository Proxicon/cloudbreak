// WWQA=<new directory> node tests/family-entry-browser.mjs
// Repeat with ENTRY_REDUCED=1 and/or FAMILY_RENDERER=webgl in a new directory.
// Run against a paired dist and dist-server build. No personal browser profile.
import assert from 'node:assert/strict'
import {randomInt} from 'node:crypto'
import {existsSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {Game,firstWorld,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'

const {WWQA,FAMILY_PORT='4959',FAMILY_RENDERER='native',ENTRY_REDUCED='0'}=process.env
assert(WWQA&&!existsSync(join(WWQA,'entry.json')),'Set WWQA to a new evidence folder')
assert(['native','webgl','compat'].includes(FAMILY_RENDERER))
assert(['0','1'].includes(ENTRY_REDUCED))
const reduced=ENTRY_REDUCED==='1',origin='http://127.0.0.1:'+FAMILY_PORT
const viewport={width:1920,height:1080},timeout=120000
const report={renderer:FAMILY_RENDERER,reduced,viewport,completed:false,pageErrors:0,sockets:0}
const pin=String(randomInt(1000,10000)),wrong=String((+pin+1)%10000).padStart(4,'0')
const device=token()
mkdirSync(WWQA,{recursive:true})
const dir=mkdtempSync(join(tmpdir(),'ford-entry-'))
let server,browser,page

async function fixture(){
  const game=new Game(firstWorld())
  const pilot=game.create('Scout','#6599aa',0)
  const db=store(dir,{world:game.snapshot(),admin:await pinHash(token())})
  try{
    db.approve(device,'Disposable')
    db.save(game.snapshot(),{id:pilot.id,pin:await pinHash(pin)})
  }finally{db.close()}
  server=await run(dir,+FAMILY_PORT,origin)
  return pilot.id
}

// Time the real submit, DOM changes and display opportunities separately.
// Never record form fields, HTTP bodies, headers or WebSocket payloads.
function observe(){
  const $=id=>document.getElementById(id)
  const loader=$('entry-loader'),bar=$('entry-progress')
  if(!loader?.hidden||!(bar instanceof HTMLProgressElement))throw Error('Initial loader state')
  let start,previous
  const flight=window.entryTrace={steps:[],paints:[],reveals:0,maxFrameGapMs:0,initialValue:bar.value}
  const ms=()=>Math.round(performance.now()-start)
  $('entry').addEventListener('submit',()=>{start=performance.now()},{capture:true})
  function frame(){
    if(loader.hidden)return
    const t=ms()
    if(previous!==undefined)flight.maxFrameGapMs=Math.max(flight.maxFrameGapMs,t-previous)
    previous=t
    if(flight.paints.at(-1)?.value!==bar.value)flight.paints.push({ms:t,value:bar.value})
    requestAnimationFrame(frame)
  }
  let shown=false
  new MutationObserver(()=>{
    if(loader.hidden){
      if(!shown)return
      flight.hiddenMs??=ms()
      shown=false
      // With no fade the last progress update and hide may share a task.
      if(bar.value!==100)return
    }else if(!shown){
      flight.reveals++
      shown=true
      const url=new URL('/api/login',location.href)
      const login=performance.getEntriesByName(url.href).findLast(e=>e.startTime>=start)
      if(login)flight.loginMs=Math.round(login.responseEnd-start)
      previous=ms()
      requestAnimationFrame(frame)
    }
    const stage=$('entry-stage').textContent.trim()
    const percent=$('entry-percent').textContent.trim()
    const last=flight.steps.at(-1)
    if(last?.value===bar.value&&last.stage===stage&&last.percent===percent)return
    const tick=window.crewField?.().tick
    const canvas=document.querySelector('body > canvas')
    flight.steps.push({ms:ms(),stage,percent,value:bar.value,max:bar.max,
      canvas:!!canvas,view:canvas?.dataset.view,tick:Number.isFinite(tick)?tick:null})
  }).observe(loader,{attributes:true,attributeFilter:['hidden','value','max'],
    subtree:true,childList:true,characterData:true})
}

const isLogin=r=>r.url()===origin+'/api/login'
async function rejectPin(){
  await page.fill('#pin',wrong)
  const [response]=await Promise.all([page.waitForResponse(isLogin),page.click('#join')])
  assert(!response.ok(),'incorrect PIN was accepted')
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Check pilot and PIN')&&
    !document.querySelector('#join').disabled)
  assert(await page.evaluate(()=>document.querySelector('#entry-loader').hidden&&
    document.querySelector('#entry-progress').value===entryTrace.initialValue&&
    !entryTrace.steps.length&&!entryTrace.reveals&&document.querySelector('#hud').hidden))
  assert.equal(report.sockets,0,'a rejected login connected to the world')
  report.rejectedStatus=response.status()
}
async function capture(name){
  // Even if a regression unmasks the form underneath the loader, exclude
  // all login controls from screenshots. Never take screenshots on error.
  const shot=await page.screenshot({type:'jpeg',quality:90,timeout,
    style:'#entry:not(:has(#entry-loader)), #parent, #port input {visibility: hidden !important}'})
  writeFileSync(join(WWQA,name+'.jpg'),shot,{flag:'wx'})
}
async function captureLoading(){
  const handle=await page.waitForFunction(()=>{
    const loader=document.querySelector('#entry-loader')
    const value=document.querySelector('#entry-progress').value
    if(loader.hidden||value<30||value>90||!loader.getClientRects().length)return false
    const moving=loader.getAnimations({subtree:true}).filter(a=>a.playState==='running'&&
      a.effect.getComputedTiming().endTime===Infinity).length
    return {value,moving,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
      announced:!!loader.closest('[aria-live="polite"],[aria-live="assertive"]')||
        !!loader.querySelector('[aria-live="polite"],[aria-live="assertive"]')}
  },null,{timeout})
  report.loading=await handle.jsonValue()
  await handle.dispose()
  await capture('loading')
  report.loading.after=await page.evaluate(()=>document.querySelector('#entry-loader').hidden?
    null:document.querySelector('#entry-progress').value)
  assert(report.loading.after!==null,'missed the loading screenshot')
  assert.equal(report.loading.reduced,reduced)
  if(reduced)assert.equal(report.loading.moving,0,'loader motion continued in reduced mode')
  assert(report.loading.announced,'loading status is missing an accessible announcement')
}
async function enter(){
  await page.fill('#pin',pin)
  const [response]=await Promise.all([page.waitForResponse(isLogin),captureLoading(),page.click('#join')])
  assert(response.ok(),'valid login rejected')
  await page.waitForFunction(()=>entryTrace.hiddenMs!==undefined&&document.querySelector('#entry-loader').hidden&&
    document.querySelector('#port').hidden&&!document.querySelector('#hud').hidden&&
    window.crewReport?.().position&&+document.querySelector('body > canvas')?.dataset.fps>0,null,{timeout})
  const trace=report.trace=await page.evaluate(()=>entryTrace)
  assert.equal(trace.reveals,1,'expected a single loader reveal')
  if(trace.loginMs!==undefined)assert(trace.loginMs<=trace.steps[0].ms,'loader preceded approval')
  assert(new Set(trace.steps.map(s=>s.stage)).size>=3,'too few distinct loading stages')
  assert(new Set(trace.paints.map(s=>s.value)).size>=2,'no visible progress between frames')
  let previous=0
  for(const {value,max,stage,percent,tick,view} of trace.steps){
    assert.equal(max,100)
    assert(stage.length&&value>=previous&&value<=100,'invalid or decreasing progress')
    assert.equal(percent.replace(/\s/g,''),Math.round(value)+'%','percentage disagrees with progress')
    if(value===100)assert(tick!==null&&view,'completed before a populated gameplay frame')
    previous=value
  }
  assert.equal(previous,100,'loader dismissed before completion')
  assert(trace.steps.some(s=>s.tick===null&&s.value<100),'loader missed initial world preparation')
  report.timingsMs={firstStage:trace.steps[0].ms,firstDisplay:trace.paints[0].ms,
    complete:trace.steps.find(s=>s.value===100).ms,hidden:trace.hiddenMs,maxFrameGap:trace.maxFrameGapMs}
  assert.equal(report.sockets,1)
}
async function play(id){
  const before=await page.evaluate(()=>{
    const {backend,position,tick}=crewReport()
    return {backend,position,tick}
  })
  report.backend=before.backend
  assert.equal(before.backend,FAMILY_RENDERER==='native'?'Gelatin WebGPU':'WebGL 2')
  const {x,z}=server.game.s.players[id]
  await page.keyboard.down('w')
  try{
    await page.waitForFunction(({position,tick})=>{
      const p=crewReport()
      return p.tick>tick&&Math.hypot(p.position[0]-position[0],p.position[2]-position[2])>1
    },before,{timeout:15000})
  }finally{await page.keyboard.up('w')}
  const player=server.game.s.players[id]
  report.movedMetres=Math.hypot(player.x-x,player.z-z)
  assert(report.movedMetres>.5,'server did not receive movement')
  await capture('playing')
}
try{
  report.phase='fixture'
  const id=await fixture()
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
  report.browser=browser.version()
  page=await browser.newPage({viewport,deviceScaleFactor:1,reducedMotion:reduced?'reduce':'no-preference'})
  page.on('pageerror',()=>report.pageErrors++)
  page.on('websocket',()=>report.sockets++)
  await page.addInitScript(()=>localStorage.setItem('crew-settings',JSON.stringify({drag:true})))
  await page.context().addCookies([{name:'device',value:device,url:origin,httpOnly:true,sameSite:'Strict'}])
  report.phase='initial'
  await page.goto(origin+'/?qa&renderer='+FAMILY_RENDERER)
  await page.getByRole('button',{name:'Scout',exact:true}).click()
  await page.evaluate(observe)
  report.phase='rejection'
  await rejectPin()
  report.phase='loading'
  await enter()
  report.phase='gameplay'
  await play(id)
  assert.equal(report.pageErrors,0,'browser reported an uncaught exception')
  report.completed=true
  console.log('Entry',report.backend,report.trace.steps.length,'stages',report.trace.hiddenMs,'ms')
}catch(error){
  // Keep Playwright call logs containing credentials out of failures.
  report.failure=error instanceof assert.AssertionError?error.message:error.name
  report.trace??=await page?.evaluate(()=>window.entryTrace).catch(()=>undefined)
  throw Error('Entry check failed during '+report.phase+' ('+report.failure+')')
}finally{
  try{
    writeFileSync(join(WWQA,'entry.json'),JSON.stringify(report,null,2),{flag:'wx'})
  }finally{
    try{await browser?.close()}finally{
      try{await server?.close()}finally{rmSync(dir,{recursive:true,force:true})}
    }
  }
}
