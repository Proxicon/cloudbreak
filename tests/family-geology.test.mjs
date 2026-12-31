import assert from 'node:assert/strict'
import {test} from 'node:test'
import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {freshGeology,upgradeGround,validDrift,validGeology} from '../src/geology.js'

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
const {TerrainData,terrainMesh,riverX,shore}=await import('../src/terrain-data.ts')
const {radii}=await import('../src/globe.ts')
const {homeElevations}=await import('../src/valley.ts')
const {migrate}=await import('../src/migrate.ts')
const {rainfall,settle}=await import('../src/runoff.ts')
const {caverns}=await import('../src/caverns.ts')
const {caveRock}=await import('../src/cave-rock.ts')
const {exposure,profile}=await import('../src/strata.ts')
const {Game,firstWorld}=await import('../server/game.mjs')
const home=homeElevations(2841).heights
const original=()=>({...freshGeology(),version:0})
const empty={feet:()=>[],safeErosion:()=>true}

test('all seven planets change, share the same edges and re-create the same geometry in workers',async()=>{
  const replies=[]
  globalThis.self={postMessage:m=>replies.push(m)}
  await import('../src/terrain-worker.ts')
  for(let id=0;id<=6;id++){
    const seed=id?-100-id:2841,land=new TerrainData(seed,home),old=new TerrainData(seed,home,original())
    let changed=0
    for(let x=800;x<2200;x+=24)for(let z=-800;z<2400;z+=24){
      const h=land.raw(x,z)
      assert.ok(Number.isFinite(h))
      if(Math.abs(h-old.raw(x,z))>.4)changed++
    }
    assert.ok(changed>30,'physical relief for planet '+id)
    const edge=Math.round(Math.PI*radii[id])
    assert.ok(Math.abs(land.raw(edge,244)-land.raw(-edge,244))<.0001)
    assert.ok(Math.abs(land.raw(134,edge/2)-land.raw(244,edge/2))<.0001)
    land.deform(1280,1548,25,1.42)
    const a=terrainMesh(land,9,12,4),b=terrainMesh(land,10,12,4)
    for(const k of ['positions','colors','normals'])for(let j=0;j<33;j++){
      const i=(j*33+32)*3
      assert.deepEqual(a[k].slice(i,i+3),b[k].slice(i-96,i-93))
    }
    self.onmessage({data:{type:'init',seed,home,geology:land.geology}})
    self.onmessage({data:{cx:10,cz:12,step:4,generation:21,edits:land.edits}})
    assert.deepEqual(replies.pop(),{...b,cx:10,cz:12,step:4,generation:21})
  }
  delete globalThis.self
})

test('wet corridor never narrows, inner bends retreat and coastal coves form',()=>{
  const old=new TerrainData(2841,home,original()),d=new TerrainData(2841,home)
  let bends=0,bays=0,bluffs=0
  for(let z=-1700;z<3390;z+=8)for(let k=-76;k<=76;k+=4){
    const x=riverX(z)+k,a=old.raw(x,z),b=d.raw(x,z)
    if(a<=.6)assert.ok(b<=a+1e-7,'retained river at '+x+','+z)
    if(b<=.6&&a>.6)bends++
    if(b>a+8)bluffs++
  }
  for(let x=-4200;x<4200;x+=12)for(let k=-32;k<80;k+=4){
    const z=shore(x)+k,a=old.raw(x,z),b=d.raw(x,z)
    if(a<=.6)assert.ok(b<=a+1e-7)
    if(a>.6&&b<=.6)bays++
  }
  assert.ok(bends>30&&bays>30&&bluffs>30)
  console.log({bends,bays,bluffs})
})

