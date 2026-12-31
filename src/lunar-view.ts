import * as T from 'three'
import {radii} from './globe'
import {lunarChart,lunarSegments,previewHome,type LunarInput} from './lunar-map'
import {lunarAim,MOON} from './lunar.js'

type Point={x:number,y:number,z:number}
type Flight={planet:number,at:Point,dt:number,reduced:boolean,route?:{leg:string,to:number,meters?:number,paused?:boolean}|null,boost?:number}
type MapData=ReturnType<ReturnType<typeof lunarChart>['update']>
const R=radii[7]
const smooth=T.MathUtils.smoothstep

// The texture contains sunlight and terrain slope, so both Three.js and the
// Gelatin unlit pass retain the same crater shadows at all sky-clock settings.
function globe(id:0|7){
  const texture=new T.DataTexture(new Uint8Array(4),0,0)
  texture.wrapS=T.RepeatWrapping
  texture.generateMipmaps=!id
  texture.userData.lunarTile=id===7
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.magFilter=T.LinearFilter
  // Keep one Three pipeline for the whole crossing. Switching opaque state
  // on the first frame of the terrain fade would compile a second program.
  const material=new T.MeshBasicMaterial({fog:false,map:texture,toneMapped:false,transparent:id===7})
  material.userData.lunarShell=id===7
  const body=new T.Mesh(new T.SphereGeometry(1,id?lunarSegments:96,id?lunarSegments/2:64),material)
  body.name=id?'Moon • paired basins':'Home • lunar sky'
  body.userData.orbital=true
  body.renderOrder=-21
  body.visible=false
  return body
}

// Dust moves in the ship's flight direction, not the current view direction.
// Two vertices per streak, one draw, fixed storage regardless of speed.
function dust(){
  const count=176
  let seed=9811,phase=0
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const samples=Array.from({length:count},()=>{
    const a=random()*2*Math.PI,d=8+random()**.64*136
    return {x:d*Math.cos(a),y:d*Math.sin(a),start:random(),length:3+random()*13}
  })
  const points=new T.BufferAttribute(new Float32Array(count*6),3)
  const colours=new T.BufferAttribute(new Float32Array(count*6),3)
  for(let i=0;i<count;i++){
    const value=.32+random()*.59
    colours.setXYZ(2*i,value*.64,value*.86,value)
    colours.setXYZ(2*i+1,.025,.042,.076)
  }
  const geometry=new T.BufferGeometry().setAttribute('position',points).setAttribute('color',colours)
  const material=new T.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,fog:false,blending:T.AdditiveBlending})
  const mesh=new T.LineSegments(geometry,material)
  mesh.name='Lunar transit • dust'
  mesh.visible=false;mesh.frustumCulled=false;mesh.userData.orbital=true
  return {mesh,update(speed:number,dt:number,reduced:boolean){
    mesh.visible=speed>.05
    if(!mesh.visible)return
    const n=reduced?42:count
    geometry.setDrawRange(0,n*2)
    material.opacity=(reduced?.18:.57)*speed
    phase=(phase+dt*speed*1.27)%1
    for(let i=0;i<n;i++){
      const v=samples[i],z=-349+((v.start+phase)%1)*590
      points.setXYZ(i*2,v.x,v.y,z)
      points.setXYZ(i*2+1,v.x,v.y,z-v.length*speed*(reduced?.22:1))
    }
    points.needsUpdate=true
  }}
}

