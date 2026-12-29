import {riverUV,type Inlets} from './pool-surface'
import {WaterHeight} from './water-motion'
import * as T from 'three'
import { cell, channel, east, natural, regional, south, stride } from './flow'
import { shore, smooth, type TerrainData } from './terrain-data'

type Point = { k:number, river:boolean, film?:number, floor:number, base:number, y:number, linked:boolean, drawn:number, received:number, pool?:number, bottom?:number, inlet?:boolean, dryOpening?:boolean, motion?:WaterHeight }
const side=32, width=side+1, capacity=width*width
const deep=new T.Color('#125369'), shallow=new T.Color('#55afaa')

// Fixed 128 m patches. Append quads only at a new wet front. A receding
// shoreline sinks below its own terrain and can rise again in the same buffer.
function patch(group:T.Group, material:T.Material, sample:(k:number)=>Point, x0:number,z0:number) {
  let geo=new T.BufferGeometry()
  geo.setDrawRange(0,0)
  // WebGPU uploads DynamicDrawUsage every frame. Use explicit needsUpdate on changes.
  let pos=new T.BufferAttribute(new Float32Array(3*capacity),3)
  let tint=new T.BufferAttribute(new Float32Array(3*capacity),3)
  let normal=new T.BufferAttribute(new Float32Array(3*capacity),3)
  let uv=new T.BufferAttribute(new Float32Array(2*capacity),2)
  let floor=new T.BufferAttribute(new Float32Array(capacity),1)
  geo.setAttribute('seabed',floor)
  let index=new T.BufferAttribute(new Uint16Array(side*side*6),1)
  geo.setAttribute('position',pos).setAttribute('normal',normal).setAttribute('uv',uv).setAttribute('color',tint).setIndex(index)
  const mesh=new T.Mesh(geo,material)
  mesh.userData.flowing=true
  mesh.receiveShadow=true
  group.add(mesh)
  const tiles=new Uint8Array(side*side), ids=new Uint16Array(capacity)
  const vertices:Point[]=[],salt:number[]=[]
  const quads:number[]=[]
  let expanded=false, dirty=true, urgent=false
  function vertex(n:number) {
    if(ids[n])return ids[n]-1
    const x=x0+n%width*4,z=z0+Math.floor(n/width)*4
    const i=vertices.push(sample(cell(x,z)))-1
    ids[n]=i+1
    pos.setXYZ(i,x,0,z)
    const coast=z<3200?0:smooth(-168,-34,z-shore(x))
    salt[i]=coast
    const [u,v]=riverUV(x,z)
    uv.setXY(i,T.MathUtils.lerp(u,x/48,coast),T.MathUtils.lerp(v,z/50,coast))
    return i
  }
  function add(x:number,z:number) {
    // Fully offshore cells are already drawn by the sea mesh. Keep
    // one cell of overlap at the curved edge and leave the solver intact.
    if(z>3300&&z>Math.max(shore(x),shore(x+4))-16)return
    const u=(x-x0)/4,v=(z-z0)/4,k=u+side*v
    if(tiles[k])return
    tiles[k]=1
    const n=u+width*v,a=vertex(n),b=vertex(n+1),c=vertex(n+width),d=vertex(n+width+1)
    quads.push(a,b,c,d)
    expanded=dirty=true
  }
  // Add a half-flight sample to fast drops. The ballistic midpoint is
  // above a straight chord. Identical edge rules keep patch borders closed.
  // Only patches containing a plunge ever need the finer buffers.
  const mids=new Map<number,number>()
  function refine(){
    if(pos.count>capacity)return
    const expand=(a:T.BufferAttribute)=>{
      const out=new T.BufferAttribute(new Float32Array(4*capacity*a.itemSize),a.itemSize)
      out.array.set(a.array)
      return out
    }
    geo.dispose()
    geo=mesh.geometry=new T.BufferGeometry()
      .setAttribute('position',pos=expand(pos)).setAttribute('normal',normal=expand(normal))
      .setAttribute('color',tint=expand(tint)).setAttribute('uv',uv=expand(uv))
      .setAttribute('seabed',floor=expand(floor))
      .setIndex(index=new T.BufferAttribute(new Uint16Array(side*side*24),1))
  }
  const hidden=new Uint8Array(capacity)
  let near=false,lastX=0,lastZ=0
  // The renderer can reconstruct the regular inland grid from its heights.
  // Refined falls, saline shorelines and both Three paths keep the CPU mesh.
  let heights:Float32Array|undefined
  function colour(i:number,y:number,bed:number){
    const a=T.MathUtils.clamp((y-bed)/4,0,1)
    tint.setXYZ(i,shallow.r+(deep.r-shallow.r)*a,shallow.g+(deep.g-shallow.g)*a,shallow.b+(deep.b-shallow.b)*a)
    if(salt[i]){
      const t=T.MathUtils.clamp(1+vertices[i].floor/31,.05,.97)
      tint.setXYZ(i,T.MathUtils.lerp(tint.getX(i),.012+t*.11,salt[i]),
        T.MathUtils.lerp(tint.getY(i),.12+t*.38,salt[i]),T.MathUtils.lerp(tint.getZ(i),.23+t*.24,salt[i]))
    }
  }
  function restore(){
    // On device loss WebGL inherits these same meshes, including culled ones.
    if(!geo.userData.riverGrid)return
    geo.userData.riverGrid=undefined
    for(let i=0;i<vertices.length;i++)colour(i,pos.getY(i),floor.getX(i))
    normals(geo.drawRange.count,vertices.length)
    tint.needsUpdate=normal.needsUpdate=true
  }
  mesh.userData.restoreRiver=restore
  // Regular grids only upload heights between packets. A refined
  // plunge also needs to bend its half-flight samples with the moving lip.
  const moving:number[]=[]
  let shown=0
  function bendHeight(a:number,b:number){
    const ya=pos.getY(a),yb=pos.getY(b)
    const distance=Math.max(Math.abs((pos.getX(a)+pos.getX(b))/2-lastX-64),Math.abs((pos.getZ(a)+pos.getZ(b))/2-lastZ-64))
    // Ballistic midpoint falls a quarter of the total drop. Keep this
    // component independent of camera distance on both sides of a tile.
    const fall=Math.abs(ya-yb)
    const bend=vertices[a].pool===undefined&&vertices[b].pool===undefined&&
      ya>=floor.getX(a)&&yb>=floor.getX(b)?Math.max(0,fall-8)*.25+Math.min(1.5,Math.max(0,fall-2)*.25)*(1-smooth(118,188,distance)):0
    return (ya+yb)/2+bend
  }
  function advance(now:number){
    let n=0
    const grid=geo.userData.riverGrid
    for(const i of moving){
      const track=vertices[i].motion
      if(!track)continue
      const y=track.advance(now)
      pos.setY(i,y)
      if(grid)grid[i]=y
      else colour(i,y,floor.getX(i))
      if(track.moving)moving[n++]=i
    }
    moving.length=n
    // Recheck plunge topology once when a surge settles.
    if(!n)dirty=true
    if(!grid){
      for(const [key,i] of mids){
        const a=Math.floor(key/capacity),b=key%capacity
        pos.setY(i,bendHeight(a,b))
        tint.setXYZ(i,(tint.getX(a)+tint.getX(b))/2,(tint.getY(a)+tint.getY(b))/2,(tint.getZ(a)+tint.getZ(b))/2)
      }
      normals(geo.drawRange.count,geo.userData.liveVertices)
      tint.needsUpdate=normal.needsUpdate=true
    }
    pos.needsUpdate=true
  }
  function update(height:(p:Point)=>number,cx:number,cz:number,now?:number,previous?:number) {
    const detail=Math.abs(x0-cx)<=128&&Math.abs(z0-cz)<=128
    if(!dirty&&near===detail&&(!detail||!mids.size||cx===lastX&&cz===lastZ)){
      if(!moving.length)return
      if(now!==undefined)return advance(now)
    }
    lastX=cx;lastZ=cz
    near=detail;dirty=false;urgent=false
    let rebuild=expanded||mids.size>0
    let minWet=Infinity,maxWet=-Infinity
    if(expanded){
      uv.needsUpdate=true
      expanded=false
    }
    const gpu=z0+128<3200&&group.parent?.userData.riverCompute===true
    if(gpu)heights??=new Float32Array(capacity)
    let floorChanged=false
    let low=Infinity,high=-Infinity
    moving.length=0
    for(let i=0;i<vertices.length;i++){
      const p=vertices[i],target=height(p)
      let y=target
      // Keep collision, volume, aperture ownership and dry masks immediate.
      // Both sides of a patch border reference the very same track. Never
      // blend from the missing sample (-1000) or across a newly cut bed.
      const range=Math.max(Math.abs(pos.getX(i)-cx-64),Math.abs(pos.getZ(i)-cz-64))
      const animate=now!==undefined&&previous!==undefined&&target> -999&&p.pool===undefined&&!p.inlet&&!p.dryOpening&&range<=224
      if(animate){
        const before=i<shown?pos.getY(i):-1000
        // A few millimetres of distant backwash can otherwise keep a
        // whole grid dispatching every frame. Snap subpixel changes on
        // receipt. Use the same distance at both copies of a shared edge.
        const small=Math.abs(before-target)<=Math.max(.002,(range-64)*.00035)
        if(small&&p.motion?.target!==target)p.motion=undefined
        if(!small&&!p.motion&&before> -999&&floor.getX(i)===Math.fround(p.floor))
          p.motion=new WaterHeight(before)
        if(p.motion){
          p.motion.set(target,previous)
          y=p.motion.advance(now)
          if(p.motion.moving)moving.push(i)
        }
      }else p.motion=undefined
      // All triangles touching the missing-water sentinel are removed.
      if(y> -999){low=Math.min(low,y,target);high=Math.max(high,y,target)}
      pos.setY(i,y)
      const mask=y<=-999?2:p.inlet||p.dryOpening?1:0
      if(hidden[i]!==mask){hidden[i]=mask;rebuild=true}
      const bed=p.bottom??p.floor
      if(y>=bed&&mask!==2){minWet=Math.min(y,minWet,target);maxWet=Math.max(y,maxWet,target)}
      if(floor.getX(i)!==Math.fround(bed)){floor.setX(i,bed);floorChanged=true}
      if(gpu)heights![i]=y
      else colour(i,y,bed)
    }
    shown=vertices.length
    const plunges=maxWet-minWet>(detail?2:8)
    let count=geo.drawRange.count,used=vertices.length,topology=false
    mids.clear()
    function midpoint(a:number,b:number){
      if(gpu&&!mids.size)for(let j=0;j<vertices.length;j++)colour(j,pos.getY(j),floor.getX(j))
      const key=Math.min(a,b)*capacity+Math.max(a,b)
      const cached=mids.get(key)
      if(cached!==undefined)return cached
      const i=used++
      mids.set(key,i)
      pos.setXYZ(i,(pos.getX(a)+pos.getX(b))/2,bendHeight(a,b),(pos.getZ(a)+pos.getZ(b))/2)
      floor.setX(i,(floor.getX(a)+floor.getX(b))/2)
      uv.setXY(i,(uv.getX(a)+uv.getX(b))/2,(uv.getY(a)+uv.getY(b))/2)
      tint.setXYZ(i,(tint.getX(a)+tint.getX(b))/2,(tint.getY(a)+tint.getY(b))/2,(tint.getZ(a)+tint.getZ(b))/2)
      return i
    }
    function triangle(a:number,b:number,c:number){
      if(index.getX(count)!==a||index.getX(count+1)!==b||index.getX(count+2)!==c){
        index.setXYZ(count,a,b,c);topology=true
      }
      count+=3
    }
    function drop(a:number,b:number){
      const ya=pos.getY(a),yb=pos.getY(b)
      return Math.abs(ya-yb)>2&&ya>=floor.getX(a)&&yb>=floor.getX(b)
    }
    function face(a:number,b:number,c:number){
      if(!drop(a,b)&&!drop(b,c)&&!drop(c,a)){
        triangle(a,b,c)
        return
      }
      const ab=midpoint(a,b),bc=midpoint(b,c),ca=midpoint(c,a)
      triangle(a,ab,ca);triangle(ab,b,bc);triangle(ca,bc,c);triangle(ab,bc,ca)
    }
    // Draw a single owner at inlets. Retired cells must not stretch a
    // neighbouring wet triangle down to the missing-water sentinel.
    if(rebuild||plunges){
      count=0
      for(let j=0;j<quads.length;j+=4){
        const a=quads[j],b=quads[j+1],c=quads[j+2],d=quads[j+3]
        if(hidden[a]||((hidden[b]|hidden[c]|hidden[d])&2))continue
        if(plunges&&(drop(a,b)||drop(a,c)||drop(b,c)||drop(b,d)||drop(c,d))){
          if(pos.count===capacity){
            // Preserve the earlier faces when the first plunge appears.
            const prior=index.array
            refine();index.array.set(prior);topology=true
          }
          face(a,c,b);face(b,c,d)
        }else{triangle(a,c,b);triangle(b,c,d)}
      }
      geo.setDrawRange(0,count)
    }
    geo.userData.liveVertices=used
    if(topology)index.needsUpdate=true
    if(floorChanged||mids.size)floor.needsUpdate=true
    if(mids.size)uv.needsUpdate=true
    const bounds=geo.boundingSphere??=new T.Sphere()
    if(low===Infinity)low=high=0
    bounds.center.set(x0+64,(low+high)/2,z0+64)
    bounds.radius=Math.sqrt(8192+((high-low)/2)**2)+1
    geo.userData.riverGrid=gpu&&!mids.size?heights:undefined
    if(geo.userData.riverGrid){
      pos.needsUpdate=true
      return
    }
    normals(count,used)
    for(const attr of [pos,tint,normal]){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,used*3)
      attr.needsUpdate=true
    }
  }
  function normals(count:number,used:number){
    // Average the normals of adjacent faces, weighted by triangle area.
    const nn=normal.array,p=pos.array,ix=index.array
    nn.fill(0,0,used*3)
    // Keep the original paired-triangle path on the flat and distant
    // patches. Their 4 m horizontal offsets are already known.
    if(!mids.size)for(let j=0;j<count;j+=6){
      const a=3*ix[j],c=3*ix[j+1],b=3*ix[j+2],d=3*ix[j+5]
      const x1=p[a+1]-p[b+1],z1=p[a+1]-p[c+1]
      const x2=p[c+1]-p[d+1],z2=p[b+1]-p[d+1]
      nn[a]+=x1;nn[a+1]+=4;nn[a+2]+=z1
      nn[b]+=x1+x2;nn[b+1]+=8;nn[b+2]+=z1+z2
      nn[c]+=x1+x2;nn[c+1]+=8;nn[c+2]+=z1+z2
      nn[d]+=x2;nn[d+1]+=4;nn[d+2]+=z2
    }
    else for(let j=0;j<count;j+=3){
      const a=3*ix[j],b=3*ix[j+1],c=3*ix[j+2]
      const u=p[b]-p[a],v=p[b+1]-p[a+1],w=p[b+2]-p[a+2]
      const i=p[c]-p[a],k=p[c+1]-p[a+1],l=p[c+2]-p[a+2]
      const x=v*l-w*k,y=w*i-u*l,z=u*k-v*i
      nn[a]+=x;nn[a+1]+=y;nn[a+2]+=z
      nn[b]+=x;nn[b+1]+=y;nn[b+2]+=z
      nn[c]+=x;nn[c+1]+=y;nn[c+2]+=z
    }
    for(let i=0;i<used*3;i+=3){
      const inv=1/(Math.sqrt(nn[i]**2+nn[i+1]**2+nn[i+2]**2)||1)
      nn[i]*=inv;nn[i+1]*=inv;nn[i+2]*=inv
    }
  }
  return {add,update,x0,z0,urgent:()=>expanded||urgent||moving.length>0,mark(now=false){dirty=true;urgent||=now},dispose(){group.remove(mesh);geo.dispose()}}
}

