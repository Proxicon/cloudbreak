import * as T from 'three'
import {rockMesh,rockTint} from './rock-mesh'
import {rockDetails} from './rock-details.js'
import {rosette} from './grove'
import {outcropAnchor} from './outcrops'
import {hash,key,planet,type TerrainData} from './terrain-data'

const strata=[0xa49579,0xd0784c,0xafddef,0xaf8cef,0x775457,0xa5a490,0x68b2b1,0xa8a9b9]
const names=['Crown Range','Ochre Needles','Glass Fjords','Amethyst Vale','Cinder Steps','Orchid Wilds','Tidal Pillars','Lunar highlands']
export function province(id:number,x:number,z:number){
 const east=Math.floor(x/2048),south=Math.floor(z/2048)
 return names[id]+' · '+Math.abs(east)+(east<0?'W':'E')+' '+Math.abs(south)+(south<0?'N':'S')
}
// Eroded buttresses and faceted mineral seams. Low and high meshes have
// the same footprint, colours and cap silhouette at the range boundary.
function outcrop(near:boolean){
 const points:number[]=[],rgb:number[]=[],idx:number[]=[]
 const samples=near?24:12
 const band=near?[-.45,0,.22,.24,.27,.54,.57,.61,.87,.91,1]:[-.45,0,.25,.57,.9,1]
 for(const [j,h] of band.entries())for(let i=0;i<samples;i++){
  const a=i*Math.PI*2/samples,u=Math.sin(5*a+.4),c=Math.cos(3*a)
  const w=(1.1-.49*h+.09*u+.07*c)*(h===.24||h===.57||h===.91?.91:1)
  points.push(w*Math.cos(a)+.17*h,h+.042*c+.031*u,w*Math.sin(a))
  const light=.55+Math.min(1,h)*.38+.1*u
  rgb.push(light,light*.94,light*.88)
  const k=j*samples+i,b=j*samples+(i+1)%samples
  if(j)idx.push(k-samples,k,b,b,b-samples,k-samples)
  if(j===band.length-1&&i>0&&i<samples-1)idx.push(j*samples,b,k)
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(points,3))
 g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.setIndex(idx);g.computeVertexNormals()
 return g
}
export function ridgeShapes(){
 const forms=[outcrop(false),outcrop(true)]
 // Within each range, keep the same seed, roots and scale at every tier.
 // The exposed face fills the existing mineral ridge footprint.
 const stoneTypes=[
  ['forestWall','granite','limestone'],['shelf','redWall','buttress'],
  ['granite','limestone','blade'],['maze','blade','granite'],
  ['buttress','redWall','shelf'],['hollow','pillar','ledge'],
  ['limestone','ledge','forestWall'],['blade','granite','shelf']
 ] as const
 const formations=new Map<string,T.BufferGeometry>()
 function formation(id:number,roll:number){
  const name=stoneTypes[id][Math.floor(roll*3)]
  if(!formations.has(name))formations.set(name,rockMesh(rockDetails.crags[name]))
  return formations.get(name)!
 }
 function sandstone(near:boolean,roll:number){
  const index=Math.floor(roll*rockDetails.badlands.length)
  const key='sandstone '+index+' '+Number(near)
  if(!formations.has(key))formations.set(key,rockMesh(rockDetails.badlands[index][Number(near)]))
  return formations.get(key)!
 }
 return {
   shape:(near:boolean,detailed:boolean,id:number,roll:number)=>detailed?formation(id,roll):
     id===1?sandstone(near,roll):forms[Number(near)],
   dispose(){formations.forEach(g=>g.dispose());forms.forEach(f=>f.dispose())}
 }
}

