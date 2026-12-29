import * as T from 'three'
import {Au,Ti,carbon,nickel,joint,loft,part,panel,ring,oval,batch} from './forge'
import {lightLimit} from './industry'
import {lightTarget,lensDepth,type Helios} from './helios'
import {createFloodlights} from './floodlight'
import {cutAim} from './cutter-sight'

// The model looks down local +Z. Its sealing pad straddles the mounting
// plane, the backs of the three optics sit between the heat sinks.
const lensColour=0xfff4d6
let model:T.Group
function lamp(){
  if(model)return model
  const g=model=new T.Group()
  loft(g,joint,[[-.075,0,.32,.23],[.04,0,.34,.23],[.09,0,.3,.19]],.45)
  loft(g,Ti,[[.04,0,.35,.24],[.08,0,.35,.24],[.12,0,.26,.18]],.48)
  for(const sign of [-1,1]){
    const x=sign*.49
    panel(g,nickel,x*.68,0,.14,.41,.12,.105)
    panel(g,Ti,x,0,.285,.09,.15,.35)
    const pivot=part(g,Au,new T.CylinderGeometry(.104,.104,.14,24),x,0,.404)
    pivot.rotation.z=Math.PI/2
    panel(g,carbon,x*1.16,0,.404,.024,.053,.12)
  }
  loft(g,carbon,[[.18,0,.28,.14],[.23,0,.385,.19],[.4,0,.446,.22]],.46)
  for(let j=-3;j<=3;j++)panel(g,nickel,j*.098,0,.31,.028,.41,.18,.012)
  loft(g,Ti,[[.37,0,.44,.205],[.39,0,.46,.23],[.48,0,.46,.23],[.53,0,.445,.216]],.36)
  loft(g,Au,[[.521,0,.451,.219],[.544,0,.45,.219]],.36)
  loft(g,joint,[[.544,0,.43,.2],[.56,0,.42,.19]],.38)
  for(const x of [-.27,0,.27]){
    ring(g,Ti,x,0,.567,.128,2)
    ring(g,Au,x,0,.576,.109)
    oval(g,lensColour,x,0,lensDepth-.023,.1,.1,.023,true)
  }
  for(const x of [-.32,.32])for(const y of [-.155,.155])oval(g,nickel,x,y,.56,.013,.013,.008)
  batch(g)
  return g
}

// Draw one cached orthographic thumbnail from the same batched geometry.
// No extra WebGL context, image download or off-screen animation loop.
let thumbnail=''
export function heliosPreview(){
  if(thumbnail)return thumbnail
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')!
  canvas.width=352;canvas.height=232
  const pose=new T.Matrix4().makeRotationFromEuler(new T.Euler(.49,.62,-.09))
  const sun=new T.Vector3(-.5,.74,.5).normalize()
  const image=ctx.createImageData(canvas.width,canvas.height)
  const depth=new Float32Array(canvas.width*canvas.height).fill(-Infinity)
  // Large bevels span the three lenses in projection. Test depth at the
  // pixel rather than sorting by triangle centre and losing a lens.
  function triangle(a:T.Vector3,b:T.Vector3,c:T.Vector3,colour:T.Color){
    const left=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x))),right=Math.min(canvas.width-1,Math.max(a.x,b.x,c.x))
    const top=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y))),bottom=Math.min(canvas.height-1,Math.max(a.y,b.y,c.y))
    const bx=b.x-a.x,by=b.y-a.y,cx=c.x-a.x,cy=c.y-a.y,det=bx*cy-by*cx
    if(!det)return
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
      const u=((x-a.x)*cy-(y-a.y)*cx)/det,v=((y-a.y)*bx-(x-a.x)*by)/det
      if(u<0||v<0||u+v>1)continue
      const z=a.z+u*(b.z-a.z)+v*(c.z-a.z),i=y*canvas.width+x
      if(depth[i]>z)continue
      depth[i]=z
      image.data[i*4]=colour.r*255
      image.data[i*4+1]=colour.g*255
      image.data[i*4+2]=colour.b*255
      image.data[i*4+3]=255
    }
  }
  for(const mesh of lamp().children as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial|T.MeshBasicMaterial>[]){
    const points=mesh.geometry.attributes.position
    for(let i=0;i<points.count;i+=3){
      const v=[0,1,2].map(j=>{
        const p=new T.Vector3().fromBufferAttribute(points,i+j)
        p.z-=.28
        return p.applyMatrix4(pose)
      })
      const normal=T.Triangle.getNormal(v[0],v[1],v[2],new T.Vector3())
      if(normal.z<=0)continue
      const shade=mesh.material instanceof T.MeshBasicMaterial?1:.38+.8*Math.max(0,normal.dot(sun))
      const colour=mesh.material.color.clone().multiplyScalar(shade).convertLinearToSRGB()
      for(const p of v)p.set(176+p.x*263,119-p.y*263,p.z)
      triangle(v[0],v[1],v[2],colour)
    }
  }
  ctx.putImageData(image,0,0)
  thumbnail=canvas.toDataURL()
  return thumbnail
}

