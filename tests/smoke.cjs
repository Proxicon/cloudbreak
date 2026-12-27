// Run against the local production build. Playwright gets an empty browser profile.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const origin = 'http://127.0.0.1:'+Number(process.env.CLOUDBREAK_QA_PORT||4173)

async function main() {
  const root = await fetch(origin)
  assert.equal(root.status, 200)
  assert.equal(await root.text(), fs.readFileSync('dist/index.html', 'utf8'), 'Another build is running')
  const old = await fetch(origin + '/gelatin/index.html?qa&renderer=compat', {redirect:'manual'})
  assert.equal(old.status, 302)
  assert.equal(old.headers.get('location'), '/index.html?qa&renderer=compat')
  const bank = await (await fetch(origin + '/audio/phase-7/bank.json')).json()
  const files = new Set(Object.values(bank.cues).flatMap(cue => cue.files))
  assert.ok(files.size > 0)
  for (const file of files) {
    const clip = await fetch(origin + '/audio/phase-7/' + file, {method:'HEAD'})
    assert.equal(clip.status, 200, file)
    assert.equal(clip.headers.get('content-type'), 'audio/ogg')
  }

  const channel = process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chromium')
  const browser = await chromium.launch({channel,args:process.env.CI ? ['--enable-unsafe-swiftshader'] : []})
  try {
    // Match the family test's pixel budget on the CPU-only SwiftShader runner.
    // Keep the same layout, graphics preset and real click through to gameplay.
    const page = await browser.newPage({viewport:{width:1120, height:640}, deviceScaleFactor:process.env.CI ? .5 : 1})
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) })
    page.setDefaultTimeout(process.env.CI ? 120000 : 30000)
    await page.goto(origin + (process.env.CI ? '/?qa&renderer=webgl' : '/?qa'))
    await page.waitForFunction(() => window.cloudbreakQA && !document.querySelector('#play').disabled, null, {timeout:95000})
    assert.equal(await page.evaluate(() => document.querySelector('#load-classic').hidden), !fs.existsSync('public/classic/index.html'))
    await page.click('#play')
    await page.waitForFunction(() => document.querySelector('#start').hidden && cloudbreakQA.frames().length >= 3)
    assert.ok(await page.locator('#canvas-host canvas').count())
    const {backend, pacing} = await page.evaluate(() => cloudbreakQA.state())
    assert.deepEqual(errors, [])
    console.log('Playing on', pacing.graphics || backend, 'with', files.size, 'audio files')
  } finally {
    await browser.close()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
