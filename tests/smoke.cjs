// Probe the installed build read-only. Approve, create and join only in a
// disposable multiplayer world with its own loopback port and browser profile.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const {randomBytes,randomInt}=require('node:crypto')
const {createServer}=require('node:net')
const {once}=require('node:events')
let stage='local multiplayer health'

async function main() {
  const {identity,localConfig,startLocal}=await import('../runtime/server.mjs')
  const origin='http://127.0.0.1:'+localConfig(process.env).port
  const health=await (await fetch(origin+'/__cloudbreak/health')).json()
  assert.equal(health.app,'cloudbreak-works')
  assert.equal(health.identity,identity)
  assert.equal(health.multiplayer,true)
  assert.ok((await (await fetch(origin+'/health')).json()).open)
  stage='multiplayer entry and bookmark redirect'
  const root = await fetch(origin)
  assert.equal(root.status, 200)
  const html=fs.readFileSync('dist/crew.html','utf8').replace('<head>','<head><meta name="cloudbreak-build" content="local">')
  assert.equal(await root.text(),html,'Another build is running')
  assert.equal(await (await fetch(origin+'/index.html')).text(),html)
  const old = await fetch(origin + '/gelatin/index.html?qa&renderer=compat', {redirect:'manual'})
  assert.equal(old.status, 302)
  assert.equal(old.headers.get('location'), '/index.html?qa&renderer=compat')
  stage='audio assets'
  const bank = await (await fetch(origin + '/audio/phase-7/bank.json')).json()
  const files = new Set(Object.values(bank.cues).flatMap(cue => cue.files))
  assert.ok(files.size > 0)
  for (const file of files) {
    const clip = await fetch(origin + '/audio/phase-7/' + file, {method:'HEAD'})
    assert.equal(clip.status, 200, file)
    assert.equal(clip.headers.get('content-type'), 'audio/ogg')
  }

  stage='disposable multiplayer world'
  const listener=createServer().listen(0,'127.0.0.1')
  await once(listener,'listening')
  const {port}=listener.address()
  await new Promise(done=>listener.close(done))
  const password=randomBytes(24).toString('base64url'),pin=String(randomInt(1000,10000))
  const rehearsal=await startLocal({port,temporary:true},password)
  let browser
  try {
    const health=await (await fetch(rehearsal.origin+'/__cloudbreak/health')).json()
    assert.equal(health.temporary,true)
    assert.equal(health.pid,process.pid)
    stage='browser startup'
    const channel = process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chromium')
    browser = await chromium.launch({channel,args:process.env.CI ? ['--enable-unsafe-swiftshader'] : []})
    // Match the family test's pixel budget on the CPU-only SwiftShader runner.
    // Keep the same layout, graphics preset and real click through to gameplay.
    const page = await browser.newPage({viewport:{width:1120, height:640}, deviceScaleFactor:process.env.CI ? .5 : 1})
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) })
    page.setDefaultTimeout(process.env.CI ? 120000 : 30000)
    await page.goto(rehearsal.origin + (process.env.CI ? '/?qa&renderer=webgl&quality=low' : '/?qa'))
    stage='device approval'
    await page.click('#manage')
    await page.fill('#pass',password)
    await page.fill('#callsign','Test station')
    await page.click('#parent .launch')
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='Ready')
    stage='pilot creation'
    await page.selectOption('#command','create')
    await page.fill('#callsign','Test pilot')
    await page.fill('#newpin',pin)
    await page.click('#parent .launch')
    await page.waitForFunction(()=>document.querySelector('#records').textContent.includes('Test pilot'))
    await page.click('#back')
    stage='multiplayer sign-in'
    await page.locator('#roster button').first().click()
    await page.fill('#pin',pin)
    await page.click('#join')
    await page.waitForSelector('#hud:visible',{timeout:95000})
    stage='live multiplayer frames'
    await page.waitForFunction(()=>window.crewReport?.().tick>=0&&Number(document.querySelector('canvas')?.dataset.fps)>0)
    const {backend,tick}=await page.evaluate(()=>({backend:crewReport().backend,tick:crewReport().tick}))
    await page.waitForFunction(t=>crewReport().tick>t,tick)
    assert.deepEqual(errors, [])
    console.log('Multiplayer signed in on',backend,'with',files.size,'audio files')
  } finally {
    try{await browser?.close()}finally{await rehearsal.close()}
  }
}
// Playwright's raw call log can include the contents of filled fields.
main().catch(error => { console.error('Multiplayer smoke failed during',stage,error.name); process.exitCode = 1 })
