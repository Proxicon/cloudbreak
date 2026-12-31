import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL?.endsWith('.ts')&&specifier.startsWith('.')&&!/\.[jt]s$/.test(specifier))specifier+='.ts'
    return next(specifier,context)
  },
  load(url,context,next){
    if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})}
    return next(url,context)
  }
})
const {Prospect,validProspect,clipPatch,minerals,sprout,maturity,replacementDelay,stem}=await import('../src/prospect.ts')
const {cutterPose}=await import('../src/cutter.ts')
const {TerrainData}=await import('../src/terrain-data.ts')
const {forestTile}=await import('../src/forest.ts')
const {homeElevations}=await import('../src/valley.ts')
const home=seed=>new TerrainData(seed,homeElevations(seed).heights)
function fixture(d,env={}){
  return new Prospect({data:()=>d,solid:(x,y,z)=>y<=d.height(x,z),blocked:()=>false,opened:()=>false,cleared:()=>new Set(),...env})
}
function aim(d,x,z,p,offset=0){
  const y=d.height(x,z),pitch=Math.atan2(p.y+offset-y-1.73,Math.hypot(p.x-x,p.z-z))
  return cutterPose('Pilot',{x,y,z},Math.atan2(x-p.x,z-p.z),pitch)
}
const {stoneFaces,prospectView}=await import('../src/prospect-view.ts')
const {treeSection,rootSink}=await import('../src/tree-section.ts')
const {treeModel,treeVariants}=await import('../src/tree-models.ts')
const {cutAim}=await import('../src/cutter-sight.ts')
const {harvestPulse}=await import('../src/harvest.ts')
const T=await import('three')
const starter={x:0,y:0,z:0}

test('offset sights converge on the visible trunk, and its cut retains the root mesh, grain and atlas',()=>{
  const d=home(2841),q=fixture(d)
  const [pine]=q.guide(starter,0)
  const actor={x:pine.x,y:d.height(pine.x,pine.z+6),z:pine.z+6}
  const camera=new T.PerspectiveCamera()
  camera.position.set(actor.x+1.2,actor.y+2.8,actor.z+4)
  camera.lookAt(pine.x,pine.y+1,pine.z)
  const sight=cutAim(camera,{prospect:q,rayHit:()=>null},'Pilot',actor)
  assert.equal(sight.hit.kind,'tree')
  assert.equal(sight.hit.shape.species,pine.size)
  assert.equal(sight.harvestOnly,true)
  const shield=fixture(d,{wall:(x,y,z)=>Math.abs(z-actor.z+3)<.25})
  assert.equal(cutAim(camera,{prospect:shield,rayHit:()=>null},'Pilot',actor).hit,undefined)
  const t=sight.hit.shape
  const source=treeModel(t.species,t.seed%treeVariants(t.species),0)
  const {stump,cap,crown}=treeSection(t,true)
  const plane=(.72+rootSink(t.height))/t.height
  const stem=stump.attributes.position
  assert(stump.userData.treeSurface&&crown.userData.treeSurface)
  for(let i=0;i<stem.count;i++)assert(stem.getY(i)<plane+1e-6)
  for(const i of crown.index.array)assert(crown.attributes.position.getY(i)>plane-1e-6)
  assert(cap.attributes.position.count>0)
  for(let i=0;i<cap.attributes.position.count;i++)assert(Math.abs(cap.attributes.position.getY(i)-plane)<1e-6)
  // Every original vertex below the cut is still there, with no change
  // in its normal, vertex colour or UV placement on the bark atlas.
  const sample=(g,i)=>Object.values(g.attributes).flatMap(a=>Array.from(a.array.subarray(i*a.itemSize,(i+1)*a.itemSize))).join(',')
  const preserved=new Set(Array.from({length:stem.count},(_,i)=>sample(stump,i)))
  for(const i of new Set(source.index.array))if(source.attributes.position.getY(i)<plane)assert(preserved.has(sample(source,i)))
  const old=treeSection(t,false)
  assert.deepEqual(stump.attributes.uv1.array,old.stump.attributes.uv1.array)
  assert.equal(old.crown,undefined)
})

