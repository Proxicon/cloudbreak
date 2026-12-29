// Offline comparisons only. Read deterministic source geometry, never a save.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {registerHooks,stripTypeScriptTypes} from 'node:module'
import {createIR} from '@gelatin/engine/ir'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {createCdlodTerrain} from '@gelatin/engine/world/terrain'
import {buildMeshletHierarchy,evaluateMeshletCutCPU} from '@gelatin/engine/meshlet'
import {giantGeometry} from '../src/asteroid-contact.js'
import {fields} from '../src/asteroids.js'
import {upperDeck} from '../src/deck.ts'

// Resolve extensionless imports in the same terrain modules Vite builds.
const hooks=registerHooks({
  resolve(s,ctx,next){
    if(ctx.parentURL?.endsWith('.ts')&&s.startsWith('.')&&!/\.[jt]s$/.test(s))s+='.ts'
    return next(s,ctx)
  },
  load(url,ctx,next){
    if(!url.endsWith('.ts'))return next(url,ctx)
    const source=stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})
    return {format:'module',shortCircuit:true,source}
  }
})
const {TerrainData}=await import('../src/terrain-data.ts')
hooks.deregister()

// Feed the same 4 m vertices to both interpolators. Cell centres lie on
// Cloudbreak's triangle diagonal and reveal the error between vertices.
const land=new TerrainData(2841,new Float32Array(289*265))
for(const phase of ['uncut','excavated']){
  if(phase==='excavated')land.deform(192,320,31,75)
  const tile=createCdlodTerrain(null,{worldSize:128,origin:[128,256],tileResolution:33,
    lodLevels:1,heightSource:(x,z)=>land.height(x,z)})
  try{
    assert.equal(tile.update([192,1,320]).residentTiles,1)
    const delta=[]
    for(let z=258;z<384;z+=4)for(let x=130;x<256;x+=4)
      delta.push(Math.abs(tile.getHeightAt(x,z)-land.height(x,z)))
    assert(delta.every(Number.isFinite))
    delta.sort((a,b)=>a-b)
    console.log('Height difference in metres',phase,{samples:delta.length,p95:delta[Math.floor(delta.length*.95)],max:delta.at(-1)})
  }finally{tile.dispose()}
}

// Evaluate the CPU selection for an uncut Home giant. No material, shadow
// or GPU cost is implied by the number of triangles surviving this cut.
const body=fields(0)[0].rocks[0]
const shell=giantGeometry(body.seed)
// Compare isolated faces with shared positions. Do not weld the real art,
// which also carries deliberate normal and colour discontinuities.
for(const geo of [shell,mergeVertices(shell,1e-6)]){
  const positions=geo.attributes.position.array
  const indices=geo.index?.array??Uint32Array.from({length:positions.length/3},(_,i)=>i)
  const asset=buildMeshletHierarchy({positions,indices})
  for(const distance of [500,2000,20000]){
    const camera={eye:[0,0,distance],target:[0,0,0],near:1,far:50000,fovDeg:64,width:1280,height:720}
    const {lod0Triangles,visibleTriangles}=evaluateMeshletCutCPU(asset,[{scale:[body.r,body.r,body.r]}],camera,{errorThresholdPx:1.5})
    assert.equal(lod0Triangles,indices.length/3)
    assert(visibleTriangles>0)
    console.log('Meshlet cut',{shared:!!geo.index,distance,lod0Triangles,visibleTriangles})
  }
  geo.dispose()
}

// Give the CLI and stdio MCP a small IR scene with the real deck footprint
// in a local frame. Only this fixture uses a 25 cm slab and no fittings.
if(process.env.WWQA){
  const {minX,maxX,minZ,maxZ}=upperDeck
  const ir=createIR({
    base:{gallery:{generator:'bevelBox',version:'1.0.0',isGround:true,
      params:{width:maxX-minX,height:.25,length:maxZ-minZ},pos:[(minX+maxX)/2,-.125,(minZ+maxZ)/2]}},
    meta:{environment:'coastal',camera:{eye:[-18,26,40],target:[-18,0,0],fovDeg:55}}
  })
  mkdirSync(process.env.WWQA,{recursive:true})
  writeFileSync(join(process.env.WWQA,'gallery.ir.json'),JSON.stringify(ir,null,2))
}
