// Offline artist's tool. The game never imports TreeGen or meshoptimizer.
// Run as documented in TREES.md with an isolated TreeGen checkout.
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {writeFileSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {deflateRawSync} from 'node:zlib'
import {Vector3 as V,Color,Triangle} from 'three'

const revision='de7c93380248a9ffa7a431aa10d6804c95d64558'
const root=resolve(process.argv[2])
const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim()
if(git('rev-parse','HEAD')!==revision||git('status','--porcelain','--untracked-files=no','src'))
  throw Error('Expected a clean ProcThreeTree '+revision)
const {speciesCatalog,createTree,createMeshLOD,rules}=await import(pathToFileURL(resolve(root,'src/index.js')))
const author=createRequire(resolve(root,'package.json'))
const {MeshoptSimplifier:meshopt}=author('meshoptimizer')
await meshopt.ready

// These are editable choices made in Cloudbreak. Resolve named presets through
// the public authoring API so no TreeGen source or preset tables are needed here.
const recipes={
  oak:['English Oak',{seed:413}],
  spruce:['Norway Spruce',{}],
  coconut:['Coconut Palm',{lean:.19}],
  fanPine:['Japanese Black Pine',{leaf:'#368e98',tips:'#a1f1d5',bark:'#625068',start:.43,spread:.65,bend:.91}],
  kapok:['Kapok',{leaf:'#598337',tips:'#bbcd51',bark:'#96724e',surfaceRoots:.94}],
  beech:['European Beech',{}],birch:['Silver Birch',{}],scotsPine:['Scots Pine',{}],
  sycamore:['American Sycamore',{}],cypress:['Bald Cypress',{}],riverGum:['River Red Gum',{}],
  fir:['Douglas Fir',{}],larch:['European Larch',{}],
  burOak:['Bur Oak',{}],camelThorn:['Camel Thorn',{}],marula:['Marula',{}],
  pohutukawa:['Pōhutukawa',{}],stonePine:['Italian Stone Pine',{}],datePalm:['Canary Island Date Palm',{}],
  fanTree:['Traveller’s Tree',{leaf:'#31769b',tips:'#91d2c9',bark:'#645277'}],
  dragon:["Dragon's Blood Tree",{leaf:'#348e84',tips:'#9ee6ec',bark:'#6c4b69'}],
  willow:['Weeping Willow',{leaf:'#228888',tips:'#79dddf',bark:'#64475c',bend:.72,surfaceRoots:.93}],
  jacaranda:['Jacaranda',{leaf:'#5868a1',tips:'#ebb4fa',bark:'#635067'}],
  cedar:['Deodar Cedar',{leaf:'#347383',tips:'#6dd7b9',bark:'#563e68'}],
  rainbowGum:['Rainbow Eucalyptus',{leaf:'#486c24',tips:'#bfdb65'}],
  fig:['Moreton Bay Fig',{leaf:'#32672d',tips:'#8ccb36',surfaceRoots:.85}],
  banyan:['Indian Banyan',{leaf:'#43842a',tips:'#c3d949',bark:'#805537'}],
  loopRoot:['Loop-root Mangrove',{leaf:'#5c9331',tips:'#d0e74c',bark:'#78563d'}],
  poinciana:['Royal Poinciana',{leaf:'#659121',tips:'#b1d650'}],
  seaGrape:['Sea Grape',{leaf:'#59863a',tips:'#c3d075'}],
  almond:['Indian Almond',{}],breadfruit:['Breadfruit',{}],royalPalm:['Cuban Royal Palm',{}],
}
const keys=Object.keys(recipes)
const palms=new Set(['datePalm','royalPalm','coconut'])
const glow=new Set(['fanPine','fanTree','willow','dragon','cedar','jacaranda'])
const aerial=new Set(['banyan','loopRoot','poinciana'])
const clamp=(x,min=0,max=1)=>Math.max(min,Math.min(max,x))
const quant=x=>Math.round(255*clamp(x))
const frac=x=>x-Math.floor(x)
const encode=b=>deflateRawSync(b,{level:8}).toString('base64')
const sum=b=>createHash('sha256').update(b).digest('hex')
const patchTile=keys.length*2
if(patchTile>=72)throw Error('Tree atlas full')
// Linear albedo is reconstructed from four 4-bit channels. Two texture
// cells per species keep crowns and bark distinct in a single draw.
const tiles=[]
function tile(paint){
  const raw=Buffer.alloc(128*128*2)
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
    const rgba=paint(x,y)
    const q=i=>Math.round(15*clamp(rgba[i]))
    raw.writeUInt16LE(q(0)|q(1)<<4|q(2)<<8|q(3)<<12,(y*128+x)*2)
  }
  return encode(raw)
}
function bakeMap(o,bark){
  const {data,width,height}=o.material.map.image
  return tile((x,y)=>{
    const u=bark?frac(x/128*3):x/128,v=bark?frac(y/128*2):y/128
    const i=4*(Math.floor(v*height)*width+Math.floor(u*width))
    return [data[i]/255,data[i+1]/255,data[i+2]/255,bark?1:data[i+3]/255]
  })
}
// Distant leaves are clumps made of many small, ragged sprays. Use the
// actual reduced crown's centres and extents to place these patches.
function clusterTexture(){
  const a=Array.from({length:138},(_,i)=>{
    const r=Math.sqrt(i/138)*.82
    return [r*Math.cos(i*2.4),r*Math.sin(i*2.4),.093+.049*Math.sin(i*4)]
  })
  return tile((x,y)=>{
    let v=0
    for(const [cx,cy,r] of a){
      const dx=x/64-1-cx,dy=y/64-1-cy
      if(dx*dx+dy*dy*1.82<r*r)v=.87+.13*Math.sin(60*cx+25*cy)
    }
    return [v,v,v,v?1:0]
  })
}
function warp(key,p,form){
  const y=clamp(p.y)
  if(glow.has(key)){
    const twist=(form?-.92:1.1)*y
    p.applyAxisAngle(new V(0,1,0),twist)
    p.x+=Math.sin(7.1*y)*(.045+.05*form)
  }
  if(key==='coconut')p.x+=(form?-.045:.125)*(1-Math.cos(2*Math.PI*y))*.5
  return p
}
function sourceVertices(key,mesh,h,form){
  const a=mesh.geometry.attributes,leaf=mesh.name==='leaf'
  const vertices=[]
  for(let i=0;i<a.position.count;i++){
    const p=warp(key,new V().fromBufferAttribute(a.position,i).divideScalar(h),form)
    const n=new V().fromBufferAttribute(a.normal,i).normalize()
    const c=new V().fromBufferAttribute(a.color,i)
    const y=clamp(p.y),w=a.wind?.getX(i)??0
    const wind=clamp((leaf?.26*w+.74*y*y:y*y*.74)*Math.min(1,y*5))
    let u=a.uv.getX(i),v=a.uv.getY(i)
    if(!leaf){u=frac(u/3);v=frac(v/8)}
    if(glow.has(key))n.applyAxisAngle(new V(0,1,0),(form?-.92:1.1)*y)
    if(leaf)c.multiplyScalar(1.32+.25*y)
    else c.multiplyScalar(1.17)
    vertices.push({p,n,c,u,v,wind,leaf})
  }
  return vertices
}
function simplify(mesh,v,budget){
  const idx=Uint32Array.from(mesh.geometry.index.array)
  const [index]=idx.length<=3*budget?[idx]:meshopt.simplify(idx,mesh.geometry.attributes.position.array,3,budget*3,.65,['Prune'])
  const [remap,count]=meshopt.compactMesh(index),points=new Array(count)
  remap.forEach((j,i)=>{if(j<count)points[j]=v[i]})
  return {points,index}
}