test('the cut crystal shrinks onto the exposed contact without moving the claim or releasing terrain',()=>{
  const d=home(2841),q=fixture(d),scene=new T.Scene(),view=prospectView(scene,q)
  const pos={x:-38,y:d.height(-38,-102)+4,z:-102}
  const pose=cutterPose('Pilot',pos,0,-Math.PI/2),hit=q.target(pose,0)
  assert.equal(hit.item,'ironOre')
  const pulse=harvestPulse(hit),result=q.strike(hit,0)
  assert.equal(pulse.progress,.25);assert.equal(result.amount,0)
  const camera=new T.Vector3().copy(pos)
  scene.userData.harvestPulls=new Map([[hit.id,{hit:pulse,scale:.5,x:hit.x,y:hit.y,z:hit.z}]])
  view.begin(camera,false);view.end()
  const mesh=scene.children.find(m=>m.visible&&m.name==='Prospecting · ore '+hit.shape.form+' 1')
  assert(mesh)
  const matrix=new T.Matrix4()
  mesh.getMatrixAt(0,matrix)
  assert(Math.abs(matrix.elements[5]-hit.shape.ry*.5)<1e-5)
  assert(Math.abs(matrix.elements[13]-(hit.y+hit.shape.y)*.5)<1e-5)
  const repeat=q.target(pose,.4)
  assert.equal(repeat.id,hit.id);assert.equal(repeat.health,3)
  assert.equal(repeat.y,hit.y)
  assert.deepEqual(d.edits,{})
  view.dispose()
})

test('all seven worlds use immutable biome-specific ore, size and depth, including the seabed',()=>{
  const catalogue=[
    ['ironOre','copperOre','stone','granite'],['titaniumOre','basalt','stone'],
    ['nickelOre','stone','granite'],['crystal','stone','granite'],
    ['tungstenOre','basalt','obsidian'],['manganeseOre','stone','granite'],
    ['cobaltOre','basalt','stone']
  ]
  for(let id=0;id<7;id++){
    const d=id?new TerrainData(-100-id,new Float32Array(0)):home(2841)
    const q=fixture(d),all=q.deposits(0,0,1740)
    assert.deepEqual(new Set(all.map(b=>b.item)),new Set(catalogue[id]))
    assert.deepEqual(new Set(all.map(b=>b.size)),new Set(['hand','small','medium','large','giant']))
    assert.equal(new Set(all.map(b=>b.id)).size,all.length)
    for(const b of all){
      if(b.item==='cobaltOre')assert.ok(b.y+b.depth< -65)
      if(b.item==='nickelOre')assert.ok(b.y+b.depth<0&&b.depth>=4)
      if(b.item==='tungstenOre')assert.ok(b.depth>=8)
      if(b.size==='giant'){
        assert.equal(2*b.patches[0].ry,10*1.8)
        assert.equal(b.patches.length,13)
      }
    }
    const b=all.find(s=>s.x< -400&&s.z< -400)
    d.deform(b.x,b.z,16,23)
    assert.deepEqual(fixture(d).deposits(b.x,b.z,0).find(v=>v.id===b.id),b)
  }
})

test('the actual render mesh and collider meet the same plane on worn and pristine crystals',()=>{
  const mat=new T.MeshBasicMaterial()
  for(const [form,faces] of minerals.entries()){
    for(const plane of faces){
      assert.ok(plane.h>0)
      for(const p of faces.flatMap(f=>f.vertices)){
        assert.ok(p.reduce((s,a,i)=>s+a*plane.normal[i],0)<=plane.h+1e-7)
      }
    }
    for(const wear of [0,1,4]){
      const g=stoneFaces(form,wear),mesh=new T.Mesh(g,mat)
      const p={x:13.2,y:-55,z:-64,rx:2.6,ry:4.11,rz:1.7,yaw:.64,shear:.24,form}
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
      mesh.matrixAutoUpdate=false
      mesh.matrix.set(c*p.rx,c*p.shear*p.rx,s*p.rz,p.x,0,p.ry,0,p.y,-s*p.rx,-s*p.shear*p.rx,c*p.rz,p.z,0,0,0,1)
      mesh.updateMatrixWorld(true)
      for(let n=0;n<90;n++){
        const direction=new T.Vector3(Math.cos(n*1.67),Math.sin(n*.27),Math.sin(n*1.67)).normalize()
        const origin=new T.Vector3(p.x,p.y,p.z).addScaledVector(direction,-13)
        const hit=new T.Raycaster(origin,direction).intersectObject(mesh)[0]
        const ray=clipPatch(p,...origin.toArray(),...direction.toArray())
        assert.ok(hit&&Math.abs(hit.distance-ray.low)<1e-4)
      }
      g.dispose()
    }
  }
  mat.dispose()
})

