import * as T from 'three'
import {palettes,firePresets} from '../vendor/fireyjs/presets.js'
import {jetSupply} from '../vendor/fireyjs/combustion.js'

type Jet='afterburner'|'methalox'|'vacuum'|'hall'|'balloon'
const profiles=new Map<string,T.BufferGeometry>()
// Bake a rippled envelope and standing pressure waves into two nested
// surfaces. All ports share five pairs of shapes, including on WebGL.
function shape(mode:Jet,core:boolean){
 const key=mode+core
 let g=profiles.get(key)
 if(g)return g
 const rings:T.Vector2[]=[]
 for(let j=0;j<=24;j++){
  const u=j/24
  const radius=mode==='vacuum'?1+1.65*u:mode==='hall'?1-.52*u:
    mode==='balloon'?.76+.97*Math.sin(u*3.14):
    .97+.18*Math.sin(u*(mode==='afterburner'?23:14))*(1-u)
  rings.push(new T.Vector2(.002+radius*Math.pow(1-u,core?.62:.46),u))
 }
 g=new T.LatheGeometry(rings,12)
 const p=g.getAttribute('position'),colors=[]
 for(let i=0;i<p.count;i++){
  const h=p.getY(i),a=2*Math.PI*Math.floor(i/25)/12
  const wave=Math.sin(3*a+9*h)+.44*Math.sin(5*a-17*h)
  const q=1+wave*h*(mode==='balloon'?.23:.07)
  p.setXYZ(i,p.getX(i)*q,h,p.getZ(i)*q)
  const heat=(1-.83*h)*(.93+.07*wave)
  colors.push(heat,heat,heat)
 }
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 profiles.set(key,g)
 return g
}

export function burner(parent:T.Object3D,x:number,y:number,z:number,rear=false){
 const root=new T.Group()
 root.position.set(x,y,z)
 root.rotation.x=rear?Math.PI/2:Math.PI
 parent.add(root)
 const layers=[false,true].map(core=>{
  const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:core?.89:.48,
   blending:T.AdditiveBlending,depthWrite:false,toneMapped:false,side:T.DoubleSide})
  mat.forceSinglePass=true
  mat.userData.surface=22
  const mesh=new T.Mesh(shape('hall',core),mat)
  root.add(mesh)
  return mesh
 })
 let previous='',last=''
 return (mode:Jet,t:number,radius:number,length:number,accent='methane')=>{
  root.visible=length>.015
  if(!root.visible)return
  const preset=firePresets[mode]
  if(mode!==previous){
   layers[0].geometry=shape(mode,false)
   layers[1].geometry=shape(mode,true)
   previous=mode
  }
  if(last!==accent){
   const ink=palettes[accent as keyof typeof palettes]??palettes.methane
   const gain=1.55/Math.max(...ink.body)
   layers[0].material.color.fromArray(ink.body).multiplyScalar(gain)
   layers[1].material.color.fromArray(ink.core).multiplyScalar(gain*.92).addScalar(.22)
   last=accent
  }
  const phase=t*preset.speed
  root.scale.set(radius,length*(.985+.025*Math.sin(21*phase)+.018*Math.sin(47*phase)),radius)
  layers[0].rotation.y=phase*2
  layers[1].rotation.y=-phase*3
  layers[1].scale.set(.61,mode==='balloon'?.55:.74,.61)
 }
}

// Sample the balloon valve at actual throttle, never the demo's periodic
// auto-ignition. Both pilot flames stay attached to the moving backpack.
export const nozzle={offset:.21,height:.025,back:-.32} as const
export function backpack(suit:T.Group){
 const ports=[-1,1].map(s=>burner(suit,s*nozzle.offset,nozzle.height,nozzle.back))
 let throttle=0
 return (dt:number,t:number,on:boolean,show:boolean,accent:string)=>{
  throttle=T.MathUtils.damp(throttle,on?1:0,18,dt)
  const flow=jetSupply('balloon',.43*throttle)
  ports.forEach((port,i)=>port('balloon',t+i,.033+flow*.05,show?flow*1.21:0,flow<.13?'gas':accent))
  return show?flow:0
 }
}
