import * as T from 'three'
import {radii} from './globe'
import {bodyMap} from './lunar-map'
import {lunarAim,MOON} from './lunar.js'

type Point={x:number,y:number,z:number}
type Flight={planet:number,at:Point,dt:number,reduced:boolean,route?:{leg:string,to:number,meters?:number,paused?:boolean}|null,boost?:number}
type MapData=ReturnType<typeof bodyMap>
const R=radii[7]
const smooth=T.MathUtils.smoothstep

// The texture contains sunlight and terrain slope, so both Three.js and the
// Gelatin unlit pass retain the same crater shadows at all sky-clock settings.
function globe(id:0|7){
  const texture=new T.DataTexture(new Uint8Array(4),0,0)
  texture.wrapS=T.RepeatWrapping
  texture.generateMipmaps=true
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.magFilter=T.LinearFilter
  // Keep one Three pipeline for the whole crossing. Switching opaque state
  // on the first frame of the terrain fade would compile a second program.
  const material=new T.MeshBasicMaterial({fog:false,map:texture,toneMapped:false,transparent:id===7})
  material.userData.lunarShell=id===7
  const body=new T.Mesh(new T.SphereGeometry(1,96,64),material)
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
  let worker:Worker|undefined,disposed=false
  function install({id,data,width,height}:MapData){
    if(disposed)return
    const map=(id===7?moon:home).material.map!
    map.image={data,width,height}
    map.needsUpdate=true
  }
  function fallback(){
    worker?.terminate();worker=undefined
    if(!disposed)for(const id of [7,0] as const)if(!(id===7?moon:home).material.map!.version)install(bodyMap(id,256))
  }
  try{
    worker=new Worker(new URL('./lunar-worker.ts',import.meta.url),{type:'module'})
    worker.onmessage=({data}:{data:MapData})=>{
      install(data)
      if(data.id===0){worker?.terminate();worker=undefined}
    }
    worker.onerror=fallback
  }catch{fallback()}

  function draw({planet,at,route,dt,reduced,boost=0}:Flight){
    const crossing=route?.leg==='cross'
    const local=planet===MOON
    moon.visible=home.visible=wake.mesh.visible=false
    if(planet!==0&&!local)return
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
      home.visible=home.material.map!.version>0
      home.scale.setScalar(radii[0])
      home.position.copy(camera.position).addScaledVector(axis.copy(aim.direction),aim.distance+radii[0])
      // A far-side aim can point to the navigation marker instead of the
      // planet. Only the geometric bearing governs rendering and occultation.
      const pitch=Math.asin(T.MathUtils.clamp(aim.direction.y,-1,1))
      home.rotation.set(pitch,Math.atan2(-aim.direction.x,-aim.direction.z),0,'YXZ')
      // Allow terrain to occult the lower limb, then hide a fully set Home.
      if(pitch+aim.radius < -Math.acos(R/(R+Math.max(at.y,0))))home.visible=false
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
        const earth=scene.userData.orbitalSurface as T.Group|undefined
        if(earth){
          const back=lunarAim(0,at,0,0,route,0)!
          tilt.setFromUnitVectors(down,axis.copy(back.direction))
          earth.position.sub(camera.position).applyQuaternion(tilt).add(camera.position)
          earth.quaternion.premultiply(tilt)
        }
        const course=lunarAim(0,at,0,0,route)!
        wake.mesh.position.copy(camera.position)
        wake.mesh.rotation.set(course.pitch,course.yaw,0,'YXZ')
        wake.update(route.paused?0:boost,dt,reduced)
      }
    }
  }
  return {draw,dispose(){
    disposed=true;worker?.terminate()
    for(const o of [moon,home,wake.mesh]){
      scene.remove(o);o.geometry.dispose();o.material.map?.dispose();o.material.dispose()
    }
  }}
}