test('upgrades old solo and dormant planets once without modifying any source record',()=>{
  const old={seed:2841,edits:{'12,10':new Float32Array(1024).fill(NaN)},caves:[[450,0,500,-10000]]}
  const away={seed:-102,edits:{},fluids:{water:[[1466,1206,0,1]]}}
  const save={version:10,world:old,vehicles:[],building:[],player:[30,1,10],fortress:{position:[12,3,4]},
    expedition:{homePads:[[42,6,32]],visit:{seed:-104,edits:{}},pads:[],sea:{craft:[],hydro:{streams:{}},worlds:{2:{ground:away,pads:[],sites:[]}}}}}
  const copy=structuredClone(save),a=migrate(save,home).game,b=migrate(a,home).game
  assert.deepEqual(save,copy)
  assert.deepEqual(a,b)
  assert.equal(a.expedition.homePads.length,1)
  for(const [w,x,z] of [[a.world,1536,1280],[a.world,1800,2000],[a.expedition.sea.worlds[2].ground,1466,1206]]){
    const d=new TerrainData(w.seed,home,w.geology)
    assert.ok(d.retained(x,z))
    assert.equal(d.raw(x,z),new TerrainData(w.seed,home,original()).raw(x,z))
    assert.ok(validGeology(w.geology))
  }
})

test('schema 5 dig replay retains the old height, supports and idempotent checkpoint',()=>{
  const state=structuredClone(new Game(firstWorld()).snapshot()),p=state.planets[0],old=new TerrainData(2841,home,original())
  const shot=[1324,1608,138,122]
  delete p.geology
  state.schema=5
  p.changes.push({x:shot[0],z:shot[1],radius:shot[2],depth:shot[3]})
  old.deform(...shot)
  const g=new Game(state),w=g.world(0)
  assert.equal(g.s.schema,6)
  assert.deepEqual(w.terrain.edits,old.edits)
  assert.deepEqual(new Game(structuredClone(g.snapshot())).world(0).terrain.edits,old.edits)
  assert.equal(w.terrain.retained(-3424,1232),false)
  assert.equal(upgradeGround(p),p.geology)
})

test('storm, site and absence limits conserve material, protect cuts and never replay downtime',()=>{
  const d=new TerrainData(2841,home)
  d.geology.sites=[[1256,1536],[-936,1092],[2000,1296],[-1488,2592]]
  const apply=(t,people=[],block=()=>false,wet=()=>1)=>{
    const e=rainfall(d,t,people,empty,block,wet)
    if(!e)return
    const [x,z,h,k]=e.drift
    assert.ok(validDrift(e))
    const a=d.vertex(e.x/4,e.z/4),b=d.vertex(x/4,z/4)
    assert.ok(a>h&&k>b&&h>k&&Math.abs(a+b-h-k)<.00004)
    d.deform(e.x,e.z,e.radius,e.depth,e.drift)
    settle(d,e)
    return e
  }
  assert.equal(apply(0,[],()=>true),undefined)
  const e=apply(10)
  assert.ok(e)
  const prior=structuredClone(d.edits)
  d.deform(e.x,e.z,e.radius,e.depth,e.drift)
  assert.deepEqual(d.edits,prior)
  assert.equal(apply(10),undefined)
  for(let t=20;t<=3000;t+=10)apply(t)
  assert.equal(d.geology.spent,2048)
  assert.ok(validGeology(d.geology))
  assert.equal(Object.values(d.geology.wear).reduce((a,b)=>a+b,0),0)
  const saved=structuredClone(d.geology)
  d.restoreGeology(saved)
  assert.equal(apply(1e6),undefined)
  assert.equal(apply(1e6+10,[{x:1256,z:1536}]),undefined)
  assert.equal(apply(1e6+20),undefined)
  for(let n=3;n<=8;n++)apply(1e6+n*10,[{x:1256,z:1536}],()=>false,()=>0)
  assert.ok(apply(1e6+90))
  for(const change of [{version:12},{spent:2049},{sites:[[1,3]]},{wear:{'0,0':1}}])
    assert.equal(validGeology({...saved,...change}),false)
  assert.equal(validDrift({...e,drift:[0,0,0,Infinity]}),false)
  console.log({firstWash:e.volume,revision:saved.revision,bytes:JSON.stringify(saved).length})
})

