import {ribbons,grassProfiles} from '../vendor/weedsjs/blades.js'
import {flightGuide} from '../vendor/animajs/bird-flight-tracks.js'
import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {attribute,positionLocal,uniform,vec3} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Share a single position shader across every instance of the species. Only
// the exposed tips bend. Separate copies of time permit a paused world.
export function breeze(modern:boolean,color:number,amount:number,base:number,extent:number,rate=1){
 const now=uniform(0)
 const conf={color,roughness:.89,side:T.DoubleSide}
 const mat=modern?new MeshStandardNodeMaterial(conf):new T.MeshStandardMaterial(conf)
 if(mat instanceof MeshStandardNodeMaterial){
  const weight=attribute('position','vec3').y.sub(base).div(extent).clamp(0,1)
  const phase=positionLocal.x.mul(.069).add(positionLocal.z.mul(.047)).add(now.mul(rate))
  const sway=weight.mul(weight).mul(amount)
  mat.positionNode=positionLocal.add(vec3(phase.sin().mul(sway),0,phase.mul(1.41).cos().mul(sway).mul(.56)))
 }else{
  mat.customProgramCacheKey=()=>['wind',amount,base,extent,rate].join('-')
  mat.onBeforeCompile=shader=>{
   shader.uniforms.windTime=now
   shader.vertexShader='uniform float windTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    `#include <begin_vertex>
    float tip = clamp((position.y-(${base.toFixed(4)}))/${extent.toFixed(4)},0.,1.);
    float ph=windTime*${rate.toFixed(4)}+position.x*.32+position.z*.16;
    #ifdef USE_INSTANCING
      ph+=dot(instanceMatrix[3].xz,vec2(.069,.047));
    #endif
    transformed.xz+=tip*tip*${amount.toFixed(4)}*vec2(sin(ph),.56*cos(ph*1.41));`)
  }
 }
 return {mat,now}
}
export function trunk(){
 const parts=[new T.CylinderGeometry(.225,.62,7,9)]
 for(let j=0;j<6;j++){
  const a=2.4*j
  const branch=new T.CylinderGeometry(.061,.245,2.86,5)
  branch.rotateZ(-1.08);branch.translate(1.13,.48+j*.48,0);branch.rotateY(a);parts.push(branch)
 }
 return mergeGeometries(parts)
}
export function crown(){
 const leaves=[new T.IcosahedronGeometry(3.16,1)]
 for(let i=0;i<8;i++){
  const a=i*2.41
  const g=new T.IcosahedronGeometry(1.67+.19*(i%3),0)
  g.scale(1,.81,1.12);g.translate(2.12*Math.cos(a),Math.sin(i*4)*1.53,2.12*Math.sin(a))
  leaves.push(g)
 }
 const geo=mergeGeometries(leaves)
 geo.computeVertexNormals()
 return geo
}
export function grass(count:number,marine=false){
 const points:number[]=[]
 const strips=marine?7:2
 for(let leaf=0;leaf<count;leaf++){
  const a=2.4*leaf,dx=Math.cos(a),dz=Math.sin(a),h=marine?1.45:1.12+Math.sin(leaf*33)*.26
  function edge(i:number,side:number){
   const u=i/strips
   const reach=marine?.36*Math.sin(u*5.5)+.32*u:.024+leaf*.042+u*u*.34
   const w=side*(marine?.92*Math.pow(Math.sin(Math.PI*u),.59)+.07*(1-u):.094*(1-u))
   return [reach*dx+w*dz,u*h,reach*dz-w*dx]
  }
  for(let i=0;i<strips;i++){
   points.push(...edge(i,-1),...edge(i,1),...edge(i+1,1))
   if(i+1<strips)points.push(...edge(i,-1),...edge(i+1,1),...edge(i+1,-1))
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.computeVertexNormals()
 return g
}
export function stone(){
 const g=new T.IcosahedronGeometry(1,1),p=g.getAttribute('position')
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
  p.setXYZ(i,x*(1+.16*Math.sin(6*z+3*y)),Math.min(.72,y)+x*.14+z*.13,z*(.94+.11*Math.sin(x*3)))
 }
 g.computeVertexNormals()
 return g
}
// WeedsJS stores blade coordinates in a shader-local frame. Bake the seven
// ribbons once, retaining Cloudbreak's instancing, wind and clearing masks.
export function meadowTuft(){
 const {position,shape,index,full}=ribbons()
 const spec=grassProfiles.meadow
 for(let i=0;i<position.count;i++){
  const u=position.getY(i),k=shape.getZ(i),dx=shape.getX(i),dz=shape.getY(i)
  const stalk=shape.getW(i)>0
  const width=position.getX(i)*spec.width*(stalk?1.1+1.9*Math.sin(u**4*Math.PI):4*(1-u)+.08)
  const reach=.045*k+u*u*(stalk?.11:.48)
  const h=spec.height*(stalk?2.75:1.84+spec.heightVariation*Math.cos(8*k))
  position.setXYZ(i,reach*dx+width*dz,u*h,reach*dz-width*dx)
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.BufferAttribute(position.array.slice(0,3*(Math.max(...index.array.slice(0,full))+1)),3))
 g.setIndex(new T.BufferAttribute(index.array.slice(0,full),1))
 g.computeVertexNormals()
 return g
}

// Sample animaJS shoulder and wrist tracks once per pose. Distant birds
// share the pose library so a wingbeat never re-uploads vertices.
export function swallowFlight(){
 const sample=flightGuide('swallow')
 return Array.from({length:24},(_,i)=>swallow(sample(i*Math.PI/12)!))
}
function swallow(pose:Float64Array){
 const g=new T.BufferGeometry()
 const points:number[]=[]
 for(const k of [-1,1]){
  const [lift,sweep,pitch,flex,fold,twist]=pose
  const arm=new T.Vector3(k*.65,0,0).applyEuler(new T.Euler(pitch,k*sweep,k*lift,'ZXY'))
  const tip=new T.Vector3(k*.82,0,0).applyEuler(new T.Euler(pitch+twist,k*(sweep+fold),k*(lift+flex),'ZXY')).add(arm)
  const wrist=[arm.x,arm.y-.17*pitch,arm.z-.33],elbow=[arm.x,arm.y+.13*pitch,arm.z+.15]
  points.push(0,.01,-.63,k*.18,.04,.16,0,.09,.61,
   0,0,-.26,...wrist,0,.03,.24,0,.03,.24,...wrist,...elbow,
   ...wrist,tip.x,tip.y,tip.z,...elbow,
   0,.06,.53,k*.34,.16,.91,k*.08,.01,.14)
 }
 g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.computeVertexNormals()
 return g
}
