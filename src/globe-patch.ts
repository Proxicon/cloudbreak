import {planet,surfaceColor,shore,groundTint,biome,type TerrainData} from './terrain-data'
import {radii,homeRegion} from './globe'

// Four by four roots per cube face. Adjacent faces agree exactly on the
// boundary rays. Coordinates are independent of the camera and longitude wrap.
export function direction(tile:number,u:number,v:number){
 const a=(tile%4+u)*.5-1,b=((tile>>2)%4+v)*.5-1
 switch(tile>>4){
   case 0:return [1,a,b]
   case 1:return [-1,b,a]
   case 2:return [b,1,a]
   case 3:return [a,-1,b]
   case 4:return [a,b,1]
   default:return [b,a,-1]
 }
}
export function patch(data:TerrainData,tile:number,n:number){
 const count=(n+1)**2,positions=new Float32Array(count*3),colors=new Float32Array(count*3)
 const id=planet(data.seed),R=radii[id]
 for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
   const [a,b,c]=direction(tile,i/n,j/n),length=Math.hypot(a,b,c)
   const x=R*Math.atan2(a,b),z=R*Math.asin(c/length)
   const y=data.vertex(Math.round(x/4),Math.round(z/4))
   const wet=y<.6&&(id===6||id===2||!id&&(!homeRegion(x,z)||z>shore(x)-26))
   const s=(R+(wet?.6:y))/length,k=3*(j*(n+1)+i)
   positions[k]=a*s;positions[k+1]=b*s;positions[k+2]=c*s
   const relief=Math.max(0,Math.min(1,y/240)),sand=Math.max(0,Math.min(1,1-y/26))
   const rgb=wet&&(id===2||!id&&Math.abs(z)>1.28*R)?[.62,.84,.94]:wet?[.008,.076+.104*Math.exp(y/52),.19+.13*Math.exp(y/46)]:
      id?surfaceColor(id,y):[.09+.24*relief+.16*sand,.27+.085*relief+.055*sand,.086+.14*relief+.04*sand]
   colors.set(wet?rgb:groundTint(x,z,data.seed,y,biome(x,z),rgb),k)
 }
 // Fine edge vertices follow the chord of the retained coarse parent.
 const stride=n/24
 if(stride>1)for(const [base,step] of [[0,1],[0,n+1],[n,n+1],[n*(n+1),1]]){
   for(let i=1;i<n;i++)if(i%stride){
     const k=3*(base+step*i),t=(i%stride)/stride,lo=k-3*step*(i%stride)
     for(const attr of [positions,colors])for(let j=0;j<3;j++)
       attr[k+j]=(1-t)*attr[lo+j]+t*attr[lo+3*step*stride+j]
   }
 }
 return {tile,n,positions,colors}
}
