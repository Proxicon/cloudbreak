import * as T from 'three'

// The server has already removed these solids. The transient fragments are
// bounded, shared instances. Sample their motion against the server clock.
export function rockfall(scene,world,sound){
  const limit=144,falling=[],pose=new T.Object3D()
  const rock=new T.MeshStandardMaterial({color:0x756c60,roughness:.91,flatShading:true})
  rock.userData.surface=1
  const pieces=new T.InstancedMesh(new T.DodecahedronGeometry(1),rock,limit)
  pieces.count=0;pieces.castShadow=pieces.receiveShadow=true;pieces.frustumCulled=false
  scene.add(pieces)
  function add(e){
    const frozen=e.planet===2
    rock.color.setHex(frozen?0xb1e4fa:0x756c60)
    for(const b of e.blocks){
      const n=Math.min(4,Math.ceil(b.height/4))
      for(let i=0;i<n;i++){
        const h=b.height/n,y=b.y+i*h
        const water=world.caves.level(b.x,b.bottom+.1,b.z)
        const wet=water>b.bottom&&water<y
        const floor=wet?water:b.bottom
        falling.push({...b,y,h,wet,frozen,start:e.tick*.05,duration:Math.sqrt(2*(y-floor)/9.81),floor,phase:i+3*b.x+b.z})
        if(falling.length>limit)falling.shift()
      }
    }
  }
  function draw(t){
    let count=0,played=false
    for(let i=falling.length-1;i>=0;i--){
      const b=falling[i],age=Math.max(0,t-b.start),elapsed=age-b.duration
      if(elapsed>=0&&!b.hit){
        const p=new T.Vector3(b.x,b.floor,b.z)
        if(!played){
          sound.play(b.wet?'paddle':b.frozen?'iceburst':'debris','environment',.72,.82,p,310)
          played=true
        }
        if(b.wet)world.motion.hit(b.x,b.floor,b.z,2.8)
        b.hit=true
      }
      if(elapsed>.68){falling.splice(i,1);continue}
      const k=1-Math.max(0,elapsed)/.68
      const height=elapsed>0?Math.max(0,elapsed*(2.4-4.905*elapsed)):b.y-b.floor-4.905*age*age
      pose.position.set(b.x+Math.sin(b.phase)*age*.3,b.floor+height+b.h*.43*k,b.z+Math.cos(b.phase)*age*.3)
      pose.rotation.set(age*.42,b.phase+age*.26,Math.sin(b.phase)*age*.51)
      pose.scale.set(2.53*k,Math.max(.42,b.h*.63)*k,2.22*k)
      pose.updateMatrix();pieces.setMatrixAt(count++,pose.matrix)
    }
    pieces.count=count
    if(count)pieces.instanceMatrix.needsUpdate=true
  }
  return {add,draw,clear(){falling.length=0;pieces.count=0}}
}