test('a crater releases the worn mesh, its collider and aim point together, including a second fall',()=>{
  const d=home(2841),q=fixture(d),scene=new T.Scene(),impacts=[]
  const view=prospectView(scene,q,(...p)=>impacts.push(p))
  const x=-38,z=-102,camera=new T.Vector3(x,1,z+7)
  const body=()=>q.deposits(x,z,0)[0]
  const initial=body().y,ry=body().patches[0].ry
  const pose=aim(d,x,z+6,body(),1.49)
  assert.equal(q.strike(q.target(pose,1),1).amount,0)
  const stale=q.target(pose,2)
  function drawn(time){
    view.time(time)
    view.begin(camera,false)
    view.end()
    const matrix=new T.Matrix4(),centres=[]
    for(const mesh of scene.children)if(mesh.visible&&mesh.name.startsWith('Prospecting · ore ')){
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix)
        const p=new T.Vector3().setFromMatrixPosition(matrix)
        if(p.x===x&&p.z===z)centres.push(p)
      }
    }
    assert.equal(centres.length,1)
    const y=centres[0].y
    assert.ok(Math.abs(body().y-y)<.00001)
    assert.ok(q.solid(x,y,z))
    return y
  }
  try{
    assert.ok(Math.abs(drawn(2)-initial)<.00001)
    d.deform(x,z,44,15)
    q.recheck(x,z,44)
    assert.equal(q.strike(stale,2),undefined)
    const first=drawn(2.5)
    assert.ok(Math.abs(first-(initial-4.905*.5**2))<.00001)
    const inFlight=q.save()
    assert.ok(validProspect(inFlight))
    const broken=structuredClone(inFlight)
    broken.ore[0].drops[0].rest=Infinity
    assert.equal(validProspect(broken),false)
    const remote=fixture(d)
    remote.sync(q.nearby(camera,2.5))
    remote.gravity(2.5)
    assert.equal(remote.deposits(x,z,0)[0].y,body().y)
    const next=fixture(d)
    next.restore(inFlight,[],[],2.5)
    assert.equal(next.deposits(x,z,0)[0].y,body().y)
    const final=inFlight.ore[0].drops.find(v=>v.n===0).rest
    for(let tick=51;tick<=90;tick++)drawn(tick/20)
    assert.equal(body().y,final)
    assert.equal(q.solid(x,initial,z),false)
    assert.equal(q.obstructs(x,initial-1,z,.4,1.7),false)
    assert.ok(q.obstructs(x,final-1,z,.4,1.7))
    assert.ok(impacts.some(([u,v,w])=>u===x&&w===z&&Math.abs(v-final+ry)<.00001))
    const contacts=impacts.length
    drawn(5)
    assert.equal(impacts.length,contacts)
    assert.ok(q.scan({x,y:final,z},0,5).some(p=>p.x===x&&p.y===final&&p.z===z))
    d.deform(x,z,42,7)
    q.recheck(x,z,42)
    assert.ok(drawn(5.5)<final)
    assert.ok(drawn(7)<final-5)
    assert.equal(inFlight.ore[0].drops[0].rest,final,'no alias with an earlier checkpoint')
    const down=cutterPose('Pilot',{x,y:body().y+4,z},0,-Math.PI/2)
    const hit=q.target(down,7)
    assert.equal(hit.id,stale.id)
    assert.equal(hit.health,3)
    for(let k=0;k<3;k++)assert.equal(q.strike(q.target(down,7+k),7+k).amount,k===2?11:0)
    assert.equal(q.strike(hit,10),undefined)
    assert.notEqual(q.target(down,10)?.id,hit.id)
  }finally{view.dispose()}
})

