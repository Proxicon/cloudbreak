import * as T from 'three'
import {hash} from './terrain-data'

type XYZ=[number,number,number]

// A wind-shaped broadleaf tree with overlapping sprays, or a low rosette
// with folded blades. Coordinates stay local to the plant for wind bending.
export function leaves(tree:boolean,near:boolean){
 const xyz:number[]=[],col:number[]=[]
 function tri(a:XYZ,b:XYZ,c:XYZ,rgb:XYZ){
   xyz.push(...a,...b,...c)
   for(const p of [a,b,c]){
     const h=tree?.43+.057*p[1]:.36+.52*p[1]
     col.push(rgb[0]*h,rgb[1]*h,rgb[2]*h)
   }
 }
 function branch(a:XYZ,b:XYZ,width:number,top:number){
   const sides=near?6:4
   const at=(p:XYZ,w:number,i:number):XYZ=>[p[0]+w*Math.cos(6.283*i/sides),p[1],p[2]+w*Math.sin(6.283*i/sides)]
   for(let j=0;j<sides;j++){
     const c:XYZ=[.174,.106,.052]
     tri(at(a,width,j),at(b,top,j),at(a,width,j+1),c)
     tri(at(a,width,j+1),at(b,top,j),at(b,top,j+1),c)
   }
 }
 if(tree){
   branch([0,-2.4,0],[.56,6.4,-.34],.61,.29)
   branch([.56,6.4,-.34],[.13,10,0],.29,.07)
   for(let a=0;a<8;a++){
     const yaw=a*2.4,r=a===7?0:3.55+hash(a,4,39)*2.7
     const center:XYZ=[r*Math.sin(yaw),7.35+.66*a+hash(a,43,4),r*Math.cos(yaw)]
     if(near)branch([.56,4+a*.44,-.34],center,.164,.045)
     // Uneven skirts keep the secondary crowns legible in silhouette.
     const slices=near?13:7
     const ring=(i:number,k:number):XYZ=>{
       const j=i%slices,theta=j*6.283/slices
       const w=(1.85+hash(a,j,3)*1.96)*(k===0?.68:1.08)
       return [center[0]+Math.cos(theta)*w,center[1]+(k?-.38:1.08)+hash(j,a,8)*1.33,center[2]+Math.sin(theta)*w]
     }
     const top:XYZ=[center[0],center[1]+2.86,center[2]]
     const bottom:XYZ=[center[0],center[1]-.81,center[2]]
     for(let i=0;i<slices;i++){
       const v=.11+.115*hash(a,i,87)
       const c:XYZ=[v*.26,v,v*.118]
       const left=ring(i,1),right=ring(i+1,1)
       if(near){
         const p=ring(i,0),q=ring(i+1,0)
         tri(top,q,p,c);tri(p,q,left,c);tri(left,q,right,c)
       }else tri(top,right,left,c)
       tri(bottom,left,right,[.018,.077,.026])
       if(near){
         const x=left[0],y=left[1],z=left[2]
         for(let k=0;k<3;k++){
           const theta=k*2.1+i*4.67
           const u=Math.sin(theta),w=Math.cos(theta)
           tri([x-u,y-.21,z-w],[x+w*.88,y+1.51,z-u*.88],[x+u*1.69,y+.26,z+w*1.69],c)
         }
       }
     }
   }
 }else{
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
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
 g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.computeVertexNormals()
 return g
}
