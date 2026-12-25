import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from 'three'
import {strokeAt} from '../vendor/allweatherjs/weather/lightning.js'
import {buildChannel} from '../vendor/allweatherjs/weather/channel.js'
import {climate} from '../src/climate.ts'
import {weatherAudio} from '../src/squall.ts'
import {discharge,radiance} from '../src/discharge.js'
import {fronts} from '../src/fronts.js'

const close=(a,b)=>assert.ok(Math.abs(a-b)<.0005,`${a} expected ${b}`)
const radius=333000/(Math.PI*2)
const contact=10.3-fronts(2841,radius,660,-780,10.3).strike.age
function sample(age,reduce=false,x=660){
 return climate(new T.Scene())(2841,0,12,0,1,contact+age,x,-780,radius,reduce,contact+age)
}

test('worked cases use the first pulse pattern and linear core radiance',()=>{
 const first=t=>strokeAt(t,1,0,{})
 const half=first(-.058)
 close(half.leader,.4775);close(half.bolt,.01425);close(half.charge,.0165)
 const pulse=first(.2)
 for(const [key,n] of Object.entries({returnStroke:.3178,bolt:.4120,impact:.5439,afterglow:.6994,charge:.7525}))close(pulse[key],n)
 const middle={t0:.5,t1:.51,level:0}
 const k=radiance(pulse,middle)
 close(k*.837,2.2253);close(k*.893,2.3741);close(k,2.6586)
 assert.equal(radiance(half,middle),0)
 assert.ok(radiance(half,{...middle,t0:.25,t1:.26})>0)
 // Sample the upwards return more finely than a displayed frame.
 const litAt=[.95,.5,.05].map(t0=>{
  for(let ms=0;ms<=14;ms++)if(radiance(first(ms/1000),{level:0,t0,t1:t0+.01})>1)return ms
  throw Error('missing return')
 })
 assert.ok(litAt[0]<litAt[1]&&litAt[1]<litAt[2])
 for(const age of [-.117,2.4]){
  const s=first(age)
  for(const k of ['bolt','impact','returnStroke','charge','afterglow','leader'])assert.equal(s[k],0)
 }
 for(const [index,times] of [[0,[.154,.307]],[1,[.143,.379]]]){
  for(const t of times)assert.ok(strokeAt(t,1,index,{}).bolt>strokeAt(t-.001,1,index,{}).bolt)
 }
})

test('channel endpoints, arrival times, fork attachment and regression fingerprint',()=>{
 const source={id:1,x:0,z:0,cloudX:76,cloudZ:22,y:620}
 const path=buildChannel(source,2841,2)
 assert.deepEqual(path,buildChannel(source,2841,2))
 const hash=createHash('sha256').update(JSON.stringify(path,(_,v)=>typeof v==='number'?+v.toFixed(5):v))
 assert.equal(hash.digest('hex'),'ae7a6b9b35b8dd30a8cf9d7bee6a8c4e3b2137c93969004d59a4afd03c1a33ba')
 assert.ok(path.length<=1500)
 const trunk=path.filter(s=>!s.level)
 assert.deepEqual(trunk[0].a,{x:76,y:620,z:22})
 assert.deepEqual(trunk.at(-1).b,{x:0,y:2,z:0})
 assert.equal(trunk[0].t0,0);assert.equal(trunk.at(-1).t1,1)
 const at=new Map()
 let branches=0
 for(const s of path){
  assert.ok(s.t0<s.t1&&s.t1<=1&&s.a.y>=2&&s.b.y>=2)
  if(at.has(s.a)){
   const parent=at.get(s.a)
   assert.equal(s.t0,parent.t1)
   if(s.level===1&&!parent.level)branches++
  }else assert.equal(s,path[0])
  at.set(s.b,s)
 }
 assert.equal(branches,13)
 assert.throws(()=>buildChannel(source,2841,620),RangeError)
})

test('one storm event survives movement, late join and separate thunder delay',()=>{
 const preview=sample(-.112),strike=sample(.02,false,660.13245).strike
 assert.ok(preview.strike.bolt>0)
 for(const field of ['id','x','z','cloudX','cloudZ','seed','index']){
  assert.equal(preview.strike[field],strike[field])
  if(field!=='id')assert.ok(Number.isFinite(strike[field]))
 }
 assert.equal(sample(-.117).strike,null)
 assert.equal(sample(2.41).strike,null)
 const wrapped=sample(.02,false,660+333000).strike
 assert.equal(wrapped.id,strike.id)
 close(wrapped.x-333000,strike.x)
 close(wrapped.cloudX-333000,strike.cloudX)
 const muted=sample(.02,true)
 assert.equal(muted.strike,null);assert.equal(muted.flash,0)
 assert.equal(muted.thunder.length,1)
 const events=[],hear=weatherAudio({play:key=>events.push(key),bed:()=>{}})
 const eye=new T.Vector3(660,0,-780)
 const delay=muted.thunder[0].distance/343
 for(const t of [.02,.154,.307,delay-.01])hear(sample(t,true),eye,false)
 assert.deepEqual(events,[])
 const arrival=sample(delay+.01,true)
 hear(arrival,eye,false)
 const second={...arrival.thunder[0],id:'other'}
 hear({...arrival,thunder:[second,...arrival.thunder]},eye,true)
 hear(arrival,eye,false)
 assert.deepEqual(events,['thunder','farpeal','thunder','farpeal'])
})