export function lunarView(scene:T.Scene,camera:T.Camera){
  const moon=globe(7),home=globe(0),wake=dust()
  scene.add(moon,home,wake.mesh)
  const basis=new T.Matrix4(),axis=new T.Vector3(),down=new T.Vector3(0,-1,0),tilt=new T.Quaternion()
  const face=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI/2)
  let worker:Worker|undefined,disposed=false,busy=false,width=0,sent=0,source:unknown,version=-1
  let geology:unknown,journal:unknown,preserved=0
  let fallback:ReturnType<typeof lunarChart>|undefined
  function install({mipmaps,heights}:MapData){
    if(disposed)return
    busy=false
    const body=scene.userData.orbitalSurfaces?.get(MOON)
    // A reset or a shorter journal supersedes a job already in flight.
    if(source!==body||journal!==body?.changes||sent>(body?.changes.length??0))return
    const map=moon.material.map!
    map.image=mipmaps[0]
    map.mipmaps=mipmaps
    map.needsUpdate=true
    const {position,normal}=moon.geometry.attributes
    for(let i=0;i<heights.length;i++){
      const d=1+heights[i]/R
      position.setXYZ(i,normal.getX(i)*d,normal.getY(i)*d,normal.getZ(i)*d)
    }
    position.needsUpdate=true
    moon.geometry.computeBoundingSphere()
  }
  function recover(){
    worker?.terminate();worker=undefined
    busy=false;width=0;version=-1
  }
  try{
    worker=new Worker(new URL('./lunar-worker.ts',import.meta.url),{type:'module'})
    worker.onmessage=({data}:{data:MapData})=>install(data)
    worker.onerror=recover;worker.onmessageerror=recover
  }catch{recover()}
  function chart(){
    if(busy)return
    const body=scene.userData.orbitalSurfaces?.get(MOON)
    if(!body&&source&&moon.material.map!.version)return
    const changes=body?.changes??[],revision=body?.editVersion??0
    const target=worker?(width?2048:256):256
    const keep=body?.geology?.preserved?.length??0
    const changed=source!==body||journal!==body?.changes||geology!==body?.geology||preserved!==keep
    if(width===target&&version===revision&&!changed)return
    const reset=width!==target||changed||sent>=changes.length
    const input:LunarInput={width:target,reset,geology:reset?body?.geology:undefined,changes:changes.slice(reset?0:sent)}
    width=target;source=body;version=revision;sent=changes.length
    geology=body?.geology;journal=body?.changes;preserved=keep
    if(worker){
      busy=true
      try{worker.postMessage(input)}catch{recover()}
    }else{
      if(reset||!fallback)fallback=lunarChart(width,input.geology)
      install(fallback.update(input.changes))
    }
  }

  function draw({planet,at,route,dt,reduced,boost=0}:Flight){
    const crossing=route?.leg==='cross'
    const local=planet===MOON
    moon.visible=home.visible=wake.mesh.visible=false
    if(disposed||planet!==0&&!local)return
    chart()
    const earth=scene.userData.orbitalSurface as T.Group|undefined
    if(local){
      const lon=at.x/R,lat=at.z/R,a=Math.sin(lon),b=Math.cos(lon),c=Math.sin(lat),d=Math.cos(lat)
      // East/up/south tangent frame. The last approach frame and first local
      // frame look at the same features, with north at the top of the view.
      basis.set(b,0,-a,0,a*d,-c,b*d,0,-a*c,-d,-b*c,0,0,0,0,1)
      moon.quaternion.setFromRotationMatrix(basis)
      moon.position.set(at.x,-R,at.z)
      const alpha=smooth(at.y,3250,5750)
      moon.material.color.setScalar(1)
      moon.material.opacity=alpha
      moon.visible=alpha>0&&moon.material.map!.version>0
      // As with the other planets, move the fading shell along the view
      // rays so coarse and fine relief never cut holes through one another.
      moon.scale.setScalar(R*(alpha<1?.22:1))
      if(alpha<1)moon.position.lerp(camera.position,.78)
      const aim=lunarAim(planet,at,0,0,null,0)!
      const pitch=Math.asin(T.MathUtils.clamp(aim.direction.y,-1,1))
      const visible=pitch+aim.radius >= -Math.acos(R/(R+Math.max(at.y,0)))
      if(earth){
        earth.position.copy(camera.position).addScaledVector(axis.copy(aim.direction),aim.distance+radii[0])
        // Attach Home to the lunar frame. A yaw derived from the marker
        // would spin the globe near the zenith and across the far-side pole.
        earth.quaternion.copy(moon.quaternion).multiply(face)
        earth.visible=visible
      }else{
        if(!home.material.map!.version){
          home.material.map!.image=previewHome(128)
          home.material.map!.needsUpdate=true
        }
        home.visible=visible
        home.scale.setScalar(radii[0])
        home.position.copy(camera.position).addScaledVector(axis.copy(aim.direction),aim.distance+radii[0])
        home.rotation.set(pitch,Math.atan2(-aim.direction.x,-aim.direction.z),0,'YXZ')
      }
    }else{
      const aim=lunarAim(0,at,0,0,route,MOON)!
      moon.material.opacity=1
      moon.position.copy(camera.position).addScaledVector(axis.copy(aim.direction),aim.distance+R)
      moon.rotation.set(aim.pitch,aim.yaw,0,'YXZ')
      moon.scale.setScalar(R)
      // Keep the face legible through the last of the atmospheric haze.
      moon.material.color.setScalar(1+1.25*(1-smooth(at.y,0,12000)))
      moon.visible=moon.material.map!.version>0
      if(crossing){
        // Reuse the single Home globe along the reciprocal flight bearing.
        // Its radius and distance are unchanged by this rotation.
        if(earth){
          const back=lunarAim(0,at,0,0,route,0)!
          // The steering pitch stops 0.021 rad short of vertical. Remove
          // that residual tilt by 44 km, where the ordinary local frame
          // resumes, and never accumulate rotation when a frame is redrawn.
          axis.copy(back.direction).lerp(down,1-smooth(route.meters??0,0,2500)).normalize()
          tilt.setFromUnitVectors(down,axis)
          earth.position.set(at.x,-radii[0],at.z).sub(camera.position).applyQuaternion(tilt).add(camera.position)
          earth.quaternion.copy(earth.userData.fixedBasis??new T.Quaternion()).premultiply(tilt)
        }
        const course=lunarAim(0,at,0,0,route)!
        wake.mesh.position.copy(camera.position)
        wake.mesh.rotation.set(course.pitch,course.yaw,0,'YXZ')
        wake.update(route.paused?0:boost,dt,reduced)
      }
    }
  }
  return {draw,moon,dispose(){
    disposed=true;worker?.terminate()
    worker=fallback=undefined
    source=journal=geology=undefined
    for(const o of [moon,home,wake.mesh]){
      scene.remove(o);o.geometry.dispose();o.material.map?.dispose();o.material.dispose()
    }
  }}
}
