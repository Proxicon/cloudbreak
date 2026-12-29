import * as T from 'three'
import {cultivated} from './forest'
import {treeBatches} from './forest-view'
import {treeVariants} from './tree-models'
import {treeSection,rootSink} from './tree-section'
import {flightProjection} from './projection'
import {Au,carbon,Ti,joint,ice,loft,ring,panel,line,batch} from './forge'
import {wateredSoil} from './oasis-soil.js'

// Each condition is shared across matching seeded TreeGen forms. Cull whole
// leaf cards from the index so shadows thin together with the visible crown.
// The trunk's vertical coordinates survive even terminal drought.
export function crownCondition(t){
  const veteran=Math.min(4,Math.floor(t.age/21600)),young=t.litres<200
  const damage=t.dead?9:Math.min(8,Math.floor(t.stress*9))
  return {key:[veteran,damage,Number(young)].join('-'),prepare(g){
    const {position:p,color:c,uv}=g.attributes
    const stress=damage/9,age=veteran/4
    for(let i=0;i<p.count;i++){
      const leaf=uv.getX(i)>0,x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      const spread=1+.22*age-(young?.28:0)*Math.min(1,y*3)
      const russet=leaf?stress:age*.26
      const grain=leaf?1:1+.16*age*Math.sin(72*x+89*z+3*y)
      p.setXYZ(i,x*spread,y-(leaf?.018*stress*Math.hypot(x,z):0),z*spread)
      c.setXYZ(i,c.getX(i)*grain*(1+1.08*russet),c.getY(i)*grain*(1-.58*russet),c.getZ(i)*grain*(1-.66*russet))
    }
    if(damage){
      const original=g.index.array,kept=[]
      for(let i=0;i<original.length;i+=3){
        const a=original[i]
        if(uv.getX(a)>0){
          const score=(Math.imul(a+1,2654435761)>>>0)/4294967296
          if(score<stress*stress)continue
        }
        kept.push(a,original[i+1],original[i+2])
      }
      g.setIndex(kept)
    }
    g.computeBoundingBox();g.computeBoundingSphere()
    return g
  }}
}

