import * as T from 'three'
import {slabPosition} from './harvest.ts'
import {makeDust,makeGlow} from './impact-textures.js'
import {stationPose,lens} from './bore-stations.js'
import {mounts} from './miner-model.js'

import {litres,reminder,shortcutName,shortcuts} from './kit-panels'
import {worlds} from './orbital'

export function toolBar(parent){
  const bar=document.createElement('div'),slots=document.createElement('div'),status=document.createElement('small')
  bar.className='equipment'
  slots.className='kitBar'
  bar.setAttribute('aria-label','Equipped tools')
  bar.hidden=true
  bar.append(slots,status)
  const info=document.createElement('div')
  info.id='oasisStatus'
  info.hidden=true
  const lines=['risk','activity','balance','source'].map(name=>{
    const line=document.createElement('div')
    line.className=name
    info.append(line)
    return line
  })
  parent.append(bar,info)
  let previous=''
  return (enabled,loadout,equipped,stock,oasis,message,action)=>{
    bar.hidden=!enabled
    const roots=oasis?.roots??{}
    const key=[loadout.label,...loadout.slots,equipped,stock.helios,...loadout.slots.map(id=>roots[id.slice(5)])].join('|')
    if(previous!==key){
      previous=key
      slots.innerHTML=shortcuts(loadout,stock,roots,equipped)
    }
    const title=shortcutName(equipped,loadout)+' · '+message
    if(status.textContent!==title)status.textContent=title
    const {risk,activity,ship,pack,refill,plantHere,valve,hitch,sprayHere}=oasis??{}
    const notes=[
      risk?'Drought · '+worlds[risk.planet]+' ('+Math.round(risk.x)+', '+Math.round(risk.z)+') · '+Math.ceil(risk.remaining/60)+' min left':'',
      reminder(activity),
      ship&&(equipped==='excavator'||ship.waterL||ship.tanker||ship.open||ship.pipe)?
        'Ship '+litres(ship.waterL)+' / '+litres(ship.capacity)+(ship.tanker?' · Tanker '+litres(ship.tankerL)+' / 50,000 L':''):
        action==='refill'||refill||sprayHere&&equipped==='excavator'||equipped.startsWith('root:')?
          (action==='refill'?'Filling pack ':'Backpack ')+litres(pack??0)+' / 250 L':'',
      ship?.open||ship?.pipe?'Pipe '+Math.round(ship.pipe)+' / 100 m · '+ship.hint:
        valve?'Outlet '+(valve.open?'open':'closed')+' · '+litres(valve.waterL)+(valve.reason?' · '+valve.reason:''):
        hitch?.hint|| (equipped.startsWith('root:')&&plantHere?plantHere.reason||(plantHere.irrigated?'Water reaches here':'Needs hand watering'):'')
    ]
    for(let i=0;i<lines.length;i++)if(lines[i].textContent!==notes[i])lines[i].textContent=notes[i]
    info.hidden=!notes.some(Boolean)
  }
}

