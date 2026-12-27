import * as T from 'three'
import {hash} from './terrain-data'

type XYZ=[number,number,number]

// The original folded rosettes remain independent of the tree canopy.
export function rosette(){
 const xyz:number[]=[],col:number[]=[]
 function tri(a:XYZ,b:XYZ,c:XYZ,rgb:XYZ){
   xyz.push(...a,...b,...c)
   for(const p of [a,b,c]){
     const h=.36+.52*p[1]
     col.push(rgb[0]*h,rgb[1]*h,rgb[2]*h)
   }
 }
 for(let i=0;i<15;i++){
   const yaw=i*2.4,c=Math.cos(yaw),s=Math.sin(yaw),l=.79+hash(19,i,3)*1.09
   const curve=(v:number,w:number):XYZ=>{
     const reach=(.43+i/12)*l*v
     const width=w*Math.pow(Math.sin(v*Math.PI),.76)*(.125+.134*hash(i,6,9))
     return [c*reach-s*width,(-.22+2.14*v-(.54+i*.092)*v*v)*l-.66*Math.abs(width),s*reach+c*width]
   }
   for(let k=0;k<4;k++)for(const side of [-1,1]){
     const u=k/4,v=(k+1)/4,d=hash(i,7,1)
     const tint:XYZ=[.038+.092*d,.175+d*.22,.018]
     tri(curve(u,0),curve(v,0),curve(v,side),tint)
     tri(curve(u,0),curve(v,side),curve(u,side),tint)
   }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
 g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.computeVertexNormals()
 return g
}
