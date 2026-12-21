// Water pressure is common to thousands of cells in a connected basin.
// Send the membership once, then only the changing levels. A new layout
// (including an empty one) atomically replaces the last on this socket.
export function waterLink(){
  let revision=-1,x=Infinity,z=Infinity,tick=-Infinity
  let previous=[],levels=[]
  return (f,land,pilot)=>{
    if(f.tick-tick<10||!land.wetRows.size)return
    if(revision===land.wetRevision&&Math.abs(pilot.x-x)<=256&&Math.abs(pilot.z-z)<=256)return
    revision=land.wetRevision;x=pilot.x;z=pilot.z;tick=f.tick
    const groups=new Map(),runs=[],heads=[]
    for(const i of land.wetRows){
      const row=land.p.caves[i]
      if(Math.abs(4*row[0]-x)>1600||Math.abs(4*row[2]-z)>1600)continue
      const h=row[3]
      let id=groups.get(h)
      if(id===undefined){id=heads.length;groups.set(h,id);heads.push(h)}
      const n=runs.length
      if(n&&runs[n-1]===id&&runs[n-3]+runs[n-2]===i)runs[n-2]++
      else runs.push(i,1,id)
    }
    if(runs.length!==previous.length||runs.some((v,i)=>v!==previous[i])){
      f.waterRuns=previous=runs
    }else if(heads.every((v,i)=>v===levels[i]))return
    f.waterHeads=levels=heads
  }
}
