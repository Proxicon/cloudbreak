import * as T from 'three'
import {makeDust,makeGlow} from './impact-textures.js'
import {minerals,stumpHeight,type Hit} from './prospect'
import {lithicForms} from './outcrop-data.js'
import {rootSink} from './tree-section'
import {treeModel,treeVariants} from './tree-models'
import {pulseSeconds,type Harvest,type Pull} from './harvest'
import {stoneGeometry} from './wheel-rocks'
import {drawPull} from './stone-draw'

type Stem=Extract<Hit['shape'],{type:'stem'}>
const tau=2*Math.PI
const point=()=>new T.Vector3()
const smooth=T.MathUtils.smoothstep

// Trace the lower stem of the actual seeded model. A collar centred on the
// planting position can be visibly off on curved trunks and root flares.
function stemProfile(s:Stem){
  const g=treeModel(s.species,s.seed%treeVariants(s.species),0)
  const {position:p,uv}=g.attributes,index=g.index!.array
  const c=Math.cos(s.yaw),b=Math.sin(s.yaw)
  const profile=[]
  let x=s.x,z=s.z,r=s.radius
  for(const level of [.08,.23,.38,.54,stumpHeight,1,1.32,1.65,2,2.5,3,3.6,4.2,5]){
    if(level>s.height*.4)break
    const y=(level+rootSink(s.height))/s.height
    const ring:T.Vector3[]=[]
    for(let i=0;i<index.length;i+=3){
      if(uv.getX(index[i])||Math.min(p.getY(index[i]),p.getY(index[i+1]),p.getY(index[i+2]))>y)continue
      for(let j=0;j<3;j++){
        const a=index[i+j],d=index[i+(j+1)%3],lo=p.getY(a),hi=p.getY(d)
        if(lo>y||hi<=y)continue
        const f=(y-lo)/(hi-lo)
        const u=(p.getX(a)*(1-f)+p.getX(d)*f)*s.height
        const v=(p.getZ(a)*(1-f)+p.getZ(d)*f)*s.height
        const wx=s.x+c*u+b*v,wz=s.z-b*u+c*v
        if(Math.hypot(wx-x,wz-z)<Math.max(s.radius,r)*1.55)ring.push(new T.Vector3(wx,s.y+level,wz))
      }
    }
    if(ring.length>3){
      const box=new T.Box3().setFromPoints(ring),centre=box.getCenter(point())
      x=centre.x;z=centre.z
      r=Math.max(.075,(box.max.x-box.min.x+box.max.z-box.min.z)*.25)
    }
    profile.push({level,x,z,r,ring})
  }
  g.dispose()
  return profile
}

// Draw the visible contour of a convex facet or stem in world space, so
// terrain and other objects still occlude selections on both renderers.
function silhouette(camera:T.Camera,vertices:T.Vector3[]){
  const projected=vertices.map(v=>({v,p:v.clone().project(camera)})).filter(q=>q.p.z<1)
  projected.sort((a,b)=>a.p.x-b.p.x||a.p.y-b.p.y)
  const chain=()=>{
    const result:typeof projected=[]
    for(const q of projected){
      while(result.length>1){
        const a=result[result.length-2].p,b=result[result.length-1].p
        if((b.x-a.x)*(q.p.y-a.y)>(b.y-a.y)*(q.p.x-a.x))break
        result.pop()
      }
      result.push(q)
    }
    result.pop()
    return result
  }
  const left=chain()
  projected.reverse()
  return left.concat(chain()).map(q=>q.v)
}

