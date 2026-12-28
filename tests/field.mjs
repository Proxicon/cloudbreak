import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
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
const {TerrainData,track}=await import('../src/terrain-data.ts')
const {caverns,distantFlood}=await import('../src/caverns.ts')
// Probe the rendered shell, not just the collision model. Two neighbouring
// open cells can still need a rock face where their floor heights differ.
for(const streamed of [false,true]){
  const scene=new T.Scene(),heights={height:()=>12,seed:1}
  const cave=caverns(scene,()=>heights,()=>-10000,()=>[],streamed)
  function load(rows,grades){
    if(!streamed)cave.restore(rows,grades)
    else{
      cave.restore([])
      cave.receive(rows,grades)
      for(let i=0;i<6;i++)cave.stream(0,0)
    }
  }
  function ray(x,y,z,dx,dy){
    const r=new T.Raycaster(new T.Vector3(x,y,z),new T.Vector3(dx,dy,0))
    return r.intersectObjects(scene.children.filter(o=>o.visible))[0]?.distance
  }
  load([[-1,0,0,-10000],[0,0,0,-10000],[-1,1,0,-10000],[0,1,0,-10000]],
    [[-1,0,0,1,0,.25],[0,0,0,4.3,0,-.25]])
  assert.equal(ray(-1,2,1,1,0),1,'step wall at a negative section edge')
  assert.equal(ray(-1,4.25,1,1,0),1,'grade reaches the band above')
  assert.equal(ray(-1,4.25,3,1,0),5,'upper part of the grade is still passable')
  // A hand cut into a large vehicle floor can change only the profile.
  const openings=new Set()
  cave.receive([],[[0,0,0,2,0,-.25]],openings)
  for(let i=0;i<6;i++)cave.stream(0,0)
  assert.equal(ray(1,6,1,0,-1),3.75,'revised floor remeshed without a new cell')
  assert.equal(cave.solid(1,3,1),false)
  assert.equal(cave.exterior(0,0),undefined,'a buried tunnel leaves the surface intact')
  assert.equal(openings.size,0,'a buried grade does not invalidate the field')
  function remainingArea(){
    let area=0
    for(const tri of cave.exterior(0,0)){
      assert.equal(tri.length,3)
      for(const p of tri)assert.equal(p.y,heights.height(p.x,p.z),'surface excludes the tunnel floor')
      const [a,b,c]=tri
      area+=((b.z-a.z)*(c.x-a.x)-(b.x-a.x)*(c.z-a.z))*.5
    }
    return area
  }
  heights.height=x=>1+x/2
  load([[0,0,0,-10000]],[[0,0,0,2,0,0]])
  const mask=new Uint32Array(6*1152).fill(1)
  cave.cut(0,0,4,mask)
  assert.equal(mask[0],0)
  assert.equal(ray(1,6,1,0,-1),4.5,'original slope joins the mouth below the floor')
  assert.equal(ray(3,6,1,0,-1),4,'excavated slope meets its floor')
  assert.equal(remainingArea(),8,'half of the 4 m square survives at the lip')
  assert.equal(cave.opened(1,1),false)
  assert.equal(cave.opened(3,1),true)
  // Lower just the floor. No change to the quad mask, but a root loses its support.
  cave.receive([],[[0,0,0,1.25,0,0]],openings)
  assert.deepEqual([...openings],['0,0'])
  assert.equal(remainingArea(),2)
  assert.equal(cave.opened(1,1),true)
  for(let i=0;i<6;i++)cave.stream(0,0)
  assert.equal(ray(1,6,1,0,-1),4.75)
  cave.restore(cave.save(),cave.ramps())
  assert.equal(remainingArea(),2,'reload retains the same exposed strip')
  load([[0,0,0,-10000]],[])
  assert.deepEqual(cave.exterior(0,0),[],'an open shaft has no exterior support')
  assert.equal(cave.exterior(-1,0),undefined,'the untouched neighbour uses the original terrain')
  // The ramp can affect the surface in the band above its own cell.
  heights.height=x=>4.25+x/2
  load([[0,0,0,-10000],[0,1,0,-10000]],[[0,0,0,5.25,0,0]])
  assert.equal(remainingArea(),8)
  openings.clear()
  cave.receive([],[[0,0,0,4.5,0,0]],openings)
  assert.deepEqual([...openings],['0,0'])
  assert.equal(remainingArea(),2)
  // Opening the cell below that grade also takes away the lip above.
  openings.clear()
  cave.receive([[0,-1,0,-10000]],[],openings)
  assert.deepEqual([...openings],['0,0'])
  assert.equal(remainingArea(),0)
  // A new ramp in the same packet as its cell can restore a lip in
  // the previously empty band above, even with no mask change.
  load([[0,1,0,-10000]],[])
  assert.equal(remainingArea(),0)
  openings.clear()
  cave.receive([[0,0,0,-10000]],[[0,0,0,4.5,-.5,0]],openings)
  assert.equal(remainingArea(),5)
  assert.deepEqual([...openings],['0,0'])
}
console.log('closed ramp walls and terrain lips in solo and streamed geometry')
{
  const {network,cellId}=await import('../src/cave-water.ts')
  const id=cellId(0,0,0),rows=[[0,0,0,3]],changed=[]
  const profiles=new Map([[id,[0,0,0,2,0,0]]])
  const graph=network(rows,{height:()=>12},[],i=>changed.push(i),profiles)
  profiles.set(id,[0,0,0,1,0,.1])
  graph.regrade(id)
  assert.deepEqual(changed,[0])
  assert.equal(rows[0][3],2,'lowering a wet floor conserves the metre of water above it')
}
const {habitat}=await import('../src/habitat.ts')
const {hullContact}=await import('../src/launch.ts')
const land=new TerrainData(2841,new Float32Array(289*265))
let samples=0,worst=-Infinity
for(const vertical of [true,false]){
 const half=vertical?7936:8704
 for(const axis of vertical?[-8704,-160,8704]:[-7936,148,7936]){
   for(let j=-half;j<=half;j+=4)for(const offset of [-4,0,4]){
     const x=vertical?axis+offset:j,z=vertical?j:axis+offset
     const d=land.height(x,z)-track(x,z).y
     samples++;worst=Math.max(d,worst)
   }
 }
}
console.log({samples,worst})
assert.ok(worst<-.8)
for(const [x,z] of [[14100,4260],[48316,32000]]){
 const original=land.height(x,z)
 for(let n=0;n<13;n++)land.deform(x,z,145,160)
 assert.ok(Math.abs(original-land.height(x,z)-2080)<.01)
 for(let n=0;n<2;n++)land.deform(x,z,145,160)
 assert.ok(Math.abs(original-land.height(x,z)-2112)<.01)
 console.log('excavated',x,z,original-land.height(x,z))
}
const scene=new T.Scene(),lake=()=>6
const caves=caverns(scene,()=>land,lake)
const list=[[0,-1,0,-10000],[0,-2,0,-10000],[1,-2,0,-10000],[4,-2,0,-10000]]
const away=structuredClone(list)
caves.restore(list)
for(let i=0;i<60;i++)caves.flow(.2)
distantFlood(away,land,12,lake)
assert.deepEqual(list,away)
assert.equal(caves.level(6,-7,2),6)
assert.equal(caves.level(18,-7,2),-10000)
assert.ok(caves.exit(new T.Vector3(6,-7,2)))
console.log('connected and sealed',list)
const base=habitat(scene),parts=[]
for(let i=0;i<5;i++)for(let k of [0,1,1,1,4,2])parts.push({x:i*24,y:6,z:0,k,r:Math.max(0,parts.length%6-1),hp:100,open:false})
base.restore(parts)
assert.ok(base.dry(0,7,0)&&base.dry(24,7,0))
base.damage(new T.Vector3(0,6,0),8)
assert.ok(base.dry(0,7,0)&&parts[0].hp>0&&parts[0].hp<100,'partial damage must keep the seal')
base.damage(new T.Vector3(0,6,0),8)
assert.ok(!base.dry(0,7,0)&&base.dry(24,7,0))
console.log('independent rooms',parts.length)
for(const dx of [-300,0,300]){
 for(let z=80;z<=550;z++){
  const pos=new T.Vector3(42+dx,18031,-1780+z)
  if(z>=(dx?150:145))assert.equal(hullContact(pos,dx!==-300,1),false)
  if(z===429)assert.equal(hullContact(pos,dx!==-300,0),true)
 }
}
console.log('open lanes and closed doors')

