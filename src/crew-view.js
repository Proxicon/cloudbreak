import * as T from 'three'
import {WebGPURenderer} from 'three/webgpu'
import {createWorld} from './world'
import {harbour} from './harbour'
import {newSea} from './tides'
import {TerrainData} from './terrain-data'
import {createFortress} from './fortress'
import {createVehicle} from './complex'
import {mothership} from './mothership'
import {fleet,floats} from './fleet'
import {radar} from './crew-radar'
import {burners,portal,transfer} from './crew-effects'
import {thrust} from './thrust'
import {instruments} from './bridge'
import {creature,field} from './guardians'
import {starship} from './starship'
import {explorer} from './explorer'
import {sound} from './audio'
import {relic,group} from './models'
import {panel,Ti,Au,carbon} from './forge'

const point=q=>new T.Vector3(q.x,q.y,q.z)
async function graphics(){
  const backend=new URLSearchParams(location.search).get('renderer')
  if(!['webgl','compat'].includes(backend)){
    try{return await (await import('./gelatin.js')).createCinema()}
    catch(e){console.warn('WebGPU unavailable',e)}
  }
  if(backend!=='webgl'){
    const r=new WebGPURenderer({antialias:true,forceWebGL:true})
    try{await r.init();return r}catch{await r.dispose()}
  }
  return new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
}
export async function createView(){
  const renderer=await graphics(),scene=new T.Scene(),camera=new T.PerspectiveCamera(56,1,.16,400000)
  document.body.prepend(renderer.domElement)
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12
  const low=new URLSearchParams(location.search).get('quality')==='low'
  renderer.shadowMap.enabled=!low;renderer.shadowMap.type=T.PCFShadowMap
  let quality=low?.65:1
  function resize(){
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.25,Math.sqrt(2100000/(innerWidth*innerHeight)))*quality)
    renderer.setSize(innerWidth,innerHeight)
  }
  resize();addEventListener('resize',resize)
  scene.userData.nativeOcean=!!renderer.engine
  const world=createWorld(scene,2841,renderer instanceof WebGPURenderer)
  const display=radar(world),panelView=instruments(scene,camera)
  let inside=true
  const sea=newSea(),dock=harbour(scene,world,()=>{})
  const tags=document.getElementById('tags'),pool=new Map(),moving=new Map(),seen=new Set(),effects=[]
  let state,me,map,hydro,previous=performance.now(),yaw=0,pitch=.24,received=0,elapsed=0,frames=0
  function model(v){
    const q=point(v)
    if(['Alpha','Bravo','Rail'].includes(v.kind)){
      const fort=createFortress(scene,world)
      fort.restore({position:q.toArray(),yaw:v.yaw,ramp:true})
      for(const a of fort.complex.vehicles)a.root.visible=false
      return fort
    }
    if(v.kind==='Meridian')return mothership(scene)
    if(v.kind==='Kestrel'){
      const root=group(scene)
      const ship=starship(root)
      const wash=thrust(scene,root,world,ship.hull)
      const gear=floats(ship.hull),shield=field(root,29,0x44dfff)
      const quad=createVehicle(ship.hull,0,0,0x489a91,Au)
      quad.root.position.set(0,.78,2)
      return {root,...ship,bank:0,wash,gear,shield,quad}
    }
    if(v.kind==='ATV')return createVehicle(scene,0,0,0x489a91,Au)
    const rig=fleet(scene,[['Anchor','Bubble','Sol','Nova'].indexOf(v.kind)],true)[0]
    if(['Sol','Nova'].includes(v.kind))rig.fire=burners(rig.root,1.45,5.86,2.05,1.17)
    return rig
  }
  function get(key,make){
    if(!pool.has(key)){
      const entry=make()
      entry.root.visible=false
      pool.set(key,entry)
    }
    const a=pool.get(key);a.used=true;a.root.visible=true
    return a
  }
  function tag(a,pos,name,color){
    if(!a.tag){
      a.tag=document.createElement('span');tags.append(a.tag)
    }
    const v=pos.clone().project(camera)
    a.tag.hidden=v.z>1||v.z<0||Math.abs(v.x)>1||Math.abs(v.y)>1
    if(!a.tag.hidden){
      a.tag.textContent=name
      a.tag.style.cssText='left:'+50*(1+v.x)+'%;top:'+50*(1-v.y)+'%;border-color:'+color
    }
  }
  function accept(f,player){
    if(f.map){
      const m=f.map
      const changedWorld=!map||map.seed!==m.seed
      if(changedWorld){
        world.reset(m.seed);moving.clear();seen.clear()
        for(const fx of effects)fx.mesh.visible=false
      }
      // The server sends a complete map on every revision. An ordinary dig or
      // build only appends edits. Retain streamed tiles and the flood surface.
      // A reconnect can rewind a checkpoint or replace its tail.
      const incremental=!changedWorld&&map.changes.length<=m.changes.length&&
        map.changes.every((e,i)=>{
          const n=m.changes[i]
          return e.x===n.x&&e.z===n.z&&e.radius===n.radius&&e.depth===n.depth
        })&&m.changes.length-map.changes.length<=8
      if(incremental){
        if(m.hydro)Object.assign(hydro,m.hydro)
        for(let i=map.changes.length;i<m.changes.length;i++){
          const e=m.changes[i]
          world.deform(new T.Vector3(e.x,0,e.z),e.radius,e.depth,true)
        }
        if(m.id===2||m.id===6)world.ice.restore(m.ice)
      }else{
        hydro=m.hydro
        if(hydro){sea.hydro=hydro;world.hydro(hydro)}
        const data=new TerrainData(m.seed,world.homeData())
        for(const e of m.changes)data.deform(e.x,e.z,e.radius,e.depth)
        world.restore({seed:m.seed,ice:m.ice,count:m.changes.length,edits:data.edits,flood:f.flood})
      }
      map=m
    }
    if(f.hydro&&hydro)Object.assign(hydro,f.hydro)
    if(f.ice&&!f.ice.waves.length)world.ice.restore(f.ice)
    if(f.flood)world.receiveFlood(f.flood)
    if(state&&state.planet!==f.planet)sound.play('warp','vehicles',.65)
    if(me&&player.planet===me.planet&&!player.seat&&!me.seat&&point(player).distanceTo(point(me))>40)sound.play('portal','environment',.65)
    state=f;me=player;display(f,me,map);received=performance.now()
    for(const q of [...f.pilots,...f.fleet,...f.guards]){
      const dest=point(q),old=moving.get(q.id),distance=old?.pos.distanceTo(dest)??0
      const from=distance>42&&!q.task&&!f.fleet.find(v=>v.id===q.seat)?.task?dest:old?.pos||dest
      moving.set(q.id,{from:from.clone(),pos:from.clone(),dest,walk:Math.min(distance*1.75,1)})
    }
    for(const e of f.events)if(!seen.has(e.id)){
      seen.add(e.id)
      if(seen.size>128)seen.delete(seen.values().next().value)
      const wet=e.type==='steam'||world.water(e.x,e.z)>=e.y-.5
      if(e.type==='defeat')sound.play('reward','interface',.55)
      else if(e.type==='stun'||e.type==='hit')sound.play('shield','combat',.55,1,point(e),120)
      else sound.impact(e,wet,e.power)
      world.motion.hit(e.x,e.y,e.z,e.power*.12)
      for(let i=0;i<Math.min(28,e.power);i++){
        let fx=effects.find(x=>!x.mesh.visible)
        if(!fx){
          if(effects.length>=80)break
          const mesh=new T.Mesh(new T.IcosahedronGeometry(1,1),new T.MeshBasicMaterial({transparent:true,depthWrite:false}))
          fx={mesh};effects.push(fx);scene.add(mesh)
        }
        const r=Math.sqrt(e.power),a=i*2.4
        Object.assign(fx,{age:0,r,steam:e.type==='steam',speed:new T.Vector3(Math.cos(a)*r,2*r+Math.random()*r,Math.sin(a)*r)})
        fx.mesh.visible=true;fx.mesh.position.copy(e);fx.mesh.material.color.set(wet?0xd5faff:0xf6bb72)
      }
    }
  }
  function draw(now){
    const measured=Math.max(0,(now-previous)*.001),dt=Math.min(.1,measured);previous=now
    if(!state)return
    const t=state.tick*.05+Math.min(.12,(now-received)*.001),crew=state.fleet.find(v=>v.id===me.seat)
    for(const m of moving.values())m.pos.lerpVectors(m.from,m.dest,Math.min(1,Math.max(0,(now-received)*.01)))
    for(const o of pool.values()){o.used=false;if(o.tag)o.tag.hidden=true}
    scene.userData.downwash=undefined
    const pos=moving.get(me.id).pos
    const range=({Kestrel:35,Alpha:150,Bravo:150,Rail:150,Meridian:1150,ATV:9,Anchor:26,Bubble:24,Sol:21,Nova:21})[crew?.kind]||5.8
    const ship=crew?.kind==='Kestrel'
    const suit=crew?.kind==='Sol'||crew?.kind==='Nova'
    const look=pos.clone();look.y+=ship?7:suit?5.6:crew?range*.105:1.55
    const direction=new T.Vector3(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
    camera.position.copy(look).addScaledVector(direction,-range)
    if(ship){
      camera.position.y+=4
      look.addScaledVector(direction,18)
      // Keep both ends of the beam in view without changing the helm's aim.
      const job=crew.task
      if(job?.cargo&&!inside){
        const u=(t*20-job.start)/job.duration
        const blend=T.MathUtils.smoothstep(u,.01,.25)*(1-T.MathUtils.smoothstep(u,.87,1))
        const site=point(job.site),span=site.distanceTo(pos)
        const centre=site.lerp(pos,.48)
        centre.y+=1
        const away=new T.Vector3(Math.sin(yaw+.6),.38,Math.cos(yaw+.6))
        camera.position.lerp(centre.clone().addScaledVector(away,30+1.32*span),blend)
        look.lerp(centre,blend)
      }
    }
    camera.position.y=Math.max(camera.position.y,world.bedAt(camera.position.x,camera.position.z)+.6)
    if(inside){
      const eye={Kestrel:6.5,Sol:9,Nova:9,Anchor:4.8,Bubble:1.1,ATV:2.3,Meridian:115,Alpha:34,Bravo:34,Rail:34}
      camera.position.copy(pos)
      camera.position.y+=eye[crew?.kind]??1.73
      if(ship)camera.position.addScaledVector(direction,12)
      look.copy(camera.position).add(direction)
    }
    camera.lookAt(look);camera.updateMatrixWorld()
    panelView(inside&&!!crew,crew?.kind==='Bubble',t,crew?.velocity||0,pos.y,ship?-1:0)
    renderer.domElement.dataset.view=inside?crew?'cabin':'eyes':'chase'
    const wet=world.water(camera.position.x,camera.position.z)>camera.position.y
    sound.begin(state.planet,camera.position,Math.cos(yaw),-Math.sin(yaw),wet?1:0)
    sound.bed('wind','environment',wet?.03:.18)
    world.tick(pos.x,pos.z);world.lightFocus(pos)
    // Submit the same ocean meshes as solo play. Only the server routes water.
    dock.step(sea,state.planet,dt,0)
    dock.swell(pos,state.planet,t)
    world.update(dt,8.5+(t/1200)%13,low||quality<.72?'low':'balanced',.76,dt,quality<.85)
    if(renderer.engine){
      renderer.world=state.planet;renderer.time=t;renderer.detail=quality<.85?0:1;renderer.submerged=wet
    }
    if(pos.y>1200&&scene.fog)scene.fog.density*=Math.max(.025,1-(pos.y-1200)/2400)
    const hauling=state.fleet.filter(v=>v.task?.cargo)
    let strongest=Infinity,wash
    for(const v of state.fleet){
      const tow=hauling.find(o=>o.task.cargo===v.id)
      if(v.carrier&&!tow)continue
      const m=moving.get(v.id),d=m.pos.distanceTo(pos)
      if(v.kind==='Meridian'?pos.y<970:d>(v.kind==='Kestrel'?1000:500))continue
      const a=get(v.id,()=>model(v))
      a.root.position.copy(m.pos);a.root.rotation.y=v.yaw
      a.root.visible=!(inside&&crew?.id===v.id)
      if(tow){
        const t0=tow.task,u=T.MathUtils.smoothstep((t*20-t0.start)/t0.duration,t0.kind==='retrieve'?.62:.27,1)
        const top=moving.get(tow.id).pos
        const deploy=t0.kind==='deploy'
        if(deploy)a.root.position.copy(top).lerp(point(t0.site),u)
        a.root.scale.setScalar(deploy?u:1-u)
        const beam=get('beam'+tow.id,()=>transfer(scene))
        beam.show(top,point(t0.site),t,deploy)
        beam.root.visible=u>0
        sound.bed('liftbeam','vehicles',.45,.94,top,180,true,tow.id)
      }else a.root.scale.setScalar(1)
      if(a.complex){
        a.complex.yaw.rotation.y=(v.aim??v.yaw)-v.yaw
        a.complex.pitch.rotation.x=v.elevation||0
        a.complex.setCharge(v.fired!=null?Math.max(0,1-(t*20-v.fired)/12):0)
      }
      if(v.kind==='Kestrel'){
        const local=v.driver===me.id
        a.root.rotation.set(v.cruise?(local?pitch:v.pitch):0,local?yaw:v.yaw,0,'YXZ')
        a.bank=T.MathUtils.damp(a.bank,v.bank||0,6.8,dt)
        const spin=v.rollStart==null?0:T.MathUtils.smoothstep(t-v.rollStart*.05,0,1.05)
        a.lift.rotation.z=a.bank+(spin<1?spin*2*Math.PI*(v.rollDirection||1):0)
        const landed=(!v.task&&!v.air)||!!v.docked
        if(v.task?.kind==='recall'&&v.owner===me.id)tag(a,m.pos.clone().add(new T.Vector3(0,10,0)),'Kestrel inbound','#a5f6d8')
        a.quad.root.visible=landed&&state.fleet.some(o=>o.carrier===v.id&&o.kind==='ATV')
        for(const hinge of a.gear)hinge.visible=landed&&!!v.afloat
        a.shield.root.visible=landed&&!!v.shield&&!v.docked
        a.shield.grid.rotation.y=t*.026
        const fly=!!v.task||v.air
        if(d<270){
          a.wash(dt,fly,v.boost,v.task?85:v.velocity||0,v.lifting,undefined,0,false,d<80&&quality>.73?1:.32)
          if(fly&&d<strongest){strongest=d;wash=scene.userData.downwash}
        }else a.wash.hide()
        if(v.task)sound.bed('hover','vehicles',.42,.92,m.pos,240,true,v.id)
        a.ramp.rotation.x=T.MathUtils.damp(a.ramp.rotation.x,landed?.135:-Math.PI/2,9,dt)
        for(const leg of a.legs)leg.visible=landed&&!v.afloat
      }
      a.update?.(d,t,m.walk,!!v.air&&!tow,v.tool||0,!!v.driver,d>120)
      a.fire?.(!!v.air&&!tow,t)
      if(v.air&&a.fire)sound.bed('jet','vehicles',.45,1.16,m.pos,120,true,v.id+'pack')
      if(a.wheels)for(const o of a.wheels)o.rotation.x-=dt*12*m.walk
      a.show?.(pos,1,true,0,0,t)
      if(inside&&crew?.id===v.id)a.root.visible=false
      if(v.driver){
        const cue=({Kestrel:'jet',Anchor:'boat',Bubble:'sub',Meridian:'fusion',ATV:'atv'})[v.kind]||'fortress'
        sound.bed(cue,'vehicles',.16+.24*m.walk,.8+.31*m.walk,m.pos,200,true,v.id)
      }
      if(v.kind==='Meridian'&&d<600){
        const lift=get('lift-sign',()=>({root:group(scene)}))
        tag(lift,m.pos.clone().add(new T.Vector3(116,Math.max(20,pos.y-m.pos.y)+4,233)),'G · Lift','#96ffe6')
      }
      if(v.kind==='Meridian'&&pos.y>1200&&d>510)tag(a,m.pos.clone().add(new T.Vector3(0,80,0)),'Meridian · '+Math.round(d)+' m · M Dock','#ffc363')
      if(v.id!==me.seat&&d<200&&!v.task&&!tow&&!crew?.task?.cargo){
        const rider=state.pilots.find(p=>p.id===v.driver)
        tag(a,m.pos.clone().add(new T.Vector3(0,a.complex?25:6,0)),(v.owner===me.id?'My ':'')+v.kind+(rider?' · '+rider.name:''),rider?.color||'#98d6d7')
      }
    }
    scene.userData.downwash=wash
    for(const p of state.pilots){
      if(p.seat||p.id===me.id&&inside)continue
      const m=moving.get(p.id),d=m.pos.distanceTo(pos)
      if(d>480)continue
      const a=get(p.id,()=>{const root=group(scene);return {root,pose:explorer(root,p)}})
      if(p.jet){
        const pack=get('jet'+p.id,()=>{const root=group(scene);return {root,fire:burners(root,.36,.88,.45,.31,true)}})
        pack.root.position.copy(m.pos);pack.root.rotation.y=p.yaw
        pack.fire(true,t)
      }
      const y=world.water(m.pos.x,m.pos.z)
      a.pose(dt,m.pos,undefined,p.yaw,true,m.walk,0,y,y>m.pos.y+.5,camera.position,d>35)
      if(p.id!==me.id)tag(a,m.pos.clone().add(new T.Vector3(0,2.5,0)),p.name,p.color)
    }
    for(const p of state.pilots)if(p.jet&&!p.seat)sound.bed('jet','vehicles',.26,1.37,point(p),90,true,p.id)
    for(const [i,q] of (me.points||[]).entries())if(q?.planet===me.planet){
      const a=get('portal'+i,()=>portal(scene,i))
      a.root.position.copy(q);a.root.rotation.y=q.yaw
      a.disc.material.opacity=.18+.1*Math.sin(t*3)
      tag(a,point(q).add(new T.Vector3(0,4,0)),'Portal '+('AB'[i]),i?'#ffae57':'#68deff')
      sound.bed('beam','environment',.1,.68,point(q),23,true,'pad'+i)
    }
    for(const q of state.guards){
      const a=get('guard'+q.id,()=>{
        const rig=creature(scene,q.planet,q.index)
        return {...rig,root:rig.body}
      })
      const r=moving.get(q.id).pos,phase=t*(q.alert?9:4)+q.index
      a.root.position.copy(r);a.root.rotation.y=q.yaw
      a.head.rotation.y=.18*Math.sin(phase)
      a.limbs.forEach((limb,i)=>limb.rotation.x=.48*Math.sin(phase+i*Math.PI))
      a.dot.visible=a.signal.visible=q.alert
      a.health(q.hits)
      a.bar.scale.setScalar(T.MathUtils.clamp(r.distanceTo(pos)/18,.65,3.5))
      sound.play(['','growl','ice','sky','rock','jungle'][q.planet],'environment',.43,q.alert?1.08:.92,r,115,q.alert?3:6)
    }
    for(const b of map.buildings){
      if(point(b).distanceTo(pos)>650)continue
      const a=get('base'+b.id,()=>{
        const root=group(scene)
        panel(root,carbon,0,-.08,0,4,1,4)
        panel(root,Ti,0,.49,0,3.9,.2,3.9)
        for(const k of [-1,1])panel(root,Au,k*1.66,.6,0,.06,.03,3.6)
        return {root}
      })
      a.root.position.copy(b)
    }
    for(const [i,q] of state.bombs.entries()){
      const plasma=q.mode==='plasma'
      const a=get((plasma?'bolt':'bomb')+i,()=>{
        const root=group(scene)
        if(plasma){
          for(const [r,color,opacity] of [[.22,0xf4fffd,1],[.56,0x39ffc6,.36]]){
            const streak=new T.Mesh(new T.CapsuleGeometry(r,6,3,8),new T.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false}))
            streak.rotation.x=Math.PI/2;streak.position.z=3;root.add(streak)
          }
        }else panel(root,Au,0,0,0,.6,1.4,.6)
        return {root}
      })
      if(plasma){
        const col=q.tool===2?0xff6a32:['Sol','Nova'].includes(q.source)?0xbc78ff:q.source==='Anchor'?0xff9458:['Alpha','Bravo','Rail'].includes(q.source)?0xffb315:0x39ffc6
        a.root.children[1].material.color.setHex(col)
        a.root.scale.setScalar(q.power>=30?1.8:q.tool===2?.75:1)
      }
      if(a.shot!==q.id){
        a.shot=q.id
        sound.play(plasma?(q.power>=30?'blast':q.tool===2?'flare':'wingorb'):'orbfall','combat',.6,1,point(q),480)
      }
      a.root.position.copy(q)
      if(plasma){
        a.root.rotation.set(q.pitch||0,q.yaw,0,'YXZ')
        a.root.translateZ(-Math.min(.095,(now-received)*.001)*q.velocity)
      }
    }
    if(me.beacon?.planet===me.planet){
      const a=get('beacon',()=>{const root=group(scene);panel(root,Ti,0,1,0,.3,2,.3);panel(root,0x60fff4,0,2,0,.7,.34,.7);return {root}})
      a.root.position.copy(me.beacon);tag(a,point(me.beacon).add(new T.Vector3(0,2.6,0)),'Beacon',me.color)
    }
    const gallery=me.planet?[]:state.gallery.map((id,i)=>({id,index:i%3,x:150+i*2,y:16,z:53,shown:true}))
    for(const q of state.items.concat(gallery)){
      if(!q.shown&&pos.distanceToSquared(q)>1000*1000)continue
      const a=get('item'+q.id,()=>{const root=group(scene);relic(root,q.index);return {root}})
      a.root.position.copy(q);a.root.rotation.y=t
      if(!q.shown)tag(a,point(q).add(new T.Vector3(0,3,0)),'Relic · '+Math.round(point(q).distanceTo(pos))+' m','#ffd684')
    }
    for(const fx of effects)if(fx.mesh.visible){
      fx.age+=dt
      if(!fx.steam)fx.speed.y-=18*dt
      fx.mesh.position.addScaledVector(fx.speed,dt)
      fx.mesh.scale.setScalar(fx.r*(fx.steam?.34:.13)*(.6+fx.age))
      fx.mesh.material.opacity=Math.max(0,.46-fx.age*.31)
      fx.mesh.visible=fx.age<1.48
    }
    for(const a of pool.values())if(!a.used){a.root.visible=false;a.wash?.hide()}
    sound.end();renderer.render(scene,camera)
    elapsed+=measured;frames++
    if(elapsed>2){
      const fps=frames/elapsed
      renderer.domElement.dataset.fps=fps.toFixed(1)
      const next=T.MathUtils.clamp(quality+(fps<30?-.15:fps<40?-.1:fps>56?.05:0),low?.5:.55,low?.72:1)
      if(next!==quality){quality=next;resize()}
      frames=elapsed=0
    }
  }
  renderer.setAnimationLoop(draw)
  return {accept,canvas:renderer.domElement,camera(y,p,first){yaw=y;pitch=p;inside=first}}
}
