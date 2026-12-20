import * as T from 'three'
import { cell, channel, east, natural, regional, south, stride } from './flow'
import { shore, smooth, type TerrainData } from './terrain-data'

type Point = { k:number, floor:number, base:number, y:number, linked:boolean, drawn:number }
const side=32, width=side+1, capacity=width*width
const deep=new T.Color('#125369'), shallow=new T.Color('#55afaa')

// Fixed 128 m patches. Append quads only at a new wet front. A receding
// shoreline sinks below its own terrain and can rise again in the same buffer.
function patch(group:T.Group, material:T.Material, sample:(k:number)=>Point, x0:number,z0:number) {
  const geo=new T.BufferGeometry()
  geo.setDrawRange(0,0)
  // WebGPU uploads DynamicDrawUsage every frame. Use explicit needsUpdate on changes.
  const pos=new T.BufferAttribute(new Float32Array(3*capacity),3)
  const tint=new T.BufferAttribute(new Float32Array(3*capacity),3)
  const normal=new T.BufferAttribute(new Float32Array(3*capacity),3)
  const uv=new T.BufferAttribute(new Float32Array(2*capacity),2)
  const floor=new T.BufferAttribute(new Float32Array(capacity),1)
  geo.setAttribute('seabed',floor)
  const index=new T.BufferAttribute(new Uint16Array(side*side*6),1)
  geo.setAttribute('position',pos).setAttribute('normal',normal).setAttribute('uv',uv).setAttribute('color',tint).setIndex(index)
  const mesh=new T.Mesh(geo,material)
  mesh.userData.flowing=true
  mesh.receiveShadow=true
  group.add(mesh)
  const tiles=new Uint8Array(side*side), ids=new Uint16Array(capacity)
  const vertices:Point[]=[],salt:number[]=[]
  let count=0, expanded=false, dirty=true
  function vertex(n:number) {
    if(ids[n])return ids[n]-1
    const x=x0+n%width*4,z=z0+Math.floor(n/width)*4
    const i=vertices.push(sample(cell(x,z)))-1
    ids[n]=i+1
    pos.setXYZ(i,x,0,z)
    const coast=z<3200?0:smooth(-168,-34,z-shore(x))
    salt[i]=coast
    uv.setXY(i,T.MathUtils.lerp((x+.8*Math.sin(z*.09))/40,x/48,coast),
      T.MathUtils.lerp((z+.46*Math.sin(x*.072+z*.15))/46,z/50,coast))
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
    index.setXYZ(count,a,c,b)
    index.setXYZ(count+3,b,c,d)
    count+=6
    expanded=dirty=true
  }
  function update(height:(p:Point)=>number) {
    if(!dirty)return
    dirty=false
    if(expanded){
      geo.setDrawRange(0,count)
      uv.needsUpdate=index.needsUpdate=true
      expanded=false
    }
    let floorChanged=false
    let low=Infinity,high=-Infinity
    for(let i=0;i<vertices.length;i++){
      const p=vertices[i],y=height(p)
      low=Math.min(low,y);high=Math.max(high,y)
      pos.setY(i,y)
      if(floor.getX(i)!==Math.fround(p.floor)){floor.setX(i,p.floor);floorChanged=true}
      const a=T.MathUtils.clamp((y-p.floor)/4,0,1)
      tint.setXYZ(i,shallow.r+(deep.r-shallow.r)*a,shallow.g+(deep.g-shallow.g)*a,shallow.b+(deep.b-shallow.b)*a)
      if(salt[i]){
        const t=T.MathUtils.clamp(1+p.floor/31,.05,.97)
        tint.setXYZ(i,T.MathUtils.lerp(tint.getX(i),.012+t*.11,salt[i]),
          T.MathUtils.lerp(tint.getY(i),.12+t*.38,salt[i]),T.MathUtils.lerp(tint.getZ(i),.23+t*.24,salt[i]))
      }
    }
    if(floorChanged)floor.needsUpdate=true
    // Area-weighted normals for the two right triangles of each 4 m square.
    const nn=normal.array,yy=pos.array,ix=index.array
    nn.fill(0,0,vertices.length*3)
    for(let j=0;j<count;j+=6){
      const a=3*ix[j],c=3*ix[j+1],b=3*ix[j+2],d=3*ix[j+5]
      const x1=yy[a+1]-yy[b+1],z1=yy[a+1]-yy[c+1]
      const x2=yy[c+1]-yy[d+1],z2=yy[b+1]-yy[d+1]
      nn[a]+=x1;nn[a+1]+=4;nn[a+2]+=z1
      nn[b]+=x1+x2;nn[b+1]+=8;nn[b+2]+=z1+z2
      nn[c]+=x1+x2;nn[c+1]+=8;nn[c+2]+=z1+z2
      nn[d]+=x2;nn[d+1]+=4;nn[d+2]+=z2
    }
    for(let i=0;i<vertices.length*3;i+=3){
      const inv=1/Math.sqrt(nn[i]**2+nn[i+1]**2+nn[i+2]**2)
      nn[i]*=inv;nn[i+1]*=inv;nn[i+2]*=inv
    }
    const bounds=geo.boundingSphere??=new T.Sphere()
    bounds.center.set(x0+64,(low+high)/2,z0+64)
    bounds.radius=Math.sqrt(8192+((high-low)/2)**2)+1
    for(const attr of [pos,tint,normal]){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,vertices.length*3)
      attr.needsUpdate=true
    }
  }
  return {add,update,x0,z0,mark(){dirty=true},dispose(){group.remove(mesh);geo.dispose()}}
}