export function harvestArt(scene:T.Scene,camera:T.Camera){
  const pools:T.InstancedMesh[]=[],object=new T.Object3D(),tint=new T.Color()
  const ribbon=new T.MeshBasicMaterial({toneMapped:false})
  function pool(name:string,shape:T.BufferGeometry,material:T.Material,capacity:number){
    const mesh=new T.InstancedMesh(shape,material,capacity)
    mesh.name='Harvest · '+name
    mesh.frustumCulled=mesh.visible=false
    mesh.count=0;mesh.setColorAt(0,tint)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.instanceColor!.setUsage(T.DynamicDrawUsage)
    scene.add(mesh);pools.push(mesh)
    return mesh
  }
  const fibre=pool('energy filaments',new T.CylinderGeometry(1,1,1,5),ribbon,660)
  const fleck=pool('matter stream',new T.OctahedronGeometry(1),ribbon,320)
  const glow=pool('plasma',new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map:makeGlow(),
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:.55,toneMapped:false}),272)
  const smoke=pool('smoke',new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map:makeDust(),
    transparent:true,depthWrite:false,opacity:.26}),72)
  const up=new T.Vector3(0,1,0),line=point(),a=point(),b=point(),u=point(),v=point(),ray=point(),pos=point()
  const pulls=new Map<string,Pull>()
  scene.userData.harvestPulls=pulls
  const stems=new Map<string,ReturnType<typeof stemProfile>>()
  function profile(id:string,s:Stem){
    let shape=stems.get(id)
    if(!shape){
      if(stems.size>=12)stems.delete(stems.keys().next().value!)
      stems.set(id,shape=stemProfile(s))
    }
    return shape
  }
  let reduced=false,low=false,t=0
  function begin(time:number,flashes:boolean,light:boolean){
    t=time;reduced=flashes;low=light
    pulls.clear()
    for(const m of pools)m.count=0
  }
  function stamp(m:T.InstancedMesh,hex:number){
    if(m.count>=m.instanceMatrix.count)return
    object.updateMatrix()
    m.setColorAt(m.count,tint.setHex(hex))
    m.setMatrixAt(m.count++,object.matrix)
  }
  function haze(p:T.Vector3,r:number,hex:number,ash=false){
    object.position.copy(p)
    object.quaternion.copy(camera.quaternion)
    object.scale.set(r,r,1)
    stamp(ash?smoke:glow,hex)
  }
  function segment(from:T.Vector3,to:T.Vector3,r:number,hex:number,m=fibre){
    object.position.lerpVectors(from,to,.5)
    line.subVectors(to,from)
    object.scale.set(r,Math.max(.0001,line.length())+r,r)
    object.quaternion.setFromUnitVectors(up,line.normalize())
    stamp(m,hex)
  }
  function outline(hit:Hit,pull?:Pull){
    const s=hit.shape,vertices:T.Vector3[]=[]
    const yaw=s.type==='stone'?0:s.yaw,c=Math.cos(yaw),d=Math.sin(yaw)
    const radius=Math.max(.003,camera.position.distanceTo(hit)*.0016)
    function edge(p:T.Vector3,q:T.Vector3){
      segment(a.lerpVectors(p,camera.position,.004),b.lerpVectors(q,camera.position,.004),radius,
        s.type==='stem'?0xffcf81:0x73fff2)
    }
    function vertex(x:number,y:number,z:number){
      const w=new T.Vector3(s.x+c*x+d*z,s.y+y,s.z-d*x+c*z)
      if(pull)w.sub(hit).multiplyScalar(pull.scale).add(pull)
      vertices.push(w)
    }
    if(s.type==='stem'){
      // Follow the two outer tangents independently. A single convex
      // outline would enclose the air between the roots and the fork.
      let left:T.Vector3|undefined,right:T.Vector3|undefined
      for(const row of profile(hit.id,s)){
        if(hit.kind==='stump'&&row.level>stumpHeight||!row.ring.length)break
        let l=row.ring[0],r=l,min=Infinity,max=-Infinity
        for(const p of row.ring){
          const x=pos.copy(p).project(camera).x
          if(x<min){l=p;min=x}
          if(x>max){r=p;max=x}
        }
        if(left&&right){edge(l,left);edge(r,right)}
        left=l;right=r
        if(hit.kind==='stump'&&row.level===stumpHeight)vertices.push(...row.ring)
      }
    }else if(s.type==='shard'){
      for(const face of minerals[s.form])for(const [x,y,z] of face.vertices)vertex((x+s.shear*y)*s.rx,y*s.ry,z*s.rz)
    }else if(s.type==='stone'){
      const m=new T.Matrix4().fromArray(s.matrix),p=stoneGeometry(s.model).attributes.position
      if(pull)drawPull(m,pull)
      for(let i=0;i<p.count;i++)vertices.push(point().fromBufferAttribute(p,i).applyMatrix4(m))
    }else{
      for(const [x,y,z,rx,ry,rz] of lithicForms[s.form].boxes)
        for(const sx of [-rx,rx])for(const sy of [-ry,ry])for(const sz of [-rz,rz])
          vertex((x+sx)*s.scale,(y+sy)*s.scale,(z+sz)*s.scale)
    }
    const rim=silhouette(camera,vertices)
    for(let j=0;j<rim.length;j++){
      const p=rim[j],q=rim[(j+1)%rim.length]
      edge(p,q)
    }
  }
  function collar(hit:Harvest,s:Stem,start:T.Vector3,end:T.Vector3,f:number,age:number){
    const level=hit.kind==='tree'?stumpHeight:.38
    const ring=profile(hit.id,s).find(q=>q.level===level)!
    const turn=Math.atan2(start.x-ring.x,start.z-ring.z)
    const wrap=smooth(f,0,.57),clamp=smooth(f,.26,.86)
    const r=ring.r+.03+(1-clamp)*.15,y=s.y+level
    const d=(1-clamp)*.17+.015
    const count=low?20:38,heat=clamp>.3
    end.set(ring.x+Math.sin(turn)*r,y,ring.z+Math.cos(turn)*r)
    for(const sign of [-1,1]){
      for(let i=0;i<=count;i++){
        const k=i/count,angle=turn+sign*tau*k*wrap
        const height=y+sign*d*(1-.4*Math.cos(k*tau))
        b.set(ring.x+r*Math.sin(angle),height,ring.z+r*Math.cos(angle))
        if(i)segment(a,b,.009+.015*clamp,heat?0xffdf86:0x7affff)
        if(!reduced&&(i%2===0||i===count))haze(b,i===count?.16:.073+.08*clamp,heat?0xff6916:0x1ccaff)
        a.copy(b)
      }
    }
    if(!heat)return
    const fire=hit.finished?1-smooth(age,.09,.44):clamp
    for(let i=0;i<(low?12:32);i++){
      const j=(i*.75488+t*2.75)%1,angle=i*2.4+.21*j
      const spread=r+.28*j*j
      a.set(ring.x+spread*Math.sin(angle),y+j*(.24+.32*Math.sin(i*.86)**2),ring.z+spread*Math.cos(angle))
      b.copy(a);b.y+=.065*fire
      const size=fire*(1-j)
      segment(a,b,.013*size,i%3?0xffad30:0xffefbf,fleck)
      if(!reduced&&i%2===0)haze(a,.18*size,0xff591a)
    }
    for(let i=0;i<(low?4:10);i++){
      const j=(i*.618+t*.81)%1,angle=i*2.4
      pos.set(ring.x+r*Math.sin(angle)+.22*j,y+j*.97,ring.z+r*Math.cos(angle)+.18*j)
      haze(pos,fire*(.16+j*.34)*Math.sin(Math.PI*j),0xa6a6a4,true)
    }
  }
  function extract(hit:Harvest,start:T.Vector3,end:T.Vector3,f:number,age:number){
    const s=hit.shape
    const final=hit.finished||hit.next?smooth(age,0,hit.interval??pulseSeconds):0
    const scale=hit.rock==='formation'?1:(1-.36*f)*(1-final)
    const extent=s.type==='shard'?s.rx:s.type==='rock'?Math.min(1.8,s.height*.38):s.type==='stone'?Math.min(2.6,s.extent):.5
    const r=Math.max(.14,Math.min(2.6,extent)*scale)
    // Pull the cut face slightly out of the ground before the final draw.
    end.copy(hit).lerp(start,.33*final*final)
    end.y+=Math.min(.38,extent*.29)*Math.sin(Math.PI*final)
    if(hit.rock!=='formation')pulls.set(hit.id,{hit,scale,x:end.x,y:end.y,z:end.z})
    ray.subVectors(start,end).normalize()
    u.crossVectors(ray,Math.abs(ray.y)<.95?up:object.position.set(1,0,0)).normalize()
    v.crossVectors(ray,u)
    // Separate currents accelerate, tighten into the beam and flow back
    // to the emitter. The axes follow the sight even in a vertical shaft.
    const count=low?18:34
    for(let strand=0;strand<3;strand++){
      for(let i=0;i<=count;i++){
        const q=i/count,turn=strand*tau/3+t*4.2+q*(7+strand)
        const radius=r*(.09+(1-q)**2)*(.85+.15*Math.sin(turn*3+t))
        b.lerpVectors(end,start,.49*q*q).addScaledVector(u,radius*Math.cos(turn)).addScaledVector(v,radius*Math.sin(turn))
        if(i)segment(a,b,.005+.004*(1-q),strand===1?0xa4d2ff:0x3ffee2)
        if(!reduced&&i%4===0)haze(b,radius*.16+.052,0x21c4ff)
        a.copy(b)
      }
    }
    for(let i=0;i<(low?26:76);i++){
      const q=(i*.617+t*(.84+.12*(i%6)))%1,angle=2.4*i+q*7+t*3
      const radius=(1-q)**3*r*(.5+.71*Math.sin(i*7)**2)+.04
      const size=(.015+.037*Math.sin(i*71)**2)*(1-.68*q)
      a.lerpVectors(end,start,q*q).addScaledVector(u,radius*Math.cos(angle)).addScaledVector(v,radius*Math.sin(angle))
      b.copy(a).addScaledVector(ray,size*(1+5*q))
      segment(a,b,size,i%4?0xafffff:0xffc88a,fleck)
      if(!reduced&&i%3===0)haze(a,size*4,0x39ddff)
    }
  }
  function draw(hit:Harvest,start:T.Vector3,end:T.Vector3,f:number,age:number,mine:boolean){
    if(!mine&&camera.position.distanceToSquared(hit)>120**2)return
    if(hit.shape.type==='stem')collar(hit,hit.shape,start,end,f,age)
    else extract(hit,start,end,f,age)
    if(mine&&!hit.finished&&!hit.slide)outline(hit,pulls.get(hit.id))
  }
  function end(selected?:Hit){
    if(selected)outline(selected,pulls.get(selected.id))
    for(const m of pools){
      m.visible=m.count>0
      if(m.visible){m.instanceColor!.needsUpdate=true;m.instanceMatrix.needsUpdate=true}
    }
  }
  return {begin,draw,end}
}