function hose(){
  const root=new T.Group()
  root.name='Oasis · backpack sprayer'
  loft(root,carbon,[[-.39,0,.046,.046],[-.36,0,.065,.065],[-.16,0,.067,.067],[-.09,0,.05,.05]],1,18)
  loft(root,Ti,[[-.17,0,.071,.071],[-.15,0,.079,.079],[-.1,0,.079,.079],[-.03,0,.063,.063]],1,24)
  loft(root,joint,[[-.036,0,.067,.067],[-.01,0,.069,.069],[0,0,.058,.058]],1,24)
  ring(root,Au,0,0,-.10,.08,2)
  ring(root,ice,0,0,-.009,.068,1.2,true)
  for(let i=0;i<6;i++)ring(root,Ti,0,0,-.21-i*.021,.067,1.5)
  panel(root,carbon,0,-.092,-.31,.08,.16,.086,.018)
  line(root,joint,[[0,0,-.37],[.035,-.15,-.47],[.12,-.34,-.69],[.088,-.19,-.94],[0,-.09,-1]],.04)
  batch(root)
  return root
}
const axis=new T.Vector3(0,0,1)
// A continuous column narrows out of the nozzle. Thin streaks peel off
// along the arc, widening into the spray as it approaches the soil.
function stream(scene){
  const rings=28,sides=10
  const g=new T.BufferGeometry(),faces=[],col=[]
  const pos=new T.BufferAttribute(new Float32Array((rings+1)*sides*3),3).setUsage(T.DynamicDrawUsage)
  for(let i=0;i<=rings;i++)for(let k=0;k<sides;k++){
    const j=i*sides+k,next=i*sides+(k+1)%sides
    if(i)faces.push(j-sides,j,next,next,next-sides,j-sides)
    const glint=k%4===0
    col.push(glint?.62:.12,glint?.92:.58,1)
  }
  g.setAttribute('position',pos)
  g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.setIndex(faces)
  const jet=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.57,side:T.DoubleSide,depthWrite:false}))
  jet.frustumCulled=false;jet.name='Oasis · water jet';scene.add(jet)
  const p=new T.Vector3(),across=new T.Vector3(),up=new T.Vector3(),dir=new T.Vector3()
  function update(a,b,time){
    jet.visible=true
    dir.subVectors(b,a)
    const arc=.04+dir.length()*.035
    across.set(-dir.z,0,dir.x)
    if(across.lengthSq()<.00001)across.set(1,0,0)
    across.normalize()
    up.crossVectors(across,dir).normalize()
    for(let i=0;i<=rings;i++){
      const u=i/rings
      p.lerpVectors(a,b,u)
      p.y+=4*u*(1-u)*arc
      const r=.032*(1-.83*u)*(1+.14*Math.sin(1.9*i-time*32))
      for(let k=0;k<sides;k++){
        const theta=2*Math.PI*k/sides+.09*i+.25*Math.sin(3*time)
        const x=Math.cos(theta)*r,y=Math.sin(theta)*r
        pos.setXYZ(i*sides+k,p.x+x*across.x+y*up.x,p.y+y*up.y,p.z+x*across.z+y*up.z)
      }
    }
    pos.needsUpdate=true
  }
  return {jet,update,dispose(){scene.remove(jet);g.dispose();jet.material.dispose()}}
}
function handWater(scene){
  const tools=[],streams=[],pose=new T.Object3D(),to=new T.Vector3(),from=new T.Vector3()
  const droplets=new T.InstancedMesh(new T.SphereGeometry(1,6,4),
    new T.MeshBasicMaterial({color:0xb1e9ff,transparent:true,depthWrite:false,opacity:.62}),16*192)
  droplets.name='Oasis · spray and refill'
  droplets.frustumCulled=false;droplets.count=0;scene.add(droplets)
  function draw(frame,time,low,moving){
    droplets.count=0
    let n=0
    for(const flow of [frame.oasis?.sprays??[],frame.oasis?.refills??[]]){
      for(const q of flow){
        const refill=!q.from
        const state=moving?.get(q.actor)
        const pilot=frame.pilots?.find(p=>p.id===q.actor)
        if(!pilot||!state?.pos||n>=16)continue
        const yaw=state.yaw??pilot.yaw
        to.set(q.x,q.y,q.z)
        from.copy(state.pos)
        if(refill)from.add(pose.position.set(.31*Math.cos(yaw)-.56*Math.sin(yaw),1.09,-.31*Math.sin(yaw)-.56*Math.cos(yaw)))
        else from.add(pose.position.set(q.from.x-pilot.x,q.from.y-pilot.y,q.from.z-pilot.z))
        const span=from.distanceTo(to)
        if(span<.04)continue
        const tool=tools[n]??=hose()
        if(!tool.parent)scene.add(tool)
        tool.visible=true;tool.position.copy(from);tool.lookAt(to)
        for(const o of tool.children)o.castShadow=!low&&!o.material.isMeshBasicMaterial
        const column=streams[n]??=stream(scene)
        column.update(from,to,time)
        n++
        const count=low?92:192
        const t=time*Math.min(3,17/span),wide=refill?.05:Math.min(4.7,.34*span)
        pose.quaternion.setFromUnitVectors(axis,pose.position.subVectors(to,from).normalize())
        for(let i=0;i<count;i++){
          const u=(i*.618033989+t*(refill?-1:1)+100000)%1
          const a=i*2.395
          const r=u*u*wide*(i%3===0?.09:Math.sqrt(i/count))
          pose.position.lerpVectors(from,to,u)
          pose.position.x+=Math.cos(a)*r
          pose.position.z+=Math.sin(a)*r
          pose.position.y+=4*u*(1-u)*(.04+span*.035)+(refill?0:Math.sin(4.1*a)*r*.085)
          const s=(refill?.008:.003+.018*u)*(low?1.12:1)
          pose.scale.set(s,s,s+.28*span/count)
          pose.updateMatrix()
          droplets.setMatrixAt(droplets.count++,pose.matrix)
        }
      }
    }
    for(;n<tools.length;n++)tools[n].visible=streams[n].jet.visible=false
    droplets.visible=droplets.count>0
    if(droplets.visible)droplets.instanceMatrix.needsUpdate=true
  }
  function dispose(){
    for(const t of tools){scene.remove(t);t.traverse(o=>o.geometry?.dispose())}
    for(const s of streams)s.dispose()
    scene.remove(droplets);droplets.dispose();droplets.geometry.dispose();droplets.material.dispose()
  }
  return {draw,dispose}
}

