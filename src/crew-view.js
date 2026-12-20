import * as T from 'three'
import {WebGPURenderer} from 'three/webgpu'
import {createWorld} from './world'
import {harbour} from './harbour'
import {newSea} from './tides'
import {TerrainData} from './terrain-data'
import {createFortress} from './fortress'
import {createVehicle} from './complex'
import {mothership} from './mothership'
import {fleet} from './fleet'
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
      return {root,...starship(root),bank:0}
    }
    if(v.kind==='ATV')return createVehicle(scene,0,0,0x489a91,Au)
    return fleet(scene,[['Anchor','Bubble','Sol','Nova'].indexOf(v.kind)])[0]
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
    state=f;me=player;received=performance.now()
    for(const q of [...f.pilots,...f.fleet]){
      const dest=point(q),old=moving.get(q.id),distance=old?.pos.distanceTo(dest)??0
      const from=distance>42?dest:old?.pos||dest
      moving.set(q.id,{from:from.clone(),pos:from.clone(),dest,walk:Math.min(distance*1.75,1)})
    }
    for(const e of f.events)if(!seen.has(e.id)){
      seen.add(e.id)
      if(seen.size>128)seen.delete(seen.values().next().value)
      const wet=e.type==='steam'||world.water(e.x,e.z)>=e.y-.5
      sound.impact(e,wet,e.power)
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
    const pos=moving.get(me.id).pos
    const range=({Kestrel:35,Alpha:150,Bravo:150,Rail:150,Meridian:1150,ATV:9,Anchor:26,Bubble:24,Sol:15,Nova:15})[crew?.kind]||5.8
    const ship=crew?.kind==='Kestrel'
    const look=pos.clone();look.y+=ship?7:crew?range*.105:1.55
    const direction=new T.Vector3(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
    camera.position.copy(look).addScaledVector(direction,-range)
    if(ship){
      camera.position.y+=4
      look.addScaledVector(direction,18)
    }
    camera.position.y=Math.max(camera.position.y,world.bedAt(camera.position.x,camera.position.z)+.6)
    camera.lookAt(look);camera.updateMatrixWorld()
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
    for(const v of state.fleet){
      if(v.carrier)continue
      const m=moving.get(v.id),d=m.pos.distanceTo(pos)
      if(d>(v.kind==='Meridian'?2800:v.kind==='Kestrel'?1000:500))continue
      const a=get(v.id,()=>model(v))
      a.root.position.copy(m.pos);a.root.rotation.y=v.yaw
      if(v.kind==='Kestrel'){
        const local=v.driver===me.id
        a.root.rotation.set(v.cruise?(local?pitch:v.pitch):0,local?yaw:v.yaw,0,'YXZ')
        a.bank=T.MathUtils.damp(a.bank,v.bank||0,6.8,dt)
        const spin=v.rollStart==null?0:T.MathUtils.smoothstep(t-v.rollStart*.05,0,1.05)
        a.lift.rotation.z=a.bank+(spin<1?spin*2*Math.PI*(v.rollDirection||1):0)
        const landed=!v.cruise&&m.pos.y-Math.max(world.bedAt(m.pos.x,m.pos.z),world.water(m.pos.x,m.pos.z))<3
        a.ramp.rotation.x=T.MathUtils.damp(a.ramp.rotation.x,landed?.135:-Math.PI/2,9,dt)
        for(const leg of a.legs)leg.visible=landed
      }
      a.update?.(dt,t,m.walk,true,0,false,d>120)
      a.show?.(pos,0,true,0,0,t)
      if(v.driver){
        const cue=({Kestrel:'jet',Anchor:'boat',Bubble:'sub',Meridian:'fusion',ATV:'atv'})[v.kind]||'fortress'
        sound.bed(cue,'vehicles',.16+.24*m.walk,.8+.31*m.walk,m.pos,200,true,v.id)
      }
      if(v.id!==me.seat&&d<200){
        const rider=state.pilots.find(p=>p.id===v.driver)
        tag(a,m.pos.clone().add(new T.Vector3(0,a.complex?25:6,0)),(v.owner===me.id?'My ':'')+v.kind+(rider?' · '+rider.name:''),rider?.color||'#98d6d7')
      }
    }
    for(const p of state.pilots){
      if(p.seat)continue
      const m=moving.get(p.id),d=m.pos.distanceTo(pos)
      if(d>480)continue
      const a=get(p.id,()=>{const root=group(scene);return {root,pose:explorer(root,p)}})
      const y=world.water(m.pos.x,m.pos.z)
      a.pose(dt,m.pos,undefined,p.yaw,true,m.walk,0,y,y>m.pos.y+.5,camera.position,d>35)
      if(p.id!==me.id)tag(a,m.pos.clone().add(new T.Vector3(0,2.5,0)),p.name,p.color)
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
      if(a.shot!==q.id){
        a.shot=q.id
        sound.play(plasma?'wingorb':'orbfall','combat',.6,1,point(q),480)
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
    for(const a of pool.values())if(!a.used)a.root.visible=false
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
  return {accept,canvas:renderer.domElement,camera(y,p){yaw=y;pitch=p}}
}