export function frontierSites(cx:number,cz:number,data:TerrainData,cleared:Set<string>,opened?:(x:number,z:number)=>boolean){
  const id=planet(data.seed),seed=data.seed^Math.imul(cx,71387)^Math.imul(cz,27749)
  const random=(i:number,j:number)=>hash(i,j,seed)
  // Reserve the solid site's approaches even after the player mines it.
  const anchor=outcropAnchor(data,cx,cz)
  const dummy=new T.Object3D()
  const feature=random(51,88)<.16,roll=random(39,32)
  const count=(kind:number)=>kind?22:10
  function instances(kind:number,add:(matrix:T.Matrix4,index:number,r:number,h:number,base:number)=>void){
   const n=count(kind)
   for(let i=0;i<n;i++){
    const spire=kind===0&&feature&&i<6
    const x=cx*128+(spire?64+Math.cos(i*2.4)*i*4:random(i,kind+41)*124+2)
    const z=cz*128+(spire?64+Math.sin(i*2.4)*i*4:random(i,kind+13)*124+2)
    if(id===7&&Math.hypot(x,z)<158)continue
    if(!kind&&(opened?.(x,z)||anchor&&Math.hypot(x-anchor.x,z-anchor.z)<(spire?20:14)))continue
    const y=data.height(x,z)
    if(id===2&&y<1||id===4&&y<16||(id===0||id===6)&&y<(id===6?-85:1)||cleared.has(key(Math.floor(x/4),Math.floor(z/4)))||
       Math.abs(data.raw(x,z)-y)>2||Math.abs(data.height(x+3,z-2)-y)>3)continue
    const size=(.48+random(i,66)*.88)*(spire?5:kind===0?1.8:1)
    dummy.position.set(x,y-.15,z);dummy.rotation.set(.06*random(i,11),random(i,76)*6.28,0)
    dummy.scale.set(size,spire?size*(7-i*.86):kind===0?size*(.5+random(i,16)*1.8):size,size*.91)
    dummy.updateMatrix();add(dummy.matrix,i,size,dummy.scale.y,y)
   }
  }
  return {id,random,feature,roll,count,instances}
}

export function frontier(spent?:(id:string)=>boolean){
 const shapes=ridgeShapes(),fern=rosette()
 const mineral=new T.MeshStandardMaterial({roughness:.83,vertexColors:true})
 mineral.userData.surface=25
 const leaf=new T.MeshStandardMaterial({roughness:.88,vertexColors:true,side:T.DoubleSide})
 const color=new T.Color()
 type Rock={x:number,y:number,z:number,r:number,h:number,visible:boolean,stoneId?:string}
 const ridges=new Map<string,Rock[]>()
 function obstructs(x:number,y:number,z:number,r:number,h:number){
   if(!ridges.size)return false
   for(let a=Math.floor((x-r-10)/128);a<=Math.floor((x+r+10)/128);a++)
    for(let b=Math.floor((z-r-10)/128);b<=Math.floor((z+r+10)/128);b++){
     const rocks=ridges.get(key(a,b))
     if(rocks?.some(p=>p.visible&&y<p.y+p.h&&y+h>p.y-.35&&(x-p.x)**2+(z-p.z)**2<(p.r+r)**2&&
       !(p.stoneId&&spent?.(p.stoneId))))return true
    }
   return false
 }
 function populate(group:T.Group,cx:number,cz:number,near:boolean,data:TerrainData,cleared:Set<string>,opened?:(x:number,z:number)=>boolean){
  const {id,random,feature,roll,count,instances}=frontierSites(cx,cz,data,cleared,opened)
  // Retain the original seed stream for stones (0) and rosettes (2).
  for(let kind=0;kind<(near?3:1);kind+=2){
   if(kind===2&&(id===1||id===2||id===4||id===7))continue
   const detailed=!kind&&near&&feature
   const geometry=kind?fern:shapes.shape(near,detailed,id,roll)
   const mesh=new T.InstancedMesh(geometry,kind?leaf:mineral,count(kind))
   const positions:Rock[]=[]
   instances(kind,(matrix,i,r,h,y)=>{
    const e=matrix.elements,x=e[12],z=e[14]
    mesh.setMatrixAt(positions.length,matrix)
    color.setHex(kind===0?strata[id]:id===3?0xee84ff:id===1?0xffad51:id===6?0x6bffe7:0xc9ff9a)
    if(detailed||id===1)color.fromArray(rockTint[id])
    color.multiplyScalar((detailed?.92:.77)+random(i,43)*.59)
    mesh.setColorAt(positions.length,color)
    positions.push({x,y,z,r,h,visible:true,stoneId:kind?undefined:'r:'+cx+','+cz+':'+i})
   })
   if(!positions.length){mesh.dispose();continue}
   if(!kind)ridges.set(key(cx,cz),positions)
   mesh.count=positions.length;mesh.name=kind?'Frontier rosettes':'Mineral ridge'
   mesh.userData.positions=positions;mesh.castShadow=near;mesh.receiveShadow=true
   mesh.computeBoundingSphere();group.add(mesh)
  }
 }
 return {populate,obstructs,unload:(id:string)=>ridges.delete(id),dispose(){ridges.clear();shapes.dispose();fern.dispose();mineral.dispose();leaf.dispose()}}
}