// A 32 m cliff crosses eight rock layers in just one terrain quad.
// Bore above the quad centre and check the actual rendered triangles.
{
  const scene=new T.Scene()
  const cut=caverns(scene,()=>({height:x=>-140+8*x}),()=>-10000)
  const probe=()=>{
    const indices=new Uint32Array(32*32*6).fill(1)
    cut.cut(0,0,4,indices)
    assert.deepEqual([...indices.slice(0,6)],[0,0,0,0,0,0])
    assert.equal(indices[6],1)
    scene.updateMatrixWorld()
    const hit=y=>new T.Raycaster(new T.Vector3(-1,y,1.25),new T.Vector3(1,0,0)).intersectObjects(scene.children)[0]?.point.x
    assert.equal(hit(-118),4)
    assert.equal(hit(-122),2.25)
    assert.equal(hit(-114),3.25)
    const skin=cut.exterior(0,0)
    function lip(y){
      const r=new T.Ray(new T.Vector3(-1,y,1.25),new T.Vector3(1,0,0))
      for(const [a,b,c] of skin){
        const p=r.intersectTriangle(a,b,c,false,new T.Vector3())
        if(p)return p.x
      }
    }
    assert.equal(lip(-118),undefined,'the back wall cannot support a field rock')
    assert.equal(lip(-122),hit(-122))
    assert.equal(lip(-114),hit(-114))
  }
  const rows=[[0,-30,0,-10000]]
  cut.receive(rows);probe()
  cut.restore(rows);probe()
  console.log('lateral opening, lip and roof match after reload')
}

