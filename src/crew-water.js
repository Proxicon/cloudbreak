// Start the pressure map while the orbital surface is still opaque. The
// fastest assisted approach has only ~81 ms between 6 km and the fade.
export const localWaterCeiling=8000

// The wire is ordered. Receiving a fragment releases its byte allowance,
// not the complete pressure layout. Reject a missing base before rendering.
export function receiveWater(){
  let pending='',version,index=0,applied=0,local=0
  return (frame,pilot)=>{
    if(frame.streamReset||frame.map&&frame.editOffset===undefined||pilot.y>=localWaterCeiling){
      pending='';version=undefined;index=applied=local=0
    }
    if(frame.waterDiscard){pending='';version=undefined;index=0}
    if(frame.waterBase!==undefined&&frame.waterBase!==applied||
       frame.fluidBase!==undefined&&frame.fluidBase!==local)return false
    if(frame.waterPart){
      if(frame.waterIndex!==undefined){
        if(!index)version=frame.waterVersion
        if(index!==frame.waterIndex||frame.waterVersion!==version)return false
        index++
      }
      if(pending.length+frame.waterPart.length>32*1024*1024)return false
      pending+=frame.waterPart
      if(frame.waterEnd){
        let data
        try{data=JSON.parse(pending)}catch{return false}
        if(version!==undefined&&data.waterVersion!==version||!Array.isArray(data.waterHeads))return false
        Object.assign(frame,data)
        pending='';version=undefined;index=0
      }
    }else if(pending&&frame.waterHeads)return false
    if(frame.waterUpdate&&(!frame.waterPart||frame.waterEnd))applied=frame.waterUpdate
    if(frame.fluidUpdate)local=frame.fluidUpdate
    return {applied,local}
  }
}
