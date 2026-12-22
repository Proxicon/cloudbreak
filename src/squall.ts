import * as T from 'three'
import {column} from './regions.js'
import {createPrecipitationField,precipitationBudgets} from '../vendor/allweatherjs/precipitation-core.js'
import type {climate} from './climate'
import type {sound} from './audio'
import {hash} from './terrain-data'

type Air=ReturnType<ReturnType<typeof climate>>

function falling(air:Air,y:number){
 const base=air.base??510
 return 1-T.MathUtils.smoothstep(y,base-55,base+52)
}

// One thunderclap per physical event, including when several return strokes
// follow the first. Sound still travels when reduced flashes is selected.
export function weatherAudio(mixer:Pick<typeof sound,'play'|'bed'>){
 let last='',time=0
 return (air:Air,eye:T.Vector3,shelter:boolean)=>{
  if(air.time<time)last=''
  time=air.time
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
  const s=air.strike
  if(!s||last===s.id)return
  const delay=Math.hypot(s.distance,eye.y)/343
  if(s.age<delay)return
  last=s.id
  if(s.age-delay<.5&&eye.y<(air.top??860)+450){
   mixer.play('thunder','environment',shelter?.46:.82,1,s,4700,.5)
   if(s.distance>1200)mixer.play('farpeal','environment',shelter?.38:.74,.94,s,5600,.5)
  }
 }
}

export function squall(scene:T.Scene,ground:(x:number,z:number)=>number,sheltered:(x:number,y:number,z:number)=>boolean){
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
 const lightning=layer('Cloud discharge',new T.BoxGeometry(),28,0xe5edff)
 const matrix=new T.Matrix4(),up=new T.Vector3(0,1,0),rot=new T.Quaternion()
 const size=new T.Vector3(),pos=new T.Vector3(),point=new T.Vector3(),direction=new T.Vector3()
 function draw(eye:T.Vector3,dt:number,air:Air,light:boolean,inside=false){
  for(const mesh of [rain,snow,rings,lightning]){mesh.count=0;mesh.visible=false}
  const strike=air.strike
  if(strike&&air.flash>0&&strike.bolt>.04&&eye.y<air.top+230){
   const y=ground(strike.x,strike.z)
   const cloud=column(air,strike.x,strike.z)
   const source=cloud.base+.42*cloud.depth
   point.set(strike.x,y,strike.z)
   const width=Math.max(.18,strike.distance*.0013)
   for(let i=1;i<=28;i++){
    const k=i/28
    const end=pos.set(strike.x+40*k+13*(hash(i,1,strike.z)-.5),y+(source-y)*k,strike.z+23*k+14*(hash(i,3,strike.x)-.5))
    direction.subVectors(end,point)
    size.set(width,direction.length()+width,width)
    rot.setFromUnitVectors(up,direction.normalize())
    matrix.compose(point.lerp(end,.5),rot,size)
    lightning.setMatrixAt(lightning.count++,matrix)
    point.copy(end)
   }
   lightning.material.opacity=strike.bolt
   lightning.instanceMatrix.needsUpdate=lightning.visible=true
  }
  const visible=falling(air,eye.y)
  if(inside||!visible||air.rain+air.snow+air.dust<.01||sheltered(eye.x,eye.y,eye.z))return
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
 }
 return {draw,dispose(){for(const o of [rain,snow,rings,lightning]){scene.remove(o);o.dispose();o.material.dispose();o.geometry.dispose()}}}
}
