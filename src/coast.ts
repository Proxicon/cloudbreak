import {rosette} from './grove'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import * as T from 'three'
import {springs,streamZ} from './headwaters'
import {hash,shore,track} from './terrain-data'

function groveTile(cx:number,cz:number){
  return cz>=21?Math.abs(cz*128+64-shore(cx*128+64)+197)<=510:cz< -17&&cz> -35&&cx>5&&cx<18
}

// Only the unedited footprints are shared. Clearing or exposing a stone must
// not make a tree appear on the next visit or change with terrain detail.
function basaltSites(cx:number,cz:number){
  const sites=[]
  const spring=springs[cz*128+64> -2978?0:cz*128+64> -3608?1:2]
  for(let i=0;i<196;i++){
    const x=(cx+hash(i,cz,cx+419))*128,z=(cz+hash(cx,i,cz+68))*128
    const d=z<0?Math.abs(z-streamZ(x,spring)):Math.abs(z-shore(x))
    if(z<0?(d>95||d<14||x>spring.x+154||x<880):(d>180||hash(i,cx,87)<(d<26?.74:.82)))continue
    if(track(x,z).d<15)continue
    const a=hash(i,cx,14),r=z<0?Math.min((d-12)*.368,1.6+8.8*a*a):.24+(d>37?7.4:2.77)*a*a
    const yaw=hash(i,cx,5)*6.28
    sites.push({i,x,z,r,yaw,sx:r*(1.47+.64*a),sz:r*1.21,c:Math.cos(yaw),s:Math.sin(yaw)})
  }
  return sites
}
const rocks=new Map<string,ReturnType<typeof basaltSites>>()
function rockSites(cx:number,cz:number){
  const id=cx+','+cz
  let list=rocks.get(id)
  if(!list){
    list=basaltSites(cx,cz)
    if(rocks.size>=128)rocks.delete(rocks.keys().next().value!)
    rocks.set(id,list)
  }
  return list
}

export function basaltAt(x:number,z:number,root:number){
  // A large stone has a 22 m long axis plus its sloping foot and root margin.
  // Check across a tile boundary even when that tile has no rendered stones.
  if(z<2650&&(x<850||x>2020||z< -4080||z> -2500)||z>4180)return false
  for(let i=Math.floor((x-30)/128);i<=Math.floor((x+30)/128);i++){
    for(let j=Math.floor((z-30)/128);j<=Math.floor((z+30)/128);j++){
      if(!groveTile(i,j))continue
      for(const b of rockSites(i,j)){
        const dx=x-b.x,dz=z-b.z
        if(Math.abs(dx)>30||Math.abs(dz)>30)continue
        const u=(dx*b.c-dz*b.s)/(1.23*b.sx+root)
        const v=(dx*b.s+dz*b.c)/(1.38*b.sz+root)
        if(u*u+v*v<1)return true
      }
    }
  }
  return false
}

export function basaltMesh(){
 const original=new T.IcosahedronGeometry(1,4)
 original.deleteAttribute('normal');original.deleteAttribute('uv')
 const boulder=mergeVertices(original)
 original.dispose()
 const p=boulder.getAttribute('position')
 for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
   const r=1+.142*Math.sin(x*5+y*2)*Math.sin(z*5-y*3)+.027*Math.cos(z*14+x*7+y*12)
   // Cut asymmetrical faces into the shoulders. The buried foot widens downhill.
   const foot=1.09-.21*y+.048*Math.cos(y*15+z*2)
   const face=Math.max(-.79,Math.min(.84,x*r+.12*z))
   const cap=Math.min(.67+.13*x,y*r,.99-.41*z)+.08*x-.078*z+.035*Math.sin(13*x+7*z)
   p.setXYZ(i,face*foot,cap,Math.min(.83+.09*y,z*r)*foot)
 }
 boulder.computeVertexNormals()
 return boulder
}

function groveOnly(cx:number,cz:number){
 return cz<0||Math.abs(cz*128+64-shore(cx*128+64))<305
}

