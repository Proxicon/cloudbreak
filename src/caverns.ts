import {caveSkin} from './cave-skin'
import {caveLight,lightRadius} from './cave-light'
import {caveRock,fallbackMinerals} from './cave-rock'
import {poolSurface,type Inlets,type PoolView} from './pool-surface'
import {passage,openDrop} from './excavation'
import {gradeKey,grades,section as sweepCut,solidAt,surface as rampSurface,soloCellLimit,type Grade,type Pose} from './cutter'
import {network,type Exchange,signature,cellId as cell,waterSurface,trappedAir,walls} from './cave-water'
import {edges,type Spill,type SeaHeight} from './spill-sheet'
import type {Module} from './habitat'
import * as T from 'three'
import {thickness} from './strata'
import {key,oceanAt,planet,type TerrainData} from './terrain-data'

export type VoidCell=[number,number,number,number]
const grid=(x:number)=>Math.floor(x/4)
const directions=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]
// Empty 4 m cells, in ground-grid coordinates. The undisturbed height field
// is the implicit solid. Store water head only for excavated cells.
export function caverns(scene:T.Scene,get:()=>TerrainData,lake:(x:number,z:number)=>number,parts:()=>Module[]=()=>[],authoritative=false,skin?:T.Material,inlets?:Inlets,
  exteriorWater=lake){
  const ramps=grades()
  const cells=new Map<number,VoidCell>(), columns=new Map<string,Set<number>>()
  // Only the 0–4 m band intersects the ocean. Keep the actual rows so
  // pressure packets and solo flooding both reach the same surface.
  const seaCuts=new Map<number,VoidCell>()
  let seaRevision=0,seaGeometry=0
  // Rebuild only affected 64 m water patches on a family delta.
  // A one-cell apron contributes to the shared corners of the next patch,
  // but only the owner emits triangles and writes river inlet heights.
  type Patch={id:number,tx:number,tz:number,rows:Set<VoidCell>,pool?:ReturnType<typeof poolSurface>}
  const pools=new Map<number,Patch>(),dirtyPools=new Set<Patch>()
  const movingPools=new Set<ReturnType<typeof poolSurface>>()
  const coastalPools=new Set<Patch>()
  let lastPoolFrame:number|undefined,presented=false
  const solo=authoritative?undefined:poolSurface(scene,skin)
  function touch(x:number,z:number,c?:VoidCell,visible=false){
    for(let tz=(z-1)>>4;tz<=(z+1)>>4;tz++)for(let tx=(x-1)>>4;tx<=(x+1)>>4;tx++){
      const id=cell(tx,0,tz)
      let patch=pools.get(id)
      if(!patch){
        if(!visible)continue
        patch={id,tx,tz,rows:new Set()}
        pools.set(id,patch)
      }
      if(c){
        if(visible)patch.rows.add(c)
        else if(!patch.rows.delete(c))continue
      }
      dirtyPools.add(patch)
    }
  }
  function expose(c:VoidCell,id:number){
    const top=(c[1]+1)*4
    touch(c[0],c[2],c,(c[1]===0&&seaCuts.has(id))||c[3]>top-4&&(c[3]<top||(cells.get(id+1)?.[3]??-Infinity)<=top))
  }
  // Arrival of the outside flood can cover (or reveal) a mouth without
  // changing the pressure in its already full cell. Revisit all four
  // adjoining columns and their aprons on the next mesh update.
  if(inlets)inlets.openHead=(x,z)=>openDrop(cells,get(),x,z,ramps)?.water
  // Use the river's existing cut list. A dry shaft has no wet surface
  // row yet, and walking every underground cell for it is too expensive.
  if(inlets&&authoritative)inlets.dryLip=(x,z)=>{
    const i=grid(x),k=grid(z),y=grid(bed(i,k)-.001)
    const lip=cells.get(cell(i,y,k))
    if(lip&&lip[3]===-10000){touch(i,k,lip,true);waterDirty=true}
  }
  if(inlets)inlets.surfaceChanged=(x,z)=>{
    if(!cells.size)return
    if(authoritative){
      touch(x,z);touch(x-1,z-1)
      if(!dirtyPools.size)return
    }else if(!tiles.has(key(x>>5,z>>5)))return
    waterDirty=true
  }
  function updateWet(c:VoidCell){
    const id=cell(c[0],c[1],c[2])
    expose(c,id)
    const below=cells.get(id-1)
    if(below)expose(below,id-1)
  }
  const stone=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.95,side:T.DoubleSide})
  // A faint cool floor for dark adaptation on Three. The native shader
  // applies its own response after recovering the unlit mineral colour.
  stone.emissive.setRGB(.009,.011,.014)
  if(scene.userData.nativeOcean===false)stone.map=stone.emissiveMap=fallbackMinerals()
  stone.userData.surface=20
  // Keep independent 64 m rock sections. A new cell changes only its own
  // faces and those sharing a face, even at a negative section boundary.
  const section=(x:number,y:number,z:number)=>cell(x>>4,y>>4,z>>4)
  const tiles=new Set<string>()
  // Mark both owners of a shared skirt. Even a buried tunnel needs the
  // adjacent tile at matching resolution, so neither mesh seals the hole.
  function mark(x:number,z:number,touched?:Set<string>){
    inlets?.columnChanged?.(x*4,z*4)
    for(const [a,b] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]){
      const tile=key((x+a)>>5,(z+b)>>5)
      tiles.add(tile);touched?.add(tile)
    }
  }
  const sections=new Map<number,{list:VoidCell[],shell:T.Mesh}>()
  let restoring=false
  function put(c:VoidCell,dirty?:Set<number>){
    const [x,y,z]=c,k=key(x,z)
    if(cells.has(cell(x,y,z)))return
    cells.set(cell(x,y,z),c)
    if(y===0&&oceanAt(planet(get().seed),x*4+2,z*4+2)){
      seaCuts.set(cell(x,0,z),c)
      seaRevision++
      seaGeometry++
    }else if(y<0&&seaCuts.size&&seaCuts.has(cell(x,0,z))){
      seaGeometry++
    }
    if(authoritative){
      if(c[3]>y*4||y===0&&seaCuts.has(cell(x,y,z)))updateWet(c)
      else if(dirty)touch(x,z)
    }
    if(!columns.has(k))mark(x,z)
    const id=section(x,y,z)
    let chunk=sections.get(id)
    if(!chunk){
      const shell=new T.Mesh(new T.BufferGeometry(),stone)
      shell.castShadow=shell.receiveShadow=true
      if(restoring){shell.visible=false;pending.add(id)}
      scene.add(shell)
      chunk={list:[],shell}
      sections.set(id,chunk)
    }
    chunk.list.push(c)
    if(dirty){
      // Include diagonal owners at corners. A new octant of air changes
      // their contact shading even when none of their faces moves.
      for(let i=(x-1)>>4;i<=(x+1)>>4;i++)for(let j=(y-1)>>4;j<=(y+1)>>4;j++)
        for(let k=(z-1)>>4;k<=(z+1)>>4;k++)dirty.add(cell(i,j,k))
      const first=columns.get(k)?.values().next().value
      if(first!==undefined)dirty.add(section(x,first,z))
      // A grade may cross the top edge and affect neighbouring walls there.
      for(let h=y;h<=y+1;h++)if(ramps.has(cell(x,h,z))){
        for(const [a,,d] of directions)dirty.add(section(x+a,h+1,z+d))
        const owner=columns.get(k)?.values().next().value
        if(owner!==undefined)dirty.add(section(x,owner,z))
      }
      if(!warming)graph?.append(c)
    }
    if(!columns.has(k))columns.set(k,new Set())
    columns.get(k)!.add(y)
  }
  const bed=(x:number,z:number)=>get().height(x*4+2,z*4+2)
  const {vertex,bands,clip,grade,remainingSkin,exterior}=caveSkin(get,cells,ramps,(x,z)=>columns.get(key(x,z)))
  const daylight=caveLight((x,z)=>columns.get(key(x,z)),vertex,ramps)
  const relight=new Set<number>()
  // A roof breach can light a lower room without changing any of its
  // triangles. Refresh colour and exposure only, within the bounce radius.
  function changedLight(left:number,right:number,back:number,front:number){
    daylight.invalidate(left,right,back,front)
    for(const [id,{list,shell}] of sections){
      if(!shell.visible||!shell.geometry.hasAttribute('uv'))continue
      const [x,,z]=list[0],u=(x>>4)*64,v=(z>>4)*64
      if(u<=right+lightRadius&&u+64>=left-lightRadius&&v<=front+lightRadius&&v+64>=back-lightRadius)
        relight.add(id)
    }
  }
  function lightShell({list,shell}:{list:VoidCell[],shell:T.Mesh},geo=shell.geometry){
    const {position:p,color}=geo.attributes
    if(!p.count)return
    const [x,,z]=list[0]
    const lit=daylight.prepare(x>>4,z>>4)
    if(!lit&&geo.userData.daylight===false)return
    geo.userData.daylight=lit
    const uv=geo.getAttribute('uv')??new T.BufferAttribute(new Float32Array(2*p.count),2)
    const dark=[0,0]
    let changed=false
    for(let i=0;i<p.count;i++){
      const [bounce,sky]=lit?daylight.sample(p.getX(i),p.getY(i),p.getZ(i)):dark
      // Three's standard material uses the baked attenuation. Gelatin
      // recovers the mineral albedo for lamps and applies the sun and
      // diffuse skylight independently in the fragment shader.
      const shade=Math.fround(.28+.72*bounce),direct=Math.fround(sky)
      if(uv.getX(i)===shade&&uv.getY(i)===direct)continue
      const f=shade/(uv.getX(i)||1)
      color.setXYZ(i,color.getX(i)*f,color.getY(i)*f,color.getZ(i)*f)
      uv.setXY(i,shade,direct)
      changed=true
    }
    if(changed){
      geo.setAttribute('uv',uv)
      uv.needsUpdate=color.needsUpdate=true
    }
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
    return Math.min(h,rampSurface(ramps.get(cell(i,a,j)),a,x,z))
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
      if(c)return waterSurface(cells,c)
    }
    return lake(x,z)
  }
  let elapsed=0,graph:ReturnType<typeof network>|undefined,last=''
  const faces:VoidCell[]=[]
  const rims:Spill[]=[],mouths:VoidCell[]=[]
  const visible=new Map<VoidCell,number>()
  let panelKey='',blocked:Set<number>[]|undefined
  let panelTiles=new Set<number>()
  function panelsChanged(){
    const panels=parts(),stamp=signature(panels)
    if(stamp===panelKey)return
    panelKey=stamp
    blocked=panels.length?walls(panels):undefined
    // A door can close over a steady spill without any pressure delta.
    // Refresh both its previous and current footprints, including aprons.
    const tiles=new Set<number>()
    for(const {x,z} of panels){
      for(let i=grid(x-12)>>4;i<=grid(x+12)>>4;i++)
        for(let k=grid(z-12)>>4;k<=grid(z+12)>>4;k++)tiles.add(cell(i,0,k))
    }
    for(const set of [panelTiles,tiles])for(const id of set){
      const p=pools.get(id)
      if(p){dirtyPools.add(p);waterDirty=true}
    }
    panelTiles=tiles
  }
  // The pressure solver skips empty air. Walk down only from a masked
  // mouth, stopping at the first wet face or solid floor. A buried pool
  // below a ledge must never pull the sheet through that ledge.
  function rim(x:number,y:number,z:number,sea:boolean){
    let id=cell(x,y,z),row=cells.get(id)
    if(!row)return
    while(row[3]<=4*row[1]){
      if(row[3]===trappedAir||blocked?.[1].has(id-1))return
      const below=cells.get(id-1)
      if(!below)break
      row=below;id--
    }
    const dry=row[3]<=4*row[1]
    let slot=visible.get(row)
    if(!dry&&slot===undefined)return
    const bottom=dry?rampSurface(ramps.get(id),row[1],4*x+2,4*z+2):row[3]
    for(const edge of edges){
      const [dx,dz]=edge,u=x-dx,v=z-dz
      const other=cells.get(cell(u,y,v))
      if(blocked?.[dx?0:2].has(cell(Math.min(x,u),y,Math.min(z,v))))continue
      // A visible upper pool already owns its spill. Only supply sources
      // hidden by the sea mask or belonging to the outside surface.
      if(other&&(!sea||other[3]<=0||other[3]>=4||!seaCuts.has(cell(u,0,v))))continue
      const a=u*4+2,b=v*4+2
      const head=other?.[3]??exteriorWater(a,b)
      if(head<=bottom+.12||head<=-999||!other&&head<=bed(u,v)+.002)continue
      // As in the pressure graph, a natural intake must actually open
      // through the receiving bed. A wet neighbouring cave can supply
      // the same face laterally beneath an intact roof.
      if(!other){
        const sill=bed(x,z)
        if(sill>4*(y+1)||blocked?.[1].has(cell(x,y,z))||
          exteriorWater(x*4+2,z*4+2)<=Math.max(sill,4*y)||head<=sill)continue
      }
      if(slot===undefined){
        slot=faces.length
        faces.push([x,row[1],z,4*row[1]])
      }
      rims.push({source:-1,receiver:slot*4,edge,owner:false,rim:head,sea})
    }
  }
  function drawPool(pool:ReturnType<typeof poolSurface>,rows:Iterable<VoidCell>,view?:PoolView){
    faces.length=rims.length=mouths.length=0
    visible.clear()
    const home=inlets&&!planet(get().seed)?inlets:undefined
    for(const c of rows){
      const [x,y,z,head]=c
      if(y===0&&head<=0&&seaCuts.has(cell(x,0,z)))mouths.push(c)
      else if(authoritative&&head===-10000&&home&&y===grid(bed(x,z)-.001))mouths.push(c)
      if(head<=y*4)continue
      const top=(y+1)*4
      const over=cells.get(cell(x,y+1,z))
      if(head>=top&&(over?.[3]??-Infinity)>top)continue
      if(y===0&&head<top&&seaCuts.has(cell(x,0,z)))continue
      const ground=bed(x,z),h=Math.min(head,top)
      if(h>=top-.001&&h<ground&&!over)continue
      if(h>=ground&&lake(x*4+2,z*4+2)>=ground){
        if(solo)inlets?.columnChanged?.(x*4,z*4)
        continue
      }
      visible.set(c,faces.length)
      faces.push(c)
      if(home&&ground-h>4&&home.riverLip?.(x*4,z*4))mouths.push(c)
    }
    for(const [x,y,z,head] of mouths){
      if(y===0&&head<=0&&seaCuts.has(cell(x,0,z)))rim(x,0,z,true)
      else{
        const opening=openDrop(cells,get(),4*x+2,4*z+2,ramps)
        if(opening&&Math.abs(opening.water-head)<.001)rim(x,grid(opening.bed-.001),z,false)
      }
    }
    if(pool.draw(faces,cells,home,view,rims,blocked))movingPools.add(pool)
    else movingPools.delete(pool)
  }
  function drawPatch(p:Patch,view?:PoolView){
    p.pool??=poolSurface(scene,skin,p.id,p.tx,p.tz)
    const near=view&&Math.abs(p.tx*64+32-view.x)<=160&&Math.abs(p.tz*64+32-view.z)<=160
    drawPool(p.pool,p.rows,near?view:undefined)
    if(p.pool.coastal)coastalPools.add(p)
    else coastalPools.delete(p)
  }
  function waterMesh(view?:PoolView){
    if(seaCuts.size)seaRevision++
    if(solo)return drawPool(solo,cells.values())
    for(const p of dirtyPools)drawPatch(p,view)
    dirtyPools.clear()
  }
  // Warm a large graph between simulation ticks. Collision and water queries
  // still use the restored cells immediately. Finish before a tick or exit.
  let warming:Iterator<VoidCell>|undefined
  function prepareGraph(until=Infinity){
    if(!warming)return
    const panels=parts(),key=signature(panels)
    if(!graph||key!==last){
      graph=network([],get(),panels,undefined,ramps);last=key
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
    if(!graph||key!==last){graph=network([...cells.values()],get(),list,undefined,ramps);last=key}
    return graph
  }
  function flow(dt:number,exchange?:Exchange,source=lake){
    if(!cells.size)return
    elapsed+=dt
    if(elapsed<.2-1e-8)return
    const g=connections()
    let changed=false
    while(elapsed>=.2-1e-8){changed=g.tick(source,exchange)||changed;elapsed-=.2}
    if(changed)waterMesh()
  }
  function exit(p:T.Vector3){
    const first=cells.get(cell(grid(p.x),grid(p.y+.2),grid(p.z)))
    if(!first)return p
    const list=[...cells.values()],todo=[list.indexOf(first)],seen=new Set(todo),g=connections()
    for(let i=0;i<todo.length;i++){
      const [x,y,z]=list[todo[i]]
      if(g.outlets.has(todo[i])&&lake(x*4+2,z*4+2)-bed(x,z)>=.8)return new T.Vector3(x*4+2,y*4+2,z*4+2)
      for(let n=0,end=g.degree(todo[i]);n<end;n++){
        const j=g.faceAt(todo[i],n)
        const next=list[j]
        if(!seen.has(j)&&next[3]>next[1]*4+.8){seen.add(j);todo.push(j)}
      }
    }
    return null
  }
  const pending=new Set<number>()
  // A single replicated cut can cross dozens of shells. Keep the old
  // enclosure until the new end wall and side walls have streamed in.
  // Initial loads have no old walls, so still publish progressively.
  const staged=new Map<number,T.BufferGeometry>()
  let stagedFrames=0
  function publish(){
    for(const [id,geometry] of staged){
      const {shell}=sections.get(id)!
      shell.geometry.dispose()
      shell.geometry=geometry
      shell.visible=geometry.attributes.position.count>0
    }
    staged.clear();stagedFrames=0
  }
  let waterDirty=false
  function invalidate(x:number,z:number,r:number){
    changedLight(x-r,x+r,z-r,z+r)
    for(const p of pools.values())if(Math.abs(p.tx*64+32-x)<=r+40&&Math.abs(p.tz*64+32-z)<=r+40)dirtyPools.add(p)
    for(const [id,{list}] of sections){
      const [i,,j]=list[0]
      if(Math.abs(i*4-x)<=r+68&&Math.abs(j*4-z)<=r+68)pending.add(id)
    }
    waterDirty=true
  }
  function stream(x:number,z:number){
    if(restoring)return
    // The initial snapshot has no displayed predecessor. Once visible,
    // revisit only dirty geometry and patches still moving between packets.
    if(waterDirty||movingPools.size){
      const now=performance.now()/1000
      if(waterDirty){
        waterDirty=false
        waterMesh(presented?{x,z,now,previous:lastPoolFrame}:undefined)
      }
      for(const pool of movingPools)if(!pool.advance(now,x,z))movingPools.delete(pool)
      lastPoolFrame=movingPools.size?now:undefined
    }
    presented=true
    if(relight.size){
      const until=performance.now()+2
      for(const id of relight){
        relight.delete(id)
        if(!pending.has(id)){
          const chunk=sections.get(id)!
          lightShell(chunk)
          if(staged.has(id))lightShell(chunk,staged.get(id))
        }
        if(performance.now()>=until)break
      }
    }
    if(authoritative&&pending.size){
      // Keep the previous shells in place until their replacements are
      // ready. Always start at the pilot, even after a fast transfer.
      const near:number[][]=[]
      for(const id of pending){
        const [i,,j]=sections.get(id)!.list[0],d=(i*4-x)**2+(j*4-z)**2
        if(d<1800**2)near.push([d,id])
      }
      near.sort((a,b)=>a[0]-b[0])
      const until=performance.now()+4
      let i=0
      while(i<near.length){
        rebuildSection(near[i++][1],true)
        if(performance.now()>=until)break
      }
      // Don't let a distant transfer or a sustained stream of edits
      // delay the local swap indefinitely. One pod stroke spans 136 m.
      if(staged.size&&(i===near.length||near[i][0]>320**2||staged.size>=64||++stagedFrames>=64))publish()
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
    daylight.reset();relight.clear()
    graph=undefined;warming=undefined;waterMesh()
    if(cells.size>=8000){
      if(!authoritative)warming=cells.values()
      for(const id of sections.keys())pending.add(id)
    }else for(const id of sections.keys())rebuildSection(id)
  }
  function rebuildSection(id:number,streamed=false){
    pending.delete(id)
    relight.delete(id)
    const chunk=sections.get(id)
    if(!chunk)return
    const {shell,list}=chunk
    const points:number[]=[]
    const profiles=new Map<string,ReturnType<typeof bands>>()
    for(const [x,y,z] of list){
      const k=key(x,z),col=columns.get(k)!
      const base=grade(cell(x,y,z))
      if(!base&&y!==col.values().next().value&&directions.every(([a,b,d])=>{
        const other=cell(x+a,y+b,z+d)
        return cells.has(other)&&(b!==0||!grade(other))
      }))continue
      let surface=profiles.get(k)
      if(!surface){surface=bands(x,z,col);profiles.set(k,surface)}
      const {cuts,min,max,triangles}=surface
      // Draw the remaining cliff exactly once, even at a section boundary.
      if(cuts.length&&y===col.values().next().value){
        for(const tri of remainingSkin(x,z,surface))emit(points,tri)
      }
      if(y*4>=max)continue
      for(const [a,b,d] of directions){
        const other=cell(x+a,y+b,z+d),open=cells.has(other)
        if(b){
          if(open)continue
          const h=(y+(b>0?1:0))*4
          if(h>=max)continue
          for(const tri of triangles){
            const g=b<0?ramps.get(cell(x,y,z)):undefined
            const height=(p:T.Vector3)=>g?rampSurface(g,y,p.x,p.z):h
            let piece=clip(tri,p=>p.y-height(p)).map(p=>new T.Vector3(p.x,height(p),p.z))
            if(b>0&&base)piece=clip(piece,p=>p.y-rampSurface(base,y,p.x,p.z))
            if(g&&!cells.has(cell(x,y+1,z)))piece=clip(piece,p=>(y+1)*4-p.y)
            emit(points,b>0?piece.reverse():piece)
          }
        }else{
          // Emit only the part of this edge where our side is air and
          // the opposite side is rock. Different grades can cross mid-edge.
          const neighbour=open?grade(other):undefined
          if(open&&!neighbour)continue
          const edge=(u:number,v:number)=>new T.Vector3(x*4+2+2*a+2*d*u,y*4+2+2*v,z*4+2+2*d-2*a*u)
          const left=edge(-1,-1),right=edge(1,-1)
          let face=[left,right,edge(1,1),edge(-1,1)]
          if(min<(y+1)*4){
            const l=vertex(left.x/4,left.z/4),r=vertex(right.x/4,right.z/4)
            face=clip(face,p=>l+(r-l)*((p.x-left.x)*d-(p.z-left.z)*a)/4-p.y)
          }
          if(base)face=clip(face,p=>p.y-rampSurface(base,y,p.x,p.z))
          if(neighbour)face=clip(face,p=>rampSurface(neighbour,y,p.x,p.z)-p.y)
          // Split only exposed walls at the surface. These coplanar strips
          // preserve the exact cutting plane and grade while revealing thin
          // contacts in the top 3 m of a four-metre cave voxel.
          if(face.length&&typeof get().raw==="function"&&min<(y+2)*4){
            const data=get()
            const l=data.raw(left.x,left.z),r=data.raw(right.x,right.z)
            const sl=thickness(data.seed,left.x,left.z),sr=thickness(data.seed,right.x,right.z)
            for(const depth of [.07,.12,.2,.32,.4,.57,.72,.98,1.16,1.3,1.43,1.59,1.94,2.1]){
              const plane=(p:T.Vector3)=>{
                const t=((p.x-left.x)*d-(p.z-left.z)*a)/4
                return l+(r-l)*t-p.y-depth*(sl+(sr-sl)*t)
              }
              if(!face.some(p=>plane(p)<0))continue
              if(!face.some(p=>plane(p)>0))break
              emit(points,clip(face,p=>-plane(p)))
              face=clip(face,plane)
            }
          }
          emit(points,face)
        }
      }
    }
    const old=streamed&&shell.visible&&shell.geometry.hasAttribute('position')?shell.geometry:null
    if(!old)shell.geometry.dispose()
    shell.geometry=new T.BufferGeometry()
    const seed=get().seed??0
    const mineral=caveRock(seed)
    const shades=new Float32Array(points.length),heights=new Map<number,number>()
    // Vertices are duplicated for flat normals. Sample strata once per
    // distinct vertex, before applying the face-specific moss tint.
    const colours=new Map<number,Map<number,number>>()
    for(let i=0;i<points.length;i+=3){
      const x=points[i],z=points[i+2],k=x*640001+z
      let column=colours.get(k)
      if(!column)colours.set(k,column=new Map())
      const prior=column.get(points[i+1])
      if(prior!==undefined){shades.copyWithin(i,prior,prior+3);continue}
      column.set(points[i+1],i)
      const bed=heights.get(k)??get().height(x,z)
      heights.set(k,bed)
      const depth=Math.max(0,bed-points[i+1])
      const y=points[i+1],top=depth<4?(get().raw?.(x,z)??bed)-y:depth
      const pigment=mineral(x,y,z,top)
      // Four air octants meet a flat face, two meet a concave edge and
      // just one reaches an inside corner. Keep crests and lips bright.
      let occlusion=1
      if(depth>4&&x%4===0&&y%4===0&&z%4===0){
        let air=0
        for(let a=x/4-1;a<=x/4;a++)for(let b=z/4-1;b<=z/4;b++){
          const n=cell(a,y/4,b)
          air+=Number(cells.has(n))+Number(cells.has(n-1))
        }
        occlusion=1-.115*Math.max(0,4-air)
      }
      for(let j=0;j<3;j++)shades[i+j]=pigment[j]*occlusion
    }
    shell.geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
    shell.geometry.setAttribute('color',new T.BufferAttribute(shades,3))
    if(stone.map){
      // Oblique projection gives all six face directions a finite area.
      // Warp in world coordinates so it cannot tile in straight rows.
      const coords=new Float32Array(points.length/3*2)
      for(let i=0,j=0;i<points.length;i+=3){
        const x=points[i],y=points[i+1],z=points[i+2]
        coords[j++]=.009*(x-z)+.08*Math.sin(.039*x+.022*y-.053*z)
        coords[j++]=.005*(x+z+2*y)+.053*Math.sin(.072*x-.031*y+.041*z)
      }
      shell.geometry.setAttribute('uv1',new T.BufferAttribute(coords,2))
    }
    shell.geometry.computeVertexNormals()
    // Vary the shading normal within a bed. Do not move the faces used
    // for aiming, narrow walkways or the watertight terrain lip.
    const normals=shell.geometry.getAttribute('normal'),n=new T.Vector3()
    for(let i=0;i<normals.count;i++){
      n.fromBufferAttribute(normals,i)
      // The weathered fringe is part of the actual wall, so removing the
      // support also removes the colony without a separate decal or collider.
      if((seed>=0||planet(seed)===5)&&Math.abs(n.y)<.83){
        const x=points[3*i],y=points[3*i+1],z=points[3*i+2]
        const depth=heights.get(x*640001+z)!-y
        const cover=Math.max(0,Math.sin(x*.57+z*.29)+.66*Math.cos(y*.48+z*.75)-.29)
        const weight=Math.min(.82,cover)*Math.max(0,1-depth/23)
        if(weight>0)for(let j=0;j<3;j++)shades[i*3+j]=T.MathUtils.lerp(shades[i*3+j],[.042,.118,.017][j],weight)
      }
      const phase=points[3*i+1]*.091+seed
      n.x+=.06*Math.sin(phase+points[3*i+2]*.055)
      n.z+=.06*Math.sin(phase+points[3*i]*.084)
      n.normalize()
      normals.setXYZ(i,n.x,n.y,n.z)
    }
    shell.visible=!!points.length
    lightShell(chunk)
    if(old){
      staged.get(id)?.dispose()
      staged.set(id,shell.geometry)
      shell.geometry=old
      shell.visible=true
    }
  }
  function carve(origin:T.Vector3,dir:T.Vector3,titan:boolean,opened?:(row:VoidCell)=>void,safe?:(rows:VoidCell[])=>boolean){
    const plan=new Map<number,VoidCell>()
    const changed=new Set<string>(),dirty=new Set<number>(),data=get()
    const r=titan?2:0
    for(let n=0;n<=(titan?19:7);n++){
      const p=origin.clone().addScaledVector(dir,n)
      for(let a=-r;a<=r;a++)for(let d=-r;d<=r;d++)for(let b=titan?-1:0;b<=(titan?2:0);b++){
        const x=grid(p.x)+a,z=grid(p.z)+d,y=grid(p.y)+b
        if(cells.has(cell(x,y,z))||cells.size+plan.size>=soloCellLimit)continue
        const wx=x*4+2,wz=z*4+2
        if(y*4>=bed(x,z)||y*4<data.raw(wx,wz)-2112||data.protected(wx,wz))continue
        plan.set(cell(x,y,z),[x,y,z,-10000])
      }
    }
    if(safe&&!safe([...plan.values()]))return changed
    if(plan.size)changedLight(origin.x-32,origin.x+32,origin.z-32,origin.z+32)
    for(const row of plan.values()){
      put(row,dirty)
      opened?.(row)
      mark(row[0],row[2],changed)
    }
    for(const id of dirty)rebuildSection(id)
    return changed
  }
  function solid(x:number,y:number,z:number){
    return y<=get().height(x,z)&&(!cells.size||solidAt(cells,ramps,x,y,z))
  }
  function receive(rows:VoidCell[],profiles:Grade[]=[],openings?:Set<string>){
    const touched=new Set<string>(),dirty=new Set<number>()
    let left=Infinity,right=-Infinity,back=Infinity,front=-Infinity
    for(const changes of [rows,profiles])for(const [x,,z] of changes){
      left=Math.min(left,4*x);right=Math.max(right,4*x+4)
      back=Math.min(back,4*z);front=Math.max(front,4*z+4)
    }
    if(left<=right)changedLight(left,right,back,front)
    for(const g of profiles){
      const id=gradeKey(g)
      ramps.set(id,g)
      if(!cells.has(id))continue
      graph?.regrade(id)
      const [x,y,z]=g,owner=columns.get(key(x,z))?.values().next().value
      if(authoritative)touch(x,z)
      inlets?.columnChanged?.(x*4,z*4)
      if(y<=0&&seaCuts.has(cell(x,0,z)))seaGeometry++
      // A lower ramp can expose a new lip in either of its two bands
      // without changing any of the terrain's masked indices.
      if(openings&&!cells.has(id-1)){
        const top=(y+(cells.has(id+1)?2:1))*4
        if(vertex(x,z)<=top||vertex(x+1,z)<=top||vertex(x,z+1)<=top||vertex(x+1,z+1)<=top)
          openings.add(key(x,z))
      }
      if(owner!==undefined)dirty.add(section(x,owner,z))
      for(let h=y;h<=y+1;h++){
        dirty.add(section(x,h,z))
        for(const [a,,d] of directions)dirty.add(section(x+a,h,z+d))
      }
      waterDirty=true
    }
    const minima=new Map<number,number>()
    for(const c of rows){
      put(c,dirty)
      // Buried hits cannot change the surface mask. The first column
      // still needs full resolution on both sides of a tile boundary.
      const [x,y,z]=c,k=x*160001+z
      let min=minima.get(k)
      if(min===undefined){
        min=Math.min(vertex(x,z),vertex(x+1,z),vertex(x,z+1),vertex(x+1,z+1))
        const edge=x%32===0||z%32===0||(x+1)%32===0||(z+1)%32===0
        if(edge&&columns.get(key(x,z))!.size===1)min=-Infinity
        minima.set(k,min)
      }
      if(min<=(y+1)*4){
        mark(x,z,touched)
        openings?.add(key(x,z))
        minima.set(k,Infinity)
      }else if(openings&&min<=(y+3)*4){
        // A newly graded row can reach an existing upper band. Removing
        // the floor below a previous ramp can disable both of its bands.
        const id=cell(x,y,z)
        if(ramps.has(id+1)||(min<=(y+2)*4&&ramps.has(id)&&cells.has(id+1)))openings.add(key(x,z))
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
        const prev=c[3]
        c[3]=h
        if(prev===h)continue
        if(prev<=floor||h<=floor)inlets?.columnChanged?.(c[0]*4,c[2]*4)
        if(prev>=floor+4&&h>=floor+4){
          // A buried full cell has no surface. At a cut sill the head
          // band also determines which adjacent lip shares its corners.
          if(Math.ceil(prev/4)===Math.ceil(h/4)||cells.has(cell(c[0],c[1]+1,c[2])))continue
        }
        // Only quantise visual refresh, never the pressure or a change
        // between exposed, submerged and dry states.
        if(authoritative&&prev>floor&&h>floor&&prev<floor+4&&h<floor+4&&
          Math.round(prev*100)===Math.round(h*100))continue
        waterDirty=true
        if(authoritative)updateWet(c)
      }
    }
    if(!authoritative&&waterDirty){waterMesh();waterDirty=false}
  }
  return {stone,stream,invalidate,receive,levels,exterior,panelsChanged,
    seaLips(x:number,z:number,height:SeaHeight){
      for(const p of coastalPools)if(Math.abs(p.tx*64+32-x)<128&&Math.abs(p.tz*64+32-z)<112)p.pool!.crest(height)
    },
    openDrop:(x:number,z:number)=>columns.has(key(grid(x),grid(z)))?openDrop(cells,get(),x,z,ramps):undefined,
    seaRevision:()=>seaCuts.size?seaRevision:0,
    seaGeometry:()=>seaGeometry,
    seaCut:(x:number,z:number)=>seaCuts.get(cell(grid(x),0,grid(z))),
    seaBed:(x:number,z:number)=>seaCuts.size?floor(x,z,.6):get().height(x,z),
    support:(x:number,z:number,y:number)=>passage(cells,get(),x,y,z,ramps)?.bottom??get().height(x,z),
    fits:(count:number)=>cells.size+count<=soloCellLimit,
    liquid:(i:number,j:number,k:number)=>(cells.get(cell(i,j,k))?.[3]??-10000)>4*j,
    ramps:()=>[...ramps.values()],
    excavate(pose:Pose){
      const cut=sweepCut(get(),cells,pose,ramps)
      if(cells.size+cut.rows.length>soloCellLimit)return {rows:[],profiles:[],reason:'Solo save is full'}
      return cut
    },
    passages:(gx:number,gz:number):ReadonlySet<number>|undefined=>columns.get(key(gx,gz)),
    transfer:(x:number,y:number,z:number,q:number)=>cells.size?connections().transfer(x,y,z,q):undefined,solid,exit,floor,level,roof,carve,mesh,flow,
    nearestSection(x:number,z:number,limit:number){
      for(const {list} of sections.values()){
        const [u,,v]=list[0]
        limit=Math.min(limit,(u*4+2-x)**2+(v*4+2-z)**2)
      }
      return limit
    },
    detailed:(cx:number,cz:number)=>tiles.has(key(cx,cz)),
    opened:(x:number,z:number)=>cells.size>0&&columns.has(key(grid(x),grid(z)))&&
      !solidAt(cells,ramps,x,get().height(x,z)-.001,z),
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
    // Family orbital arrivals have no nearby contact or pressure patches.
    // Keep shells hidden until all columns and profiles are in place, then
    // use the ordinary nearest-first mesh stream when terrain comes into view.
    restoreSlice(rows:VoidCell[],first:number){
      restoring=true
      for(let i=first;i<rows.length;i++)put(rows[i])
    },
    finishSlice(){
      const patch=dirtyPools.values().next().value
      if(patch){
        drawPatch(patch)
        dirtyPools.delete(patch)
        return false
      }
      if(seaCuts.size)seaRevision++
      waterDirty=restoring=false
      return true
    },
    restore(list:VoidCell[]=[],profiles:Grade[]=[]){
      restoring=false
      daylight.reset();relight.clear()
      for(const geometry of staged.values())geometry.dispose()
      staged.clear();stagedFrames=0
      ramps.clear()
      for(const g of profiles)ramps.set(gradeKey(g),g)
      for(const {shell} of sections.values()){scene.remove(shell);shell.geometry.dispose()}
      for(const p of pools.values())p.pool?.dispose()
      if(seaCuts.size)seaGeometry++
      pools.clear();dirtyPools.clear();seaCuts.clear();coastalPools.clear()
      panelsChanged()
      movingPools.clear();lastPoolFrame=undefined;presented=false
      waterDirty=false;elapsed=0;sections.clear();cells.clear();columns.clear();tiles.clear()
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
export function distantFlood(list:VoidCell[],data:TerrainData,dt:number,lake:(x:number,z:number)=>number,parts:Module[]=[],exchange?:Exchange,profiles?:Grade[]){
  const key=signature(parts)
  let cached=stored.get(list)
  if(!cached||cached.key!==key||cached.count!==list.length){
    cached={graph:network(list,data,parts,undefined,grades(profiles)),key,count:list.length,elapsed:cached?.elapsed??0}
    stored.set(list,cached)
  }
  cached.elapsed+=dt
  while(cached.elapsed>=.2-1e-8){cached.graph.tick(lake,exchange);cached.elapsed-=.2}
}
