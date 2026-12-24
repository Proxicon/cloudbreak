// WebSocket delivery is ordered. Compare serialized vehicles, not references
// to the live simulation, where seats, cargo and tasks can change in place.
export function fleetLink(){
  let ids=[],last=[]
  return (frame,reset)=>{
    const fleet=frame.fleet
    const full=reset||ids.length!==fleet.length||fleet.some((v,i)=>v.id!==ids[i])
    const next=fleet.map(v=>JSON.stringify(v))
    if(full)ids=fleet.map(v=>v.id)
    else{
      const changes=[]
      for(let i=0;i<next.length;i++)if(next[i]!==last[i])changes.push(i,fleet[i])
      delete frame.fleet
      if(changes.length)frame.fleetChanges=changes
    }
    last=next
  }
}

export function receiveFleet(frame,previous){
  if(frame.fleet)return true
  if(!previous||previous.planet!==frame.planet)return false
  const changes=frame.fleetChanges
  if(!changes){frame.fleet=previous.fleet;return true}
  const fleet=previous.fleet.slice()
  for(let i=0;i<changes.length;i+=2){
    const slot=changes[i],v=changes[i+1]
    if(fleet[slot]?.id!==v.id)return false
    fleet[slot]=v
  }
  frame.fleet=fleet
  return true
}