// Return true in the interior where the grove replaces Home scatter. Both
// layers appear on the outer shore so neither may mask the other there.
export function groveStones(cx:number,cz:number,bed:(x:number,z:number)=>number,
 cleared:Set<string>,add:(matrix:T.Matrix4,index:number,base:number,stoneId:string)=>void,opened?:(x:number,z:number)=>boolean){
 if(!groveTile(cx,cz))return false
 const dummy=new T.Object3D()
 const spring=springs[cz*128+64> -2978?0:cz*128+64> -3608?1:2]
 let n=0
 // Preserve a separate slot for each seed, bank and stratum. The draw
 // index n is compacted after edits and cannot identify a saved stone.
 const prefix='c:'+cx+','+cz+':'
 for(const {i,x,z,r,yaw,sx,sz} of rockSites(cx,cz)){
   const y=bed(x,z)
   if(y<(z<0?23:-3)||cleared.has(Math.floor(x/4)+','+Math.floor(z/4)))continue
   dummy.position.set(x,y-(z<0?.33:.28)*r,z)
   dummy.rotation.set(.36*hash(i,4,cz)-.2,yaw,.29*hash(i,6,cx)-.14)
   dummy.scale.set(sx,r*(.62+hash(i,cz,90)*.93),sz);dummy.updateMatrix()
   if(!opened?.(x,z))add(dummy.matrix,n++,y,prefix+i)
 }
 // Pebble clusters break up the join between the flood grid and the bank.
 // Sample height for every stone, including after a bank has been blasted.
 if(cz<0)for(let i=0;i<32;i++){
   const x=cx*128+i*4+2
   if(x<900||x>spring.x+36)continue
   const axis=streamZ(x,spring)
   for(const sign of [-1,1]){
     const spread=hash(i,cz,71+sign)
     const z=axis+sign*(8.7+spread*5.6)
     if(Math.floor(z/128)!==cz||track(x,z).d<16)continue
     const y=bed(x,z)
     if(y<22||Math.abs(bed(x-2,z)-y)>3.6||Math.abs(bed(x+2,z)-y)>3.6)continue
     if(cleared.has(Math.floor(x/4)+','+Math.floor(z/4)))continue
     const r=.45+2.18*hash(i,cx,61+sign)**2
     dummy.position.set(x,y-.18*r,z)
     dummy.rotation.set(.19*sign,i*1.28,.16*spread)
     dummy.scale.set(r*1.32,r*(.68+spread*.44),r)
     dummy.updateMatrix()
     if(!opened?.(x,z))add(dummy.matrix,n++,y,prefix+(196+i*2+Number(sign>0)))
   }
 }
 // Exposed rock strata follow surviving vertical bed faces. Rebuilding
 // this tile after an edit removes unsupported ledges with their roots.
 if(cz<0)for(const [row,lip] of [416,312,208,124].entries()){
   const x=spring.x-lip+2
   if(Math.floor(x/128)!==cx)continue
   for(const sign of [-1,1])for(let j=0;j<10;j++){
     const z=streamZ(x,spring)+sign*(13.25+4.24*j+hash(x,j,23))
     if(Math.floor(z/128)!==cz||cleared.has(Math.floor(x/4)+','+Math.floor(z/4)))continue
     const lo=bed(x-2,z),hi=bed(x+2,z),height=hi-lo
     if(height<8||height>42||lo<9||track(x,z).d<15)continue
     const layers=Math.ceil(height/8.4)
     for(let k=0;k<layers&&n<466;k++){
       const a=hash(x+j,k,cz),u=(k+.42)/layers
       const at=x+(u-.5)*4
       dummy.position.set(at,lo+height*u,z)
       dummy.rotation.set(sign*.13+.22*a,.47*hash(j,k,x),a*.32-.19)
       dummy.scale.set(1.6+a*2.37,height/layers*(.73+.38*a),2.42+1.68*hash(j,k,cz))
       dummy.updateMatrix()
       if(!opened?.(at,z))add(dummy.matrix,n++,bed(at,z),prefix+(260+row*100+j*10+Number(sign>0)*5+k))
     }
   }
 }
 return groveOnly(cx,cz)
}

