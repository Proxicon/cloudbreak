import {gates} from './course'
import {softCube} from './forge'
import {sound} from './audio'
import * as THREE from 'three';

// Projected gates follow edited terrain. They are visible only to an ATV driver.
export function createFordRun(scene:THREE.Scene,height:(x:number,z:number)=>number){
  const posts=new THREE.InstancedMesh(softCube,
    new THREE.MeshBasicMaterial({toneMapped:false}),gates.length*4);
  posts.visible=false;
  posts.frustumCulled=false;
  scene.add(posts);
  const marker=new THREE.Object3D();
  const mint=new THREE.Color('#67ffda'),amber=new THREE.Color('#ffb647'),dim=new THREE.Color('#385461');
  let target=0,time=0,best=Infinity,previousX=NaN,previousZ=NaN,refresh=0;
  function reset(){
    target=time=refresh=0;
    previousX=previousZ=NaN;
    posts.visible=false;
  }
  function update(dt:number,p:THREE.Vector3,notify:(message:string)=>void,serverGate?:number){
    if(serverGate!==undefined&&serverGate!==target){target=serverGate;refresh=0}
    posts.visible=true;
    const [x,z]=gates[target];
    if(target>0)time+=dt;
    if(serverGate===undefined&&previousX<x&&p.x>=x&&Math.abs(THREE.MathUtils.lerp(previousZ,p.z,(x-previousX)/(p.x-previousX))-z)<=12){
      target++;
      sound.play('menu','interface',.55,1+target*.042)
      refresh=0;
      if(target===gates.length){
        if(time<best)sound.play('shield','interface',.51,1.32)
        best=Math.min(best,time);
        sound.play('reward','music',.54);notify('Ford Run finished in '+time.toFixed(2)+' s · Best '+best.toFixed(2)+' s');
        target=time=0;
      }else if(target===1)notify('Ford Run started · Follow the green gates');
    }
    previousX=p.x;previousZ=p.z;
    refresh-=dt;
    if(refresh>0)return;
    refresh=.25;
    gates.forEach(([gx,gz],i)=>{
      for(const side of [-1,1]){
        const y=Math.max(i===5?.7:-3,height(gx,gz+12*side));
        const index=i*4+(side>0?2:0);
        marker.position.set(gx,y+3,gz+12*side);
        marker.scale.set(.47,6,.47);marker.updateMatrix();
        posts.setMatrixAt(index,marker.matrix);
        marker.position.set(gx,y+5.4,gz+10.45*side);
        marker.scale.set(.48,1.22,3.14);marker.updateMatrix();
        posts.setMatrixAt(index+1,marker.matrix);
        const color=i===target?mint:i>target?amber:dim;
        posts.setColorAt(index,color);posts.setColorAt(index+1,color);
      }
    });
    posts.instanceMatrix.needsUpdate=posts.instanceColor!.needsUpdate=true;
  }
  // Use the accepted driven segment only. A parking correction or a
  // relocation across the starting line must never count as a gate.
  const crossing=new THREE.Vector3()
  function driven(x0:number,z0:number,x:number,z:number,notify:(s:string)=>void){
    previousX=x0;previousZ=z0
    update(1/60,crossing.set(x,0,z),notify)
  }
  return {reset,update,driven,goal:()=>gates[target],status:(p:THREE.Vector3)=>{
    const [x,z]=gates[target];
    return target?'Ford Run '+target+'/8 · '+time.toFixed(1)+' s':'Ford Run · Start eastbound · '+Math.round(Math.hypot(x-p.x,z-p.z))+' m';
  }};
}
