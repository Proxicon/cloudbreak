import * as T from 'three'
import {rockMesh,rockTint} from './rock-mesh.ts'
import {outcropArt} from './outcrop-art.js'
import {lithicForms} from './outcrop-data.js'

// The simulation owns resting blocks. These instances only follow the fall
// and the small chips that scatter on impact, in simulation seconds.
export function rockfall(scene,world,sound){
  const limit=144,falling=[],pose=new T.Object3D()
  const slides=scene.userData.activeSlides=new Set()
  const rock=new T.MeshStandardMaterial({color:0x756c60,roughness:.91,flatShading:true})
  rock.userData.surface=1
  const pieces=new T.InstancedMesh(new T.DodecahedronGeometry(1),rock,limit)
  pieces.count=0;pieces.visible=false;pieces.castShadow=pieces.receiveShadow=true;pieces.frustumCulled=false
  const stone=new T.MeshStandardMaterial({roughness:.87,vertexColors:true})
  stone.userData.surface=25
  const encoded=outcropArt[lithicForms.findIndex(f=>f.name==='boulder')][1]
  const slabs=new T.InstancedMesh(rockMesh(encoded),stone,limit)
  slabs.count=0;slabs.visible=false;slabs.castShadow=slabs.receiveShadow=true;slabs.frustumCulled=false
  scene.add(pieces,slabs)
  function add(e){
    const frozen=e.planet===2
    rock.color.setHex(frozen?0xb1e4fa:0x756c60)
    stone.color.setRGB(...rockTint[e.planet])
    // Fetch contact variants during the descent. Waiting for the first
    // collision can miss the mixer's deadline while terrain is rebuilding.
    if(e.blocks.some(b=>b.dx!==undefined)){
      sound.warm(['slabcrack','slabslide',frozen?'slabice':'slabland','slabwater','slabsettle'])
    }
    for(const b of e.blocks){
      const dx=b.dx??0,dz=b.dz??0,x=b.x+dx,z=b.z+dz
      const id=b.dx!==undefined?Math.round(10*x)+','+Math.round(10*z):null
      const water=id?world.water(x,z):world.caves.level(x,b.bottom+.1,z)
      const n=id?1:Math.min(4,Math.ceil(b.height/4))
      for(let i=0;i<n;i++){
        const h=b.height/n,y=b.y+i*h
        const wet=water>b.bottom&&water<y
        if(wet&&!id&&!i)sound.warm(['slabwater'])
        const floor=Math.min(y,wet?water:b.bottom)
        falling.push({...b,y,h,wet,frozen,dx,dz,id,start:e.tick*.05,
          duration:Math.sqrt(2*(y-floor)/9.81),floor,phase:i+3*b.x+b.z})
        if(falling.length>limit)slides.delete(falling.shift().id)
        if(id)slides.add(id)
      }
    }
  }
  function draw(t){
    let count=0,inFlight=0,played=false
    for(let i=falling.length-1;i>=0;i--){
      const b=falling[i],age=t-b.start,elapsed=age-b.duration
      if(age<0)continue
      const u=b.duration?Math.min(1,age/b.duration):1
      const x=b.x+b.dx*u,z=b.z+b.dz*u
      const height=elapsed>0?Math.max(0,elapsed*(2.4-4.905*elapsed)):b.y-b.floor-4.905*age*age
      // One positional bed follows the leading slab, regardless of how many
      // chips are visible. The mixer retires it as soon as contact is made.
      if(b.id){
        const load=Math.min(1,(b.y-b.floor)/9),pitch=1.1-.31*load
        if(!b.started){
          // A busy client can first render a fall several packets late.
          // Keep the attack in the first half, clear of the landing.
          if(age<Math.min(.8,Math.max(.15,b.duration*.5)))
            sound.play('slabcrack','environment',.72+.2*load,pitch,b,290,.27)
          b.started=true
        }
        if(elapsed<0){
          pose.position.set(x,b.floor+height,z)
          pose.rotation.set((1-u)*.42,b.yaw??0,Math.sin(u*Math.PI)*.29)
          pose.scale.setScalar(b.scale??b.height/1.82)
          pose.updateMatrix();slabs.setMatrixAt(inFlight++,pose.matrix)
          sound.bed('slabslide','environment',(.32+.32*load)*(.55+.45*u),pitch*(.8+.32*u),pose.position,196)
        }
        if(b.hit&&!b.settled&&elapsed>=.22){
          if(elapsed<.62&&!b.wet)sound.play('slabsettle','environment',.47,pitch,{x,y:b.floor,z},104,.45)
          b.settled=true
        }
      }
      if(elapsed>=0&&!b.hit){
        const p=new T.Vector3(x,b.floor,z)
        if(b.id){
          slides.delete(b.id)
          const load=Math.min(1,(b.y-b.floor)/9)
          if(elapsed<.62)sound.play(b.wet?'slabwater':b.frozen?'slabice':'slabland',
            'environment',.74+.25*load,1.1-.35*load,p,340,.24)
        }else if(!played){
          sound.play(b.wet?'slabwater':b.frozen?'iceburst':'debris','environment',.72,.82,p,310)
          played=true
        }
        if(b.wet)world.motion.hit(x,b.floor,z,2.8)
        b.hit=true
      }
      if(elapsed>.68){falling.splice(i,1);continue}
      if(b.id&&elapsed<0)continue
      const k=1-Math.max(0,elapsed)/.68
      const drift=b.id?1.1+elapsed*2:age*.3
      pose.position.set(x+Math.sin(b.phase)*drift,b.floor+height+b.h*.43*k,z+Math.cos(b.phase)*drift)
      pose.rotation.set(age*.42,b.phase+age*.26,Math.sin(b.phase)*age*.51)
      if(b.id)pose.scale.set(.48*k,.25*k,.32*k)
      else pose.scale.set(2.53*k,Math.max(.42,b.h*.63)*k,2.22*k)
      pose.updateMatrix();pieces.setMatrixAt(count++,pose.matrix)
    }
    pieces.count=count;pieces.visible=count>0
    if(count)pieces.instanceMatrix.needsUpdate=true
    slabs.count=inFlight;slabs.visible=inFlight>0
    if(inFlight)slabs.instanceMatrix.needsUpdate=true
  }
  return {add,draw,clear(){falling.length=0;slides.clear();slabs.count=pieces.count=0;slabs.visible=pieces.visible=false}}
}
