import {network,type Exchange,signature,cellId as cell} from './cave-water'
import type {Module} from './habitat'
import * as T from 'three'
import {key,type TerrainData} from './terrain-data'

export type VoidCell=[number,number,number,number]
const grid=(x:number)=>Math.floor(x/4)
const directions=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]
// Empty 4 m cells, in ground-grid coordinates. The undisturbed height field
// is the implicit solid. Store water head only for excavated cells.
export function caverns(scene:T.Scene,get:()=>TerrainData,lake:(x:number,z:number)=>number,parts:()=>Module[]=()=>[],authoritative=false){
  const cells=new Map<number,VoidCell>(), columns=new Map<string,Set<number>>()
  // A family client only receives water deltas. Avoid traversing every
  // dry gallery each time a single basin moves.
  const wet=new Set<VoidCell>()
  const stone=new T.MeshStandardMaterial({color:0x756c60,vertexColors:true,roughness:.95,side:T.DoubleSide})
  stone.userData.surface=20
  // Keep independent 64 m rock sections. A new cell changes only its own
  // faces and those sharing a face, even at a negative section boundary.
  const section=(x:number,y:number,z:number)=>cell(x>>4,y>>4,z>>4)
  const tiles=new Set<string>()
  // Mark both owners of a shared skirt. Even a buried tunnel needs the
  // adjacent tile at matching resolution, so neither mesh seals the hole.
  function mark(x:number,z:number,touched?:Set<string>){
    for(const [a,b] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]){
      const tile=key((x+a)>>5,(z+b)>>5)
      tiles.add(tile);touched?.add(tile)
    }
  }
  const sections=new Map<number,{list:VoidCell[],shell:T.Mesh}>()
  function put(c:VoidCell,dirty?:Set<number>){
    const [x,y,z]=c,k=key(x,z)
    if(cells.has(cell(x,y,z)))return
    cells.set(cell(x,y,z),c)
    if(authoritative&&c[3]>y*4)wet.add(c)
    if(!columns.has(k))mark(x,z)
    const id=section(x,y,z)
    let chunk=sections.get(id)
    if(!chunk){
      const shell=new T.Mesh(new T.BufferGeometry(),stone)
      shell.castShadow=shell.receiveShadow=true
      scene.add(shell)
      chunk={list:[],shell}
      sections.set(id,chunk)
    }
    chunk.list.push(c)
    if(dirty){
      dirty.add(id)
      const first=columns.get(k)?.values().next().value
      if(first!==undefined)dirty.add(section(x,first,z))
      for(const [a,b,d] of directions)dirty.add(section(x+a,y+b,z+d))
      if(!warming)graph?.append(c)
    }
    if(!columns.has(k))columns.set(k,new Set())
    columns.get(k)!.add(y)
  }
  const bed=(x:number,z:number)=>get().height(x*4+2,z*4+2)
  // The two terrain triangles can span several vertical cells on a cliff.
  // Split the original surface at the actual floor and ceiling of every
  // opening. The cell centre alone can hide a tunnel or leave sky cracks.
  function corners(x:number,z:number){
    const at=(i:number,j:number)=>new T.Vector3(i*4,get().height(i*4,j*4),j*4)
    return [at(x,z),at(x,z+1),at(x+1,z),at(x+1,z+1)]
  }
  function bands(x:number,z:number,col:Set<number>){
    const [a,b,c,d]=corners(x,z),min=Math.min(a.y,b.y,c.y,d.y),max=Math.max(a.y,b.y,c.y,d.y)
    const cuts=[...col].filter(y=>y*4<max&&(y+1)*4>=min).sort((i,j)=>i-j)
    return {cuts,min,max,triangles:[[a,b,c],[c,b,d]]}
  }
  function clip(poly:T.Vector3[],distance:(v:T.Vector3)=>number){
    const out:T.Vector3[]=[]
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length],u=distance(a),v=distance(b)
      if(u>=0)out.push(a)
      if(u*v<0)out.push(a.clone().lerp(b,u/(u-v)))
    }
    return out
  }
  function emit(points:number[],poly:T.Vector3[]){
    for(let i=2;i<poly.length;i++){
      for(const p of [poly[0],poly[i-1],poly[i]])points.push(p.x,p.y,p.z)
    }
  }
  function floor(x:number,z:number,y:number){
    const h=get().height(x,z)
    if(!cells.size)return h
    const i=grid(x),j=grid(z),col=columns.get(key(i,j))
    if(!col)return h
    let a=grid(Math.min(y+.45,h-.001))
    if(!col.has(a))return h
    while(col.has(a-1))a--
    return Math.min(h,a*4)
  }
  function roof(x:number,y:number,z:number){
    const i=grid(x),j=grid(z),col=columns.get(key(i,j))
    let a=grid(y+.2)
    if(!col?.has(a))return Infinity
    while(col.has(a+1))a++
    return (a+1)*4<get().height(x,z)?(a+1)*4:Infinity
  }
  function level(x:number,y:number,z:number){
    if(cells.size){
      const c=cells.get(cell(grid(x),grid(y+.2),grid(z)))
      if(c)return c[3]
    }
    return lake(x,z)
  }
  let elapsed=0,graph:ReturnType<typeof network>|undefined,last=''
  const pool=new T.Mesh(new T.BufferGeometry(),new T.MeshStandardMaterial({color:0x247e89,transparent:true,opacity:.72,roughness:.28,side:T.DoubleSide}))
  pool.material.userData.surface=21
  pool.frustumCulled=false
  scene.add(pool)
  function waterMesh(){
    const points:number[]=[]
    for(const [x,y,z,head] of authoritative?wet:cells.values()){
      if(head<=y*4)continue
      // Pressure can cross the next floor one tick before the frontier
      // fills it. Keep the surface at the lip until that cell takes over.
      const top=(y+1)*4
      if(head>=top&&(cells.get(cell(x,y+1,z))?.[3]??-Infinity)>top)continue
      const i=x*4,k=z*4,ground=bed(x,z),h=Math.min(head,top)
      // No surface at a submerged ceiling. Extend through the mouth
      // until the actual river surface takes over, including dry banks.
      if(h>=(y+1)*4-.001&&h<ground&&!cells.has(cell(x,y+1,z)))continue
      if(h>=ground&&lake(i+2,k+2)>=ground)continue
      points.push(i,h,k,i,h,k+4,i+4,h,k+4,i,h,k,i+4,h,k+4,i+4,h,k)
    }
    pool.visible=points.length>0
    if(!pool.visible)return
    let position=pool.geometry.getAttribute('position') as T.BufferAttribute
    if(!position||position.array.length<points.length){
      pool.geometry.dispose()
      pool.geometry=new T.BufferGeometry()
      const length=18*Math.ceil(points.length/18*1.25)
      position=new T.BufferAttribute(new Float32Array(length),3).setUsage(T.DynamicDrawUsage)
      const normals=new Float32Array(length)
      for(let i=1;i<length;i+=3)normals[i]=1
      pool.geometry.setAttribute('position',position)
      pool.geometry.setAttribute('normal',new T.BufferAttribute(normals,3))
    }
    position.set(points);position.needsUpdate=true
    pool.geometry.setDrawRange(0,points.length/3)
  }
  // Warm a large graph between simulation ticks. Collision and water queries
  // still use the restored cells immediately. Finish before a tick or exit.
  let warming:Iterator<VoidCell>|undefined
  function prepareGraph(until=Infinity){
    if(!warming)return
    const panels=parts(),key=signature(panels)
    if(!graph||key!==last){
      graph=network([],get(),panels);last=key
      warming=cells.values()
    }
    do{
      for(let n=0;n<128;n++){
        const row=warming.next()
        if(row.done){warming=undefined;return}
        graph.append(row.value)
      }
    }while(performance.now()<until)
  }
  function connections(){
    prepareGraph()
    const list=parts(),key=signature(list)
    if(!graph||key!==last){graph=network([...cells.values()],get(),list);last=key}
    return graph
  }
  function flow(dt:number,exchange?:Exchange){
    if(!cells.size)return
    elapsed+=dt
    if(elapsed<.2-1e-8)return
    const g=connections()
    let changed=false
    while(elapsed>=.2-1e-8){changed=g.tick(lake,exchange)||changed;elapsed-=.2}
    if(changed)waterMesh()
  }
  function exit(p:T.Vector3){
    const first=cells.get(cell(grid(p.x),grid(p.y+.2),grid(p.z)))
    if(!first)return p
    const list=[...cells.values()],todo=[list.indexOf(first)],seen=new Set(todo),g=connections()
    for(let i=0;i<todo.length;i++){
      const [x,y,z]=list[todo[i]]
      if(g.outlets.has(todo[i])&&lake(x*4+2,z*4+2)-bed(x,z)>=.8)return new T.Vector3(x*4+2,y*4+2,z*4+2)
      for(const j of g.neighbors[todo[i]]){
        const next=list[j]
        if(!seen.has(j)&&next[3]>next[1]*4+.8){seen.add(j);todo.push(j)}
      }
    }
    return null
  }
  const pending=new Set<number>()
  let waterDirty=false
  function invalidate(x:number,z:number,r:number){
    for(const [id,{list}] of sections){
      const [i,,j]=list[0]
      if(Math.abs(i*4-x)<=r+68&&Math.abs(j*4-z)<=r+68)pending.add(id)
    }
    waterDirty=true
  }
  function stream(x:number,z:number){
    if(waterDirty){waterDirty=false;waterMesh()}
    if(authoritative&&pending.size){
      // Keep the previous shells in place until their replacements are
      // ready. Always start at the pilot, even after a fast transfer.
      const near:number[][]=[]
      for(const id of pending){
        const [i,,j]=sections.get(id)!.list[0],d=(i*4-x)**2+(j*4-z)**2
        if(d<1800**2)near.push([d,id])
      }
      const until=performance.now()+4
      for(const [,id] of near.sort((a,b)=>a[0]-b[0])){
        rebuildSection(id)
        if(performance.now()>=until)break
      }
      return
    }
    if(warming)prepareGraph(performance.now()+4)
    if(!pending.size)return
    const until=performance.now()+3
    for(const id of pending){
      const [u,,v]=sections.get(id)!.list[0]
      if(performance.now()>until&&Math.hypot(u*4-x,v*4-z)>155)continue
      rebuildSection(id)
    }
  }
  function mesh(){
    graph=undefined;warming=undefined;waterMesh()
    if(cells.size>=8000){
      if(!authoritative)warming=cells.values()
      for(const id of sections.keys())pending.add(id)
    }else for(const id of sections.keys())rebuildSection(id)
  }
  function rebuildSection(id:number){
    pending.delete(id)
    const chunk=sections.get(id)
    if(!chunk)return
    const {shell,list}=chunk
    const points:number[]=[]
    const profiles=new Map<string,ReturnType<typeof bands>>()
    for(const [x,y,z] of list){
      const k=key(x,z),col=columns.get(k)!
      if(y!==col.values().next().value&&directions.every(([a,b,d])=>cells.has(cell(x+a,y+b,z+d))))continue
      let surface=profiles.get(k)
      if(!surface){surface=bands(x,z,col);profiles.set(k,surface)}
      const {cuts,min,max,triangles}=surface
      // Draw the remaining cliff exactly once, even at a section boundary.
      if(cuts.length&&y===col.values().next().value){
        let floor=-Infinity
        for(const cut of [...cuts,Infinity]){
          const ceiling=cut*4
          if(ceiling>floor&&floor<max&&ceiling>=min)
            for(const tri of triangles)emit(points,clip(clip(tri,p=>p.y-floor),p=>ceiling-p.y))
          floor=ceiling+4
        }
      }
      if(y*4>=max)continue
      for(const [a,b,d] of directions){
        if(cells.has(cell(x+a,y+b,z+d)))continue
        if(b){
          const h=(y+(b>0?1:0))*4
          if(h>=max)continue
          for(const tri of triangles){
            const piece=clip(tri,p=>p.y-h).map(p=>new T.Vector3(p.x,h,p.z))
            emit(points,b>0?piece.reverse():piece)
          }
        }else{
          // On a shared grid edge the terrain is linear, so the clipped
          // wall meets both neighbouring triangles at the same vertices.
          const face=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>
            new T.Vector3(x*4+2+2*a+2*d*u,y*4+2+2*v,z*4+2+2*d-2*a*u))
          emit(points,clip(face,p=>get().height(p.x,p.z)-p.y))
        }
      }
    }
    shell.geometry.dispose()
    shell.geometry=new T.BufferGeometry()
    shell.geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
    // Bake overburden into vertex colour, shared across section edges.
    // Sun shadows may end inside a cavern. Rock cover still blocks daylight.
    const shades=new Float32Array(points.length),heights=new Map<number,number>()
    for(let i=0;i<points.length;i+=3){
      const x=points[i],z=points[i+2],k=x*640001+z
      const bed=heights.get(k)??get().height(x,z)
      heights.set(k,bed)
      const depth=Math.max(0,bed-points[i+1])
      const shade=.32+.68*Math.exp(-depth/14)
      shades[i]=shades[i+1]=shades[i+2]=shade
    }
    shell.geometry.setAttribute('color',new T.BufferAttribute(shades,3))
    shell.geometry.computeVertexNormals()
    shell.visible=!!points.length
  }
  function carve(origin:T.Vector3,dir:T.Vector3,titan:boolean){
    const changed=new Set<string>(),dirty=new Set<number>(),data=get()
    const r=titan?2:0
    for(let n=0;n<=(titan?19:7);n++){
      const p=origin.clone().addScaledVector(dir,n)
      for(let a=-r;a<=r;a++)for(let d=-r;d<=r;d++)for(let b=titan?-1:0;b<=(titan?2:0);b++){
        const x=grid(p.x)+a,z=grid(p.z)+d,y=grid(p.y)+b
        if(cells.has(cell(x,y,z))||cells.size>=60000)continue
        const wx=x*4+2,wz=z*4+2
        if(y*4>=bed(x,z)||y*4<data.raw(wx,wz)-2112||data.protected(wx,wz))continue
        put([x,y,z,-10000],dirty)
        mark(x,z,changed)
      }
    }
    for(const id of dirty)rebuildSection(id)
    return changed
  }
  function solid(x:number,y:number,z:number){
    return y<=get().height(x,z)&&(!cells.size||!cells.has(cell(grid(x),grid(y),grid(z))))
  }
  function receive(rows:VoidCell[]){
    const touched=new Set<string>(),dirty=new Set<number>()
    const minima=new Map<number,number>()
    for(const c of rows){
      put(c,dirty)
      // Buried hits cannot change the surface mask. The first column
      // still needs full resolution on both sides of a tile boundary.
      const [x,y,z]=c,k=x*160001+z
      let min=minima.get(k)
      if(min===undefined){
        min=columns.get(key(x,z))!.size===1?-Infinity:Math.min(...corners(x,z).map(p=>p.y))
        minima.set(k,min)
      }
      if(min<=(y+1)*4){
        mark(x,z,touched)
        minima.set(k,Infinity)
      }
    }
    for(const id of dirty)if(sections.has(id)){
      if(authoritative)pending.add(id)
      else rebuildSection(id)
    }
    if(rows.length)waterDirty=true
    if(!authoritative){waterMesh();waterDirty=false}
    return touched
  }
  function levels(list:VoidCell[],rows:number[],heads?:number[]){
    for(let i=0;i<rows.length;i+=heads?3:2){
      const end=rows[i]+(heads?rows[i+1]:1),h=heads?heads[rows[i+2]]:rows[i+1]
      for(let k=rows[i];k<end;k++){
        const c=list[k],floor=c[1]*4
        if(c[3]!==h&&(c[3]<floor+4||h<floor+4))waterDirty=true
        c[3]=h
        if(h>floor)wet.add(c)
        else wet.delete(c)
      }
    }
    if(!authoritative&&waterDirty){waterMesh();waterDirty=false}
  }
  return {stream,invalidate,receive,levels,transfer:(x:number,y:number,z:number,q:number)=>cells.size?connections().transfer(x,y,z,q):undefined,solid,exit,floor,level,roof,carve,mesh,flow,
    nearestSection(x:number,z:number,limit:number){
      for(const {list} of sections.values()){
        const [u,,v]=list[0]
        limit=Math.min(limit,(u*4+2-x)**2+(v*4+2-z)**2)
      }
      return limit
    },
    detailed:(cx:number,cz:number)=>tiles.has(key(cx,cz)),
    opened:(x:number,z:number)=>cells.size>0&&cells.has(cell(grid(x),grid(get().height(x,z)-.001),grid(z))),
    cut(cx:number,cz:number,step:number,indices:Uint32Array|Uint16Array){
      if(step!==4||!tiles.has(key(cx,cz)))return
      for(let j=0;j<32;j++)for(let i=0;i<32;i++){
        const offset=(j*32+i)*6
        const x=cx*32+i,z=cz*32+j,col=columns.get(key(x,z))
        if(col&&bands(x,z,col).cuts.length)indices.fill(0,offset,offset+6)
      }
      // terrainMesh writes four clockwise strips after the surface.
      for(let i=0;i<32;i++){
        const X=cx*32,Z=cz*32
        const skip=(edge:number,x:number,z:number,a:number,b:number)=>{
          if(columns.has(key(x,z))||columns.has(key(x+a,z+b))){
            const offset=(1024+edge*32+i)*6
            indices.fill(0,offset,offset+6)
          }
        }
        skip(0,X+i,Z,0,-1);skip(1,X+31,Z+i,1,0)
        skip(2,X+31-i,Z+31,0,1);skip(3,X,Z+31-i,-1,0)
      }
    },
    save:()=>[...cells.values()],
    depart(list:VoidCell[]){
      // The departure snapshot owns these exact cell references until restore.
      if(graph&&!warming&&list.length===cells.size&&last===signature(parts()))
        stored.set(list,{graph,key:last,elapsed,count:list.length})
    },
    restore(list:VoidCell[]=[]){
      for(const {shell} of sections.values()){scene.remove(shell);shell.geometry.dispose()}
      waterDirty=false;elapsed=0;sections.clear();cells.clear();wet.clear();columns.clear();tiles.clear()
      for(const c of list)put(c)
      pending.clear();graph=undefined;warming=undefined
      if(cells.size<8000)mesh()
      else{
        const remote=stored.get(list)
        stored.delete(list)
        if(remote&&remote.count===cells.size&&remote.key===signature(parts())){
          graph=remote.graph;last=remote.key;elapsed=remote.elapsed
        }else if(!authoritative)warming=cells.values()
        waterMesh()
        for(const [id,chunk] of sections){chunk.shell.visible=false;pending.add(id)}
      }
    }
  }
}

const stored=new WeakMap<VoidCell[],{graph:ReturnType<typeof network>;key:string;elapsed:number;count:number}>()
export function distantLevel(list:VoidCell[]|undefined,x:number,y:number,z:number,lake:(x:number,z:number)=>number){
  return (list&&stored.get(list)?.graph.at(x,y,z))??lake(x,z)
}
export function distantTransfer(list:VoidCell[]|undefined,x:number,y:number,z:number,q:number){
  return list?stored.get(list)?.graph.transfer(x,y,z,q):undefined
}
export function invalidateFlood(list?:VoidCell[]){if(list)stored.delete(list)}
export function distantFlood(list:VoidCell[],data:TerrainData,dt:number,lake:(x:number,z:number)=>number,parts:Module[]=[],exchange?:Exchange){
  const key=signature(parts)
  let cached=stored.get(list)
  if(!cached||cached.key!==key||cached.count!==list.length){
    cached={graph:network(list,data,parts),key,count:list.length,elapsed:cached?.elapsed??0}
    stored.set(list,cached)
  }
  cached.elapsed+=dt
  while(cached.elapsed>=.2-1e-8){cached.graph.tick(lake,exchange);cached.elapsed-=.2}
}
