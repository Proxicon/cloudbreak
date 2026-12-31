import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {registerHooks,stripTypeScriptTypes} from 'node:module'
import * as T from 'three'
import {packCaves} from '../server/cave-runs.mjs'
import {caveColumns,caveReplay} from '../src/crew-caves.js'

registerHooks({
  resolve(s,ctx,next){
    if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
    return next(s,ctx)
  },
  load(url,ctx,next){
    if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
    return next(url,ctx)
  }
})
const {caverns}=await import('../src/caverns.ts')

function replica(){
  const scene=new T.Scene(),ground={height:()=>40,seed:2841}
  const caves=caverns(scene,()=>ground,()=>-10000,()=>[],true)
  return {scene,caves,extendCaves:(rows,ramps)=>caves.receive(rows,ramps)}
}

for(const encoding of ['runs','columns'])test('Home '+encoding+' replay preserves exact cell indices during live digs',()=>{
  const world=replica(),{scene,caves}=world,cells=[]
  const rows=Array.from({length:1400},(_,i)=>[Math.floor(i/70)-9,i%70-72,-2,-10000])
  rows[255][3]=-106.246813579
  const runs=packCaves(rows)
  const replay=caveReplay(encoding==='runs'?{caveRuns:runs}:{caveColumns:caveColumns(runs)})
  assert.equal(replay.length,rows.length)
  assert.equal(replay.step(cells,world),false)
  assert.ok(cells.length>0&&cells.length<rows.length)
  caves.stream(0,0)
  assert.ok(scene.children.every(o=>!o.visible),'partial shells must stay hidden')
  const dig=[-9,-73,-2,-10000],ramp=[-9,-73,-2,-291,.1,0]
  replay.append([dig])
  replay.append([], [ramp])
  assert.equal(replay.length,rows.length+1)
  let slices=0
  while(!replay.step(cells,world))assert.ok(++slices<100)
  assert.deepEqual(cells,[...rows,dig])
  assert.deepEqual(caves.save(),cells)
  assert.deepEqual(caves.ramps(),[ramp])
  // Pressure packets index into the original sequence, including appends.
  caves.levels(cells,[255,2,0,1400,1,1],[-102.21,-289])
  const live=caves.save()
  assert.equal(live[255][3],-102.21)
  assert.equal(live[256][3],-102.21)
  assert.equal(live[1400][3],-289)
  assert.equal(caves.solid(-34,-290,-6),false)
  for(let i=0;i<20;i++)caves.stream(0,0)
  assert.ok(scene.children.some(o=>o.material===caves.stone&&o.visible))
})

test('a replacement checkpoint clears a partially received Home map',()=>{
  const world=replica(),cells=[]
  const replay=caveReplay({caveRuns:[4,-900,12,-10000,899]})
  assert.equal(replay.step(cells,world),false)
  const replacement=[[1,-2,4,-10000]]
  world.caves.restore(replacement)
  assert.deepEqual(world.caves.save(),replacement)
  assert.equal(world.caves.solid(18,-3599,50),true)
  assert.ok(world.scene.children.some(o=>o.material===world.caves.stone&&o.visible))
  assert.throws(()=>caveReplay({caveRuns:[1,2,3,4,0]}),/Invalid cave run/)
})

if(process.env.CAVE_REPLAY_SOAK)test('1.4 million Home cells stream from packed shafts',t=>{
  const runs=[],world=replica(),cells=[]
  for(let i=0;i<2800;i++)runs.push(i%56-28,-500,Math.floor(i/56)-25,-10000,500)
  const replay=caveReplay({caveColumns:caveColumns(runs)})
  let max=0,slices=0
  const start=performance.now()
  for(;;){
    const time=performance.now(),done=replay.step(cells,world)
    max=Math.max(max,performance.now()-time)
    slices++
    if(done)break
  }
  t.diagnostic(JSON.stringify({slices,maxSliceMs:max,totalMs:performance.now()-start}))
  assert.equal(cells.length,1400000)
  assert.deepEqual(cells.at(-1),[27,-1,24,-10000])
  assert.equal(world.caves.solid(110,-2,98),false)
})