// A reduced branch can end short of its leaf spray. Start at the biggest
// unsupported gap, then let nearby leaves fork from the new twig. Measure
// against the bark surface, not just the remaining, widely spaced vertices.
function connectTips(g){
  const faces=[],tips=[]
  for(let i=0;i<g.index.length;i+=3){
    const a=g.points[g.index[i]],b=g.points[g.index[i+1]],c=g.points[g.index[i+2]]
    const tri=new Triangle(a.p,b.p,c.p)
    // Tiny slivers left after an edge collapse often disappear against
    // the sky. The support must itself be thick enough to read as wood.
    const longest=Math.max(a.p.distanceTo(b.p),b.p.distanceTo(c.p),c.p.distanceTo(a.p))
    if(2*tri.getArea()>.00045*longest)faces.push({tri,a,b,c,...box([a,b,c])})
  }
  const q=new V(),weights=new V()
  for(let i=0;i<g.cards.length;i+=4){
    const [a,b,c,d]=g.cards.slice(i,i+4)
    // The stem enters the opaque portion of the leaf just above its base.
    const p=a.p.clone().lerp(b.p,.5).lerp(q.copy(c.p).lerp(d.p,.5),.16)
    const tip={p,wind:.84*a.wind+.16*c.wind,dist:Infinity}
    for(const {tri,min,max,a,b,c} of faces){
      const r=tip.dist
      if(min.x>p.x+r||max.x<p.x-r||min.y>p.y+r||max.y<p.y-r||min.z>p.z+r||max.z<p.z-r)continue
      tri.closestPointToPoint(p,q)
      const dist=q.distanceTo(p)
      if(dist>=tip.dist)continue
      tip.dist=dist
      if(dist<.025)break
      tri.getBarycoord(q,weights)
      tip.base=q.clone();tip.color=a.c
      tip.start=weights.x*a.wind+weights.y*b.wind+weights.z*c.wind
    }
    if(tip.base&&tip.dist>=.025)tips.push(tip)
  }
  let count=0
  while(count<120){
    let end
    for(const tip of tips)if(tip.dist>=.025&&(!end||tip.dist>end.dist))end=tip
    if(!end)break
    const {p,base,dist,start,wind,color}=end
    const axis=p.clone().sub(base).normalize()
    const x=new V(Math.abs(axis.y)>.95?1:0,1,0).cross(axis).normalize()
    const y=new V().crossVectors(axis,x)
    const first=g.points.length
    for(let j=0;j<6;j++){
      const angle=j*2*Math.PI/3
      const n=x.clone().multiplyScalar(Math.cos(angle)).addScaledVector(y,Math.sin(angle))
      const pos=j<3?base.clone().addScaledVector(axis,-.0015):p.clone()
      pos.addScaledVector(n,j<3?Math.min(.0037,.002+.014*dist):.0013)
      g.points.push({p:pos,n,c:color,u:.3+.1*(j%3),v:j<3?.3:.8,wind:j<3?start:wind,leaf:false})
    }
    for(let j=0;j<3;j++){
      const a=first+j,b=first+(j+1)%3
      g.index.push(a,b,a+3,b,b+3,a+3)
    }
    count++
    for(const tip of tips){
      if(tip.dist<.025)continue
      const t=clamp(q.copy(tip.p).sub(base).dot(axis)/dist)
      const gap=q.copy(base).lerp(p,t).distanceTo(tip.p)
      if(gap>=tip.dist)continue
      tip.dist=gap;tip.base=q.clone();tip.start=start+(wind-start)*t;tip.color=color
    }
  }
  return count
}

