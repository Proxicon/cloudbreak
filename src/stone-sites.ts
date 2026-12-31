import * as T from 'three'
import {homeRegion} from './globe'
import {biome,hash,key,planet,riverX,track,type TerrainData} from './terrain-data'

// The near stream has a second, much larger set of stones besides field
// scatter. Keep its transforms and exclusions identical on a headless host.
export function frontierChunk(cx:number,cz:number,seed:number){
  return planet(seed)===7||!homeRegion(cx*128+64,cz*128+64)||!!planet(seed)&&Math.max(Math.abs(cx),Math.abs(cz))>16
}

export function homeStones(cx:number,cz:number,data:TerrainData,cleared:Set<string>,
  opened:(x:number,z:number)=>boolean,add:(matrix:T.Matrix4,visible:boolean,index:number,stoneId:string)=>void){
  const dummy=new T.Object3D()
  let count=0,wood=0
  for(let i=0;i<35&&count<15;i++){
    const x=cx*128+hash(i,cx,data.seed+cz)*128,z=cz*128+hash(i+70,cz,data.seed+cx)*128
    const y=data.height(x,z)
    if(track(x,z).d<20||y<.7||biome(x,z)==='Beacon Reservoir'&&y<22)continue
    if(Math.hypot(x,z)<290||Math.abs(y-data.raw(x,z))>2||Math.abs(x-155)<80||
        Math.abs(z-65)<80||Math.abs(x-riverX(z))<45)continue
    // Preserve the former rock sequence, including woodland exclusions.
    if(biome(x,z)==='Woodland'&&wood<20){wood++;continue}
    const visible=!opened(x,z)&&!cleared.has(key(Math.floor(x/4),Math.floor(z/4)))
    dummy.position.set(x,y+.45,z);dummy.rotation.set(.2,hash(i,31,data.seed)*6,.3)
    dummy.scale.set(1.1+hash(i,32,data.seed)*1.6,.58+hash(i,33,data.seed)*.87,1+hash(i,34,data.seed))
    if(!visible)dummy.scale.setScalar(0)
    dummy.updateMatrix()
    add(dummy.matrix,visible,count++,'h:'+cx+','+cz+':'+i)
  }
  return count
}
