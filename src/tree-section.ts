import * as T from 'three'
import {treeModel,treeVariants} from './tree-models'
import type {ForestTree} from './forest'
import {stumpHeight} from './prospect'

export const rootSink=(h:number)=>Math.min(.34,.014*h)
type Edge=[number,number]

// Cut the baked mesh once, on the same plane as the cutter's hot band.
// Interpolate every attribute at the seam, including the bark atlas UVs.
// Keep the original crown vertices indexed and discard them entirely when
// loading an old stump outside its falling interval.
export function treeSection(tree:ForestTree,falling:boolean){
  const model=treeModel(tree.species,tree.seed%treeVariants(tree.species),0)
  const p=model.attributes.position,indices=model.index!.array
  const plane=(stumpHeight+rootSink(tree.height))/tree.height
  const cuts:{a:number,b:number,t:number}[]=[],edges:Edge[]=[]
  const lower:number[]=[],upper:number[]=[]
  function face(a:number,b:number,c:number){
    const low:number[]=[],high:number[]=[],edge:number[]=[]
    for(const [i,j] of [[a,b],[b,c],[c,a]]){
      const y=p.getY(i),next=p.getY(j)
      ;(y<plane?low:high).push(i)
      if((y<plane)===(next<plane))continue
      const id=p.count+cuts.length
      cuts.push({a:i,b:j,t:(plane-y)/(next-y)})
      low.push(id);high.push(id);edge.push(id)
    }
    if(edge.length===2&&!model.attributes.uv.getX(a))edges.push([edge[0],edge[1]])
    for(let n=2;n<low.length;n++)lower.push(low[0],low[n-1],low[n])
    if(falling)for(let n=2;n<high.length;n++)upper.push(high[0],high[n-1],high[n])
  }
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2]
    if(p.getY(a)>=plane&&p.getY(b)>=plane&&p.getY(c)>=plane){
      if(falling)upper.push(a,b,c)
    }else face(a,b,c)
  }
  const stump=new T.BufferGeometry(),map=new Map<number,number>()
  stump.userData.treeSurface=true
  stump.setIndex(lower.map(i=>{
    if(!map.has(i))map.set(i,map.size)
    return map.get(i)!
  }))
  for(const [name,attribute] of Object.entries(model.attributes)){
    const size=attribute.itemSize,source=attribute.array
    const seam=new Float32Array(cuts.length*size)
    for(let i=0;i<cuts.length;i++){
      const {a,b,t}=cuts[i]
      for(let j=0;j<size;j++)seam[i*size+j]=(1-t)*source[a*size+j]+t*source[b*size+j]
    }
    const base=new Float32Array(map.size*size)
    for(const [id,index] of map){
      const original=id<p.count,offset=(original?id:id-p.count)*size
      for(let j=0;j<size;j++)base[index*size+j]=(original?source:seam)[offset+j]
    }
    stump.setAttribute(name,new T.BufferAttribute(base,size))
    if(falling){
      const full=new Float32Array(source.length+seam.length)
      full.set(source);full.set(seam,source.length)
      model.setAttribute(name,new T.BufferAttribute(full,size))
    }
  }
  if(falling)model.setIndex(upper)
  const rim=edges.map(([i,j]):Edge=>[map.get(i)!,map.get(j)!])
  return {stump,crown:falling?model:undefined,cap:endGrain(stump.attributes.position,rim)}
}

// A banyan or mangrove may have several disjoint roots at cut height.
// Weld texture seams in the cross-section only, then give each stem its
// own pith, dark annual growth rings and scorched outer edge.
function endGrain(points:T.BufferGeometry['attributes'][string],edges:Edge[]){
  const components=new Map<string,Set<number>>()
  const key=(v:number)=>Math.round(points.getX(v)*1e6)+','+Math.round(points.getZ(v)*1e6)
  for(const [a,b] of edges){
    const group=components.get(key(a))??new Set<number>(),other=components.get(key(b))
    if(other&&other!==group)for(const v of other){group.add(v);components.set(key(v),group)}
    group.add(a);group.add(b)
    components.set(key(a),group);components.set(key(b),group)
  }
  const centres=new Map<Set<number>,T.Vector3>()
  for(const group of new Set(components.values())){
    const centre=new T.Vector3()
    for(const v of group){centre.x+=points.getX(v);centre.z+=points.getZ(v)}
    centres.set(group,centre.multiplyScalar(1/group.size))
  }
  const xyz:number[]=[],colour:number[]=[]
  const rings=[0,.07,.17,.21,.36,.4,.54,.58,.73,.76,.87,.93,1]
  for(const [a,b] of edges){
    const c=centres.get(components.get(key(a))!)!
    for(let i=1;i<rings.length;i++){
      const tone=i===12?.16:i===11?.54:i%2===1?1.18:1.81
      function vertex(v:number,r:number){
        const x=points.getX(v)-c.x,z=points.getZ(v)-c.z
        const f=r+.028*Math.sin(5*Math.atan2(x,z)+r)*Math.sin(Math.PI*r)
        xyz.push(c.x+x*f,points.getY(v),c.z+z*f)
        colour.push(tone,tone,tone)
      }
      const u=rings[i-1],v=rings[i]
      vertex(a,u);vertex(b,u);vertex(a,v)
      vertex(a,v);vertex(b,u);vertex(b,v)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colour,3))
  g.computeVertexNormals()
  return g
}