export function waterSurface(group:T.Group,material:T.Material) {
  const points=new Map<number,Point>(), patches=new Map<number,ReturnType<typeof patch>>()
  const ordered:Point[]=[]
  let land:TerrainData
  const base=(x:number,z:number)=>(natural(x,z)||regional(x,z)) ? .6 : -1000
  function sample(k:number) {
    let p=points.get(k)
    if(!p){
      const x=east(k),z=south(k),y=base(x,z)
      p={k,floor:land.vertex(x/4,z/4),base:y,y,linked:false,drawn:y}
      points.set(k,p)
    }
    return p
  }
  function level(k:number){return points.get(k)?.y??base(east(k),south(k))}
  function height(p:Point) {
    if(p.y!==-1000)return p.y
    const k=p.k
    return Math.min(p.floor-.04,Math.max(level(k-1),level(k+1),level(k-stride),level(k+stride),level(k-1-stride),level(k+1-stride),level(k-1+stride),level(k+1+stride)))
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
  function dispose(){
    for(const item of patches.values())item.dispose()
    patches.clear();points.clear();ordered.length=0
  }
  function init(data:TerrainData){
    dispose()
    land=data
    for(let z=-8448;z<8448;z+=4){
      if(z>=-4890&&z< -2016||z>3970)continue
      const start=cell(channel(z),z)
      for(let n=-9;n<=8;n++)add(start+n)
    }
  }
  // The solver appends new cells in deterministic order. Resolve each key
  // once, then read heights sequentially. Physics never uses rounded values.
  function receive(cells:ArrayLike<number>){
    for(let n=0;n<cells.length;n+=2){
      const k=cells[n],d=cells[n+1]
      let p=ordered[n/2]
      if(!p||p.k!==k)p=ordered[n/2]=sample(k)
      const y=(d>.003 || natural(east(k),south(k))) ? p.floor+d : p.base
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
        for(let b=(z-8)>>7;b<=(z+4)>>7;b++)
          for(let a=(x-8)>>7;a<=(x+4)>>7;a++)patches.get(cell(a*128,b*128))?.mark()
      }
    }
  }
  function edit(x:number,z:number,r:number){
    for(let j=Math.floor((z-r)/4);j<=Math.ceil((z+r)/4);j++)
      for(let i=Math.floor((x-r)/4);i<=Math.ceil((x+r)/4);i++){
        const p=points.get(cell(i*4,j*4))
        if(p)p.floor=land.vertex(i,j)
      }
    for(const item of patches.values())if(Math.abs(item.x0+64-x)<r+72&&Math.abs(item.z0+64-z)<r+72)item.mark()
  }
  function draw(){
    for(const item of patches.values()){
      // Keep dirty patches current for long sightlines in orbit.
      item.update(height)
    }
  }
  return {init,edit,dispose,receive,draw,level,surfaceHeight:(k:number)=>height(sample(k)),count:()=>patches.size}
}
