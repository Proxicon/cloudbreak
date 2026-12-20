import {network,type Exchange,signature,cellId as cell} from './cave-water'
import type {Module} from './habitat'
import * as T from 'three'
import {key,type TerrainData} from './terrain-data'

export type VoidCell=[number,number,number,number]
const grid=(x:number)=>Math.floor(x/4)
const directions=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]
// Empty 4 m cells, in ground-grid coordinates. The undisturbed height field
// is the implicit solid. Store water head only for excavated cells.
export function caverns(scene:T.Scene,get:()=>TerrainData,lake:(x:number,z:number)=>number,parts:()=>Module[]=()=>[]){
  const cells=new Map<number,VoidCell>(), columns=new Map<string,Set<number>>()
  const stone=new T.MeshStandardMaterial({color:0x756c60,roughness:.95,side:T.DoubleSide})
  // Keep independent 64 m rock sections. A new cell changes only its own
  // faces and those sharing a face, even at a negative section boundary.
  const section=(x:number,y:number,z:number)=>cell(x>>4,y>>4,z>>4)
  const sections=new Map<number,{list:VoidCell[],shell:T.Mesh}>()
  function put(c:VoidCell,dirty?:Set<number>){
    const [x,y,z]=c,k=key(x,z)
    if(cells.has(cell(x,y,z)))return
    cells.set(cell(x,y,z),c)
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
      for(const [a,b,d] of directions)dirty.add(section(x+a,y+b,z+d))
      if(!warming)graph?.append(c)
    }
    if(!columns.has(k))columns.set(k,new Set())
    columns.get(k)!.add(y)
  }
  const bed=(x:number,z:number)=>get().height(x*4+2,z*4+2)
  function open(x:number,z:number){
    const col=columns.get(key(x,z))
    if(!col)return false
    return col.has(grid(bed(x,z)-.001))
  }
  function floor(x:number,z:number,y:number){
    const h=get().height(x,z)
    if(!cells.size)return h
    const i=grid(x),j=grid(z),col=columns.get(key(i,j))
    if(!col)return h
    let a=grid(Math.min(y+.45,bed(i,j)-.001))
    if(!col.has(a))return h
    while(col.has(a-1))a--
    return Math.min(h,a*4)
  }
  function roof(x:number,y:number,z:number){
    const i=grid(x),j=grid(z),col=columns.get(key(i,j))
    let a=grid(y+.2)
    if(!col?.has(a))return Infinity
    while(col.has(a+1))a++
    return (a+1)*4<bed(i,j)?(a+1)*4:Infinity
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
  scene.add(pool)
  function waterMesh(){
    const points:number[]=[]
    for(const [x,y,z,h] of cells.values()){
      if(h<=y*4||h>(y+1)*4||h>=bed(x,z))continue
      const i=x*4,k=z*4
      points.push(i,h,k,i,h,k+4,i+4,h,k+4,i,h,k,i+4,h,k+4,i+4,h,k)
    }
    if(!points.length&&!pool.visible)return
    pool.visible=!!points.length
    pool.geometry.dispose()
    pool.geometry=new T.BufferGeometry()
    pool.geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
    pool.geometry.computeVertexNormals()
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
  function stream(x:number,z:number){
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
      warming=cells.values()
      for(const id of sections.keys())pending.add(id)
    }else for(const id of sections.keys())rebuildSection(id)
  }
  const corners=[[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]
  function rebuildSection(id:number){
    pending.delete(id)
    const chunk=sections.get(id)
    if(!chunk)return
    const {shell,list}=chunk
    const points:number[]=[]
    for(const [x,y,z] of list){
      const h=bed(x,z)
      if(y*4>=h)continue
      for(const [a,b,d] of directions){
        if(cells.has(cell(x+a,y+b,z+d))||b===1&&(y+1)*4>=h)continue
        // A lateral mouth must stay open where the adjacent column
        // is already air. Never stretch rock up the entire cliff.
        if(!b&&y*4>=bed(x+a,z+d))continue
        const mx=x*4+2+a*2,my=y*4+2+b*2,mz=z*4+2+d*2
        for(const [s,t] of corners){
          const px=mx+(b?2:d*2)*s,pz=mz+(b?b*2*t:-a*2*s)
          let py=my+(b?0:2*t)
          if(!b&&t===1&&py>=h)py=Math.max(y*4,Math.min(py,get().height(px,pz)))
          points.push(px,py,pz)
        }
      }
    }
    shell.geometry.dispose()
    shell.geometry=new T.BufferGeometry()
    shell.geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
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
        changed.add(key(Math.floor(x/32),Math.floor(z/32)))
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
    for(const c of rows){
      put(c,dirty)
      touched.add(key(c[0]>>5,c[2]>>5))
    }
    for(const id of dirty)rebuildSection(id)
    if(rows.length)waterMesh()
    return touched
  }
  function levels(rows:number[]){
    let i=0,j=0
    for(const c of cells.values()){
      if(rows[j]===i){c[3]=rows[j+1];j+=2}
      else c[3]=-10000
      i++
    }
    waterMesh()
  }
  return {stream,receive,levels,transfer:(x:number,y:number,z:number,q:number)=>cells.size?connections().transfer(x,y,z,q):undefined,solid,exit,floor,level,roof,carve,mesh,flow,
    nearestSection(x:number,z:number,limit:number){
      for(const {list} of sections.values()){
        const [u,,v]=list[0]
        limit=Math.min(limit,(u*4+2-x)**2+(v*4+2-z)**2)
      }
      return limit
    },
    cut(cx:number,cz:number,step:number,indices:Uint32Array|Uint16Array){
      if(!cells.size||step!==4)return
      for(let j=0;j<32;j++)for(let i=0;i<32;i++){
        const offset=(j*32+i)*6
        if(open(cx*32+i,cz*32+j))indices.fill(0,offset,offset+6)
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
      elapsed=0;sections.clear();cells.clear();columns.clear()
      for(const c of list)put(c)
      pending.clear();graph=undefined;warming=undefined
      if(cells.size<8000)mesh()
      else{
        const remote=stored.get(list)
        stored.delete(list)
        if(remote&&remote.count===cells.size&&remote.key===signature(parts())){
          graph=remote.graph;last=remote.key;elapsed=remote.elapsed
        }else warming=cells.values()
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
