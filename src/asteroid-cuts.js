// The orbital grid has the same four-metre cells as the ground. Anchor it
// to the body so a moving rock keeps its tunnel. Work in metres throughout.
export const cellSize=4
const axes=[0,1,2]
const cross=(p,q,k,v)=>{
  const t=(v-p[k])/(q[k]-p[k])
  return axes.map(j=>j===k?v:p[j]+t*(q[j]-p[j]))
}

// Subtract one box from a convex polygon. Emit the outside portion of
// each clipping plane immediately; only the inside needs the next plane.
function subtract(poly,lo,out){
  for(const k of axes){
    if(poly.every(p=>p[k]<lo[k])||poly.every(p=>p[k]>lo[k]+cellSize)){
      out.push(poly)
      return
    }
  }
  for(const k of axes)for(const side of [-1,1]){
    const v=lo[k]+(side===1?cellSize:0)
    const inside=[],outside=[]
    let p=poly.at(-1)
    for(const q of poly){
      if((p[k]-v)*(q[k]-v)<0){
        const hit=cross(p,q,k,v)
        inside.push(hit);outside.push(hit)
      }
      if((q[k]-v)*side<=0)inside.push(q)
      if((q[k]-v)*side>=0)outside.push(q)
      p=q
    }
    if(outside.length>=3)out.push(outside)
    if(inside.length<3)return
    poly=inside
  }
}

// A boundary square may intersect an irregular outer face or the cavern.
// Slice the original triangles, then fill the part inside solid rock by
// pairing crossings along each vertical strip of the square.
function slice(triangles,k,plane){
  const u=(k+1)%3,v=(k+2)%3,lines=[]
  for(const tri of triangles){
    let p=tri[2],a
    for(const q of tri){
      if((p[k]<plane)!==(q[k]<plane)){
        const b=cross(p,q,k,plane)
        if(!a)a=b
        else if(Math.abs(a[u]-b[u])>1e-9){
          const slope=(b[v]-a[v])/(b[u]-a[u])
          lines.push({left:Math.min(a[u],b[u]),right:Math.max(a[u],b[u]),slope,offset:a[v]-slope*a[u]})
        }
      }
      p=q
    }
  }
  return lines
}
function wall(lines,k,plane,side,lo,emit){
  const u=(k+1)%3,v=(k+2)%3
  const start=lo[u],end=start+cellSize,bottom=lo[v],top=bottom+cellSize
  const stops=[start,end],local=[]
  for(const line of lines){
    if(line.right<=start||line.left>=end)continue
    local.push(line)
    if(line.left>start)stops.push(line.left)
    if(line.right<end)stops.push(line.right)
    if(line.slope)for(const edge of [bottom,top]){
      const x=(edge-line.offset)/line.slope
      if(x>start&&x<end&&x>line.left&&x<line.right)stops.push(x)
    }
  }
  stops.sort((a,b)=>a-b)
  const height=(line,x)=>line.slope*x+line.offset
  function point(line,x){
    const p=[]
    p[k]=plane;p[u]=x;p[v]=Math.min(top,Math.max(bottom,height(line,x)))
    return p
  }
  for(let i=1;i<stops.length;i++){
    const a=stops[i-1],b=stops[i],x=(a+b)/2
    if(b-a<1e-8)continue
    const hits=local.filter(l=>l.left<=x&&l.right>=x).sort((l,r)=>height(l,x)-height(r,x))
    for(let j=1;j<hits.length;j+=2){
      const lower=hits[j-1],upper=hits[j]
      if(height(upper,x)<=bottom||height(lower,x)>=top)continue
      const quad=[point(lower,a),point(lower,b),point(upper,b),point(upper,a)]
      emit(side>0?quad.reverse():quad)
    }
  }
}

