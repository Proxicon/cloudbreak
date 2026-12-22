import {createWeather,presets} from '../vendor/allweatherjs/weather.js'

// Weather drives the visible cloud deck. The planet clock and wind controls
// still belong to the game. Do not run a second sun, audio or lightning loop.
const skies:Array<[keyof typeof presets,number]>=[
 ['fair',0xfffbf4],['clear',0xffcd9d],['snow',0xd3e7ff],
 ['fair',0xc7ceff],['cloudy',0xe3a691],['drizzle',0xd4f2df],['rain',0xbad9ff]
]
export function climate(scene:import('three').Scene){
 let seed:number,model:ReturnType<typeof createWeather>
 const air=scene.userData.atmosphere={x:0,z:0,cover:.42,fog:0,tint:0xffffff}
 return (world:number,id:number,hour:number,dt:number,wind:number)=>{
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
  air.x=s.flow.x;air.z=s.flow.z
  air.cover=s.clouds;air.fog=s.fog
  return air
 }
}