{
  // A tunnel underneath a tile boundary must cut both 90 m skirts.
  const tunnel=caverns(new T.Scene(),()=>({height:()=>70}),()=>-10000)
  tunnel.restore([[-1,-2,0,-10000],[0,-2,0,-10000]])
  for(const [cx,edge] of [[-1,32],[0,127]]){
    const indices=new Uint32Array(6*(1024+128)).fill(1)
    tunnel.cut(cx,0,4,indices)
    assert(tunnel.detailed(cx,0))
    assert.equal(indices[6*(1024+edge)],0)
    assert.equal(indices[cx?31*6:0],1,'ceiling retained')
  }
  const {network}=await import('../src/cave-water.ts')
  const rows=[[0,0,0,.5],[1,0,0,-10000],[1,-1,0,-10000],[1,-2,0,-10000]]
  const graph=network(rows,{height:()=>20},[])
  for(let t=0;t<40;t++){
    const old=rows[0][3]
    graph.tick(()=>-10000,()=>0)
    assert(rows[0][3]<=old&&rows[0][3]>=old*.79)
    assert.equal(rows[1][3],-10000,'no alternating cap over the shaft')
    assert(Math.abs(rows[0][3]+8+rows[3][3]-.5)<1e-6,'volume conserved')
  }
  console.log('two-sided skirt cut and bounded ledge outflow passed')
}

{
  const {network}=await import('../src/cave-water.ts')
  const ledge=[[0,0,0,3.8],[1,0,0,.01]]
  const flood=network(ledge,{height:()=>20},[])
  for(let i=0;i<24;i++){
    const previous=ledge[0][3]
    flood.tick(()=>-10000,()=>0)
    assert(previous-ledge[0][3]<=.651,'a wet lip still limits the spill')
    assert(Math.abs(ledge[0][3]+ledge[1][3]-3.81)<1e-6)
  }
  assert.equal(ledge[0][3],ledge[1][3])
  const scene=new T.Scene(),water=caverns(scene,()=>({height:()=>20}),()=>-10000)
  const shaft=[[0,-1,0,.1],[0,0,0,-10000]]
  water.receive(shaft)
  const mesh=scene.children.find(c=>c.material.userData.surface===21)
  for(const top of [0,.1]){
    assert(mesh.visible)
    assert.equal(mesh.geometry.drawRange.count,6)
    assert(Math.abs(mesh.geometry.attributes.position.getY(0)-top)<1e-5)
    water.levels(shaft,[1,.1])
  }
  console.log('shallow connections and continuous water surface across layer changes')
}

