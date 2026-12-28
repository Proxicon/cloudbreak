import {createWeather,presets} from '../vendor/allweatherjs/weather.js'

import {climates,forecast} from './regions.js'
import {fronts} from './fronts.js'
import {dustDevils} from './dust.js'
// Weather drives the visible cloud deck. The planet clock and wind controls
// still belong to the game. Do not run a second sun, audio or lightning loop.
const skies:Array<[keyof typeof presets,number]>=[
 ['fair',0xfffbf4],['clear',0xffcd9d],['snow',0xd3e7ff],
 ['fair',0xc7ceff],['cloudy',0xe3a691],['drizzle',0xd4f2df],['rain',0xbad9ff]
]
export function climate(scene:import('three').Scene){
 let seed:number,model:ReturnType<typeof createWeather>
 const air=scene.userData.atmosphere={
  x:0,z:0,cover:.42,fog:0,tint:0xffffff,time:0,flash:0,planet:0,radius:53000,seed:0,
  devils:[] as ReturnType<typeof dustDevils>,wind:1,daylight:1,
  base:510,top:860,form:.75,layout:climates[0],heating:0,dawn:0,sourceY:0,name:'fair',
  ...fronts(0,53000,0,0,0)
 }
 return (world:number,id:number,hour:number,dt:number,wind:number,t=air.time+dt,x=0,z=0,radius=53000,reduced=false,advection?:number)=>{
  const [name,tint]=skies[id]??skies[0]
  if(seed!==world){
   seed=world
   model=createWeather({seed,preset:name,timeScale:0,flashes:false,direction:230+id*37})
   air.tint=tint
  }
  const profile=presets[name] as Record<string,number>
  // A gradual diurnal cycle keeps each world's prevailing conditions.
  const wave=Math.sin(hour*Math.PI/12+id*1.7)
  model.set({clouds:profile.clouds+.095*wave,speed:profile.speed*(1+.19*wave)})
  model.setHour(hour)
  const s=model.update(Math.min(.5,Math.max(0,dt))*wind)
  if(advection===undefined){air.x=s.flow.x;air.z=s.flow.z}
  else{
   // Join the same moving cloud bank even after a late family connection.
   const bearing=(230+id*37)*Math.PI/180
   const travel=advection*profile.speed*1.531
   air.x=-Math.sin(bearing)*travel;air.z=Math.cos(bearing)*travel
  }
  const local=fronts(world,radius,x,z,t,wind,true)
  const dawn=Math.max(0,1-Math.abs(hour-6)/2.5)
  Object.assign(air,local,{seed:world,radius,planet:id,layout:climates[id],heating:.06*wave,dawn})
  air.time=t
  air.wind=id===7?0:wind
  air.daylight=Math.min(1,Math.max(.09,(Math.sin((hour-6)*Math.PI/12)+.16)*1.6))
  if(id===1)air.devils=dustDevils(local.near,t,wind)
  else air.devils.length=0
  // Keep a little scattered light in the sky. The bolt and its cloud
  // provide the local illumination, independent of the solar clock.
  if(reduced)air.strike=null
  air.sourceY=air.layout[0]+.32*air.layout[1]
  air.flash=.14*(air.strike?.charge??0)
  Object.assign(air,forecast(air,x,z))
  if(id===7)air.fog=0
  return air
 }
}
