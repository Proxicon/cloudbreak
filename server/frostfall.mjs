import {cell} from '../src/planet-fluids.js'

// Older Frostfall checkpoints used the same 4 m rows for snow observations
// and finite water. Run once on the validated store, before worker mirrors
// or viewer baselines exist. Never change a terrain, cave or ice edit.
export function retireSnowGrid(local,record){
  const keep=new Set()
  for(const [x,,z] of record.caves??[])keep.add(cell(x*4,z*4))
  for(const [x,,z] of record.ramps??[])keep.add(cell(x*4,z*4))
  function protect(x,z,r){
    for(let i=Math.floor((x-r)/4);i<=(x+r)/4;i++)
      for(let j=Math.floor((z-r)/4);j<=(z+r)/4;j++){
        const [a,b]=local.wrap(i*4+2,j*4+2)
        keep.add(cell(a,b))
      }
  }
  for(const e of record.changes)protect(e.x,e.z,e.radius+4)
  for(const m of record.modules??[])protect(m.x,m.z,12)
  for(const m of record.buildings??[])protect(m.x,m.z,12)

  // Keep the full offshore solver, including temporarily dry sea beds.
  // On undisturbed uplands keep standing ponds, not a thin film running
  // down an exposed slope. Inspect all four faces before removing any row.
  const offsets=[[4,0],[-4,0],[0,4],[0,-4]]
  for(const [id,c] of local.water){
    if(keep.has(id)||c.lid)continue
    if(c.bed<.6||c.sea){keep.add(id);continue}
    if(c.h<.02)continue
    const held=offsets.every(([dx,dz])=>{
      const [x,z]=local.wrap(c.x+dx,c.z+dz),b=local.lookup(x,z)
      const level=b?b.bed+(b.lid?0:b.h):local.land.height(x,z)
      return level>=c.bed+c.h-.02
    })
    if(held)keep.add(id)
  }
  let retired=0
  for(const [id,c] of local.water){
    if(!keep.has(id)){
      retired+=c.pack+c.h
      local.water.delete(id)
    }else if(c.lid){
      // Stored water above solid ice was never accessible to players.
      // Keep the bed and snow so a later breach opens the correct column.
      retired+=c.h
      c.h=c.foam=c.wet=c.e=c.s=c.north=c.west=c.u=c.v=0
    }
  }
  local.output+=16*retired
}
