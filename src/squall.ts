import * as T from 'three'
import {discharge} from './discharge.js'
import {grit} from './grit.js'
import {createPrecipitationField,precipitationBudgets} from '../vendor/allweatherjs/precipitation-core.js'
import type {climate} from './climate'
import type {sound} from './audio'

type Air=ReturnType<ReturnType<typeof climate>>

function falling(air:Air,y:number){
 const base=air.base??510
 return 1-T.MathUtils.smoothstep(y,base-55,base+52)
}

// One thunderclap per physical event, including when several return strokes
// follow the first. Sound still travels when reduced flashes is selected.
export function weatherAudio(mixer:Pick<typeof sound,'play'|'bed'>){
 const heard=new Map<string,number>()
 let time=0
 return (air:Air,eye:T.Vector3,shelter:boolean)=>{
  if(air.time<time)heard.clear()
  time=air.time
  for(const [id,until] of heard)if(time>=until)heard.delete(id)
  const attenuation=falling(air,eye.y)*(shelter?.26:1)
  if(attenuation>0&&air.rain>.01){
   const level=(.2+.8*Math.sqrt(air.rain))*attenuation
   const heavy=T.MathUtils.smoothstep(air.rain,.08,.55)
   if(heavy<1)mixer.bed('finedrops','environment',.82*level*(1-heavy),1,undefined,0,true)
   mixer.bed('rain','environment',.45*level,1,undefined,0,true,'rain')
   if(heavy>0)mixer.bed('rainfall','environment',.58*level*heavy,.88+.16*air.rain,undefined,0,true,'rainfall')
  }
  if(attenuation>0&&air.snow+air.dust>.01){
   const key=air.snow?'snowdrift':'gritwind'
   mixer.bed(key,'environment',.49*Math.sqrt(air.snow+air.dust)*attenuation,.91+.19*air.flow.gust,undefined,0,true)
  }
  for(const s of air.thunder){
   if(heard.has(s.id))continue
   const delay=Math.hypot(s.distance,eye.y)/343
   if(s.age<delay)continue
   heard.set(s.id,time+11)
   if(s.age-delay<.5&&eye.y<(air.top??860)+450){
    // The event ID already prevents repeats. A per-cue cooldown would
    // let a distant echo mute a different, closer arrival just behind it.
    mixer.play('thunder','environment',shelter?.46:.82,1,s,4700,0)
    if(s.distance>1200)mixer.play('farpeal','environment',shelter?.38:.74,.94,s,5600,0)
   }
  }
 }
}

export function squall(scene:T.Scene,ground:(x:number,z:number,canopy?:boolean)=>number,sheltered:(x:number,y:number,z:number)=>boolean,modern=false,dustFloor=ground){
 const heights=new Map<number,number>()
 const make=(quality:string)=>createPrecipitationField({quality,groundAt:(x=0,z=0)=>{
  const i=Math.round(x/2),j=Math.round(z/2),key=i*1048576+j
  let h=heights.get(key)
  if(h===undefined){h=ground(i*2,j*2);heights.set(key,h)}
  return h
 }})
 let budget='low',volume=make(budget)
 const layer=(name:string,geo:T.BufferGeometry,n:number,color:number)=>{
  const m=new T.InstancedMesh(geo,new T.MeshBasicMaterial({color,transparent:true,opacity:.54,depthWrite:false,fog:false}),n)
  m.name=name;m.frustumCulled=false;m.visible=false;m.renderOrder=5;scene.add(m)
  return m
 }
 const rain=layer('Rain',new T.BoxGeometry(),precipitationBudgets.high.rain,0xbbd9f1)
 const snow=layer('Flurries',new T.IcosahedronGeometry(.6),precipitationBudgets.high.snow,0xffffff)
 const rings=layer('Rain impacts',new T.RingGeometry(.8,1,9).rotateX(-Math.PI/2),precipitationBudgets.high.impacts,0xddefff)
 rings.material.side=T.DoubleSide
 const lightning=discharge(scene,ground,modern)
 let dust:ReturnType<typeof grit>|undefined
 const stats=scene.userData.dustStats={grit:0,columns:0,flakes:0}
 const matrix=new T.Matrix4()
 function draw(eye:T.Vector3,dt:number,air:Air,light:boolean,inside=false){
  for(const mesh of [rain,snow,rings]){mesh.count=0;mesh.visible=false}
  const visible=falling(air,eye.y)
  const wet=visible>0&&air.rain+air.snow+air.dust>=.01
  const ember=air.planet===1
  const covered=inside||(air.strike!==null||wet||ember)&&sheltered(eye.x,eye.y,eye.z)
  lightning.draw(eye,air,covered)
  dust?.clear()
  stats.grit=stats.columns=stats.flakes=0
  // A moving dust column can be seen from clear air. Never gate it on
  // precipitation at the observer or also feed Ember dust into Flurries.
  if(ember){
   if(!covered&&air.wind>0&&(wet||air.devils.length)){
    dust??=grit(scene,dustFloor)
    const samples=scene.userData.cloudSamples??6
    Object.assign(stats,dust.draw(eye,air,light||samples<=6?0:samples<20?1:2))
   }
   return
  }
  if(covered||!wet)return
  heights.clear()
  const samples=scene.userData.cloudSamples??6
  const desired=samples<=6?'low':samples<20?'medium':'high'
  if(desired!==budget)volume=make(budget=desired)
  const flow=air.flow,f=visible*(light?.85:1)
  volume.update(eye,{time:air.time,windX:flow.x*5,windZ:flow.z*5,wind:flow.gust,
   rain:air.rain*f,snow:(air.snow+air.dust)*f,wetness:air.wetness,season:air.snow?'winter':'summer'},dt)
  for(let i=0;i<volume.stats.impacts;i++){
   const p=volume.impacts[i],age=p.age/p.life
   if(p.snow||age>.82)continue
   const r=p.size*(.038+age*.149)
   const y=ground(p.x,p.z)
   if(Math.abs(y-p.y)>.09)continue
   rings.setMatrixAt(rings.count++,matrix.makeScale(r,1,r).setPosition(p.x,y+.032,p.z))
  }
  rings.instanceMatrix.needsUpdate=rings.visible=rings.count>0
  snow.material.color.setHex(air.dust?0xd39c6c:0xf5fbff)
  for(const data of [volume.rain,volume.snow]){
   const mesh=data.snow?snow:rain
   for(let i=0;i<data.count;i++){
    const p=data.slots[i]
    if(p.alpha<.02||(p.x-eye.x)**2+(p.y-eye.y)**2+(p.z-eye.z)**2<1.6)continue
    const w=p.size*Math.sqrt(p.alpha)*(data.snow?1.25:2.25)
    if(data.snow)matrix.makeScale(w,w,w)
    else matrix.set(w,-p.vx*.035,0,0,0,p.speed*.035,0,0,0,-p.vz*.035,w,0,0,0,0,1)
    mesh.setMatrixAt(mesh.count++,matrix.setPosition(p.x,p.y,p.z))
   }
   mesh.instanceMatrix.needsUpdate=mesh.visible=mesh.count>0
  }
  stats.flakes=snow.count
 }
 return {draw,dispose(){dust?.dispose();lightning.dispose();for(const o of [rain,snow,rings]){scene.remove(o);o.dispose();o.material.dispose();o.geometry.dispose()}}}
}