// The whole scene shares one transient pool. Nothing here changes collision,
// water or the simulation random stream. Use instancing on both renderers.
function fragments(scene,camera){
  const dummy=new T.Object3D(),tint=new T.Color()
  const batches=[]
  function batch(geometry,material,count){
    const mesh=new T.InstancedMesh(geometry,material,count)
    mesh.visible=mesh.frustumCulled=false
    // Allocate the colour attribute before shader preparation. The first
    // confirmed strike should only fill the existing instance buffers.
    mesh.setColorAt(0,tint)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
    const pool={mesh,slots:Array.from({length:count},()=>({end:0})),cursor:0}
    batches.push(pool)
    return pool
  }
  const chips=batch(new T.DodecahedronGeometry(1),new T.MeshStandardMaterial({roughness:1,flatShading:true}),96)
  const grit=batch(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({
    map:makeDust(),transparent:true,depthWrite:false,opacity:.37}),90)
  const embers=batch(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({toneMapped:false}),128)
  function burst(t,p,hit,low,reduced,floor){
    const size=Math.min(2.6,.58+p.width*.092)
    const bed=floor(hit.x,hit.z,hit.y)
    const rand=()=>Math.random()-.5
    for(const pool of batches){
      const rock=pool===chips,dust=pool===grit
      const count=rock?5:dust?4:reduced?2:13
      for(let i=0;i<(low?Math.ceil(count*.5):count);i++){
        const q=pool.slots[pool.cursor++%pool.slots.length]
        const u=rand()*size*(dust?2.9:1.6),v=size*(.15+Math.random()*.65)
        q.x=hit.x+u*p.dz-v*p.dx
        q.y=hit.y+rand()*size
        q.z=hit.z-u*p.dx-v*p.dz
        const fan=rand()*(dust?2:rock?5:20)*size,kick=(.4+Math.random())*(dust?1:rock?2:5)*size
        q.dx=p.dz*fan-kick*p.dx
        q.dz=-p.dx*fan-kick*p.dz
        q.dy=(dust?-.98+rand():rock?rand()*4-1:rand()*16)*size
        q.start=t
        // At feed speed the cockpit reaches the strike in just over a
        // second. Let the cloud disperse before flying into it.
        q.life=(dust?.57:rock?1.32:.33)*(.64+.62*Math.random())
        q.end=t+q.life
        q.r=(.5+Math.random())*(dust?.35:rock?.074:.022)*size
        q.spin=rand()*15
        q.floor=Math.min(hit.y-.2,bed)+q.r
        q.colour=rock?(i%2?0x584234:0x917766):dust?(i%2?0xb69a82:0xd2bda4):(i%3?0xffaf55:0xffedba)
      }
    }
  }
  function step(t){
    for(const {mesh,slots} of batches){
      let n=0
      for(const q of slots){
        if(q.end<=t)continue
        const age=t-q.start,u=age/q.life,dust=mesh===grit.mesh,rock=mesh===chips.mesh
        const r=q.r*(dust?.4+2.1*u:1)*Math.min(1,(1-u)*(dust?2:4))
        let y=q.y+q.dy*age-(dust?1.6:7.3)*age*age
        if(rock&&y<q.floor){
          // One inelastic bounce, followed by a short slide.
          const impact=(q.dy+Math.sqrt(q.dy*q.dy+29.2*Math.max(0,q.y-q.floor)))/14.6
          const dt=Math.max(0,age-impact)
          y=q.floor+Math.max(0,dt*(1.15-7.3*dt))
        }
        dummy.position.set(q.x+q.dx*age,y,q.z+q.dz*age)
        dummy.rotation.set(q.spin*age,q.spin,age*5)
        if(dust){
          dummy.quaternion.copy(camera.quaternion)
          dummy.rotateZ(q.spin*(1+age*.12))
          dummy.scale.set(r*1.55,r*1.24,1)
        }
        else if(rock)dummy.scale.set(r,r*.51,r*.81)
        else{
          dummy.quaternion.setFromUnitVectors(axis,velocity.set(q.dx,q.dy-14.6*age,q.dz).normalize())
          dummy.scale.set(r,r*5,r)
        }
        dummy.updateMatrix()
        mesh.setColorAt(n,tint.setHex(q.colour))
        mesh.setMatrixAt(n++,dummy.matrix)
      }
      mesh.count=n
      mesh.visible=n>0
      if(n){mesh.instanceColor.needsUpdate=true;mesh.instanceMatrix.needsUpdate=true}
    }
  }
  const axis=new T.Vector3(0,1,0),velocity=new T.Vector3()
  return {burst,step}
}

