// Planet time is anchored to authoritative 20 Hz ticks. Three quarters
// of each orbit are daylight. Keep the sun moving smoothly at the horizon.
export const morning={hour:9,tick:0,cycle:120,paused:false,wind:1}
const wrap=h=>(h%24+24)%24
// A sinusoidal correction slows the sky at noon and speeds it up at
// midnight. Invert the strictly increasing time curve by bisection.
function phase(hour){
  return hour-3*Math.sin(hour*Math.PI/12)
}
export function hourAt(sky=morning,tick){
  if(sky.paused||tick===sky.tick)return sky.hour
  const p=wrap(phase(sky.hour)+24*(tick-sky.tick)/(1200*sky.cycle))
  let lo=0,hi=24
  for(let i=0;i<25;i++){
    const mid=(lo+hi)/2
    if(phase(mid)<p)lo=mid
    else hi=mid
  }
  return (lo+hi)/2
}
export const choices={hour:[6.5,12,17.75,0],cycle:[60,120,240],wind:[0,1,2],paused:[true,false]}
// Preserve the distance already travelled when changing wind at a shared tick.
export function windTime(sky,tick){
  return ((sky.windTicks??sky.tick)+(tick-sky.tick)*sky.wind)*.05
}
export function adjustSky(sky=morning,tick,key,value){
  if(typeof key!=='string'||!Object.hasOwn(choices,key)||!choices[key].includes(value))throw Error('Unknown sky setting')
  return {...sky,hour:hourAt(sky,tick),windTicks:Math.round(windTime(sky,tick)*20),tick,[key]:value}
}