test('a rim stays on an intact ledge, a deeper second cut preserves velocity and solo reload uses its clock',()=>{
  const d=home(2841),x=-38,z=-102
  let ledge=true,floor=-16
  const support=(u,v)=>ledge&&Math.hypot(u-x,v-z)>.05?0:floor
  const env={support,solid:()=>false}
  const q=fixture(d,env),initial=fixture(d).deposits(x,z,0)[0].y
  const shard=world=>world.deposits(x,z,0)[0].patches[0]
  q.gravity(31)
  q.recheck(x,z,12)
  assert.equal(shard(q).y,initial)
  ledge=false
  q.recheck(x,z,12)
  q.gravity(31.4)
  floor=-23
  q.recheck(x,z,12)
  q.gravity(31.8)
  assert.ok(Math.abs(shard(q).y-(initial-4.905*.8**2))<.001)
  const resumed=fixture(d,env)
  resumed.gravity(31.8)
  resumed.restore(q.save())
  assert.equal(shard(resumed).y,shard(q).y)
  resumed.gravity(34)
  assert.equal(shard(resumed).y-shard(resumed).ry,floor)
  const older=fixture(d,env)
  older.restore({seed:d.seed,ore:[],trees:[]})
  assert.equal(shard(older).y,shard(resumed).y,'a previously exposed mineral settles on first use')
  older.restore(undefined,[[-10,-1,-26,-10000]])
  assert.equal(older.deposits(x,z,0).length,0,'legacy galleries stay excluded at the original location')
})

test('Home outcrop is reachable. A closed wall or intact roof shields it. Stale and duplicate claims fail',()=>{
  const d=home(2841),q=fixture(d)
  const seam=q.deposits(-38,-102,0)[0]
  const p=aim(d,-38,-96,seam,1.49)
  assert.equal(seam.item,'ironOre')
  assert.equal(fixture(d,{wall:(_x,_y,z)=>Math.abs(z+99)<.14}).target(p,1),undefined)
  assert.equal(fixture(d,{solid:(_x,_y,z)=>z< -100}).target(p,1),undefined)
  const first=q.target(p,1)
  assert.equal(first.health,4)
  assert.equal(q.strike({...first},1),undefined)
  assert.equal(q.strike(first,1).amount,0)
  assert.equal(q.strike(first,1),undefined)
  const saved=q.save()
  assert.ok(validProspect(saved))
  assert.equal(validProspect({...saved,ore:[{i:0,k:1,wear:[Infinity]}]}),false)
  assert.equal(validProspect({...saved,ore:[...saved.ore,...saved.ore]}),false)
  const restored=fixture(d)
  restored.restore(saved)
  assert.equal(restored.target(p,2).health,3)
  for(let i=0;i<2;i++)assert.equal(restored.strike(restored.target(p,2+i),2+i).amount,0)
  const one=restored.target(p,4),two=restored.target(p,4)
  assert.equal(restored.strike(one,4).amount,11)
  assert.equal(restored.strike(two,4),undefined)
  assert.equal(restored.solid(seam.x,seam.y+1.46,seam.z),false)
  const remote=fixture(d)
  assert.deepEqual(restored.nearby({x:30000,y:0,z:4500},5).ore,[])
  remote.sync(restored.nearby(starter,5))
  assert.equal(remote.wear(seam,0),4)
  assert.equal(saved.ore[0].wear[0],1)
})