// A river entering an opened bank has one moving surface, even across
// pressure layers. The visual weld must leave authoritative heads alone.
{
  const {waterSurface}=await import('../src/water-surface.ts')
  const {cell}=await import('../src/flow.ts')
  const group=new T.Group(),scene=new T.Scene(),skin=new T.MeshStandardMaterial()
  const surface=waterSurface(group,skin)
  surface.init({vertex:()=>-3})
  const rows=[[165,0,0,.2],[166,0,0,.4],[166,-2,0,-5]]
  const copy=structuredClone(rows)
  const water=caverns(scene,()=>({height:()=>20,seed:1}),()=>-10000,()=>[],true,skin,surface.inlets)
  water.restore(rows)
  surface.draw(640,0)
  const pool=scene.children.find(o=>o.name==='Flooded passages'&&o.visible)
  assert.equal(pool.material,skin)
  assert(pool.userData.flowing)
  const {index,attributes,drawRange}=pool.geometry
  assert.equal(drawRange.count,18)
  assert.equal(new Set(index.array.slice(0,18)).size,10,'two shared corners, isolated lower passage')
  assert.equal(index.getX(2),index.getX(6))
  assert.equal(index.getX(5),index.getX(7))
  assert(Math.abs(attributes.position.getY(0)-.6)<1e-5)
  assert(attributes.normal.getY(0)>.99)
  assert.deepEqual(rows,copy)
  function owners(){
    let n=0
    for(const {geometry:g} of group.children){
      const p=g.attributes.position
      for(let i=0;i<g.drawRange.count;i+=3){
        let x=0,z=0
        for(let j=i;j<i+3;j++){
          const v=g.index.getX(j)
          x+=p.getX(v);z+=p.getZ(v)
        }
        if(x>660*3&&x<664*3&&z>0&&z<12)n++
      }
    }
    return n
  }
  assert.equal(owners(),0,'river patch yields its quad to the water in the opening')
  water.levels(rows,[0,-10000,1,-10000,2,-10000])
  water.stream(660,0);surface.draw(640,0)
  assert(!pool.visible)
  assert.equal(owners(),2,'draining restores river ownership')
  const shaft=Array.from({length:7},(_,i)=>[165,-7+i,0,-10000])
  const deep=caverns(scene,()=>({height:()=>-3,seed:1}),()=>.6,()=>[],true,skin,surface.inlets)
  deep.restore(shaft.slice(0,-1))
  surface.draw(640,0)
  assert.equal(owners(),2,'a dry tunnel with a solid roof leaves the river intact')
  deep.receive(shaft.slice(-1))
  surface.draw(640,0)
  assert.equal(owners(),0,'a new dry opening cuts the river before the first pressure packet')
  deep.restore(shaft.slice(0,-1))
  surface.draw(640,0)
  assert.equal(owners(),2,'restoring the roof clears the dry opening')
  deep.restore(shaft)
  surface.draw(640,0)
  assert.equal(owners(),0,'a restored dry shaft has no floating surface')
  deep.levels(shaft,[0,-25])
  deep.stream(660,0);surface.draw(640,0)
  assert.equal(owners(),0,'an open deep shaft cannot keep a floating river quad')
  assert.equal(surface.level(cell(660,0)),.6,'the exposed pool still receives river pressure')
  deep.levels(shaft,shaft.flatMap((_,i)=>[i,.6]))
  deep.stream(660,0);surface.draw(640,0)
  assert.equal(owners(),2,'the river rejoins after filling to its sill')
  assert.equal(surface.level(cell(660,0)),.6)
  surface.receive([cell(660,0),6,cell(664,0),1])
  surface.draw(640,0)
  let lip=false
  for(const {geometry:g} of group.children){
    const p=g.attributes.position
    for(let j=0;j<g.drawRange.count;j++){
      const i=g.index.getX(j)
      assert(p.getY(i)>-999&&Number.isFinite(g.attributes.normal.getY(i)))
      if(p.getX(i)===662&&p.getZ(i)===0&&p.getY(i)>.5)lip=true
    }
  }
  assert(lip,'the plunge bows above its chord')
  assert.equal(surface.level(cell(660,0)),3)
  for(let i=0;i<3;i++)surface.draw(-2048,-2048)
  for(const {geometry:g} of group.children)for(let i=0;i<g.drawRange.count;i++)
    assert.equal(Math.abs(g.attributes.position.getX(g.index.getX(i))%4),0,'distant drops return to the base grid')
  // A large vertical jump used to lose the entire bevel on changing tiles.
  surface.receive([cell(660,0),60,cell(664,0),1])
  for(const camera of [640,-2048,640]){
    for(let i=0;i<3;i++)surface.draw(camera,0)
    let crest=-Infinity
    for(const {geometry:g} of group.children)for(let i=0;i<g.drawRange.count;i++){
      const v=g.index.getX(i),p=g.attributes.position
      if(p.getX(v)===662&&p.getZ(v)===0)crest=Math.max(crest,p.getY(v))
    }
    assert(crest>39&&crest<44,'deep lip retains its curved profile across camera changes')
    assert.equal(surface.level(cell(660,0)),57)
  }
  // Replay a family return with the cave map arriving before the river.
  for(const head of [-10000,-25]){
    surface.init({vertex:()=>-3},true)
    const opening=shaft.map(([x,y,z])=>[x,y,z,head])
    deep.restore(opening)
    assert.equal(surface.count(),0)
    surface.prepareRiver(false)
    surface.draw(640,0)
    assert.equal(owners(),0,'late river geometry respects an exposed shaft at '+head)
    assert.equal(surface.level(cell(660,0)),.6)
  }
  surface.dispose()
}
{
  for(const reversed of [true,false]){
    const rows=[[0,-1,0,-1],[0,0,0,-10000],[1,0,0,.17]]
    if(reversed)rows.reverse()
    const scene=new T.Scene(),water=caverns(scene,()=>({height:()=>20}),()=>-10000,()=>[],true)
    water.restore(rows)
    const g=scene.children.find(o=>o.name==='Flooded passages'&&o.visible).geometry
    assert.equal(new Set(g.index.array.slice(0,g.drawRange.count)).size,6,'open lip stays joined in either insertion order')
    water.levels(rows,[1,.1])
    water.stream(0,0)
    assert.equal(g.drawRange.count,18,'an air gap still exposes the lower surface')
    water.levels(rows,[reversed?2:0,.1])
    water.stream(0,0)
    assert.equal(g.drawRange.count,12,'submerged bottom faces retire')
  }
}
{
  const rows=[[-1,0,0,1],[0,0,0,2],[48,0,0,3]]
  const scene=new T.Scene(),water=caverns(scene,()=>({height:()=>20}),()=>-10000,()=>[],true)
  water.restore(rows)
  const pools=scene.children.filter(o=>o.name==='Flooded passages'&&o.visible).map(o=>o.geometry)
  assert.equal(pools.length,3)
  const shared=()=>pools.slice(0,2).map(g=>{
    const a=g.attributes.position
    const i=g.index.array.slice(0,g.drawRange.count).find(i=>a.getX(i)===0&&a.getZ(i)===0)
    return a.getY(i)
  })
  assert.deepEqual(shared(),[1.5,1.5])
  const version=pools[2].attributes.position.version
  water.levels(rows,[0,2]);water.stream(0,0)
  assert.deepEqual(shared(),[2,2])
  assert.equal(pools[2].attributes.position.version,version,'distant pool remains on GPU')
}
console.log('river inlet, shaft, drain, cross-patch weld and curved plunge')