// Strike positions travel with the actual excavation. Interpolate only
// the nozzle with the pilot, so the rock face stays fixed in world space.
export function beams(scene,sound,caves,camera,extraction){
  const active=new Map()
  const geometry=new T.CylinderGeometry(.75,1,1,8)
  const core=new T.MeshBasicMaterial({color:0xcbffff,toneMapped:false})
  const glow=new T.MeshBasicMaterial({color:0x16bfff,transparent:true,opacity:.24,depthWrite:false,blending:T.AdditiveBlending})
  const ion=new T.MeshBasicMaterial({color:0x52edff,toneMapped:false})
  const hot=new T.MeshBasicMaterial({color:0xffdb91,toneMapped:false})
  const up=new T.Vector3(0,1,0),delta=new T.Vector3(),start=new T.Vector3(),end=new T.Vector3()
  const debris=fragments(scene,camera),viewRay=new T.Vector3()
  function lance(){
    const line=new T.Group()
    line.add(new T.Mesh(geometry,core),new T.Mesh(geometry,glow),new T.Mesh(geometry,ion))
    line.children[1].scale.set(3,1,3)
    return line
  }
  const tip=new T.IcosahedronGeometry(1,1)
  const halo=new T.SpriteMaterial({map:makeGlow(),color:0xff983b,depthWrite:false,blending:T.AdditiveBlending})
  function fall(fx){
    if(fx.contact)sound.play('cutfall','combat',.6,.82,fx.at,105,.4)
    fx.contact=false
  }
  return (list,local,reduced=false,low=false,moving=undefined,worldTime=0,localPod,hullById)=>{
    const live=new Set(),t=performance.now()*.001
    extraction.begin(t,reduced,low)
    for(const p of list){
      if(p.blocked)continue
      const id=p.id,at=id===local?undefined:p
      const harvest=p.harvest?.slide?{...p.harvest,...slabPosition(p.harvest.slide,worldTime)}:p.harvest
      live.add(id)
      let fx=active.get(id)
      if(!fx){
        const group=new T.Group(),hit=new T.Vector3(),focus=new T.Mesh(tip,hot)
        const corona=new T.Sprite(halo)
        const lines=[lance(),lance()]
        group.add(...lines,focus,corona)
        scene.add(group)
        fx={group,lines,hit,focus,corona,contact:false,lastRock:-Infinity,next:0,at,heavy:p.station!==undefined}
        group.name='Excavator · '+id
        active.set(id,fx)
        if(!p.echo){
          if(fx.heavy)sound.play('borespin','combat',.67,1,at,240)
          else sound.play('cuton','combat',.32,1,at,105)
        }
      }
      fx.at=at
      const gain=p.width>10?.88:1
      if(p.ready&&p.restore)sound.bed('oasisearth','vehicles',.42,gain,at,135,!!at,'fill'+id)
      else if(p.ready&&!p.harvest){
        if(fx.heavy)sound.bed('borecut','combat',p.contact?.73:.37,p.contact?.94:1.07,at,240,!!at,'bore'+id)
        else sound.bed('cutbeam','combat',.19,gain,at,130,!!at,'coil'+id)
      }
      if(p.contact&&p.strike){
        fx.hit.fromArray(p.strike)
        fx.lastRock=p.harvest?-Infinity:t
      }
      // At 6 m/s a walking cutter reaches the next column about every
      // 0.67 s. Bridge that interval without restarting the rock loop.
      const loaded=p.ready&&t-fx.lastRock<(p.kind==='Pilot'?.72:.37)
      if(loaded){
        if(!fx.contact)sound.play('cutstone','combat',.56,gain,at,115,.35)
        sound.bed('cutload','combat',fx.heavy?.42:.66,gain,at,fx.heavy?190:125,!!at,'rock'+id)
        if(t>=fx.next){
          debris.burst(t,p,fx.hit,low,reduced,caves.floor)
          fx.next=t+.084
        }
      }else fall(fx)
      fx.contact=loaded
      const track=moving?.get(id),hand=p.kind==='Pilot'
      const pod=p.station===undefined?undefined:id===local&&localPod?localPod:track?
        stationPose(track.pos,track.yaw,p.station,p.pan,p.pitch):p
      const q=pod??track?.pos??p
      const h=hand?1.23:p.above*.38,d=p.reach
      const pulse=reduced?.4:.5+.5*Math.sin(74*t)
      const radius=Math.min(.086,.014+p.width*.003)*(loaded||p.harvest ? .85+.38*pulse : .55)
      // Debris and audio can ring out, but the beam must leave the old
      // impact as soon as the operator moves the sight.
      let onFace=!!(p.contact&&p.strike)
      if(id===local){
        // Track the current frame even between network pulses. Leave
        // dust at the confirmed strike when sweeping off that surface.
        camera.getWorldDirection(viewRay)
        delta.subVectors(fx.hit,camera.position)
        onFace=onFace&&(!!p.harvest||delta.dot(viewRay)>.998*delta.length())
        const ahead=delta.set(q.x,q.y+p.eye,q.z).sub(camera.position).dot(viewRay)
        end.copy(camera.position).addScaledVector(viewRay,Math.max(1,ahead+d))
      }else {
        const ray=pod??p
        end.set(q.x+ray.dx*ray.flat*d,q.y+ray.eye+ray.dy*d,q.z+ray.dz*ray.flat*d)
      }
      if(onFace)end.copy(fx.hit)
      const spread=pod?lens.spread:hand?.34:Math.min(9,p.width*.5)
      const nose=hand?.38:p.width*.62
      // A lunar lock names each independently confirmed facet. Allocate
      // auxiliary beams only on demand, sharing the ordinary cutter meshes.
      const links=harvest?.links,count=links?1+links.length:hand?1:2
      const hull=links&&hullById?.(id)
      fx.group.userData.lunarBeams=links?count:0
      while(fx.lines.length<count){
        const extra=lance()
        fx.lines.push(extra)
        fx.group.add(extra)
      }
      for(let i=0;i<fx.lines.length;i++){
        const line=fx.lines[i]
        line.visible=p.ready&&i<count
        if(!line.visible)continue
        const side=links?(count===1?0:spread*(1-2*i/(count-1))):i?-spread:spread
        if(hull){
          if(harvest.miner)start.fromArray(mounts[i])
          else start.set(0,4,-16.5)
          hull.localToWorld(start)
        }else if(pod){
          const forward=lens.nose*pod.flat+lens.drop*pod.dy
          start.set(q.x-side*pod.dz+forward*pod.dx,q.y+pod.eye+lens.nose*pod.dy-lens.drop*pod.flat,q.z+side*pod.dx+forward*pod.dz)
        }else start.set(q.x-side*p.dz+nose*p.dx,q.y+h-(hand?0:Math.min(3.9,p.above*.27)),q.z+side*p.dx+nose*p.dz)
        if(i===0&&harvest)extraction.draw(id,harvest,start,end,id===local)
        else if(i&&links){
          const part=links[i-1]
          extraction.draw(id+'@'+i,part,start,end.copy(part),false)
        }
        delta.subVectors(end,start)
        line.position.lerpVectors(start,end,.5)
        line.scale.set(radius,delta.length(),radius)
        line.quaternion.setFromUnitVectors(up,delta.normalize())
        const bolt=line.children[2]
        bolt.visible=loaded&&!reduced
        bolt.position.y=((t*11)%1-.5)*(p.restore?-1:1)
        bolt.scale.set(2.1,.077,2.1)
      }
      fx.corona.visible=fx.focus.visible=(loaded||!!p.harvest)&&onFace
      fx.group.userData.harvestTarget=harvest?.id
      fx.group.userData.harvestFinished=harvest?.finished
      fx.corona.position.copy(links?fx.hit:end)
      fx.corona.scale.setScalar(radius*(48+15*pulse))
      fx.focus.position.copy(fx.corona.position)
      fx.focus.scale.setScalar(radius*(3.5+2*pulse))
    }
    for(const [id,fx] of active)if(!live.has(id)){
      scene.remove(fx.group)
      fall(fx)
      if(fx.heavy)sound.play('borestop','combat',.34,.84,fx.at,220)
      else sound.play('cutoff','combat',.21,1,fx.at,100)
      active.delete(id)
    }
    debris.step(t)
    extraction.end()
  }
}