test('giant survives wide excavation, opens one dry chamber and preserves other galleries',()=>{
  const d=home(2841)
  const giant=fixture(d).deposits(-34,202,1)[0]
  assert.equal(giant.size,'giant')
  const {x,y,z}=giant,p=cutterPose('Pilot',{x,y:y-1.73,z:z+18},0,0)
  assert.equal(fixture(d).target(p,0),undefined)
  const hall=(a,b,c)=>Math.abs(b-y)<2&&Math.abs(a-x)<3&&c>z-1
  const solid=(a,b,c)=>!hall(a,b,c)&&b<=d.height(a,c)
  const q=fixture(d,{solid})
  assert.ok(q.solid(x,y,z))
  const first=q.target(p,0)
  assert.equal(first.kind,'ore')
  const result=q.strike(first,0)
  assert.ok(result.rows.length>120)
  assert.ok(result.rows.every(([i,j,k,h])=>!hall(4*i+2,4*j+2,4*k+2)&&h===-10000))
  assert.equal(result.amount,0)
  for(let n=1;n<first.health;n++){
    const done=q.strike(q.target(p,n),n)
    assert.equal(done.amount,n===first.health-1?first.amount:0)
    assert.deepEqual(done.rows,[])
  }
  assert.notEqual(q.target(p,8)?.id,first.id)
  assert.ok(q.solid(x,y,z),'core still present')
  assert.ok(q.floor(x,z,y+12)>y&&q.roof(x,y-12,z)<y)
  for(const guard of [{wet:()=>4},{blocked:()=>true},{fits:()=>false},{liquid:()=>true},
    {dug:(_i,j)=>j===Math.ceil((y+13)/4)+1}]){
    const other=fixture(d,{solid,...guard})
    assert.deepEqual(other.strike(other.target(p,0),0).rows,[])
  }
})

test('scanner tiers, shutdown on depletion, blocked replacement retry and migration keep old sites empty',()=>{
  const d=home(2841),s=fixture(d).deposits(-226,54,1)[0]
  assert.equal(s.size,'hand')
  let blocked=true
  const q=fixture(d,{blocked:()=>blocked})
  const pos={x:s.x,y:s.y+2,z:s.z+3}
  assert.ok(q.scan(pos,0,0).some(a=>a.x===s.x&&a.z===s.z))
  assert.ok(q.scan(pos,1,0).every(a=>!a.item&&!a.size&&a.distance<=240))
  assert.ok(q.scan(pos,2,0,true).every(a=>a.item&&a.size&&a.distance<=820))
  const regions=q.scan({...pos,y:51000},3,0,true)
  assert.ok(regions.length>1&&regions.every(a=>(a.x-128)%256===0&&(a.z-128)%256===0))
  const p=aim(d,s.x,s.z+3,s,.08)
  assert.ok(q.strike(q.target(p,0),0).finished)
  assert.ok(q.scan(pos,1,0,true).every(a=>a.x!==s.x||a.z!==s.z))
  assert.equal(q.step(replacementDelay-1),false)
  q.step(replacementDelay)
  assert.equal(q.save().ore.length,1)
  blocked=false
  for(let n=1;n<=8&&!q.save().ore.some(m=>m.extra);n++)q.step(replacementDelay+n*60)
  const m=q.save().ore.find(v=>v.extra)
  assert.ok(m)
  const fresh=fixture(d)
  fresh.restore(q.save())
  const candidate=fresh.deposits(m.i*64+32,m.k*64+32,48).find(v=>v.i===m.i&&v.k===m.k)
  assert.equal(candidate.item,s.item)
  assert.notEqual(candidate.id,s.id)
  assert.equal(fresh.solid(s.x,s.y,s.z),false)
  const legacy=fixture(d)
  legacy.restore(undefined,[[Math.floor(s.x/4),Math.floor(s.y/4),Math.floor(s.z/4),-10000]])
  assert.equal(legacy.solid(s.x,s.y,s.z),false)
  legacy.restore(undefined,[],[s])
  assert.equal(legacy.solid(s.x,s.y,s.z),false)
  d.deform(s.x,s.z,15,20)
  legacy.restore()
  assert.equal(legacy.solid(s.x,s.y,s.z),false)
  legacy.restore({seed:d.seed,ore:[],trees:[]})
  assert.equal(legacy.solid(s.x,s.y,s.z),true,'a modern blast never claims ore')
  assert.equal(legacy.obstructs(s.x,s.y-1,s.z,.4,1.7),true)
  assert.equal(legacy.obstructs(s.x,s.y+1,s.z,.4,1.7),false)
})

