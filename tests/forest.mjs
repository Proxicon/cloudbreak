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
const {forestTile}=await import('../src/forest.ts')
const {islandGroves}=await import('../src/coast.ts')
const THREE=await import('three')
const {TerrainData,key,track,riverX,shore,biome}=await import('../src/terrain-data.ts')
const {radii}=await import('../src/globe.ts')
const create=seed=>new TerrainData(seed,new Float32Array(289*265))
const empty=new Set()

function area(land,cx,cz,span=2,cleared=empty){
  const trees=[]
  for(let i=cx-span;i<=cx+span;i++)for(let j=cz-span;j<=cz+span;j++){
    for(const tree of forestTile(land,i,j,cleared)){
      assert.equal(Math.floor(tree.x/128),i)
      assert.equal(Math.floor(tree.z/128),j)
      assert.ok(Math.abs(tree.y-land.height(tree.x,tree.z))<1e-6,tree.key)
      trees.push(tree)
    }
  }
  assert.equal(new Set(trees.map(t=>t.key)).size,trees.length)
  return trees
}

test('real terrain supports distinct mixes in all eleven habitats',()=>{
  const home=create(2841),islands=create(-106)
  const trees=[
    ...area(home,-5,1),...area(home,12,-26),...area(home,18,27),...area(home,5,-9),
    ...area(create(-103),6,-3),...area(create(-105),7,5),
    ...area(islands,7,14),...area(islands,7,-23)
  ]
  const habitats=Map.groupBy(trees,t=>t.habitat)
  const expected={
    woodland:'oak beech birch scotsPine',bank:'sycamore cypress riverGum',ridge:'spruce fir larch',
    grassland:'burOak camelThorn marula',coast:'pohutukawa stonePine datePalm',
    luminaRidge:'fanPine fanTree dragon',hollow:'willow jacaranda cedar',
    canopy:'kapok rainbowGum fig',shelter:'banyan loopRoot poinciana',
    islandRim:'seaGrape coconut almond',islandCore:'breadfruit almond royalPalm'
  }
  assert.equal(habitats.size,11)
  for(const [h,list] of Object.entries(expected)){
    const group=habitats.get(h)
    assert.deepEqual(new Set(group.map(t=>t.species)),new Set(list.split(' ')),h)
    assert.ok(group.some(t=>t.landmark)&&group.some(t=>!t.landmark),h)
    assert.ok(group.every(t=>t.height>t.crown&&t.crown>t.trunk&&t.trunk>0))
    assert.ok(group.every(t=>Number.isSafeInteger(t.seed)&&Number.isFinite(t.yaw)))
  }
  for(const t of trees){
    if(t.key.startsWith('0:')){
      assert.notEqual(biome(t.x,t.z),'Desert valley')
      assert.ok(track(t.x,t.z).d>=20)
      assert.ok(Math.abs(t.x-155)>=80&&Math.abs(t.z-65)>=80)
      assert.ok(Math.abs(t.x-riverX(t.z))>=45)
      if(t.habitat==='bank'){
        if(biome(t.x,t.z)==='Beacon Reservoir')assert.ok(t.y>22)
        else assert.ok(Math.abs(Math.sin(t.z/260))>=.36)
      }
      if(t.habitat==='coast')assert.ok(t.z<shore(t.x)-20||t.z>shore(t.x)+190)
    }
    if(t.key.startsWith('6:'))assert.ok(t.y>10&&Math.abs(t.x-42)>185)
  }
  for(const cz of [14,-23])assert.ok(forestTile(islands,7,cz,empty).length>0)
})

test('ridge roots avoid basalt reaching from the adjacent tile, even before it streams',()=>{
  const land=create(2841),trees=forestTile(land,12,-26,empty)
  // The old larch stood just east of x=1536. The offending rock belongs to
  // the western tile, so check against its actual triangles independently.
  const x=1538.4,z=-3231.3
  assert.ok(!trees.some(t=>Math.hypot(t.x-x,t.z-z)<1))
  const group=new THREE.Group()
  islandGroves()(group,11,-26,true,(x,z)=>land.height(x,z),empty)
  const rock=group.getObjectByName('Gorge basalt')
  const ray=new THREE.Raycaster()
  function overhead(x,z){
    ray.set(new THREE.Vector3(x,land.height(x,z)+80,z),new THREE.Vector3(0,-1,0))
    return ray.intersectObject(rock).some(h=>h.distance<80)
  }
  assert.ok(overhead(x,z))
  const stand=trees.concat(forestTile(land,12,-25,empty))
  assert.ok(stand.some(t=>t.cell==='387,-797')&&stand.every(t=>!overhead(t.x,t.z)))
  assert.deepEqual(forestTile(land,12,-26,new Set(['383,-808'])),trees)
})