// Index the immutable shell once, in metre coordinates relative to
// the host. Keep only the latest scale and orientation per base geometry.
// A new 4 m bite then visits the shortest matching slab of triangles
// instead of clipping every triangle against the entire cut history.
const indexes=new WeakMap()
function indexShell(vertices,r,angle){
  const prior=indexes.get(vertices)
  if(prior?.r===r&&prior.angle===angle)return prior
  const s=Math.sin(angle),c=Math.cos(angle),bins=axes.map(()=>new Map())
  for(let i=0;i<vertices.count;i+=3){
    const triangle=axes.map(j=>{
      const x=vertices.getX(i+j)*r,z=vertices.getZ(i+j)*r
      return [c*x+s*z,vertices.getY(i+j)*r,c*z-s*x]
    })
    triangle.start=i*3
    for(const k of axes){
      const a=triangle[0][k],b=triangle[1][k],d=triangle[2][k]
      const low=Math.floor(Math.min(a,b,d)/cellSize),high=Math.floor(Math.max(a,b,d)/cellSize)
      for(let j=low;j<=high;j++){
        if(!bins[k].has(j))bins[k].set(j,[])
        bins[k].get(j).push(triangle)
      }
    }
  }
  const index={r,angle,s,c,bins,planes:new Map(),walls:new Map(),history:[],clipped:new Map()}
  indexes.set(vertices,index)
  return index
}

export function carveShell(b,vertices,cuts){
  const {s,c,bins,planes,walls,history,clipped}=indexShell(vertices,b.r,b.size==='giant'?0:b.seed)
  const keys=cuts.map(String),removed=new Set(keys)
  // Family snapshots replace the cut list. Reuse work only for an exact
  // prefix, never for a restored save or a new tunnel after regrowth.
  if(history.some((key,i)=>key!==keys[i])){
    clipped.clear()
    walls.clear()
    history.length=0
  }
  const points=[]
  function emit(poly){
    for(let i=2;i<poly.length;i++)for(const [x,y,z] of [poly[0],poly[i-1],poly[i]]){
      points.push((x*c-z*s)/b.r,y/b.r,(x*s+z*c)/b.r)
    }
  }
  const boxes=cuts.map(q=>q.map(n=>n*cellSize))
  for(let i=history.length;i<cuts.length;i++){
    const cell=cuts[i]
    history.push(keys[i])
    const box=boxes[i]
    let slab=bins[0].get(cell[0])??[]
    for(const k of [1,2]){
      const other=bins[k].get(cell[k])??[]
      if(other.length<slab.length)slab=other
    }
    for(const triangle of slab){
      if(axes.some(k=>triangle.every(p=>p[k]<box[k])||triangle.every(p=>p[k]>box[k]+cellSize)))continue
      const pieces=clipped.get(triangle.start)??[triangle]
      const out=[]
      for(const poly of pieces)subtract(poly,box,out)
      clipped.set(triangle.start,out)
    }
  }
  for(const pieces of clipped.values())for(const p of pieces)emit(p)
  const unchanged=vertices.count-3*clipped.size
  const exterior=unchanged+points.length/3
  for(const [index,cell] of cuts.entries())for(const k of axes)for(const side of [-1,1]){
    const neighbor=cell.slice()
    neighbor[k]+=side
    const id=index*6+2*k+Number(side>0)
    if(removed.has(String(neighbor))){walls.delete(id);continue}
    const prior=walls.get(id)
    if(prior){for(const v of prior)points.push(v);continue}
    const plane=boxes[index][k]+(side>0?cellSize:0),key=k+'/'+plane+'/'+side
    if(!planes.has(key))planes.set(key,slice(bins[k].get(neighbor[k])??[],k,plane+side*1e-6))
    const offset=points.length
    wall(planes.get(key),k,plane,side,boxes[index],emit)
    walls.set(id,points.slice(offset))
  }
  const positions=new Float32Array(unchanged*3+points.length)
  let start=0,at=0
  for(const index of [...clipped.keys()].sort((a,b)=>a-b)){
    positions.set(vertices.array.subarray(start,index),at)
    at+=index-start
    start=index+9
  }
  positions.set(vertices.array.subarray(start),at)
  positions.set(points,unchanged*3)
  return {positions,exterior}
}