// The representative colour is mask-weighted so thin needles are not
// washed out by the texture padding.
function palette(mesh){
  const {data}=mesh.material.map.image
  const c=new V(),color=new Color()
  let weight=0
  for(let i=0;i<data.length;i+=4){
    if(!data[i+3])continue
    color.setRGB(data[i]/255,data[i+1]/255,data[i+2]/255,'srgb')
    c.x+=color.r*data[i+3];c.y+=color.g*data[i+3];c.z+=color.b*data[i+3]
    weight+=data[i+3]
  }
  return c.divideScalar(weight||1)
}
function quad(g,p,x,y,c,n,tile=patchTile){
  const i=g.points.length
  for(const b of [-1,1])for(const a of [-1,1]){
    const q=p.clone().addScaledVector(x,a).addScaledVector(y,b)
    g.points.push({p:q,n,c,u:.5+.49*a,v:.5+.49*b,wind:clamp(q.y*q.y*.74),leaf:true,tile})
  }
  g.index.push(i,i+1,i+3,i,i+3,i+2)
}
function box(group){
  const min=new V(Infinity,Infinity,Infinity),max=min.clone().negate()
  for(const v of group){min.min(v.p);max.max(v.p)}
  const size=max.clone().sub(min)
  return {min,max,size}
}
function groups(g,leaves,count,albedo){
  const stack=[leaves.slice()]
  while(stack.length<count){
    const half=stack.shift()
    if(half.length<6)break
    const {size}=box(half)
    const axis=size.y>size.x&&size.y>size.z?'y':size.x>size.z?'x':'z'
    half.sort((a,b)=>a.p[axis]-b.p[axis])
    const mid=Math.floor(half.length/2)
    stack.push(half.slice(0,mid),half.slice(mid))
  }
  for(let i=0;i<stack.length;i++){
    const group=stack[i],{min,max,size}=box(group)
    const c=new V(),n=new V(0,group.length*.6,0),p=new V()
    for(const pt of group){c.add(pt.c);n.add(pt.n);p.add(pt.p)}
    p.divideScalar(group.length)
    c.multiply(albedo).multiplyScalar(1.39/group.length)
    n.normalize()
    const angle=i*2.4
    // Each spatial cluster has multiple intersecting planes. Keep the
    // horizontal plane for flyovers and tilt each local cluster differently.
    for(let j=0;j<3;j++){
      const a=angle+j*2.094
      const x=new V(Math.cos(a),0,Math.sin(a)),y=new V(-Math.sin(a),0,Math.cos(a))
      y.y=j===0?.14:j===1?1.7:-2
      y.normalize()
      const radius=Math.max(size.x,size.z,size.y)
      const extent=v=>v.multiplyScalar(.46*Math.hypot(v.x*size.x,v.y*size.y,v.z*size.z)+radius*.025)
      quad(g,p,extent(x),extent(y),c,n)
    }
  }
}
function accents(g,key,leaves,level){
  if(!(glow.has(key)||aerial.has(key))||level===2)return
  const h=level===0?9:3
  const color=glow.has(key)?new V(.63,.15,1.12):new V(.84,.096,.018)
  const roots=[]
  for(let i=8;i<leaves.length&&roots.length<(level?7:18);i+=41){
    const p=leaves[i].p
    if(p.y<.33||p.y>.89||Math.hypot(p.x,p.z)<.2||roots.some(q=>q.distanceTo(p)<.13))continue
    roots.push(p)
    const len=.07+.12*frac(7.52*i)
    for(let k=0;k<h;k++){
      const t=(k+.5)/h,r=(.006+.01*(1-t))*(level?1.45:1)
      const pos=p.clone().add(new V(.006*Math.cos(8*t),-t*len,.006*Math.sin(9*t)))
      const x=new V(Math.cos(k*2.41),0,Math.sin(k*2.41)).multiplyScalar(r)
      quad(g,pos,x,new V(0,len/h,0),color,new V(0,1,0))
    }
  }
}
// Keep the branch layout intact. The far shape uses the same bark mesh
// simplified to broad branches, with cards clustered by their actual positions.
function levelMesh(model,key,h,form,level){
  const [bark,leaf]=model.children
  const v=sourceVertices(key,bark,h,form)
  const w=simplify(bark,v,[3900,330,48][level])
  const g={points:w.points,index:[...w.index]}
  const f=sourceVertices(key,leaf,h,form)
  if(level===0||key==='fanTree'&&level===1){
    const off=g.points.length
    const idx=leaf.geometry.index.array,order=[0,1,3,0,3,2]
    if(f.length%4===0&&idx.length===f.length*1.5&&idx.every((v,i)=>v===4*Math.floor(i/6)+order[i%6])){
      g.cards=f
    }else{
      for(const p of f)g.points.push(p)
      for(const i of idx)g.index.push(i+off)
    }
  }else if(palms.has(key)){
    // A palm's narrow leaflets must stay on the rachis. Keep the real
    // shape of the frond and reduce ranks instead of clustering the crown.
    const step=Math.max(1,Math.ceil(f.length/(level===1?1650:205)))
    for(let j=0;j+3<f.length;j+=step*4){
      const i=g.points.length
      for(let k=0;k<4;k+=2){
        const a=f[j+k],b=f[j+k+1]
        const dir=b.p.clone().sub(a.p).multiplyScalar(.4*step)
        a.p.sub(dir);b.p.add(dir)
        g.points.push(a,b)
      }
      g.index.push(i,i+1,i+3,i,i+3,i+2)
    }
  }else groups(g,f,level===1?122:14,palette(leaf))
  if(level===0&&g.cards&&!palms.has(key)&&key!=='fanTree'&&key!=='willow'){
    g.barkCount=g.points.length
    g.twigs=connectTips(g)
  }
  accents(g,key,f,level)
  return g
}
// Store independent attribute streams so repeated card UVs, triangle patterns
// and consecutive vertices compress well. Fixed-point unit height keeps the
// precision of even a 30 m tree around a millimetre.
function tint(v){
  const q=(x,n)=>Math.round(n*Math.sqrt(clamp(x/2)))
  return q(v.x,31)|q(v.y,63)<<5|q(v.z,31)<<11
}
// Reduced leaf quads have repeated topology, UV patterns and normals. Encode
// the corner, three short edge vectors and common attributes only once.
function cards(points,tile){
  const b=Buffer.alloc(3+points.length/4*28)
  b.writeUInt16LE(points.length/4);b[2]=tile
  let o=3
  for(let i=0;i<points.length;i+=4){
    const a=points[i],r=points[i+1],t=points[i+2],q=points[i+3]
    for(const x of a.p){b.writeInt16LE(Math.round(x*16384),o);o+=2}
    const dirs=[r.p.clone().sub(a.p),t.p.clone().sub(a.p),q.p.clone().sub(t.p)]
    for(const d of dirs){
      const s=clamp(Math.ceil(Math.max(Math.abs(d.x),Math.abs(d.y),Math.abs(d.z))*1024),1,255)
      b[o++]=s
      for(const x of d)b[o++]=Math.round(clamp(x*1024/s,-1,1)*127)+127
    }
    const n=a.n.clone().add(r.n).add(t.n).add(q.n).normalize()
    n.divideScalar(Math.abs(n.x)+Math.abs(n.y)+Math.abs(n.z)||1)
    b[o++]=quant(.5+.5*(n.z<0?Math.sign(n.x)*(1-Math.abs(n.y)):n.x))
    b[o++]=quant(.5+.5*(n.z<0?Math.sign(n.y)*(1-Math.abs(n.x)):n.y))
    b.writeUInt16LE(tint(a.c.clone().add(r.c).add(t.c).add(q.c).multiplyScalar(.25)),o);o+=2
    b[o++]=quant(a.u);b[o++]=quant(r.u);b[o++]=quant(a.v);b[o++]=quant(t.v)
    b[o++]=quant(a.wind);b[o++]=quant(t.wind)
  }
  return b
}
function pack(g,tile){
  const k=g.points.length,m=g.index.length
  if(k+(g.cards?.length??0)>65535||m%3)throw Error('Mesh exceeds packed limits '+k)
  const b=Buffer.alloc(6+14*k+2*m)
  b.writeUInt16LE(k);b.writeUInt32LE(m,2)
  let offset=6
  const row=f=>{
    for(const v of g.points)b[offset++]=f(v)
  }
  for(const axis of ['x','y','z']){
    for(const v of g.points)b.writeInt16LE(Math.round(v.p[axis]*16384),offset),offset+=2
  }
  for(const axis of ['x','y','z'])row(v=>quant(.5+.5*v.n[axis]))
  for(const v of g.points){
    b.writeUInt16LE(tint(v.c),offset)
    offset+=2
  }
  row(v=>quant(v.u));row(v=>quant(v.v));row(v=>v.tile??(tile+(v.leaf?0:keys.length)))
  // A normalized wind coordinate for each vertex. Wood stays anchored at soil level.
  const winds=Buffer.from(g.points.map(v=>quant(v.wind)))
  let prev=0
  for(const i of g.index){b.writeUInt16LE((i-prev)&65535,offset);offset+=2;prev=i}
  return encode(Buffer.concat([b,winds,cards(g.cards??[],tile)]))
}