export function islandGroves(){
 const boulder=basaltMesh()
 const basalt=new T.MeshStandardMaterial({color:0x686963,roughness:.71})
 basalt.userData.surface=7
 const fern=rosette()
 const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.9})
 material.userData.surface=11
 const dummy=new T.Object3D()
 return (group:T.Group,cx:number,cz:number,fine:boolean,bed:(x:number,z:number)=>number,cleared:Set<string>,opened?:(x:number,z:number)=>boolean)=>{
   if(!groveTile(cx,cz))return false
   const spring=springs[cz*128+64> -2978?0:cz*128+64> -3608?1:2]
   if(fine){
     const stones=new T.InstancedMesh(boulder,basalt,466)
     const roots:{x:number,z:number,visible:boolean,stoneId:string}[]=[]
     groveStones(cx,cz,bed,cleared,(matrix,i,_base,stoneId)=>{
       const e=matrix.elements
       roots.push({x:e[12],z:e[14],visible:true,stoneId});stones.setMatrixAt(i,matrix)
     },opened)
     const n=roots.length
     if(n){stones.count=n;stones.userData.fadeDistance=510;stones.name='Gorge basalt';stones.userData.positions=roots;stones.castShadow=true;stones.computeBoundingSphere();group.add(stones)}else stones.dispose()
   }
   if(fine){
     const limit=214
     const batch=new T.InstancedMesh(fern,material,limit+64)
     const roots:{x:number,z:number,visible:boolean}[]=[]
     for(let i=0;i<limit;i++){
       const x=(cx+hash(i,cz,cx+677))*128
       const z=(cz+hash(cx,i,cz+243))*128
       const distance=z<0?Math.abs(z-streamZ(x,spring)):shore(x)-z
       if(distance<(z<0?11:4)+6*Math.sin(x*.14+z*.23))continue
       const y=bed(x,z)
       if(y<(z<0?23:2.33)||track(x,z).d<14||cleared.has(Math.floor(x/4)+','+Math.floor(z/4)))continue
       const slope=Math.abs(bed(x+2,z)-y)+Math.abs(bed(x,z-2)-y)
       if(slope>2.08&&!(z<0&&slope<6.2&&distance>12))continue
       const vigour=hash(cx*128+i,cz,98)
       const size=.24+vigour*1.27
       dummy.position.set(x,y-.08,z)
       dummy.rotation.set(.18*(vigour-.5),hash(i,cx,741)*6.28,.19*hash(i,cz,124)-.09)
       dummy.scale.set(size*(1.06+.36*hash(i,cx,762)),size,size)
       dummy.updateMatrix()
       batch.setMatrixAt(roots.length,dummy.matrix)
       const a=hash(cx,cz,i+924)
       batch.setColorAt(roots.length,new T.Color(.64+.73*a,.77+.35*a,1.15-.46*a))
       roots.push({visible:true,x,z})
     }
     if(cz<0)for(let i=0;i<64;i++){
       const x=cx*128+2*i+hash(i,cz,85)
       const sign=(i%2===0?1:-1)
       const z=streamZ(x,spring)+sign*(10.7+hash(i,cz,214)*7.8)
       if(Math.floor(z/128)!==cz||x<900||x>spring.x+51||track(x,z).d<16)continue
       const y=bed(x,z)
       if(y<23||Math.abs(bed(x+2,z)-y)>4||cleared.has(Math.floor(x/4)+','+Math.floor(z/4)))continue
       dummy.rotation.set(-.21*sign,i*1.38,.08)
       dummy.position.set(x,y-.12,z)
       dummy.scale.setScalar(.39+hash(i,cx,341)*.84);dummy.updateMatrix()
       batch.setMatrixAt(roots.length,dummy.matrix)
       batch.setColorAt(roots.length,new T.Color(.77,1,.94))
       roots.push({x,z,visible:true})
     }
     if(roots.length){
       batch.count=roots.length;batch.userData.positions=roots
       batch.userData.fadeDistance=510
       batch.name='Riverbank rosettes'
       batch.userData.rest=batch.instanceMatrix.array.slice()
       batch.castShadow=fine;batch.computeBoundingSphere();group.add(batch)
     }else batch.dispose()
   }
   return groveOnly(cx,cz)
 }
}
