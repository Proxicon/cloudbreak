import * as T from 'three'
import {specimen} from './field'
import {leaves} from './grove'
import {hash,key,planet,type TerrainData} from './terrain-data'

const strata=[0xa49579,0xd0784c,0xafddef,0xaf8cef,0x775457,0xa5a490,0x68b2b1]
const names=['Crown Range','Ochre Needles','Glass Fjords','Amethyst Vale','Cinder Steps','Orchid Wilds','Tidal Pillars']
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
export function frontier(){
 const forms=[outcrop(false),outcrop(true),leaves(true,false),leaves(true,true),leaves(false,true)]
 const stoneTypes=['stone','hoodoo','concretion','tsingy','basalt','moss','stone'] as const
 const formations=new Map<string,T.BufferGeometry>()
 function formation(id:number){
  const name=stoneTypes[id]
  if(!formations.has(name))formations.set(name,specimen(name).scale(1,.86,1).translate(0,.29,0))
  return formations.get(name)!
 }
 const mineral=new T.MeshStandardMaterial({roughness:.83,vertexColors:true})
 const leaf=new T.MeshStandardMaterial({roughness:.88,vertexColors:true,side:T.DoubleSide})
 const dummy=new T.Object3D(),color=new T.Color()
 type Rock={x:number,y:number,z:number,r:number,h:number,visible:boolean}
 const ridges=new Map<string,Rock[]>()
 function obstructs(x:number,y:number,z:number,r:number,h:number){
   if(!ridges.size)return false
   for(let a=Math.floor((x-r-10)/128);a<=Math.floor((x+r+10)/128);a++)
    for(let b=Math.floor((z-r-10)/128);b<=Math.floor((z+r+10)/128);b++){
     const rocks=ridges.get(key(a,b))
     if(rocks?.some(p=>p.visible&&y<p.y+p.h&&y+h>p.y-.35&&(x-p.x)**2+(z-p.z)**2<(p.r+r)**2))return true
    }
   return false
 }
 function populate(group:T.Group,cx:number,cz:number,near:boolean,data:TerrainData,cleared:Set<string>){
  const id=planet(data.seed),seed=data.seed^Math.imul(cx,71387)^Math.imul(cz,27749)
  const random=(i:number,j:number)=>hash(i,j,seed)
  const woodland=id===5||!id||id===3
  for(let kind=0;kind<(near?3:2);kind++){
   if(kind===1&&!woodland||kind===2&&(id===1||id===2||id===4))continue
   const n=kind===0?10:kind===1?id===5?30:12:22
   const geometry=!kind&&near&&random(51,88)<.16?formation(id):forms[kind===2?4:2*kind+Number(near)]
   const mesh=new T.InstancedMesh(geometry,kind?leaf:mineral,n)
   const positions:Rock[]=[]
   const feature=random(51,88)<.16
   for(let i=0;i<n;i++){
    const spire=kind===0&&feature&&i<6
    const x=cx*128+(spire?64+Math.cos(i*2.4)*i*4:random(i,kind+41)*124+2)
    const z=cz*128+(spire?64+Math.sin(i*2.4)*i*4:random(i,kind+13)*124+2)
    const y=data.height(x,z)
    if(id===2&&y<1||id===4&&y<16||(id===0||id===6)&&y<(id===6&&kind!==1?-85:1)||cleared.has(key(Math.floor(x/4),Math.floor(z/4)))||
       Math.abs(data.raw(x,z)-y)>2||Math.abs(data.height(x+3,z-2)-y)>3)continue
    const size=(.48+random(i,66)*.88)*(spire?5:kind===0?1.8:1)
    dummy.position.set(x,y-.15,z);dummy.rotation.set(.06*random(i,11),random(i,76)*6.28,0)
    dummy.scale.set(size,spire?size*(7-i*.86):kind===0?size*(.5+random(i,16)*1.8):size,size*.91)
    dummy.updateMatrix();mesh.setMatrixAt(positions.length,dummy.matrix)
    color.setHex(kind===0?strata[id]:id===3?0xee84ff:id===1?0xffad51:id===6?0x6bffe7:0xc9ff9a)
    color.multiplyScalar((kind===0&&geometry!==forms[1]&&near?2.65:.77)+random(i,43)*.59)
    mesh.setColorAt(positions.length,color)
    positions.push({x,y,z,r:size,h:dummy.scale.y,visible:true})
   }
   if(!positions.length){mesh.dispose();continue}
   if(!kind)ridges.set(key(cx,cz),positions)
   mesh.count=positions.length;mesh.name=kind?'Frontier canopy':'Mineral ridge'
   mesh.userData.positions=positions;mesh.castShadow=near;mesh.receiveShadow=true
   mesh.computeBoundingSphere();group.add(mesh)
  }
 }
 return {populate,obstructs,unload:(id:string)=>ridges.delete(id),dispose(){ridges.clear();formations.forEach(g=>g.dispose());forms.forEach(f=>f.dispose());mineral.dispose();leaf.dispose()}}
}
