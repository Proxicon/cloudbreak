import * as T from 'three'
import type {Pull} from './harvest'

const scale=new T.Vector3(),matrix=new T.Matrix4()
// Pull the existing instance around the visible contact, retaining its
// tilt and colour. No replacement mesh, no second copy of the same stone.
export function drawPull(m:T.Matrix4,p:Pull){
  const e=m.elements,f=p.scale
  m.scale(scale.setScalar(f)).setPosition(p.x+(e[12]-p.hit.x)*f,p.y+(e[13]-p.hit.y)*f,p.z+(e[14]-p.hit.z)*f)
}
type Root={stoneId?:string,visible:boolean,rest?:T.Matrix4}
export function drawChunkStones(group:T.Group,spent:(id:string)=>boolean,pulls?:Map<string,Pull>){
  for(const mesh of group.children){
    if(!(mesh instanceof T.InstancedMesh))continue
    const roots:Root[]=mesh.userData.positions
    if(!roots?.[0]?.stoneId)continue
    for(const [i,p] of roots.entries()){
      if(!p.visible||!p.stoneId)continue
      const pull=pulls?.get(p.stoneId)
      if(pull){
        if(!p.rest){p.rest=new T.Matrix4();mesh.getMatrixAt(i,p.rest)}
        drawPull(matrix.copy(p.rest),pull)
      }else if(spent(p.stoneId)){
        p.visible=false
        matrix.makeScale(0,0,0)
        delete p.rest
      }else if(p.rest){
        matrix.copy(p.rest)
        delete p.rest
      }else continue
      mesh.setMatrixAt(i,matrix)
      mesh.instanceMatrix.needsUpdate=true
    }
  }
}