test('four soil traverses and planet mineral caps reach the actual exposed wall geometry',()=>{
  const regions=['Riverlands','Grasslands','Sunrise Coast','Woodland']
  assert.equal(new Set(regions.map(r=>profile(0,r))).size,4)
  const tones=new Set()
  for(let id=0;id<7;id++)
    tones.add(exposure(id,'Riverlands',2841,4,12,8,.6,[.1,.1,.1]).join())
  assert.equal(tones.size,7)
  const scene=new T.Scene(),ground={height:()=>12,raw:()=>12,seed:2841}
  const cave=caverns(scene,()=>ground,()=>-10000)
  cave.restore([[159,2,256,-10000],[160,2,256,-10000]])
  const vertices=new Set(),colours=new Set()
  for(const o of scene.children){
    if(o.material?.userData.surface!==20)continue
    const {position:p,color:c}=o.geometry.attributes
    for(let i=0;i<p.count;i++){
      if(p.getX(i)!==640)continue
      vertices.add(p.getY(i))
      colours.add([c.getX(i),c.getY(i),c.getZ(i)].map(v=>v.toFixed(2)).join())
    }
  }
  assert.ok(vertices.size>9&&colours.size>=5)
  assert.ok(cave.solid(641,7.9,1025)&&!cave.solid(641,8.1,1025))
})

test('a large streamed cut keeps rock behind the wall while sections rebuild',()=>{
  const scene=new T.Scene()
  const cave=caverns(scene,()=>({height:()=>40,seed:2841}),()=>-10000,()=>[],true)
  function gallery(first,last){
    const rows=[]
    for(let x=first;x<last;x++)for(let z=-15;z<=15;z++)
      for(let y=-52;y<-39;y++)rows.push([x,y,z,-10000])
    return rows
  }
  cave.restore(gallery(-12,12))
  for(let n=0;n<40;n++)cave.stream(0,0)
  const eye=new T.Vector3(2,-182,2)
  const ray=new T.Raycaster(eye,new T.Vector3(1,0,0))
  function depth(){
    const shells=scene.children.filter(o=>o.material===cave.stone&&o.visible&&o.geometry.attributes.position)
    return ray.intersectObjects(shells,false)[0]?.point.x
  }
  assert.equal(depth(),48)
  cave.receive(gallery(12,46))
  for(let n=0;n<40;n++){
    cave.stream(0,0)
    const x=depth()
    assert.ok(x===48||x===184,'exposed sky on frame '+n)
    if(x===184)break
  }
  assert.equal(depth(),184)
})

test('the basement is continuous across section coordinates with broad beds on all seven worlds',()=>{
  const palettes=new Set()
  for(let id=0;id<7;id++){
    const rock=caveRock(id?-28410-id:2841)
    const samples=[]
    for(let y=-4;y>=-2112;y-=4){
      const colour=rock(-64,y,64,-y),next=rock(-64+.0001,y,64-.0001,-y)
      assert.ok(colour.every((v,i)=>v>0&&v<1&&Math.abs(v-next[i])<.0001))
      samples.push(colour)
    }
    palettes.add(JSON.stringify(samples.slice(0,48)))
    const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
    const meanGap=stride=>samples.slice(stride).reduce((s,r,i)=>s+gap(r,samples[i]),0)/(samples.length-stride)
    assert.ok(meanGap(1)<.47*meanGap(13),`planet ${id} should keep adjacent 4 m samples in one bed more often than samples 52 m apart`)
    assert.ok(meanGap(12)>.5*meanGap(13),'no recurring 48 m palette')
  }
  assert.equal(palettes.size,7)
})

