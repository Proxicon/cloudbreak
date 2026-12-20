import * as T from 'three'
import {group,piece as block} from './models'
import {Ti,Au,nickel,carbon,joint,ring,line,batch} from './forge'
// Cockpit parts live just ahead of the near plane. Both instruments sit outside
// the centre view and follow the projection as the window changes aspect.
export function instruments(scene:T.Scene,cam:T.PerspectiveCamera){
 const root=group(scene),bridge=group(root),rim=new T.TorusGeometry(1,.09,8,56)
 const light=0x7affea,metal=carbon,blue=joint,amber=Au,steel=nickel
 const dial=group(bridge),dial2=group(bridge)
 root.name='Pilot station';root.visible=false
 const rings=[dial,dial2].map((side,i)=>{
  const k=i?1:-1
  side.position.set(.57*k,-.76,0)
  block(side,blue,0,-.07,-.015,.41,.46,.09)
  block(side,steel,0,.151,.041,.41,.018,.046)
  block(side,metal,0,0,.045,.144,.045,.144,new T.CylinderGeometry(1,1,1,32)).rotation.x=Math.PI/2
  block(side,i?amber:light,0,0,.074,.136,.136,.14,rim,true)
  for(let j=0;j<13;j++){
   const a=j*.393-2.36
   block(side,steel,Math.sin(a)*.11,Math.cos(a)*.11,.079,.006,.019,.008,undefined,true).rotation.z=-a
  }
  for(const a of [-1,1]){
   block(side,k===a?light:amber,.166*a,.084,.047,.012,.051,.013,undefined,true)
   block(side,metal,.166*a,-.048,.047,.017,.16,.017)
  }
  const arm=group(side)
  block(arm,light,0,.05,.089,.008,.101,.012,undefined,true)
  block(arm,amber,0,0,.097,.019,.019,.015,undefined,true)
  for(const [c,r] of [[Au,.152],[Ti,.169]])ring(side,c,0,0,.077,r,.91)
  batch(side,false)
  return arm
 })
 const rails=[-1,1].map(k=>{
  const r=group(bridge)
  r.position.set(k*.94,0,0)
  block(r,blue,0,0,0,.103,2.5,.146)
  block(r,steel,-k*.042,0,.067,.013,2.5,.032)
  for(const j of [-1,1]){
   block(r,metal,0,j*.53,.084,.129,.145,.028)
   block(r,light,0,j*.53,.101,.053,.012,.008,undefined,true)
  }
  line(r,Ti,[[0,-1,.058],[-.038*k,-.65,.091],[0,0,.081],[-.06*k,.65,.084],[-.16*k,1.01,.05]],.023)
  line(r,Au,[[-.05*k,-1,.058],[-.074*k,-.65,.091],[-.055*k,0,.081],[-.096*k,.65,.084],[-.2*k,1.01,.05]],.007)
  batch(r,false)
  return r
 })
 const sill=group(bridge)
 for(const k of [-1,1]){
  line(sill,Ti,[[.99*k,-.69,.015],[.77*k,-.87,.02],[.43*k,-.91,.017],[.26*k,-1,.012]],.049)
  line(sill,Au,[[.99*k,-.64,.03],[.77*k,-.82,.035],[.43*k,-.86,.032],[.26*k,-.96,.026]],.008)
  for(let i=0;i<8;i++)block(sill,i<6?light:amber,k*(.38+i*.026),-.916,.039,.014,.043,.018,undefined,true)
 }
 batch(sill,false)
 return (show:boolean,sub:boolean,t:number,velocity:number,alt:number,seat=-1)=>{
  root.visible=show
  if(!show)return
  root.position.copy(cam.position);root.quaternion.copy(cam.quaternion)
  const h=Math.tan(cam.fov*Math.PI/360)*.52
  bridge.position.z=-.52;bridge.scale.set(h*cam.aspect,h,Math.min(h,.32))
  const wide=seat>=0;sill.visible=wide
  for(let j=0;j<2;j++){
   const k=j?1:-1
   const o=j?dial2:dial
   const size=wide?Math.min(.82,cam.aspect*.72):sub?.74:1
   o.scale.set(size/cam.aspect,size,1)
   o.position.x=k*(wide?.694:.57)
   o.position.y=wide?-.684:sub?-.48:-.594
   rails[j].rotation.z=k*(wide?seat===0?.085:-.09:sub?-.12:.19)
   rails[j].position.x=k*(wide?.965:sub?.92:.886)
   rings[j].rotation.z=j?2.35-Math.min(4.7,Math.abs(alt)/(wide?18:sub?75:143)):sub?-t*1.8:2.35-Math.min(4.7,Math.abs(velocity)/(wide?10:100))
  }
 }
}