function preview(scene,world){
  const n=72,g=new T.BufferGeometry()
  const positions=new T.BufferAttribute(new Float32Array(6*n),3).setUsage(T.DynamicDrawUsage)
  g.setAttribute('position',positions)
  const ring=new T.LineSegments(g,new T.LineBasicMaterial({transparent:true,opacity:.88,depthWrite:false}))
  ring.name='Oasis · planting and spray area'
  ring.frustumCulled=false;ring.visible=false;scene.add(ring)
  function draw(oasis){
    const mode=scene.userData.oasisMode,planting=mode==='plant'
    const q=planting?oasis?.plantHere:mode==='spray'?oasis?.sprayHere:null
    ring.visible=!!q
    if(!q)return
    const r=planting?.65:5
    for(let i=0;i<2*n;i++){
      const a=(i>>1)*Math.PI*2/n+(i%2)*.066
      const x=q.x+r*Math.cos(a),z=q.z+r*Math.sin(a)
      positions.setXYZ(i,x,world.bedAt(x,z)+.075,z)
    }
    positions.needsUpdate=true
    ring.material.color.set(q.reason?0xff775b:planting?(q.irrigated?0x7bfccd:0xf2c675):0x98e5ff)
  }
  return {draw,dispose(){scene.remove(ring);g.dispose();ring.material.dispose()}}
}

export function createGroveView(scene,world){
  const trees=treeBatches(scene,world.modern),soil=wateredSoil(scene,world)
  const hand=handWater(scene),marker=preview(scene,world),stumps=new Map()
  const tint=new T.Color(),capMat=new T.MeshStandardMaterial({vertexColors:true,color:0xc69765,side:T.DoubleSide})
  let frame
  const arms=scene.userData.hosePitch=new Map()
  function release(s){
    scene.remove(s.cap)
    s.cap.geometry.dispose()
  }
  function reset(){
    for(const s of stumps.values())release(s)
    stumps.clear()
    trees.reset();soil.reset();arms.clear()
  }
  function sync(f){
    if(frame&&f.planet!==frame.planet)reset()
    frame=f
    world.prospect.setGrove(f.oasis?.trees??[])
    arms.clear()
    for(const q of [...f.oasis?.sprays??[],...f.oasis?.refills??[]]){
      const p=f.pilots?.find(p=>p.id===q.actor)
      if(p)arms.set(q.actor,Math.atan2(q.y-p.y-1.73,Math.hypot(q.x-p.x,q.z-p.z)))
    }
  }
  function draw(camera,seconds,low,moving){
    if(!frame)return
    const o=frame.oasis,eye=camera.position
    marker.draw(o);hand.draw(frame,seconds,low,moving);soil.draw(frame,camera,low)
    for(const s of stumps.values())s.live=false
    trees.begin(seconds,frame.planet===3,low)
    const [radius,,limit]=flightProjection(eye.y)
    for(const site of o?.trees??[]){
      const d=Math.hypot(eye.x-site.x,eye.y-site.y,eye.z-site.z)
      if(d>1500||site.stump&&d>140||world.caves.opened?.(site.x,site.z))continue
      const t=cultivated(site),variant=t.seed%treeVariants(t.species)
      t.y=world.bedAt(t.x,t.z)-rootSink(t.height)
      if(!scene.userData.nativeOcean&&eye.y>55){
        const dx=t.x-eye.x,dz=t.z-eye.z,r=Math.hypot(dx,dz)
        if(r>1){
          const bend=T.MathUtils.smoothstep(eye.y,55,260),angle=Math.min(limit,r/radius)
          const k=bend*((radius+t.y)*Math.sin(angle)/r-1)
          t.x+=dx*k;t.z+=dz*k;t.y+=bend*((radius+t.y)*Math.cos(angle)-radius-t.y)
        }
      }
      tint.set(site.dead?0x918379:0xffffff)
      if(site.stump){
        let s=stumps.get(t.key)
        if(!s){
          const part=treeSection(t,false),cap=new T.Mesh(part.cap,capMat)
          cap.receiveShadow=true;cap.name='Oasis · end grain';scene.add(cap)
          s={cap,base:part.stump};stumps.set(t.key,s)
        }
        s.live=true;s.cap.position.set(t.x,t.y,t.z)
        s.cap.scale.setScalar(t.height);s.cap.rotation.y=t.yaw
        trees.add(t,variant,0,tint,0,0,0,undefined,s.base)
      }else{
        const size=t.height/Math.max(1,d)
        const level=size>(low?.42:.31)?0:size>.095?1:2
        trees.add(t,variant,level,tint,T.MathUtils.smoothstep(d,1200,1500),0,0,undefined,undefined,crownCondition(site))
      }
    }
    trees.end()
    for(const [id,s] of stumps)if(!s.live){release(s);stumps.delete(id)}
  }
  return {sync,draw,dispose(){
    reset();capMat.dispose();trees.dispose();soil.dispose();hand.dispose();marker.dispose()
    delete scene.userData.hosePitch
  }}
}
