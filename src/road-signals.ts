// A single number accompanies the vehicle pose. The override belongs to
// one drive, never to the vehicle's saved configuration or the pilot's torch.
export const headlights=1, braking=2, reversing=4, driving=8, manual=16, roofFlood=32
export function autoLights(hour:number,covered:boolean){
  return covered||hour<6.75||hour>=17.25
}
export function signals(on:boolean,override:number|undefined,motion:number){
  return driving|motion|(override===undefined?(on?headlights:0):manual|override)
}
export function nextBeam(bits:number){
  if(bits&roofFlood)return 0
  return bits&headlights?headlights|roofFlood:headlights
}
export function roadMotion(speed:number,throttle:number,brake:boolean){
  if(brake||throttle*speed<-.03)return braking
  return throttle<0&&speed<-.03?reversing:0
}

// Station arrivals can land and clear the route in a single step. Remember
// that edge long enough to light the rear even on an empty summoned train.
export function trainStops(){
  let previous=0,brakeUntil=0,wasAutomatic=false,hadDriver=false
  return (now:number,speed:number,automatic:boolean,occupied:boolean)=>{
    const moving=Math.abs(speed),decelerating=Math.abs(previous)>moving+.01
    if(wasAutomatic&&decelerating&&moving===0)brakeUntil=now+.65
    if(occupied!==hadDriver)brakeUntil=0
    hadDriver=occupied
    wasAutomatic=automatic
    previous=speed
    if(moving)brakeUntil=0
    if(now<brakeUntil||automatic&&decelerating)return braking
    if(!occupied&&!automatic)return 0
    return speed<-.03?reversing:0
  }
}
