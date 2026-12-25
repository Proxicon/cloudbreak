import * as T from 'three'
import {amplitude,crest} from './swell'
import {damZ,riverX,shore} from './terrain-data'
import {east,south} from './flow'

type Pulse={x:number,z:number,y:number,age:number,power:number,blocked:Float32Array}
export function surfaceMotion(scene:T.Scene,planet:()=>number,bed:(x:number,z:number)=>number,
 level:(x:number,z:number)=>number,edges:()=>ArrayLike<number>[],ceiling:(x:number,y:number,z:number)=>number,store?:()=>import("./planet-fluids.js").PlanetFluids){
 const pulses:Pulse[]=[]
 const N=160,max=22
 const position=new T.BufferAttribute(new Float32Array(max*N*4*3),3)
 const color=new T.BufferAttribute(new Float32Array(max*N*4*4),4)
 const geo=new T.BufferGeometry(),index:number[]=[]
 for(let i=0;i<max*2;i++)for(let j=0;j<N;j++){
  const a=(i*N+j)*2,b=(i*N+(j+1)%N)*2
  index.push(a,b,a+1,b,b+1,a+1)
 }
 const mask=new T.BufferAttribute(new Float32Array(max*N*4),1)
 geo.setAttribute('foamFade',mask);geo.setAttribute('uv',new T.BufferAttribute(new Float32Array(max*N*8),2))
 geo.setAttribute('position',position);geo.setAttribute('color',color);geo.setIndex(index)
 const mat=new T.MeshBasicMaterial({transparent:true,depthWrite:false,vertexColors:true,side:T.DoubleSide,color:0xe4ffff})
 mat.forceSinglePass=true
 const rings=new T.Mesh(geo,mat)
 rings.frustumCulled=false;rings.renderOrder=3;rings.visible=false;scene.add(rings)
 let time=0
 function current(x:number,y:number,z:number){
  const id=planet(),top=level(x,z)
  let u=0,v=0
  if(top<y-.5||top<=bed(x,z)||Number.isFinite(ceiling(x,y,z)))return {u,v}
  const local=store?.()
  if(local?.owns(x,z))return local.current(x,z)
  if(id===2)return {u:.26,v:.15}
  if(id===6||!id&&z>shore(x)+15)return {u:.15,v:-.18}
  if(id)return {u,v}
  if(z>damZ+35&&z<shore(x)&&Math.abs(x-riverX(z))<30){
   v=1.12+Math.min(4,Math.max(0,top-.6)*.63)
   u=v*.355*Math.cos(z/310)
  }
  let best=0
  for(const list of edges())for(let i=0;i<list.length;i+=4){
   const a=list[i],b=list[i+1],xx=east(a),zz=south(a)
   const d=(x-xx)**2+(z-zz)**2
   if(d>144)continue
   const speed=Math.min(10,Math.sqrt(19.62*list[i+2])*Math.min(1,Math.sqrt(list[i+3]*8)))*(1-d/144)
   if(speed>best){best=speed;u=(east(b)-xx)*speed/4;v=(south(b)-zz)*speed/4}
  }
  return {u,v}
 }
 function hit(x:number,y:number,z:number,power:number){
  store?.().disturb(x,z,power)
  if(pulses.length>=max)pulses.shift()
  pulses.push({x,y,z,age:0,power:T.MathUtils.clamp(power,.28,7),blocked:new Float32Array(N)})
 }
 function waveAt(x:number,z:number){
  let h=0
  for(const e of pulses){
   const angle=Math.atan2(z-e.z,x-e.x)
   if(e.blocked[(Math.round(angle*N/(2*Math.PI))+N)%N])continue
   const delta=Math.hypot(x-e.x,z-e.z)-e.age*(3+e.power*2.7)
   if(Math.abs(delta)<e.power*3)h+=Math.cos(delta*4/e.power)*.28*e.power*Math.exp(-Math.abs(delta)*2/e.power-e.age*.71)
  }
  return h
 }
 function tick(dt:number,t:number){
  time=t
  if(!pulses.length){rings.visible=false;return}
  let used=0
  const id=planet()
  for(let i=pulses.length-1;i>=0;i--){
   const e=pulses[i],p=e.power
   e.age+=dt
   const fade=1-e.age/(1.55+p*.84)
   if(fade<=0){pulses.splice(i,1);continue}
   const r=e.age*(3+p*2.7)
   for(let j=0;j<N;j++){
    const a=j*Math.PI*2/N,dx=Math.cos(a),dz=Math.sin(a)
    const x=e.x+dx*r,z=e.z+dz*r,top=level(x,z)
    if(!e.blocked[j]&&(Math.abs(top-e.y)>3||bed(x,z)>top+.04||ceiling(x,top-1.2,z)<Infinity))e.blocked[j]=1
    const height=top+(e.blocked[j]||store?.().lookup(x,z)?0:amplitude(id,x,z)*crest(x,z,time,id))
    for(let l=0;l<2;l++)for(let k=0;k<2;k++){
     // Spent foam tears into short irregular streaks rather than
     // drawing a solid white hoop around every splash or impact.
     const crestNoise=.46*Math.sin(11*a+e.x)+.31*Math.sin(17*a+t*2)+.23*Math.cos(6*a+e.z+l)
     const fleck=T.MathUtils.smoothstep(crestNoise,-.12,.76)
     const d=r-p*l*.9+p*.24*crestNoise+k*(.055+p*.049)*(.66+fleck)
     const n=((2*used+l)*N+j)*2+k
     position.setXYZ(n,e.x+dx*d,(e.blocked[j]?e.y:height)+.055+p*.018*fade*(1-k),e.z+dz*d)
     color.setXYZW(n,.74,.94,1,e.blocked[j]||d<0?0:fade*fade*fleck*(k?.01:.36)*(l?.44:1));mask.setX(n,color.getW(n))
    }
   }
   used++
  }
  geo.setDrawRange(0,used*N*12);mask.needsUpdate=position.needsUpdate=color.needsUpdate=true;rings.visible=!!used
 }
 return {tick,current,hit,waveAt,clear(){pulses.length=0;rings.visible=false},dispose(){scene.remove(rings);geo.dispose();mat.dispose()}}
}
