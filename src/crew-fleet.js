// WebSocket delivery is ordered. Compare serialized vehicles, not references
// to the live simulation, where seats, cargo and tasks can change in place.
export function fleetLink(){
  let ids=[],last=[]
  return (frame,reset,sharedWire)=>{
    const fleet=frame.fleet
    const full=reset||ids.length!==fleet.length||fleet.some((v,i)=>v.id!==ids[i])
    const next=sharedWire??fleet.map(v=>JSON.stringify(v))
    if(full)ids=fleet.map(v=>v.id)
    else{
      const changes=[],patches=[]
      // On a held cut, leave room for the rock and water deltas. Patch
      // changed fields only against the exact last transmitted vehicle.
      // A missing field needs a full replacement (undock, release, etc).
      const patch=frame.cutters?.length>0
      for(let i=0;i<next.length;i++)if(next[i]!==last[i]){
        if(patch){
          const prior=JSON.parse(last[i]),current=JSON.parse(next[i])
          if(Object.keys(prior).every(k=>Object.hasOwn(current,k))){
            const fields={}
            for(const [k,v] of Object.entries(current))
              if(v!==prior[k]&&(typeof v!=='object'||JSON.stringify(v)!==JSON.stringify(prior[k])))fields[k]=v
            patches.push(i,current.id,fields)
            continue
          }
        }
        changes.push(i,fleet[i])
      }
      if(patches.length)frame.fleetPatches=patches
      delete frame.fleet
      if(changes.length)frame.fleetChanges=changes
    }
    last=next
  }
}

export function receiveFleet(frame,previous){
  if(frame.fleet)return true
  if(!previous||previous.planet!==frame.planet)return false
  const changes=frame.fleetChanges||[],patches=frame.fleetPatches||[]
  if(!changes.length&&!patches.length){frame.fleet=previous.fleet;return true}
  const fleet=previous.fleet.slice()
  for(let i=0;i<changes.length;i+=2){
    const slot=changes[i],v=changes[i+1]
    if(fleet[slot]?.id!==v.id)return false
    fleet[slot]=v
  }
  for(let i=0;i<patches.length;i+=3){
    const slot=patches[i]
    if(fleet[slot]?.id!==patches[i+1])return false
    fleet[slot]={...fleet[slot],...patches[i+2]}
  }
  frame.fleet=fleet
  return true
}