export function waterSurface(group:T.Group,material:T.Material) {
  const patches=new Map<number,ReturnType<typeof patch>>()
  // A cell key packs a 13-bit column below the row. Keep one reference
  // per lattice point, grouped by 32 x 32 tile for live bank lookups.
  // Only allocate the rows actually touched, even along a narrow river.
  const across=stride/side
  let tiles:Point[][][]=[]
  function tile(k:number){return Math.floor(k/(stride*side))*across+((k>>5)&(across-1))}
  function point(k:number){return tiles[tile(k)]?.[(k>>13)&(side-1)]?.[k&(side-1)]}
  const ordered:Point[]=[]
  let land:TerrainData
  const base=(x:number,z:number)=>(natural(x,z)||regional(x,z)) ? .6 : -1000
  function sample(k:number) {
    let p=point(k)
    if(!p){
      const x=east(k),z=south(k),river=natural(x,z),y=river||regional(x,z) ? .6 : -1000
      p={k,river,floor:land.vertex(x/4,z/4),base:y,y,linked:false,drawn:y,received:-1}
      const rows=tiles[tile(k)]??=new Array<Point[]>(side)
      const row=rows[(k>>13)&(side-1)]??=new Array<Point>(side)
      row[k&(side-1)]=p
    }
    return p
  }
  function level(k:number){return point(k)?.y??base(east(k),south(k))}
  function height(p:Point) {
    if(p.pool!==undefined)return p.pool
    if(p.y!==-1000){
      // A draining natural channel can have zero stored depth for a
      // complete solver step. Its thin moving skin must clear the rock
      // instead of fighting it for depth at every triangle. Fade into the
      // bank by distance to the channel, independent of the grid diagonal.
      if(p.linked&&p.y-p.floor<.16&&p.y>=p.floor&&p.river){
        p.film??=T.MathUtils.clamp((26-Math.abs(east(p.k)-channel(south(p.k))))*.048,-.14,.14)
        const k=p.k
        const left=level(k-1),right=level(k+1),up=level(k-stride),down=level(k+stride)
        // Include the descending side at the crest where no neighbour is higher.
        const slope=Math.max(left,right,up,down)-Math.min(left,right,up,down)
        const lift=T.MathUtils.lerp(-.06,p.film,smooth(.003,.045,slope))
        return p.y+lift*(1-smooth(.003,.16,p.y-p.floor))
      }
      return p.y
    }
    const k=p.k
    return Math.min(p.floor-.21,Math.max(level(k-1),level(k+1),level(k-stride),level(k+stride),level(k-1-stride),level(k+1-stride),level(k-1+stride),level(k+1+stride)))
  }
  function add(k:number){
    const x=east(k),z=south(k),x0=Math.floor(x/128)*128,z0=Math.floor(z/128)*128
    const id=cell(x0,z0)
    let item=patches.get(id)
    if(!item){
      item=patch(group,material,sample,x0,z0)
      patches.set(id,item)
    }
    item.add(x,z)
  }
  // Match the vertices on both sides of a newly cut riverbank. Never
  // sample a surface through a solid roof, or modify the solver's levels.
  const links=new Map<number,Set<Point>>()
  const cuts=new Set<Point>()
  const exposedCorners=new Set<number>()
  let linked:Set<Point>
  function changed(k:number){
    const x=east(k),z=south(k)
    for(let b=(z-4)>>7;b<=z>>7;b++)
      for(let a=(x-4)>>7;a<=x>>7;a++)patches.get(cell(a*128,b*128))?.mark(true)
  }
  const gap=(z:number)=>z>=-4890&&z< -2016||z>3970
  // A family cave checkpoint can arrive before its river rows. Resolve
  // the same natural channel vertices on demand so dry shafts and wet
  // edges keep ownership when the distant river mesh catches up.
  function inletPoint(k:number){
    const p=point(k)
    if(p||riverRow>=8448)return p
    const z=south(k)
    for(const row of [z,z-4]){
      if(row<riverRow||row>=8448||gap(row))continue
      if(Math.abs(k-cell(channel(row),z))<=9)return sample(k)
    }
  }
  const inlets:Inlets={
    riverLip(x,z){return Math.abs(x)<=9216&&Math.abs(z)<=8448&&z<shore(x)-26&&!!inletPoint(cell(x,z))?.river},
    // A dry shaft has no pool mesh to claim its quad. Defer the check
    // until the entire column and its ramp have arrived, in either order.
    columnChanged(x,z){
      if(Math.abs(x)>9216||Math.abs(z)>8448)return
      const p=inletPoint(cell(x,z))
      if(p?.river&&z<shore(x)-26)cuts.add(p)
    },
    start(tile){
      exposedCorners.clear()
      linked=links.get(tile)??new Set()
      links.set(tile,linked)
      for(const p of linked){
        if(p.inlet&&p.river)inlets.columnChanged?.(east(p.k),south(p.k))
        p.inlet=false;p.bottom=p.pool=undefined
        changed(p.k)
      }
      linked.clear()
    },
    join(x,z,h,owner){
      if(Math.abs(x)>9216||Math.abs(z)>8448)return false
      const k=cell(x,z)
      const p=inletPoint(k)
      if(!p||owner&&p.inlet)return false
      // A bore can place the pool many metres below an unedited river.
      // Join only its exposed head, never a lower, roofed passage.
      if(p.river&&z<shore(x)-26){
        const exposed=inlets.openHead?.(x+2,z+2)
        if(exposed!==undefined){
          if(Math.abs(h-exposed)>.001)return false
          exposedCorners.add(k);exposedCorners.add(k+1)
          exposedCorners.add(k+stride);exposedCorners.add(k+stride+1)
          if(owner){p.inlet=true;p.dryOpening=false;cuts.delete(p);linked.add(p)}
          return true
        }
      }
      for(const delta of [0,1,stride,stride+1]){
        const q=inletPoint(k+delta)
        if(q&&q.y> -999&&q.y>=q.floor-.04&&Math.abs(h-q.y)<6&&h>=q.floor-4){
          if(owner){p.inlet=true;linked.add(p)}
          return true
        }
      }
      return false
    },
    edge(x,z,h,bed,owner){
      const p=inletPoint(cell(x,z))
      if(!p)return h
      // At a common wetted edge the river controls the upper lip. Away
      // from the aperture keep the actual underground pressure surface.
      if(p.y> -999&&p.y>p.floor+.003&&Math.abs(p.y-h)<6&&(!p.river||h>=p.floor-.001))h=p.y
      // A deep aperture removes its square, not the neighbouring river.
      // A falling sheet connects these two levels without folding every
      // triangle sharing an outside vertex down into the shaft.
      if(owner&&!(p.river&&p.y>p.floor+.003&&h<p.floor-4&&exposedCorners.has(p.k))){
        p.pool=h;p.bottom=Math.min(p.floor,bed);linked.add(p)
      }
      return h
    },
    finish(){for(const p of linked)changed(p.k)}
  }
  function dispose(){
    links.clear();cuts.clear()
    for(const item of patches.values())item.dispose()
    patches.clear();tiles=[];ordered.length=0
  }
  // Natural river quads are render geometry. Heights remain available
  // from level() and receive() before distant quads get their first mesh.
  let riverRow=8448
  function prepareRiver(distant:boolean){
    if(riverRow>=8448)return false
    const deadline=distant?performance.now()+1.5:Infinity
    while(riverRow<8448){
      if(distant&&riverRow%16===0&&performance.now()>=deadline)break
      const z=riverRow
      riverRow+=4
      if(gap(z))continue
      const start=cell(channel(z),z)
      for(let n=-9;n<=8;n++)add(start+n)
    }
    return true
  }
  function init(data:TerrainData,distant=false){
    dispose()
    previous=undefined
    tiles=new Array<Point[][]>(across*across)
    land=data
    riverRow=-8448
    if(!distant)prepareRiver(false)
  }
  // A dry finite cell still owns its volume. Conversely, a river quad or
  // bank sample can exist without a solver cell. Match the latest packet,
  // including reordered and partial updates, independently of the mesh.
  let receipt=0
  function hasCell(k:number){return point(k)?.received===receipt}
  // One patch mark per packet suffices even when every depth changes.
  // Reserve a one-patch border for dry banks at the limits of the grid.
  const pitch=across+2,marked=new Uint8Array(pitch*pitch)
  // The solver appends new cells in deterministic order. Resolve each key
  // once, then read heights sequentially. Physics never uses rounded values.
  function receive(cells:ArrayLike<number>){
    receipt++
    marked.fill(0)
    for(let n=0;n<cells.length;n+=2){
      const k=cells[n],d=cells[n+1]
      let p=ordered[n/2]
      if(!p||p.k!==k)p=ordered[n/2]=sample(k)
      p.received=receipt
      const y=(d>.003 || p.river) ? p.floor+d : p.base
      if(y!==-1000&&!p.linked){
        add(k);add(k-1);add(k-stride);add(k-stride-1)
        p.linked=true
      }
      p.y=y
      // Accumulate sub-millimetre changes. Include neighbouring patches for
      // shared edge vertices and the one-cell dry bank on either side.
      if(Math.abs(y-p.drawn)>.002){
        p.drawn=y
        const x=east(k),z=south(k)
        inlets.surfaceChanged?.(x/4,z/4)
        for(let b=(z-8)>>7;b<=(z+4)>>7;b++)
          for(let a=(x-8)>>7;a<=(x+4)>>7;a++){
            const id=(b+pitch/2)*pitch+a+pitch/2
            if(marked[id])continue
            marked[id]=1
            patches.get(cell(a*128,b*128))?.mark()
          }
      }
    }
  }
  function edit(x:number,z:number,r:number){
    for(let j=Math.floor((z-r)/4);j<=Math.ceil((z+r)/4);j++)
      for(let i=Math.floor((x-r)/4);i<=Math.ceil((x+r)/4);i++){
        const p=point(cell(i*4,j*4))
        if(p){
          const bed=land.vertex(i,j)
          if(bed!==p.floor)p.motion=undefined
          p.floor=bed
        }
      }
    for(const item of patches.values())if(Math.abs(item.x0+64-x)<r+72&&Math.abs(item.z0+64-z)<r+72)item.mark(true)
  }
  // Show new geometry immediately. Spread changes in already visible,
  // distant patches over three frames instead of rebuilding a whole valley
  // on every worker packet. The solver and near camera keep their cadence.
  let batch=0
  let previous:number|undefined
  function draw(cx=0,cz=0,now?:number){
    for(const p of cuts){
      const dry=inlets.openHead?.(east(p.k)+2,south(p.k)+2)===-10000
      if(dry)inlets.dryLip?.(east(p.k),south(p.k))
      if(dry!==!!p.dryOpening){p.dryOpening=dry;changed(p.k)}
    }
    cuts.clear()
    batch=(batch+1)%3
    let i=0
    for(const item of patches.values()){
      if(i++%3===batch||item.urgent()||Math.abs(item.x0-cx)<=256&&Math.abs(item.z0-cz)<=256)
        item.update(height,cx,cz,now,previous)
    }
    previous=now
  }
  function surfaceHeight(k:number){
    const p=sample(k)
    return p.motion?.value??height(p)
  }
  return {init,prepareRiver,edit,dispose,receive,draw,inlets,hasCell,level,surfaceHeight,count:()=>patches.size}
}