test('barren worlds, the launch shelf, dive route, sand and submerged islands stay clear',()=>{
  for(const seed of [-101,-102,-104])assert.equal(area(create(seed),20,0,1).length,0)
  const sea=create(-106)
  for(const cz of [0,1,2,6,13])assert.equal(forestTile(sea,0,cz,empty).length,0)
  for(const level of [-12,0,8,10]){
    sea.vertex=()=>level
    assert.equal(forestTile(sea,7,14,empty).length,0)
  }
  sea.vertex=()=>28
  assert.ok(forestTile(sea,7,14,empty).length>0)
})

test('neighbouring trunks stay separate across the central frontier transition',()=>{
  for(const seed of [-103,-105]){
    const land=create(seed)
    const left=forestTile(land,16,0,empty),right=forestTile(land,17,0,empty)
    assert.ok(left.length>0&&right.length>0)
    const again=create(seed)
    assert.deepEqual(forestTile(again,17,0,empty),right)
    assert.deepEqual(forestTile(again,16,0,empty),left)
    const trees=area(land,16,0,1)
    let overlap=false
    for(const [i,t] of trees.entries())for(let j=0;j<i;j++){
      const neighbour=trees[j],d=Math.hypot(t.x-neighbour.x,t.z-neighbour.z)
      assert.ok(d>=t.trunk+neighbour.trunk)
      if(d<t.crown+neighbour.crown)overlap=true
    }
    assert.ok(overlap)
  }
})

test('a cleared cell with two separate identities removes both without replacing neighbours',()=>{
  const land=create(2841),all=forestTile(land,-5,1,empty),cell='-152,47'
  const inCell=t=>key(Math.floor(t.x/4),Math.floor(t.z/4))===cell
  const pair=all.filter(inCell)
  assert.equal(pair.length,2)
  assert.notEqual(pair[0].key,pair[1].key)
  assert.deepEqual(forestTile(land,-5,1,new Set([cell])),all.filter(t=>!inCell(t)))
  assert.deepEqual(forestTile(create(2841),-5,1,new Set([cell])),all.filter(t=>!inCell(t)))
})

test('openings, structures and edits suppress affected roots in a replay',()=>{
  const land=create(-105),initial=forestTile(land,7,5,empty)
  const root=initial.find(t=>t.trunk>1.5)
  assert.ok(root)
  const blocked=(x,z,r)=>Math.hypot(x-root.x,z-root.z)<r
  const reserved=forestTile(land,7,5,empty,blocked)
  assert.ok(reserved.length<initial.length&&!reserved.some(t=>t.key===root.key))
  const opened=(x,z)=>Math.hypot(x-root.x-root.trunk,z-root.z)<.1
  assert.ok(!forestTile(land,7,5,empty,opened).some(t=>t.key===root.key))
  land.deform(root.x,root.z,12,15)
  const cut=forestTile(land,7,5,empty)
  assert.ok(!cut.some(t=>t.key===root.key))
  assert.deepEqual(cut,initial.filter(t=>cut.some(other=>other.key===t.key)))
  const replay=create(-105)
  replay.edits=structuredClone(land.edits)
  assert.deepEqual(forestTile(replay,7,5,empty),cut)
})

test('longitude copies and reflected latitude charts retain canonical tree identities',()=>{
  const land=create(-103),half=Math.round(Math.PI*radii[3])
  const first=area(land,Math.floor(half/128)-1,1,0)
  const polar=area(land,5,Math.floor(half/256)-1,0)
  assert.ok(first.length>0&&polar.length>0)
  for(const [group,flip] of [[first,false],[polar,true]]){
    const x=group[0].x-(flip?half:2*half),z=flip?half-group[0].z:group[0].z
    const other=area(land,Math.floor(x/128),Math.floor(z/128),1)
    const cleared=new Set([group[0].cell])
    assert.ok(!forestTile(land,Math.floor(x/128),Math.floor(z/128),cleared).some(t=>t.key===group[0].key))
    for(const t of group){
      const copy=other.find(o=>o.key===t.key)
      assert.ok(copy,t.key)
      assert.equal(copy.cell,t.cell)
      assert.equal(copy.seed,t.seed)
      assert.equal(copy.species,t.species)
      assert.ok(Math.abs(copy.x-t.x+(flip?half:2*half))<1e-6)
      assert.ok(Math.abs(copy.z-(flip?half-t.z:t.z))<1e-6)
    }
  }
})
