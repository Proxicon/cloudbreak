import * as T from 'three'
import {createPrecipitationField} from '../vendor/allweatherjs/precipitation-core.js'
import type {climate} from './climate'
import type {sound} from './audio'
import {hash} from './terrain-data'

type Air=ReturnType<ReturnType<typeof climate>>

// One thunderclap per physical event, including when several return strokes
// follow the first. Sound still travels when reduced flashes is selected.
export function weatherAudio(mixer:Pick<typeof sound,'play'|'bed'>){
 let last='',time=0
 return (air:Air,eye:T.Vector3,shelter:boolean)=>{
  if(air.time<time)last=''
  time=air.time
  const attenuation=(1-T.MathUtils.smoothstep(eye.y,165,350))*(shelter?.26:1)
  if(air.rain>.01){
  const level=(.2+.8*Math.sqrt(air.rain))*attenuation
  mixer.bed('rain','environment',.45*level,1,undefined,0,true,'rain')
  mixer.bed('rainfall','environment',.58*level,.88+.16*air.rain,undefined,0,true,'rainfall')
 }
  const s=air.strike
  if(!s||last===s.id)return
  const delay=Math.hypot(s.distance,eye.y)/343
  if(s.age<delay)return
  last=s.id
  if(s.age-delay<.5&&eye.y<700)mixer.play('thunder','environment',shelter?.46:.82,1,s,4700,.5)
 }
}

export function squall(scene:T.Scene,ground:(x:number,z:number)=>number,sheltered:(x:number,y:number,z:number)=>boolean){
 const heights=new Map<number,number>()
 const volume=createPrecipitationField({quality:'low',groundAt:(x=0,z=0)=>{
  const i=Math.round(x/2),j=Math.round(z/2),key=i*1048576+j
  let h=heights.get(key)
  if(h===undefined){h=ground(i*2,j*2);heights.set(key,h)}
  return h
 }})
 const layer=(name:string,geo:T.BufferGeometry,n:number,color:number)=>{
  const m=new T.InstancedMesh(geo,new T.MeshBasicMaterial({color,transparent:true,opacity:.54,depthWrite:false,fog:false}),n)
  m.name=name;m.frustumCulled=false;m.visible=false;m.renderOrder=5;scene.add(m)
  return m
 }
 const rain=layer('Rain',new T.BoxGeometry(),volume.rain.slots.length,0xbbd9f1)
 const snow=layer('Flurries',new T.IcosahedronGeometry(.6),volume.snow.slots.length,0xffffff)
 const rings=layer('Rain impacts',new T.RingGeometry(.8,1,9).rotateX(-Math.PI/2),volume.impacts.length,0xddefff)
 rings.material.side=T.DoubleSide
 const lightning=layer('Cloud discharge',new T.BoxGeometry(),28,0xe5edff)
 const matrix=new T.Matrix4(),up=new T.Vector3(0,1,0),rot=new T.Quaternion()
 const size=new T.Vector3(),pos=new T.Vector3(),point=new T.Vector3(),direction=new T.Vector3()
 function draw(eye:T.Vector3,dt:number,air:Air,light:boolean,inside=false){
  for(const mesh of [rain,snow,rings,lightning]){mesh.count=0;mesh.visible=false}
  const strike=air.strike
  if(strike&&air.flash>0&&strike.bolt>.04&&eye.y<440){
   const y=ground(strike.x,strike.z)
   point.set(strike.x,y,strike.z)
   const width=Math.max(.18,strike.distance*.0013)
   for(let i=1;i<=28;i++){
    const k=i/28
    const end=pos.set(strike.x+40*k+13*(hash(i,1,strike.z)-.5),y+(325-y)*k,strike.z+23*k+14*(hash(i,3,strike.x)-.5))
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
  if(inside||eye.y>245||air.rain+air.snow+air.dust<.01||sheltered(eye.x,eye.y,eye.z))return
  heights.clear()
  const flow=air.flow,f=(1-T.MathUtils.smoothstep(eye.y,160,245))*(light?.61:1)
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
