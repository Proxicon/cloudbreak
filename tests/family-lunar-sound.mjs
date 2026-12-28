// node tests/family-lunar-browser.mjs --sound-check
// Runs only inside the launcher's disposable local world. The server provides
// observations. Every command after initial placement comes from the browser.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {CROSSING,MOON} from '../src/lunar.js'
import {startIndustryTap,stopIndustryTap} from './industry-audio.mjs'

export async function checkFamilySound({page,game,ship,pilot,until,check,login,samples,prefix,aim}){
  const key=k=>page.keyboard.press(k),pause=ms=>page.waitForTimeout(ms)
  const wait=fn=>page.waitForFunction(fn,null,{timeout:20000})
  const target=page.locator('#lunar-range')
  const at=()=>game.s.players[pilot]
  const start=()=>startIndustryTap(page)
  const stop=(label,keys,tail=750)=>stopIndustryTap(page,prefix+'-'+label,keys,tail)
  const burns=loops=>loops.filter(id=>id.startsWith('moon-')).length
  async function sample(label,expectedBurn,photo=false){
    check()
    const info=await page.evaluate(()=>{
      const {backend,audio,tick}=crewReport(),canvas=document.querySelector('canvas')
      const hud=document.querySelector('#lunar-range')
      const digits=document.querySelector('#kestrel-panel:not([hidden]) .left .digits')
      return {backend,tick,view:canvas.dataset.view,dial:digits?Number(digits.textContent):undefined,
        hud:hud.hidden?'':hud.innerText,theme:audio.theme,volume:audio.volume,music:audio.levels.music,
        loops:audio.loops,failed:audio.failed}
    })
    const route=ship.lunar
    samples.push({label,...info,planet:ship.planet,leg:route?.leg,meters:route?.meters,
      paused:route?.paused,recall:!!ship.lunarRecall,occupied:!!ship.driver})
    console.log(label,info.tick,info.view,info.volume,info.music,info.hud.split('\n')[0])
    if(photo)await page.screenshot({path:join(process.env.WWQA,prefix+'-'+label+'.jpg'),quality:76})
    assert.deepEqual(info.failed,[])
    assert.equal(burns(info.loops),Number(expectedBurn),label+' engine count')
    assert(!info.loops.some(id=>id.endsWith('cruiserush')),label+' doubled the engine')
    return info
  }
  async function cruise(){
    await key('f')
    await until(()=>ship.lunar?.leg==='cross'&&!ship.lunar.paused,'assisted flight')
    await wait(()=>crewReport().audio.loops.some(id=>id.startsWith('moon-')))
  }
  async function options(){
    await key(',')
    await page.waitForSelector('#logbook[open]')
    await until(()=>ship.lunar?.paused,'options hold')
  }
  async function resume(){
    await page.click('#done')
    await until(()=>game.active.get(pilot)?.held===false,'controls restored')
    assert(ship.lunar.paused,'opening options must leave the ship in hover')
  }

  await aim()
  await target.waitFor({state:'visible'})
  await start()
  await cruise()
  await until(()=>ship.lunar.speed>=2000,'full speed')
  await key('k')
  await wait(()=>document.querySelector('canvas').dataset.view==='cabin'&&crewReport().audio.loops.includes('cabin'))
  await pause(550)
  const cockpit=await sample('cockpit',true,true)
  assert(cockpit.dial>0,'speed indicator in flight')
  await key('k')
  await wait(()=>document.querySelector('canvas').dataset.view==='chase'&&!crewReport().audio.loops.includes('cabin'))
  await sample('chase',true,true)
  await key('f')
  await until(()=>ship.lunar?.paused,'F hover')
  const views=await stop('views',['lunarLock','lunarIgnite','lunarBurn','lunarBrake'])
  for(const cue of ['lunarBurn','lunarLock','lunarIgnite'])
    assert.equal(views.events.filter(e=>e.key===cue).length,1,'camera change duplicated '+cue)
  const held=ship.lunar.meters
  await sample('hover',false)
  await options()
  await page.focus('#master')
  await key('Home')
  await resume()
  assert.equal(ship.lunar.meters,held)
  await key('f')
  await until(()=>ship.lunar?.meters>held+700,'muted flight')
  await start()
  await stop('muted',['silent'],520)
  assert.equal((await sample('muted',false)).volume,0)

  // The options dialog holds this pilot. Other pilots and the clock remain
  // live. Check music through the mixer without recording the score.
  await options()
  await page.focus('#master')
  await key('End')
  for(let i=0;i<5;i++)await key('PageDown')
  await page.focus('#mix-music')
  await key('End')
  await resume()
  await wait(()=>!!crewReport().audio.theme)
  await cruise()
  await pause(950)
  const score=await sample('music',true)
  assert(score.volume>0&&score.music===1&&score.theme)
  await options()
  await page.focus('#mix-music')
  await key('Home')
  await resume()
  await wait(()=>!crewReport().audio.theme)
  await cruise()
  await pause(600)
  assert.equal((await sample('effects',true)).music,0)

  const before=ship.epoch
  await page.reload()
  await until(()=>!game.active.has(pilot)&&ship.lunar?.paused,'disconnected ship held')
  const where=ship.lunar.meters
  assert(!ship.driver)
  await login()
  assert(ship.epoch>before&&ship.driver===pilot&&at().seat===ship.id)
  assert.equal(ship.lunar.meters,where)
  await sample('rejoined',false,true)
  await aim()
  await target.waitFor({state:'visible'})
  await start()
  await cruise()
  await until(()=>ship.lunar.meters>where+500,'resumed movement')
  const restart=await stop('restart',['lunarLock','lunarIgnite','lunarBurn'])
  assert.equal(burns(restart.loops),1)
  await until(()=>ship.lunar?.meters>CROSSING-4000,'near lunar orbit',90000)
  await start()
  await until(()=>ship.planet===MOON,'braking')
  await stop('braking',['lunarBrake'],1450)
  await until(()=>!ship.lunar,'lunar hover',50000)
  await pause(600)
  await sample('moon',false)
  await key('v')
  await until(()=>ship.task?.kind==='land','landing')
  await until(()=>!ship.task&&!ship.air,'touchdown',40000)

  // Walk away on the Moon and use the standard on-foot rescue and recall.
  await key('e')
  await until(()=>!at().seat&&!ship.driver,'empty ship')
  await wait(()=>document.querySelector('#seat').textContent.includes('On foot'))
  await key('y')
  await until(()=>at().planet===0,'rescue')
  await wait(()=>crewField().planet===0)
  await pause(1000)
  assert.equal(ship.planet,MOON)
  assert(!game.occupants(ship).length)
  if(ship.miner){
    await key('i')
    await page.click('#industry [data-tab="build"]')
    await page.click('#industry [data-yard]')
  }
  await start()
  if(ship.miner)await page.click('#industry [data-order="recall"]')
  else await key('h')
  await until(()=>ship.lunarRecall,'empty ship return')
  await wait(()=>document.querySelector('#lunar-range')?.innerText.includes('SHIP RETURNING'))
  const recall=await stop('recall',['lunarRecall'],1600)
  assert.equal(recall.events.filter(e=>e.key==='lunarRecall').length,1)
  assert(!recall.events.some(e=>['lunarIgnite','lunarBurn'].includes(e.key)),'distant ship audible at Home')
  await sample('returning',false,true)
  const called=game.s.tick
  await until(()=>ship.lunar?.leg==='cross','unoccupied crossing')
  assert(!ship.driver&&!game.occupants(ship).length)
  await until(()=>ship.task?.kind==='recall','local approach',78000)
  await until(()=>ship.task&&ship.task.start+ship.task.duration-game.s.tick<55,'pickup approach')
  await start()
  await until(()=>!ship.task&&!ship.air,'unoccupied landing')
  const dock=await stop('pickup',['landing'],1400)
  assert(!dock.loops.some(id=>['fanhover','flyby','vectorwash'].some(cue=>id.endsWith(cue))))
  await sample('parked',false,true)
  assert.equal(ship.planet,0)
  assert(!ship.driver&&!game.occupants(ship).length&&!ship.lunar&&!ship.lunarRecall)
  assert(Math.hypot(ship.x-at().x,ship.z-at().z)<125)
  console.log('Family audio, reconnect and recall checks passed', (game.s.tick-called)/20,'seconds to pickup')
  check()
}
