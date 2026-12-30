import * as T from 'three'
import {climate} from './climate.ts'
import {hourAt,windTime,morning} from './sky-clock.js'
import {radii} from './planet-scale.js'
import {weatherField,weatherRows,floodAtlas} from './orbital-fields.js'
import fallback from './orbital-glsl.js'

function image({data,width,height},repeat=false){
  const tex=new T.DataTexture(data,width,height)
  tex.userData.orbitalField=true
  if(repeat)tex.wrapS=T.RepeatWrapping
  tex.minFilter=tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}

// One body frame for the complete visible globe, even in the lunar sky.
// No projected eye coordinates or wind enter any lookup of solid ground.
function fields(){
  const atlas=floodAtlas(),water=image({data:atlas.data,width:atlas.size,height:atlas.size})
  const remoteClimate=climate({userData:{}})
  const params=new Float32Array(24),inv=new T.Quaternion(),v=new T.Vector3(),tint=new T.Color()
  let generation=0,seed,worker,slices,pending=false,last=-Infinity,started=0,failed=false,revision=-1
  function publish({data,width,height,generation:id}){
    if(id!==generation)return
    pending=false
    const prev=api.prev
    if(prev!==api.sky&&prev.image.width===width){
      prev.image.data=data;prev.needsUpdate=true;api.prev=api.sky;api.sky=prev
    }else{
      if(prev!==api.sky)prev.dispose()
      api.prev=api.sky;api.sky=image({data,width,height},true)
    }
    started=performance.now()
  }
  function recover(){
    worker?.terminate();worker=null;failed=true;pending=false;last=-Infinity
  }
  function draw(scene,camera,planet,hour,t,low){
    const u=scene.userData,globe=u.orbitalSurface,remote=planet===7
    const body=u.orbitalSurfaces?.get(remote?0:planet)
    let air=u.atmosphere
    if(remote){
      const clock=body?.sky??morning
      hour=hourAt(clock,t*20)
      air=remoteClimate(body?.seed??2841,0,hour,0,clock.wind,t,0,0,radii[0],true,windTime(clock,t*20))
    }
    if(!air)return
    const now=performance.now()
    if(seed!==air.seed){
      generation++;seed=air.seed;last=-Infinity;revision=-1;pending=false;slices=null
      if(api.prev!==api.sky)api.prev.dispose()
      api.sky?.dispose()
      api.prev=api.sky=image(weatherField(air,96,air.near),true)
      started=now-1000
    }
    if(!pending&&now-last>2000){
      last=now
      if(!worker&&!failed)try{
        worker=new Worker(new URL('./orbital-sky-worker.js',import.meta.url),{type:'module'})
        worker.onmessage=e=>publish(e.data)
        worker.onerror=recover
      }catch{recover()}
      if(worker){
        const {radius,planet,x,z,heating,layout,time}=air
        pending=true
        worker.postMessage({generation,air:{seed,radius,planet,x,z,heating,layout,time}})
      }else{
        pending=true
        slices=weatherRows({...air},384)
      }
    }
    if(slices){
      const end=performance.now()+1.5
      do{
        const part=slices.next()
        if(part.done){
          publish({...part.value,generation});slices=null
          break
        }
      }while(performance.now()<end)
    }
    const version=body?.version??0
    const cx=remote?0:camera.position.x,cz=remote?0:camera.position.z
    if(revision!==version||atlas.refocus(cx,cz)){
      revision=version
      water.userData.uploadRows=atlas.rebuild(body?.water??new Map(),cx,cz)
      water.needsUpdate=true
    }
    inv.copy(globe.quaternion).invert()
    v.copy(camera.position).sub(globe.position).applyQuaternion(inv).toArray(params,0)
    params[3]=air.radius
    const arc=(hour-6)*Math.PI/12
    inv.copy(globe.userData.fixedBasis??globe.quaternion).invert()
    v.set(Math.cos(arc)*.65,Math.sin(arc)*1.33,-.83).normalize().applyQuaternion(inv).toArray(params,4)
    params[7]=Math.min(1,(now-started)/700)
    params.set(air.layout.slice(0,4),8)
    params.set([air.x,air.z,t%4096,remote?0:1],12)
    tint.setHex(air.tint).toArray(params,16)
    params[19]=low?0:u.cloudSamples??13
    params.set(u.cloudRegion??[0,0,0,0],20)
  }
  const api={params,draw,water,dispose(){
    generation++;worker?.terminate();water.dispose()
    if(api.prev!==api.sky)api.prev.dispose()
    api.sky?.dispose()
  }}
  return api
}
export function updateOrbitalMaterial(scene,camera,planet,hour,t,low){
  const u=scene.userData
  if(!u.orbitalSurface?.visible)return
  const state=u.planetLight??=fields()
  state.draw(scene,camera,planet,hour,t,low)
}

// Three's WebGL fallback consumes the very same tiles and weather buffers.
export function orbitalMaterial(mat,scene){
  const u=scene.userData
  const values={}
  for(const key of ['landMap','rockMap','oldLand','oldRock','highSky','oldSky','waterMap','regionMap','volumeMap','body','fade','opacity']){
    values[key]={value:null}
  }
  mat.onBeforeRender=()=>{
    const s=u.planetLight,m=mat.userData
    if(!s)return
    values.landMap.value=mat.map;values.rockMap.value=m.orbitalRelief
    values.oldLand.value=m.previousAlbedo??mat.map;values.oldRock.value=m.previousRelief??m.orbitalRelief
    values.highSky.value=s.sky;values.oldSky.value=s.prev;values.waterMap.value=s.water
    values.regionMap.value=u.orbitChart;values.volumeMap.value=u.orbitVolume
    values.body.value=s.params;values.fade.value=m.orbitalBlend??1;values.opacity.value=mat.opacity
  }
  mat.customProgramCacheKey=()=>'orbital-1'
  mat.onBeforeCompile=shader=>{
    shader.uniforms={...shader.uniforms,...values}
    shader.vertexShader=`varying vec3 point;varying vec2 coord;
      void main(){
        point=position;coord=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`
    shader.fragmentShader=fallback
  }
}