test('two real arrivals 70 ms apart both reach the mixer in a sealed room',()=>{
 const ear=new T.Vector3(-876,62,1068),events=[]
 const sky=climate(new T.Scene()),last=new Map()
 let now=0
 const hear=weatherAudio({bed(){},play(key,bus,volume,rate,point,range,limit=.09){
  // Mirror the shared cue cooldown in audio.ts.
  if(now-(last.get(key)??-100)<limit)return
  last.set(key,now)
  events.push([key,Math.round(point.distance)])
 }})
 for(const t of [10.33,10.40,10.47,10.49,10.6,10.78,11.12]){
  now=t
  const air=sky(2841,0,21.5,0,1,t,ear.x,ear.z,radius,false,t)
  hear(air,ear,true)
 }
 assert.deepEqual(events,[['thunder',3396],['farpeal',3396],['thunder',29]])
})

test('late join, dropped frames and a stopped sun converge on the same channel',()=>{
 const camera=new T.Vector3(-900,55,87)
 function render(times,hour){
  const scene=new T.Scene(),sky=climate(scene),bolt=discharge(scene,()=>48)
  for(const age of times){
   const t=contact+age
   bolt.draw(camera,sky(2841,0,hour,0,1,t,camera.x,camera.z,radius,false,t),false)
  }
  const mesh=scene.getObjectByName('Cloud discharge'),a=mesh.geometry.attributes
  const result=createHash('sha256').update(a.position.array).update(a.color.array).digest('hex')
  assert.equal(a.position.version,1)
  bolt.dispose()
  return result
 }
 const joined=render([.2],18)
 for(const hz of [24,60,120]){
  const times=Array.from({length:Math.floor(.3*hz)},(_,i)=>-.1+i/hz)
  assert.equal(render([...times,.2],3),joined)
 }
})

for(const native of [true,false])test('stable mesh, locally bounded light and cleanup on '+(native?'Gelatin':'Three'),()=>{
 const scene=new T.Scene()
 scene.userData.nativeOcean=native
 scene.position.set(50,12,25)
 scene.rotation.y=.8
 const eye=new T.Vector3(-900,110,87)
 let ground=25
 const bolt=discharge(scene,()=>ground)
 const mesh=scene.getObjectByName('Cloud discharge'),geo=mesh.geometry
 const light=scene.userData.discharge
 assert.equal(scene.children.filter(o=>o.isPointLight).length,native?0:2)
 const before=sample(-.058)
 bolt.draw(eye,before,false)
 assert.ok(mesh.visible)
 assert.equal(light.foot.w,0)
 assert.equal(mesh.material.blending,T.AdditiveBlending)
 assert.ok(mesh.material.depthTest&&!mesh.material.depthWrite)
 const uv=geo.attributes.uv
 const row=quad=>Array.from({length:4},(_,v)=>uv.getY(quad*4+v))
 assert.deepEqual(row(0),[0,0,1,1]) // Contact fades on all four sides.
 assert.deepEqual(row(1),[.5,.5,.5,.5]) // Core stays continuous.
 assert.deepEqual(row(2),row(0))
 const positions=geo.attributes.position,version=positions.version
 const colours=geo.attributes.color,initial=colours.version
 const copy=positions.array.slice()
 assert.ok(colours.array.some(c=>c>0))
 const active=sample(.02)
 bolt.draw(eye,active,false)
 scene.updateMatrixWorld(true)
 assert.ok(new T.Vector3().applyMatrix4(mesh.matrixWorld).length()<1e-6)
 assert.ok(light.foot.w>0&&light.channel.w>0)
 assert.ok(colours.version>initial)
 const painted=colours.version
 bolt.draw(eye,active,false)
 assert.equal(colours.version,painted)
 bolt.draw(eye,sample(.2),true)
 assert.deepEqual(positions.array,copy)
 assert.equal(positions.version,version)
 assert.equal(light.foot.w+light.channel.w,0)
 const counts=[]
 for(const n of [6,13,22]){
  scene.userData.cloudSamples=n
  bolt.draw(eye,active,false)
  counts.push(mesh.userData.segments)
  assert.ok(light.foot.w>0)
  assert.equal(light.channel.w>0,n!==6)
  assert.ok(geo.drawRange.count<=geo.index.count)
  assert.equal(colours.updateRanges[0].count,geo.drawRange.count*2)
 }
 assert.ok(counts[0]<counts[1]&&counts[1]<=counts[2])
 const s=active.strike
 eye.set(s.x,370,s.z)
 ground=12
 bolt.draw(eye,active,false)
 assert.equal(light.foot.y,37)
 assert.ok(positions.array.every(Number.isFinite)&&Number.isFinite(geo.boundingSphere.radius))
 ground=active.sourceY
 bolt.draw(eye,active,false)
 assert.ok(!mesh.visible)
 ground=25
 bolt.draw(eye,{...active,strike:{...active.strike,cloudX:NaN}},false)
 assert.ok(!mesh.visible&&light.foot.w===0&&light.channel.w===0)
 bolt.draw(eye,sample(.02,true),false)
 assert.ok(!mesh.visible&&light.foot.w===0&&light.channel.w===0)
 bolt.dispose()
 assert.equal(scene.children.length,0)
 assert.equal(scene.userData.discharge,undefined)
})
