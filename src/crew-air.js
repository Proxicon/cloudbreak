import * as T from 'three'

// Reuse one vertical field around the falling pilot. Phase advances with
// airspeed, independently of look direction and server pose interpolation.
export function slipstream(scene){
  const count=72,form=new T.Object3D()
  const mesh=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({
    color:0xd5f7ff,transparent:true,opacity:.25,depthWrite:false,fog:false
  }),count)
  scene.add(mesh)
  mesh.frustumCulled=false
  let phase=0
  return (p,vy,dt,reduce)=>{
    const speed=T.MathUtils.smoothstep(-vy,12,150)
    mesh.visible=!reduce&&speed>0
    if(!mesh.visible)return
    phase+=dt*(.35+1.5*speed)
    mesh.position.copy(p)
    mesh.material.opacity=.13+.21*speed
    for(let i=0;i<count;i++){
      const r=1.7+((i*37)%71)*.09,a=i*2.4
      const u=(phase*(1+i%5*.093)+i*.618)%1
      const width=.009*(1-Math.abs(u*2-1)**4)
      form.position.set(r*Math.cos(a),18*u-8,r*Math.sin(a))
      form.scale.set(width,.18+speed*(.44+.13*(i%5)),width)
      form.updateMatrix()
      mesh.setMatrixAt(i,form.matrix)
    }
    mesh.instanceMatrix.needsUpdate=true
  }
}

// The deck has its own power. Keep the light banks in carrier coordinates,
// fade the indirect fill at the doors and avoid a light per painted strip.
export function bayLighting(scene){
  const fill=new T.HemisphereLight(0xe8f8ff,0x89adc7,0)
  const banks=new T.Group()
  scene.add(fill,banks)
  for(const x of [-300,0,300])for(const z of [162,362]){
    const light=new T.PointLight(z===162?0xffebd1:0xb5eeff,17000,242,2)
    light.position.set(x,128,z)
    banks.add(light)
  }
  const local=new T.Vector3()
  return (ark,eye)=>{
    let mix=0
    if(ark){
      banks.position.set(ark.x,ark.y,ark.z)
      banks.rotation.y=ark.yaw
      banks.worldToLocal(local.copy(eye))
      const edge=Math.min(458-Math.abs(local.x),local.y-6,163-local.y,local.z-46,488-local.z)
      mix=T.MathUtils.smoothstep(edge,-22,14)
      banks.visible=local.length()<1150
    }else banks.visible=false
    fill.intensity=mix*3.1
    scene.userData.hangar=mix
  }
}