// Two formerly separate excavations meet a dry depression with no river
// slot yet. The very first discharge must become surface volume, flow to
// its neighbour and survive a save. No water may be supplied from outside.
{
  const {network}=await import('../src/cave-water.ts')
  const {basin,cell}=await import('../src/flow.ts')
  const bed=(x,z)=>z===4&&x===4?1:z===4&&x===8?-4:10
  const surface=basin(bed,()=>false)
  const rows=[[0,0,0,3]]
  const graph=network(rows,{height:()=>1},[])
  graph.tick(surface.waterline,surface.exchange)
  assert(Math.abs(surface.wet.get(cell(4,4))+rows[0][3]-3)<1e-9)
  const edges=[]
  surface.step(edges)
  assert(edges.length&&surface.wet.get(cell(8,4))>0,'first spill reaches lower pool')
  const restored=basin(bed,()=>false)
  restored.restore(surface.snapshot())
  for(let i=0;i<60;i++){
    graph.tick(restored.waterline,restored.exchange)
    restored.step()
    const volume=[...restored.wet.values()].reduce((a,b)=>a+b,rows[0][3])
    assert(Math.abs(volume-3)<1e-6,'conserved cave plus surface volume')
  }
  assert.equal(restored.wet.size,2)
  assert.equal(restored.supplied,0)
}
{
  function geometry(rows,height=()=>20){
    const scene=new T.Scene()
    const caves=caverns(scene,()=>({height}),()=>-10000,()=>[],true)
    caves.restore(rows)
    return scene.children.filter(o=>o.name==='Flooded passages'&&o.visible).map(o=>o.geometry)
  }
  // A single water head can exit two or more layers apart after blasting.
  const outlets=[[0,0,0,3.7],[1,-2,0,3.7]]
  const [g]=geometry(outlets,x=>x<4?2:-5)
  assert.equal(new Set(g.index.array.slice(0,g.drawRange.count)).size,6,'no gap over the two sills')
  assert.equal(g.drawRange.count,12)
  const upper=[15,0,0,2.5],lower=[16,-2,0,-6],mouth=[16,0,0,-10000],shaft=[16,-1,0,-10000]
  const count=g=>g.drawRange.count
  const closed=geometry([upper,mouth,lower])
  assert.deepEqual(closed.map(count),[6,6],'no spill through solid rock')
  for(const rows of [[upper,mouth,shaft,lower],[lower,shaft,mouth,upper]]){
    const patches=geometry(rows)
    const falls=patches.filter(g=>count(g)>6)
    assert.equal(falls.length,1,'one patch owns the falling sheet')
    const f=falls[0],p=f.attributes.position
    const sheet=[...f.index.array.slice(6,count(f))]
    assert(sheet.some(i=>p.getX(i)>64&&p.getY(i)<-6),'lands in the receiving pool')
    assert(sheet.some(i=>p.getX(i)===64&&p.getY(i)===2.5),'starts on upper rim')
    assert(sheet.every(i=>Number.isFinite(f.attributes.normal.getY(i))))
  }
}
{
  const {waterSurface}=await import('../src/water-surface.ts')
  const {cell}=await import('../src/flow.ts')
  const scene=new T.Scene(),skin=new T.MeshStandardMaterial()
  const surface=waterSurface(new T.Group(),skin)
  surface.init({vertex:()=>1})
  const caves=caverns(scene,()=>({height:()=>1,seed:1}),(x,z)=>surface.level(cell(x,z)),()=>[],true,skin,surface.inlets)
  caves.restore([[0,0,0,5]])
  const pool=scene.children.find(o=>o.name==='Flooded passages'&&o.visible)
  assert(pool.visible)
  surface.receive([cell(4,4),2])
  caves.stream(0,0)
  assert(!pool.visible,'outside arrival replaces the sill even when pressure stays constant')
  surface.receive([cell(4,4),0])
  caves.stream(0,0)
  assert(pool.visible,'retreat restores the sill')
  surface.dispose()
}
console.log('first discharge, connected sills, open shaft and moving flood front')