test('timber comes from an actual forest slot, fells once, sprouts, and a removed stump never regrows',()=>{
  const d=home(2841),q=fixture(d)
  const [pine,stone]=q.guide(starter,0)
  assert.equal(pine.item,'timber');assert.equal(stone.item,'stone')
  const trees=forestTile(d,Math.floor(pine.x/128),Math.floor(pine.z/128),new Set())
  const tree=trees.find(t=>t.x===pine.x&&t.z===pine.z)
  const p=aim(d,pine.x,pine.z+6,pine,1.43)
  const scene=new T.Scene(),view=prospectView(scene,q)
  const draw=time=>{
    view.time(time)
    view.begin(new T.Vector3(p.x,p.y,p.z),false)
    const shown=view.draw(tree)
    view.end()
    return shown
  }
  for(let i=0;i<3;i++){
    const hit=q.target(p,i)
    assert.equal(hit.id,tree.key)
    assert.equal(q.strike(hit,i).amount,i===2?28:0)
    draw(i+.2)
    if(!i)assert.ok(scene.children.some(m=>m.visible&&m.name.includes('kerf')))
  }
  assert.ok(draw(3).tilt>.15)
  assert.equal(draw(5).scale,0)
  assert.ok(scene.children.some(m=>m.visible&&m.name.includes('end grain')))
  assert.equal(q.target(p,6),undefined)
  assert.ok(trees.filter(t=>t!==tree).every(t=>q.growth(t,6)===1))
  const state=q.save(),stump=fixture(d)
  stump.restore(state)
  const low=aim(d,pine.x,pine.z+6,pine,.33)
  for(let i=0;i<2;i++){
    const hit=stump.target(low,6+i)
    assert.equal(hit.kind,'stump')
    assert.equal(stump.strike(hit,6+i).amount,0)
  }
  stump.step(2+maturity)
  assert.equal(stump.growth(tree,2+maturity),0)
  assert.equal(stump.target(p,2+maturity),undefined)
  assert.ok(draw(3+sprout).scale>.08&&draw(3+sprout).scale<.15)
  assert.equal(q.step(2+maturity),true)
  assert.equal(draw(2+maturity),undefined)
  assert.equal(q.target(p,2+maturity).id,tree.key)
  const blocked=fixture(d,{opened:()=>true})
  blocked.restore(state)
  assert.equal(blocked.step(2+maturity),false)
  assert.equal(blocked.target(p,2+maturity),undefined)
  const cleared=fixture(d,{cleared:()=>new Set([tree.cell])})
  assert.equal(cleared.target(p,0),undefined)
  view.dispose()
  assert.equal(scene.children.length,0)
})

test('wheel queries match seeded trunks across tile edges, openings, fire and cleared plots',()=>{
  const d=home(2841),cleared=new Set()
  let hole=false,reserved=false,recovery=1
  const q=fixture(d,{cleared:()=>cleared,opened:()=>hole,forest:()=>reserved,treeRecovery:()=>recovery})
  const x=-768,z=384,r=88
  const visible=[]
  for(const i of [-7,-6])for(const k of [2,3]){
    for(const t of forestTile(d,i,k,cleared))if(Math.hypot(x-t.x,z-t.z)<=r+stem(t))visible.push(t)
  }
  const trunks=q.roadTrees(x,z,r,1)
  assert.ok(trunks.some(t=>t.x<x)&&trunks.some(t=>t.x>x))
  assert.deepEqual(trunks.map(t=>t.tree),visible)
  const oak=trunks.find(t=>Math.hypot(t.x+798.79646,t.z-308.573565)<.01)
  assert.ok(oak&&!oak.small&&oak.r===stem(oak.tree))
  assert.equal(q.flattenTree(oak,0,2),false)
  const at=(offset=0)=>q.roadTrees(oak.x+offset,oak.z,0,2)
  assert.equal(at(oak.r+.001).length,0)
  assert.equal(at(oak.r-.001).length,1)
  hole=true;assert.deepEqual(at(),[])
  hole=false;reserved=true;assert.deepEqual(at(),[])
  reserved=false;recovery=0;assert.deepEqual(at(),[])
  recovery=.2;assert.equal(at()[0].small,true)
  recovery=1;cleared.add(oak.tree.cell);assert.deepEqual(at(),[])
  cleared.clear();assert.equal(at()[0].small,false)
  d.deform(oak.x,oak.z,12,9)
  q.recheck(oak.x,oak.z,12)
  assert.deepEqual(at(),[])
})