function instances(scene:T.Scene,close:boolean){
  let g:T.Group
  if(close)g=lamp()
  else{
    g=new T.Group()
    panel(g,Ti,0,0,.36,1,.44,.39,0)
    part(g,lensColour,new T.BoxGeometry(.77,.24,.06),0,0,.566,1,1,1,true)
  }
  return (g.children as T.Mesh[]).map(part=>{
    const mesh=new T.InstancedMesh(part.geometry,part.material,lightLimit)
    mesh.name=close?'Helios floodlight':'Helios distant'
    mesh.castShadow=close&&part.castShadow
    mesh.receiveShadow=part.receiveShadow
    mesh.count=0
    scene.add(mesh)
    return mesh
  })
}
const up=new T.Vector3(0,1,0),right=new T.Vector3(1,0,0)
function transform(l:Helios){
  const z=new T.Vector3(l.nx,l.ny,l.nz)
  const x=new T.Vector3().crossVectors(Math.abs(l.ny)>.99?right:up,z).normalize()
  const y=new T.Vector3().crossVectors(z,x)
  return new T.Matrix4().makeBasis(x,y,z).setPosition(l.x,l.y,l.z)
}
type World=Parameters<typeof cutAim>[1]&{caves:{solid:(x:number,y:number,z:number)=>boolean},
  rock:(x:number,y:number,z:number)=>boolean,protectedSite:(x:number,z:number)=>boolean}
export function heliosView(scene:T.Scene){
  let native=!!scene.userData.nativeOcean,illuminate=createFloodlights(scene,native)
  let lights:Helios[]=[],poses:T.Matrix4[]=[],dirty=false,armed=false
  let groups:T.InstancedMesh[][]|undefined
  const levels=new Uint8Array(lightLimit)
  const ghost=new T.Group()
  const finish=new T.MeshBasicMaterial({color:0x75ffda,opacity:.48,transparent:true,depthWrite:false})
  ghost.add(new T.Mesh(new T.BoxGeometry(.98,.46,.49),finish))
  ghost.children[0].position.z=.33
  for(const x of [-.27,0,.27])ring(ghost,lensColour,x,0,.6,.117,1,true)
  ghost.visible=false;ghost.matrixAutoUpdate=false
  scene.add(ghost)
  const hint=document.createElement('div')
  hint.id='heliosHint';hint.hidden=true
  document.body.append(hint)
  let command:{op:'mountLight'|'recoverLight',yaw:number,pitch:number}|undefined
  let shortcut=6
  function arm(on:boolean,key=6){
    shortcut=key
    armed=on;command=undefined;ghost.visible=false;hint.hidden=true
  }
  function aim(camera:T.Camera,world:World,p:T.Vector3,planet:number,count:number,owner?:string,rightClick=false){
    if(!armed)return
    const {cutYaw:yaw,cutPitch:pitch}=cutAim(camera,world,'Pilot',p)
    const t=lightTarget(p,planet,yaw,pitch,lights,world.caves.solid,world.rock)
    const recover=t?.op==='recoverLight'
    const reason=!t?'Aim at rock within 24 m':recover?(t.light.owner!==owner?'Another pilot’s light':''):
      world.protectedSite(t.light.x,t.light.z)?'Protected landing area or rail line':
      !count?'Empty pack · Recover a light':lights.some(l=>Math.hypot(l.x-t.light.x,l.y-t.light.y,l.z-t.light.z)<2)?'Leave 2 m between lights':''
    command=t&&!reason?{op:t.op,yaw,pitch}:undefined
    ghost.visible=!!t&&!recover
    if(ghost.visible&&t){
      ghost.matrix.copy(transform(t.light));ghost.matrixWorldNeedsUpdate=true
      finish.color.set(reason?0xff795e:0x75ffda)
    }
    hint.hidden=false
    const text='Helios × '+count+'  ·  '+(reason||((rightClick?'Right click':'Click')+' to '+(recover?'recover':'mount')))+'  ·  '+shortcut+' exit'
    if(hint.textContent!==text)hint.textContent=text
  }
  function sync(next:Helios[]){
    lights=next
    poses=lights.map(transform)
    dirty=true
    levels.fill(0)
    command=undefined
  }
  function update(eye:T.Vector3){
    if(native!==!!scene.userData.nativeOcean){
      illuminate([],eye)
      native=!!scene.userData.nativeOcean
      illuminate=createFloodlights(scene,native)
    }
    illuminate(lights,eye)
    if(!groups&&!lights.length)return false
    groups??=[instances(scene,true),instances(scene,false)]
    for(let i=0;i<lights.length;i++){
      const l=lights[i],d=(l.x-eye.x)**2+(l.y-eye.y)**2+(l.z-eye.z)**2
      const level=d<(levels[i]===1?58:48)**2?1:d<320**2?2:0
      if(level!==levels[i]){levels[i]=level;dirty=true}
    }
    if(!dirty)return false
    dirty=false
    groups.forEach((meshes,index)=>{
      for(const m of meshes){
        m.count=0
        for(let i=0;i<poses.length;i++)if(levels[i]===index+1)m.setMatrixAt(m.count++,poses[i])
        m.visible=m.count>0
        m.instanceMatrix.needsUpdate=true
        if(m.visible)m.computeBoundingSphere()
      }
    })
    return true
  }
  return {update,sync,aim,arm,get active(){return armed},get command(){return command},get lights(){return lights}}
}