// Several vertical openings can share the same surface slot. Their
// simultaneous debits and credits must respect one live water column.
{
  const {network}=await import('../src/cave-water.ts')
  const {basin,cell}=await import('../src/flow.ts')
  const bed=-20,slot=cell(4,4)
  for(const head of [.6,-3]){
    const rows=Array.from({length:6},(_,n)=>[0,n-5,0,head])
    const outside=head===.6?0:.6
    const pool=basin(()=>bed,()=>false)
    pool.restore({version:1,ticks:0,cells:[slot,outside-bed],sources:[]})
    const graph=network(rows,{height:()=>bed},[])
    const total=()=>rows.reduce((v,[,y,,h])=>v+Math.max(0,Math.min(4,h-y*4)),pool.levelAt(4,4)-bed)
    const volume=total()
    for(let t=0;t<40;t++){
      graph.tick(pool.waterline,pool.exchange)
      assert(Math.abs(total()-volume)<1e-6)
      assert(pool.levelAt(4,4)<=.6+1e-6&&pool.levelAt(4,4)>=Math.min(outside,head)-1e-6)
    }
    assert(Math.abs(pool.levelAt(4,4)-(head+outside)/2)<.001)
  }
  // The sampled vertex can be uphill from the centre of a steep cut.
  const high=basin(()=>8,()=>false),rows=[[0,0,0,2]]
  network(rows,{height:()=>1},[]).tick(high.waterline,high.exchange)
  assert.equal(high.wet.size,0)
  assert.equal(rows[0][3],2)
}
console.log('Stacked vents share one surface and cannot discharge uphill')
