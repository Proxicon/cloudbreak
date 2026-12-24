// Cave pressure can refer to the previous layout. Apply complete updates in
// order, discarding unfinished fragments when a map or altitude resets them.
export function receiveWater(){
  let pending=''
  return (frame,pilot)=>{
    if(frame.map&&frame.editOffset===undefined||pilot.y>=6000)pending=''
    if(!frame.waterPart)return
    pending+=frame.waterPart
    if(frame.waterEnd){
      Object.assign(frame,JSON.parse(pending))
      pending=''
    }
  }
}
