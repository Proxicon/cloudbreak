// Run against a staged build. Each invocation provisions its own local family.
// FOREST_WORLD=0, 3, 5 or 6 selects a fixed tree from the placement survey.
import assert from 'node:assert/strict'
import {randomInt} from 'node:crypto'
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as pause} from 'node:timers/promises'
import {chromium} from 'playwright'
import watchForestGpu from './forest-gpu.cjs'
import {firstWorld,Game,run} from '../dist-server/index.mjs'
import {pinHash,store,token} from '../server/storage.mjs'

const world=Number(process.env.FOREST_WORLD??6)
const sites={
  0:{seed:2841,x:-629.606,z:175.554,species:'beech'},
  3:{seed:-103,x:772.067,z:-358.903,species:'fanPine'},
  5:{seed:-105,x:903.404,z:744.087,species:'fig'},
  6:{seed:-106,x:1011.927,z:1804.735,species:'coconut'}
}
const site=sites[world]
assert.ok(site,'Select Home, Lumina, Verdara or Ocean World')
const port=Number(process.env.FAMILY_PORT||4297),origin='http://127.0.0.1:'+port
const renderer=process.env.FAMILY_RENDERER||'webgl',evidence=process.env.FAMILY_EVIDENCE||process.env.WWQA
const dir=mkdtempSync(join(tmpdir(),'ford-forest-'))
const errors=[]
let server,browser

async function fixture(){
  const game=new Game(firstWorld())
  if(world){
    game.world(world)
    // run() rebuilds terrain from this record before either pilot connects.
    game.s.planets[world].seed=site.seed
    game.s.planets[world].prospect={seed:site.seed,ore:[],trees:[]}
  }
  const users=['Alder','Cedar'].map((name,i)=>{
    const pilot=game.create(name,i?'#ff7755':'#3388ee',i)
    // This occupancy check buys one quick foundation. Harvests are covered separately.
    if(!i)pilot.stock.stone=1
    // Facing north. The first pilot's dig lands 11 m ahead at the tree.
    Object.assign(pilot,{planet:world,x:site.x+3*i,z:site.z+11,y:0,yaw:0})
    return {id:pilot.id,name,device:token(),pin:String(randomInt(1000,10000))}
  })
  const db=store(dir,{admin:await pinHash(token()),world:game.s})
  try{
    for(const user of users){
      db.approve(user.device,user.name)
      db.save(game.s,{id:user.id,pin:await pinHash(user.pin)})
    }
  }finally{db.close()}
  return users
}

async function joinPilot(user){
  const page=await browser.newPage({viewport:{width:1100,height:680}})
  page.setDefaultTimeout(90000)
  await page.context().addCookies([{name:'device',value:user.device,url:origin,httpOnly:true,sameSite:'Strict'}])
  await page.addInitScript(watchForestGpu)
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(origin+'/?qa&renderer='+encodeURIComponent(renderer)+'&quality='+(process.env.FAMILY_QUALITY||'balanced'))
  await page.getByRole('button',{name:user.name,exact:true}).click()
  await page.fill('#pin',user.pin)
  await page.click('#join')
  await page.waitForFunction(({x,z,seed})=>document.querySelector('canvas')?.dataset.fps&&
    window.crewForest?.(x,z,0).seed===seed,site,{polling:300})
  return page
}

// The network update can land between two frames. Require both the stable
// population and the latest submitted instance matrices to reflect the edit.
async function inspect(page,removed=false){
  await page.bringToFront()
  await page.waitForFunction(({x,z,removed})=>{
    const {trees,drawn,stats}=window.crewForest(x,z)
    const seen=trees.some(t=>Math.hypot(t.x-x,t.z-z)<.02)
    const submitted=drawn.some(([u,,v])=>Math.hypot(u-x,v-z)<.1)
    return stats.tiles>0&&trees.length>0&&drawn.length>0&&seen!==removed&&submitted!==removed
  },{...site,removed},{polling:250})
  return page.evaluate(({x,z})=>{
    const {trees,y}=window.crewForest(x,z)
    const {backend,low}=window.crewReport()
    return {trees,y,backend,low}
  },site)
}

async function snap(page,stage){
  if(!evidence)return
  mkdirSync(evidence,{recursive:true})
  await page.screenshot({path:join(evidence,'forest-'+world+'-'+renderer+'-'+stage+'.png')})
}

try{
  const users=await fixture()
  server=await run(dir,port,origin,{dist:process.env.FAMILY_DIST||'dist'})
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||(process.platform==='win32'?'msedge':'chromium')})
  const a=await joinPilot(users[0])
  const first=await inspect(a)
  const target=first.trees.find(t=>Math.hypot(t.x-site.x,t.z-site.z)<.02)
  assert.equal(target.species,site.species)
  await snap(a,'before')
  const b=await joinPilot(users[1])
  const second=await inspect(b)
  assert.deepEqual(second.trees,first.trees)
  // A floor panel lands 6 m ahead, 5 m from this trunk and within the
  // spread of its crown. The occupancy is temporary and is not a terrain cut.
  for(const action of ['Build','Undo']){
    await a.bringToFront()
    await a.keyboard.press('Tab')
    await a.locator('#options button').filter({hasText:action}).click()
    const placed=action==='Build'
    const owner=await inspect(a,placed),visitor=await inspect(b,placed)
    assert.equal(server.game.s.planets[world].buildings.length,Number(placed))
    assert.equal(server.game.s.players[users[0].id].stock.stone,undefined)
    assert.equal(owner.y,first.y)
    assert.deepEqual(visitor.trees,owner.trees)
    if(!placed)assert.deepEqual(owner.trees,first.trees)
  }
  await a.bringToFront()
  await a.keyboard.press('g')
  const local=await inspect(a,true),remote=await inspect(b,true)
  assert.deepEqual(local.trees,remote.trees)
  assert.ok(local.y<first.y-2&&Math.abs(local.y-remote.y)<.001)
  assert.equal(server.game.s.planets[world].changes.length,1)
  const unaffected=t=>Math.hypot(t.x-site.x,t.z-site.z)>20
  assert.deepEqual(local.trees.filter(unaffected),first.trees.filter(unaffected))
  await snap(b,'after')
  await b.close()
  const end=Date.now()+15000
  while(server.game.active.has(users[1].id)&&Date.now()<end)await pause(50)
  assert.ok(!server.game.active.has(users[1].id))
  const again=await joinPilot(users[1])
  const restored=await inspect(again,true)
  assert.deepEqual(restored.trees,local.trees)
  assert.equal(restored.y,local.y)
  await snap(again,'rejoined')
  assert.deepEqual(errors,[])
  console.log({world,backend:[first.backend,second.backend,restored.backend],low:first.low,
    species:target.species,tree:target.key,before:first.trees.length,after:local.trees.length,rejoined:restored.trees.length})
}finally{
  await browser?.close()
  await server?.close()
  rmSync(dir,{recursive:true,force:true})
}
