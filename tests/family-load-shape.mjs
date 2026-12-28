// Optional numerical workload for the four-pilot loopback run. This is
// deliberately not a save importer. The test always creates its own
// accounts, fleet, shelter identities, inventory and empty checkpoint.
// Format: {"tick":4500,"0":{"seed":2841,"changes":[],"caves":{"runs":[]}}}
// Optional numeric planet keys 2 and 6 use the same schema. Pass unmodified
// drift and volume fields on numerical erosion edits. Caves accept either
// checkpoint runs or plain [x,y,z,head] rows. No string values are valid.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {isAbsolute} from 'node:path'
import {unpackCaves} from '../server/cave-runs.mjs'

const fields=new Set(['seed','flood','changes','geology','caves','fluids','ice','ramps','streams','hydro','gradeVersion','modules'])
const reserved=new Set(['__proto__','constructor','prototype','id','name','owner','pilot','cookie','pin','token','password'])
function numerical(value){
  if(value==null||typeof value==='boolean'||Number.isFinite(value))return
  if(Array.isArray(value)){
    for(const v of value)numerical(v)
    return
  }
  if(typeof value!=='object')throw Error('Expected only numerical hydrology data')
  for(const k of Object.keys(value)){
    if(reserved.has(k))throw Error('Unexpected field in hydrology data')
    numerical(value[k])
  }
}

export function readShape(path,s){
  assert(isAbsolute(path),'LOAD_SHAPE must be an absolute path')
  let data
  try{data=JSON.parse(readFileSync(path,'utf8'))}catch{throw Error('Could not load the numerical fixture')}
  assert(data?.[0]&&Object.keys(data).every(k=>['0','2','6','tick'].includes(k)),'Expected planet 0 with optional 2, 6 and tick')
  numerical(data)
  if(data.tick!=null){
    assert(Number.isSafeInteger(data.tick)&&data.tick>=0)
    s.tick=data.tick
  }
  delete data.tick
  for(const [key,p] of Object.entries(data)){
    const id=Number(key)
    assert(Object.keys(p).every(k=>fields.has(k)),'Unexpected planet fixture field')
    for(const k of Object.keys(p))if(p[k]==null)delete p[k]
    assert(Number.isSafeInteger(p.seed)&&(id===0?p.seed===2841:-p.seed%10===id),'Wrong planet seed')
    // Let the standard base migration allocate IDs for these modules.
    const world=s.planets[id]??={id,seed:p.seed,changes:[],buildings:[],ice:structuredClone(s.planets[0].ice),revision:0}
    if(p.modules){
      // No material or owner strings in a numerical snapshot. The
      // generated module has the standard 100 HP limit.
      world.modules=p.modules.map(m=>({...m,hp:Math.min(m.hp??100,100)}))
      delete p.modules
    }
  }
  // Hydrate once in the running test game before its first simulation
  // turn. Avoid serialising millions of cells once per disposable login.
  return g=>{
    const counts={}
    for(const [key,input] of Object.entries(data)){
      const id=Number(key),planet=g.s.planets[id]
      assert(!g.world(id).solver)
      const rows=input.caves?.runs?unpackCaves(input.caves.runs):input.caves??[]
      delete input.caves
      // Reserve only the test tunnel and its one-cell boundary. Keep all
      // unrelated excavations in their original order and world positions.
      const outside=([x,,z])=>x<157||x>163||z<895||z>947
      const caves=id===0?rows.filter(outside):rows
      if(id===0&&input.ramps)input.ramps=input.ramps.filter(outside)
      Object.assign(planet,input,{caves,prospect:{seed:input.seed,trees:[],ore:[]}})
      g.addLand(planet)
      const w=g.world(id)
      counts[id]={rows:caves.length,removed:rows.length-caves.length,edits:planet.changes.length,
        drift:planet.changes.filter(e=>e.drift).length,geology:planet.geology.version,
        grades:planet.ramps?.length??0,modules:planet.modules?.length??0,shore:w.local.water.size,flood:w.flow?.wetCount??0}
      delete data[key]
    }
    return counts
  }
}