test('restoring and widening a concave corner preserves the shared fallback mineral texture',()=>{
  const scene=new T.Scene()
  scene.userData.nativeOcean=false
  const cave=caverns(scene,()=>({height:()=>40,seed:2841}),()=>-10000,()=>[],true)
  const rows=[[-1,-1,-1,-10000]]
  const texture=cave.stone.map
  assert.ok(texture&&texture.channel===1&&texture.generateMipmaps)
  function corner(){
    const values=[]
    for(const o of scene.children){
      if(o.material!==cave.stone||!o.visible)continue
      const {position:p,color:c,uv1}=o.geometry.attributes
      for(let i=0;i<p.count;i++)if(p.getX(i)===0&&p.getY(i)===0&&p.getZ(i)===0)
        values.push([c.getX(i),uv1.getX(i),uv1.getY(i)])
    }
    assert.ok(values.length)
    for(const a of values)assert.deepEqual(a,values[0])
    return values[0]
  }
  cave.restore(rows)
  const before=corner()
  cave.receive([[0,-1,0,-10000]])
  for(let i=0;i<5;i++)cave.stream(0,0)
  assert.ok(corner()[0]>before[0],'diagonal air must lighten the original section too')
  cave.restore(rows)
  assert.deepEqual(corner(),before)
  assert.equal(cave.stone.map,texture)
})

for(const streamed of [false,true])test(`a new shaft relights the room, preserves a solid partition and matches restore (streamed=${streamed})`,()=>{
  const scene=new T.Scene()
  let roof=16
  const cave=caverns(scene,()=>({height:()=>roof,seed:2841}),()=>-10000,()=>[],streamed)
  const rows=[]
  for(let x=-4;x<=39;x++)for(let z=-1;z<2;z++){
    for(let y=-21;y< -16;y++)rows.push([x,y,z,-10000])
    // Same shaft footprint, with a 4 m thick slab between floors.
    rows.push([x,-23,z,-10000])
  }
  const flush=()=>{for(let n=0;n<70;n++)cave.stream(0,0)}
  function sample(x,y=-84){
    const matches=[]
    for(const o of scene.children){
      if(o.material!==cave.stone||!o.visible)continue
      const {position:p,color:c,uv}=o.geometry.attributes
      for(let i=0;i<p.count;i++)if(p.getX(i)===x&&p.getY(i)===y&&p.getZ(i)===0){
        matches.push([uv.getX(i),uv.getY(i),c.getX(i),c.getY(i),c.getZ(i)])
      }
    }
    assert.ok(matches.length,`no floor at ${x},${y},0`)
    for(const a of matches){
      assert.deepEqual(a.slice(0,2),matches[0].slice(0,2),'shared corners receive identical sky exposure')
      assert.ok(a.every((v,i)=>Math.abs(v-matches[0][i])<1e-6),'in-place recolouring matches rebuilt float32 colours')
    }
    return matches[0]
  }
  cave.restore(rows)
  const dark=sample(64)
  assert.ok(dark[0]<.3&&dark[1]===0)
  // Only the last four metres are opened in the final edit.
  const shaft=[]
  for(let y=-16;y<3;y++)shaft.push([0,y,0,-10000])
  cave.receive(shaft);flush()
  assert.deepEqual(sample(64),dark)
  cave.receive([[0,3,0,-10000]]);flush()
  const vent=sample(0)
  assert.ok(vent[1]>0&&sample(64)[0]>dark[0])
  const broad=[]
  for(let i=-3;i<4;i++)for(let j=-1;j<=1;j++)if(i||j)
    for(let y=-16;y<=3;y++)broad.push([i,y,j,-10000])
  cave.receive(broad);flush()
  const open=sample(0),near=sample(24),far=sample(64)
  assert.ok(open[1]>vent[1]*3&&near[1]===0&&far[1]===0)
  assert.ok(open[0]>near[0]&&near[0]>far[0]&&far[0]>dark[0])
  assert.equal(sample(140)[0],dark[0])
  assert.equal(sample(0,-92)[0],dark[0],'no daylight through a slab')
  const saved=cave.save()
  cave.restore([...saved].reverse());flush()
  for(const [x,expected] of [[0,open],[24,near],[64,far]]){
    const actual=sample(x)
    assert.ok(actual.every((v,i)=>Math.abs(v-expected[i])<1e-6))
  }
  roof=20
  cave.invalidate(0,0,20);flush()
  assert.deepEqual(sample(64).slice(0,2),dark.slice(0,2),'closing the roof must also darken the next section')
  assert.equal(cave.save().length,saved.length)
})