test('a driven-over birch lies across the ground once, stays down on reload and regrows at its original slot',async()=>{
  const d=home(2841),q=fixture(d),angle=-Math.PI/2
  const [young]=q.roadTrees(-733.937405,368.44005,0,3)
  assert.ok(young.small&&young.tree.species==='birch')
  const {x,z,tree}=young
  const pose=aim(d,x,z+6,young,1.43)
  const hit=q.target(pose,3)
  assert.equal(hit.id,tree.key)
  assert.equal(q.flattenTree(young,angle,3),true)
  assert.equal(q.flattenTree(young,angle,3),false)
  assert.equal(q.strike(hit,3),undefined)
  const saved=q.save()
  assert.equal(saved.trees.length,1)
  assert.ok(validProspect(saved))
  for(const crushed of [0,-1,Infinity,1.01,'1']){
    assert.equal(validProspect({...saved,trees:[{...saved.trees[0],crushed}]}),false)
  }
  const late=fixture(d),restored=fixture(d)
  late.sync(q.nearby(young,4))
  restored.restore(saved,[],[],4)
  for(const copy of [late,restored]){
    assert.deepEqual(copy.roadTrees(x,z,0,4),[])
    assert.equal(copy.target(aim(d,x,z+6,young,.35),6),undefined)
    assert.deepEqual(copy.save(),saved)
  }
  const {treeBatches}=await import('../src/forest-view.ts')
  const scene=new T.Scene(),view=prospectView(scene,late),batch=treeBatches(scene,false)
  function draw(time){
    view.time(time)
    view.begin(new T.Vector3(x,young.y,z+6),false)
    const pose=view.draw(tree)
    assert.ok(view.end())
    return pose
  }
  try{
    const tipping=draw(3.1),flat=draw(4)
    assert.ok(tipping.tilt>0&&tipping.tilt<flat.tilt)
    assert.equal(flat.flatten,1)
    assert.equal(flat.angle,angle)
    assert.ok(!scene.children.some(m=>m.visible&&m.name.includes('end grain')))
    batch.begin(4,false,false)
    batch.add(tree,0,0,new T.Color(),0,flat.tilt,flat.angle,flat.flatten)
    batch.end()
    const mesh=scene.children.find(m=>m.visible&&m.name.startsWith('Forest / birch'))
    const m=new T.Matrix4()
    mesh.getMatrixAt(0,m)
    const tip=new T.Vector3(0,.72,0).applyMatrix4(m)
    assert.ok(mesh.castShadow&&tip.x<x-tree.height*.6&&Math.abs(tip.z-z)<.01)
    assert.ok(Math.abs(tip.y-d.height(tip.x,tip.z))<.4)
    assert.ok(draw(5.5).fade>.1)
    assert.equal(draw(6).scale,0)
    const [shoot]=late.roadTrees(x,z,0,3+sprout)
    assert.ok(shoot.small&&shoot.height<tree.height*.1)
    assert.ok(late.flattenTree(shoot,0,3+sprout))
    assert.equal(draw(3+sprout+.2).scale,shoot.height/tree.height)
  }finally{batch.dispose();view.dispose()}
  assert.ok(restored.step(3+maturity))
  assert.deepEqual(restored.roadTrees(x,z,0,3+maturity),[young])
  assert.deepEqual(restored.save().trees,[])
})
