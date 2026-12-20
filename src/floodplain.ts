import {riverX,damZ,clamp,type TerrainData} from './terrain-data'
// The depth at which each low point first connects to the river. A path may
// bend around a ridge or follow a road, but cannot jump an intact high bank.
export const plain={x:-432,z:damZ,cols:142,rows:396,step:16}
export function spillMap(land:TerrainData){
 const {x,z,cols,rows,step}=plain
 const width=cols+1,n=width*(rows+1), spill=new Uint8Array(n).fill(255),bed=new Float32Array(n)
 const queue:number[][]=Array.from({length:64},()=>[])
 for(let j=0;j<=rows;j++){
  const south=z+j*step,axis=riverX(south)
  for(let i=0;i<=cols;i++){
   const k=j*width+i,east=x+i*step
   bed[k]=land.vertex(east/4,south/4)
   if(Math.abs(east-axis)<14){spill[k]=0;queue[0].push(k)}
  }
 }
 for(let h=0;h<64;h++){
  const todo=queue[h]
  for(let k=0;k<todo.length;k++){
   const idx=todo[k]
   if(spill[idx]!==h)continue
   for(const off of [width,-width,1,-1]){
    const near=idx+off
    if(near<0||near>=n||Math.abs(near%width-idx%width)>1)continue
    const next=Math.max(h,Math.ceil((bed[near]-.6)*2))
    if(next>=64||spill[near]<=next)continue
    spill[near]=next;queue[next].push(near)
   }
  }
 }
 return (u:number,v:number,water:number)=>{
  const i=clamp(Math.round((u-x)/step),0,cols),j=clamp(Math.round((v-z)/step),0,rows)
  return spill[i+width*j]*.5<=water-.6
 }
}
