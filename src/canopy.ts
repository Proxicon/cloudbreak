import {bendSurface} from './projection'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import * as T from 'three'
import {TerrainData,biome,shore,track,hash,key,planet,riverX} from './terrain-data'
import {springs,streamZ} from './headwaters'

// Visual only. Batch distant crowns separately so the terrain worker and
// collision chunks can keep their small working set, even in fast flight.
export function distantCanopy(scene:T.Scene,modern:boolean) {
  const material=new (modern?MeshStandardNodeMaterial:T.MeshStandardMaterial)({vertexColors:true,roughness:1,side:T.DoubleSide})
  material.userData.surface=16
  bendSurface(material,true)
  const tiles=new Map<string,T.Mesh|null>()
  const span=384
  let last='',queue:number[][]=[]
  function drop(id:string){
    const m=tiles.get(id)
    if(m){scene.remove(m);m.geometry.dispose()}
    tiles.delete(id)
  }
  function reset(){
    for(const id of tiles.keys())drop(id)
    last='';queue=[]
  }
  function invalidate(x:number,z:number){
    const id=key(Math.floor(x/span),Math.floor(z/span))
    if(tiles.has(id)){drop(id);last=''}
  }
  function make(a:number,b:number,data:TerrainData,cleared:Set<string>){
    const pos:number[]=[],colors:number[]=[],indices:number[]=[],roots:number[]=[],floor:number[]=[]
    for(let cx=a*3;cx<a*3+3;cx++)for(let cz=b*3;cz<b*3+3;cz++){
      const ridge=cz< -17&&cz> -35&&cx>5&&cx<18
      const grove=ridge||Math.abs(cz*128+64-shore(cx*128+64)+197)<510
      const spring=springs[cz*128+64> -2978?0:cz*128+64> -3608?1:2]
      let placed=0
      for(let i=0;i<(grove?78:35);i++){
        // Use the same deterministic roots as the full size trees.
        const x=(cx+(grove?hash(i,cz,cx+2087):hash(i,cx,data.seed+cz)))*128
        const z=(cz+(grove?hash(cx,i,cz+767):hash(i+70,cz,data.seed+cx)))*128
        if(track(x,z).d<20||cleared.has(key(Math.floor(x/4),Math.floor(z/4))))continue
        if(grove){
          if((ridge?Math.abs(z-streamZ(x,spring)):shore(x)-z)<(ridge?47:44)+6*Math.sin(x*.14+z*.23))continue
        }else if(biome(x,z)!=='Woodland'||Math.abs(x-155)<80||Math.abs(z-65)<80||Math.abs(x-riverX(z))<45)continue
        const y=data.height(x,z)
        if(y<(ridge?23:grove?2.33:.7)||Math.abs(y-data.raw(x,z))>2)continue
        if(grove&&Math.abs(data.height(x+2,z)-y)+Math.abs(data.height(x,z-2)-y)>3.94)continue
        if(!grove&&(Math.hypot(x,z)<290||placed++>=20))continue
        const v=hash(cx*128+i,cz,98),u=hash(cx,cz,i+924)
        const pine=!grove&&i%3!==0
        const h=grove?9+v*13:(pine?12.5:11)*(.7+hash(i,82,data.seed)*.9),r=h*(pine?.295:.39)
        const start=pos.length/3
        function add(dx:number,dy:number,dz:number,shade:number){
          pos.push(x+dx,y+dy,z+dz)
          // Sign encodes which near LOD this crown replaces.
          roots.push(x,z);floor.push(grove?y:-y)
          colors.push((.027+.049*u)*shade,(.112+.094*u)*shade,(.055-.018*u)*shade)
        }
        // A shaded skirt and offset shoulders keep a crown rounded from
        // overhead. Keep a dark trunk under the skirt instead of a second tip.
        add(.09*r,h,.07*r,1.25)
        add(0,.25*h,0,.28)
        const slices=6
        for(let j=0;j<slices;j++){
          const theta=j*2*Math.PI/slices+u*6.28
          const size=r*(.77+.36*hash(i,j,cz)),dx=size*Math.cos(theta),dz=size*Math.sin(theta)
          const upper=pine?.46:.77
          add(dx*upper,h*((pine?.67:.81)+.1*hash(cx,i,j)),dz*upper,.84+.32*hash(i,10,j))
          add(dx,h*((pine?.31:.46)+.1*hash(i,21,j)),dz,.48+.29*hash(j,i,cz))
          const m=start+2+j*2,n=start+2+(j+1)%slices*2
          indices.push(start,n,m,m,n,n+1,m,n+1,m+1,start+1,m+1,n+1)
        }
        add(-.11*r,-.16,0,.21);add(.11*r,-.16,0,.22);add(0,h*.48,.1*r,.27)
        indices.push(start+14,start+15,start+16)
      }
    }
    if(!pos.length)return null
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(roots,2))
    g.setAttribute('rootHeight',new T.Float32BufferAttribute(floor,1))
    g.setIndex(indices);g.computeVertexNormals();g.computeBoundingSphere()
    const mesh=new T.Mesh(g,material)
    mesh.name='Distant treetops';scene.add(mesh)
    return mesh
  }
  function step(x:number,z:number,data:TerrainData,cleared:Set<string>){
    if(planet(data.seed))return
    const a=Math.floor(x/span),b=Math.floor(z/span),center=key(a,b)
    if(center!==last){
      const keep=new Set<string>()
      last=center;queue=[]
      for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
        if(i*i+j*j>45)continue
        const id=key(a+i,b+j)
        keep.add(id)
        if(!tiles.has(id))queue.push([a+i,b+j,i*i+j*j])
      }
      queue.sort((u,v)=>v[2]-u[2])
      for(const id of tiles.keys())if(!keep.has(id))drop(id)
    }
    const until=performance.now()+1.35
    for(let i=0;queue.length&&i<5&&performance.now()<until;i++){
      const [a,b]=queue.pop()!
      tiles.set(key(a,b),make(a,b,data,cleared))
    }
  }
  return {step,invalidate,reset,dispose(){reset();material.dispose()}}
}
