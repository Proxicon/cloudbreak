import * as T from 'three'
import {hash,smooth,clamp} from './terrain-data'

// Keep the star shell inside the 400 km clip distance and behind the
// planet. Constant pixel size keeps faint stars visible at orbital scale.
export function orbitalStars(parent:T.Object3D){
 const dots=new T.BufferGeometry().setFromPoints(Array.from({length:2700},(_,i)=>{
  const y=hash(i,14,71)*2-1,a=hash(i,62,81)*Math.PI*2,w=Math.sqrt(1-y*y)
  return new T.Vector3(w*Math.cos(a),y,w*Math.sin(a)).multiplyScalar(345000)
 }))
 const stars=new T.Points(dots,new T.PointsMaterial({size:1,color:0xd9edff,fog:false,
   sizeAttenuation:false,depthWrite:false,transparent:true}))
 parent.add(stars)
 return (eye:T.Vector3,mix:number)=>{
  stars.visible=mix>.01
  stars.material.opacity=mix*.68
  stars.position.copy(eye)
 }
}
const hues=['#67dbff','#ff9964','#c0f6ff','#d89bff','#ff7840','#a0ff9a','#36edee']
const paint=[[0x123d82,0x48a768,0xfcffd4],[0x993d27,0xf28642,0xffcc7c],[0x24619d,0x88def8,0xffffff],[0x341672,0xbd65f9,0xff9fde],[0x211e34,0x50303a,0xff7021],[0x115557,0x309356,0xbad763],[0x042256,0x006ba1,0x55ffcf]]
function pattern(k:number){
 const white=new T.Color(0xffffff)
 const c=document.createElement('canvas');c.width=512;c.height=256
 const ctx=c.getContext('2d')!,im=ctx.createImageData(512,256),rgb=paint[k].map(i=>new T.Color(i)),v=new T.Color()
 function n(x:number,y:number,r:number){
  const i=Math.floor(x),j=Math.floor(y),u=smooth(0,1,x-i),w=smooth(0,1,y-j)
  return ((1-u)*hash(i%r,j,k)+u*hash((i+1)%r,j,k))*(1-w)+((1-u)*hash(i%r,j+1,k)+u*hash((i+1)%r,j+1,k))*w
 }
 for(let j=0;j<256;j++)for(let i=0;i<512;i++){
  let h=0;const x=i/512,y=j/512
  for(const r of [8,16,32,64,128,256])h+=(n(x*r,y*r,r)-.5)*Math.pow(8/r,.85)
  v.copy(rgb[0]).lerp(rgb[1],smooth(-.07,.09,h)).lerp(rgb[2],k===4?1-smooth(.01,.065,Math.abs(h)):smooth(.24,.57,h))
  if(k!==4)v.lerp(white,clamp((n(x*16,y*48+h,16)-.63)*1.7,0,.6))
  v.convertLinearToSRGB();im.data.set([255*v.r,255*v.g,255*v.b,255],4*(i+j*512))
 }
 ctx.putImageData(im,0,0);return c
}
export function orbit(){
 const cache=new Map<number,HTMLCanvasElement>()
 function get(i:number){if(!cache.has(i))cache.set(i,pattern(i));return cache.get(i)!}
 const overlay=document.createElement('div')
 overlay.id='jump'
 if(document.body)document.body.append(overlay)
 let countdown=0
 function warp(name:string,reduced:boolean){
  if(!document.body)return
  overlay.className=reduced?'quiet':'fast'
  overlay.innerHTML='<strong>Warp to '+name+'</strong>'+Array.from({length:115},(_,i)=>'<i style="--a:'+hash(i,3,6)*360+'deg;--t:-'+hash(i,7,5)+'s"></i>').join('')
  countdown=1.6
 }
 return {
  warp,
  prepare(i:number){if(document.body)get(i)},
  icons(){for(let i=0;i<7;i++){
   const el=document.getElementById('planet'+i)
   if(el&&!el.firstChild&&document.body)el.append(get(i))
  }},
  view(dt:number){
   if(countdown>0){countdown-=dt;if(countdown<=0){overlay.className='';overlay.innerHTML=''}}
  },hues
 }
}
