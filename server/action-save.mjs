// The last completed water checkpoint owns the large grids and their
// matching pressure heads. Between checkpoints, commit the current game
// state and the terrain appended since the last worker acknowledgement.
export function cursors(state){
  const result={}
  for(const p of Object.values(state.planets)){
    result[p.id]={pool:p.poolRev??0,edits:p.changes.length,cells:p.caves?.length??0,grades:p.ramps?.length??0}
  }
  return result
}

export function actionSave(game,base){
  const planets={}
  for(const [id,w] of game.land){
    // A pump couples the small cargo row to the hydraulic stores. Until a
    // matching worker checkpoint is durable, save that planet atomically.
    // This also covers restored cave cells whose old indices no longer exist.
    // Inferno always commits current basalt with its mining rewards. Its
    // imported water and cave heads must also come from that same instant.
    if((w.p.poolRev??0)!==(base[id]?.pool??0)||id===4&&w.p.poolRev){
      w.snapshot()
      planets[id]={...w.p,pairedWater:true}
      continue
    }
    const {flood,streams,fluids,caves,changes,ramps,...p}=w.p
    const {edits=0,cells=0,grades=0}=base[id]??{}
    p.offset={edits,cells}
    p.changes=changes.slice(edits)
    if(caves)p.caves=caves.slice(cells)
    if(ramps)p.ramps=ramps.slice(grades)
    // Inferno's mineable layers are part of the reward, not just water.
    if(id===4)p.fluids=w.local.save()
    planets[id]=p
  }
  return {...game.s,planets}
}

// A full checkpoint can commit between capture and delivery of the
// worker's acknowledgement. Skip any overlap using absolute row indices.
// Grades are upserts by cell because checkpoints compact repeated grades.
function append(previous=[],offset,tail=[]){
  const skip=previous.length-offset
  if(!Number.isSafeInteger(offset)||offset<0||skip<0||skip>tail.length)throw Error('Invalid action save offset')
  for(let i=skip;i<tail.length;i++)previous.push(tail[i])
  return previous
}

export function lastGrades(grades){
  const latest=new Map()
  for(const g of grades)latest.set((g[0]*160001+g[2])*160001+g[1],g)
  return latest.size<grades.length?[...latest.values()]:grades
}

export function recoverActions(base,state){
  if(base.id!==state.id||state.tick<base.tick)throw Error('Invalid action save world')
  for(const old of Object.values(base.planets)){
    if(state.planets[old.id]?.seed!==old.seed)throw Error('Invalid action save planet')
  }
  for(const p of Object.values(state.planets)){
    if(p.pairedWater){delete p.pairedWater;continue}
    const old=base.planets[p.id]??{}
    const through=old.changes?.length??0
    p.changes=append(old.changes,p.offset.edits,p.changes)
    const priorCells=old.caves?.length??0
    if(old.caves||p.caves)p.caves=append(old.caves,p.offset.cells,p.caves)
    if(old.ramps||p.ramps)p.ramps=lastGrades([...(old.ramps??[]),...(p.ramps??[])])
    delete p.offset
    if(p.id!==4){
      for(const key of ['flood','streams','fluids'])if(old[key])p[key]=old[key]
      // Keep the dam controls and lock occupants from the action, but
      // roll the water budget back with the streams that supplied it.
      if(old.hydro)for(const key of ['ticks','acc','entered','stored','spill','wave','exited'])p.hydro[key]=old.hydro[key]
      // A later pressure transfer must not appear both in its original
      // reservoir and a freshly mined cell or room. All bores start dry.
      for(let i=priorCells;i<p.caves?.length;i++)p.caves[i][3]=-10000
      if(p.modules?.length){
        const fill=new Map(old.modules?.map(m=>[m.uid,m.fill]))
        for(const m of p.modules)if(m.k===0||m.k===6)m.fill=fill.get(m.uid)
      }
      if(through<p.changes.length)p.waterEditsThrough=through
    }
  }
  return state
}