function bake(key,form){
  const [species,edits]=recipes[key]
  const preset=speciesCatalog.find(t=>t.name===species&&t.isTree)
  if(!preset)throw Error('Missing tree recipe '+species)
  const p=rules({species,...edits})
  const input={species,resolution:128,detail:'balanced',surfaceRoots:.68,...edits}
  if(form)Object.assign(input,{seed:p.seed+42013,spread:p.spread*1.08,bend:p.bend*1.12,lean:p.lean-.055,start:p.start*.91})
  const t=createTree(input)
  const source=t.children[1].geometry.attributes.position.count
  const factor=key==='datePalm'?.016:palms.has(key)?.10:clamp(.042*150000/source,.024,.051)
  const model=createMeshLOD(t,factor)
  const tile=keys.indexOf(key)
  if(form===0){
    tiles[tile]=bakeMap(model.children[1],false)
    tiles[tile+keys.length]=bakeMap(model.children[0],true)
  }
  const h=t.bounds.max.y
  const fronds=palms.has(key)||key==='fanTree'?createMeshLOD(t,.000025):undefined
  const meshes=[0,1,2].map(level=>levelMesh(level&&fronds?fronds:model,key,h,form,level))
  if(fronds)fronds.dispose()
  // A connecting stem cannot resize the crown or either lower level.
  const near=meshes[0]
  const natural=near.points.slice()
  if(near.twigs)natural.splice(near.barkCount,6*near.twigs)
  const {min,max}=box(natural.concat(near.cards??[]))
  const top=max.y
  min.y=0
  for(const g of meshes)for(const pt of g.points.concat(g.cards??[]))pt.p.clamp(min,max).divideScalar(top)
  const packed=meshes.map(g=>pack(g,tile))
  const counts=meshes.map(g=>g.index.length/3+(g.cards?.length??0)/2)
  const meta={key,form,species,id:preset.id,seed:t.recipe.seed,input,metres:h*top,factor,counts,twigs:meshes[0].twigs??0,sha256:sum(packed.join(''))}
  console.log(key,form,t.stats.triangles,'>',counts.join('/'),Math.round(packed.join('').length/1024)+'KiB')
  model.dispose();t.dispose()
  return {packed,meta}
}
const tips=process.argv.includes('--tips')
const pilot=tips||process.argv.includes('--pilot')
const catalogue={},notes=[]
for(const key of tips?['pohutukawa','beech']:pilot?keys.slice(0,5):keys){
  catalogue[key]=[]
  for(let form=0;form<2;form++){
    const {packed,meta}=bake(key,form)
    catalogue[key].push(packed);notes.push(meta)
  }
}
tiles[patchTile]=clusterTexture()
const header='// Generated by tools/bake-trees.mjs using TreeGen '+revision+'. See THIRD-PARTY-NOTICES.txt.\n'
const out=header+'/** @type {Record<string,string[][]>} */\nexport const crowns='+JSON.stringify(catalogue,null,1)+'\nexport const tiles='+JSON.stringify(tiles,null,1)+'\n'
const name=pilot?'pilot-trees.js':'../src/tree-bank.js'
writeFileSync(pilot?resolve(dirname(root),name):new URL(name,import.meta.url),out)
writeFileSync(resolve(dirname(root),pilot?'pilot.json':'trees.json'),JSON.stringify({revision,sha256:sum(out),notes},null,2)+'\n')
