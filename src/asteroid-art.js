import * as T from 'three'
import {sequence,slot,ramp,faceAt} from './asteroids.js'
import {rampEdge} from './giant-rock.js'
import {stoneGeometry,giantGeometry,drilledShell} from './asteroid-contact.js'
import {minerals} from './relief.js'
import {fracturedStone} from './asteroid-vein.js'

const V=T.Vector3
function stoneMap(){
  const {field,seam}=minerals(),n=256,rgba=new Uint8Array(4*n*n)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=x/n,v=y/n,a=u+.05*field(u,v,8,2),b=v+.05*field(u,v,8,3)
    const crack=Math.exp(-seam(a,b,8)*25)
    const h=90+96*field(a,b,16,5)+68*field(a,b,128,6)-76*crack
    rgba.set([h,h,h,255],(x+y*n)*4)
  }
  const map=new T.DataTexture(rgba,n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true;map.needsUpdate=true
  return map
}
// Angular faces, bands of exposed strata and thin metallic inclusions. Keep
// terrain variation in colour on landable faces so the floor never swims.
function finish(geo,seed,giant){
  geo.computeVertexNormals()
  const tint=new T.Color(),p=geo.getAttribute('position'),colors=[],uv=[]
  let facet=1
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    // Weathering continues across the low ridges where a ship can land.
    // Sample the whole facet so adjacent triangles sharing a corner differ.
    if(giant&&!(i%3)){
      const u=x+p.getX(i+1)+p.getX(i+2),v=z+p.getZ(i+1)+p.getZ(i+2)
      const layer=Math.sin(24*u+17*v+4*Math.sin(8*v+seed)+7*y)
      facet=.81+.15*layer+.13*Math.sin(98*u-32*v+seed)
    }
    const fold=y+.11*x+.044*Math.sin(9*x+6*z+seed)+.033*Math.cos(13*z-3*y)
    const band=Math.sin((x+z)*5+seed)+Math.sin(fold*21+seed)
    const light=.94+.084*band+.052*Math.sin(57*x-32*z+seed)+.06*Math.cos(16*x-33*y)
    const cavern=giant&&Math.abs(z)<=.093&&y>=slot.bed-.001&&y<.446&&x>=.029&&x<.68
    tint.setHex(cavern?0x719397:0xa4a2ab)
    if(!cavern)tint.lerp(oxide,T.MathUtils.smoothstep(band,.48,1.96)*.66)
    tint.multiplyScalar(Math.max(.22,light)*facet)
    colors.push(tint.r,tint.g,tint.b)
    const k=giant?11:1.7
    uv.push((x+.53*y)*k,(z+.76*y)*k)
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  return giant?rockProjection(geo):geo
}
// Project each triangle onto its broadest plane. One fixed oblique
// projection smears the grain into long streaks on vertical faces.
function rockProjection(geo){
  const {position:p,normal:n,uv}=geo.attributes
  for(let i=0;i<p.count;i+=3){
    const x=Math.abs(n.getX(i)),y=Math.abs(n.getY(i)),z=Math.abs(n.getZ(i))
    for(let j=i;j<i+3;j++){
      const u=x>y&&x>z?p.getZ(j):p.getX(j),v=y>=x&&y>=z?p.getZ(j):p.getY(j)
      uv.setXY(j,11*u,11*v)
    }
  }
  return geo
}
const oxide=new T.Color(0xc39474)
// Broken fragments share the host's facets and flecks. The ore colour
// comes from the instance, leaving the same three meshes reusable.
function nugget(seed){
  const geo=new T.IcosahedronGeometry(1,2),p=geo.attributes.position,tones=[]
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const split=Math.sin(x*5+y*3+seed)+.55*Math.sin(z*7-x*3)
    const r=.91+.1*split+.08*Math.sin(13*y-5*x+8*z)
    p.setXYZ(i,x*r,y*r*.77,z*r*.86)
    const lode=1-T.MathUtils.smoothstep(Math.abs(split),.15,.82)
    const bright=.24+2.6*lode+.35*Math.abs(Math.cos(8*x-6*z))
    tones.push(bright,bright,bright)
  }
  geo.computeVertexNormals()
  geo.setAttribute('color',new T.Float32BufferAttribute(tones,3))
  return geo
}
export const stone=(seed,lite)=>finish(stoneGeometry(seed,lite),seed,false)
export const giantStone=(seed=0)=>finish(giantGeometry(seed),12+seed%4,true)
export function orbitalArt(scene){
  const root=new T.Group()
  root.name='Orbital mining';scene.add(root)
  const batches=[]
  const make=(geo,mat,max)=>{
    const mesh=new T.InstancedMesh(geo,mat,max)
    mesh.count=0;mesh.frustumCulled=false
    // Instances are authored in orbital coordinates. Their initially empty
    // bounds would otherwise place the whole batch on the planet's surface.
    mesh.userData.orbital=true
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    root.add(mesh);batches.push(mesh)
    return mesh
  }
  const rock=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.89,metalness:.13,
    emissive:0x161726,fog:false,map:stoneMap()})
  rock.userData.surface=34
  const big=Array.from({length:4},(_,k)=>make(giantStone(k),rock,16))
  const shapes=Array.from({length:8},(_,i)=>make(stone(i%4,i>=4),rock,96))
  const lit=new T.MeshBasicMaterial({fog:false,toneMapped:false})
  const shard=make(new T.OctahedronGeometry(1),lit,1152)
  const crystal=make(new T.CylinderGeometry(.12,.65,1.8,5,1),new T.MeshStandardMaterial({
    roughness:.21,metalness:.32,flatShading:true,emissive:0x373157,fog:false}),1024)
  const crags=make(stone(17,true),rock,350)
  const mineral=new T.MeshStandardMaterial({roughness:.48,metalness:.27,flatShading:true,
    vertexColors:true,emissive:0x21191a,fog:false})
  const chunks=[2,5,11].map(seed=>make(nugget(seed),mineral,384))
  const streak=make(new T.CylinderGeometry(1,1,1,8),lit,192)
  const coil=make(new T.TorusGeometry(1,.038,6,32),lit,64)
  const aura=make(new T.CylinderGeometry(1,1,1,8),new T.MeshBasicMaterial({transparent:true,opacity:.2,
    blending:T.AdditiveBlending,depthWrite:false,fog:false}),48)
  const cursor=new T.Object3D(),color=new T.Color(),up=new V(0,1,0),axis=new V()
  // The compatibility renderer compiles empty batches during warm-up.
  // Declare the tint attribute now so the first ore is not drawn white.
  for(const batch of [...chunks,shard,crystal,streak,coil,aura]){
    batch.setColorAt(0,color)
    batch.instanceColor.setUsage(T.DynamicDrawUsage)
  }
  const put=(batch,at,x,y,z,c,orient)=>{
    if(batch.count>=batch.instanceMatrix.count)return
    cursor.position.copy(at);cursor.scale.set(x,y,z)
    cursor.quaternion.identity()
    if(orient)orient(cursor)
    cursor.updateMatrix()
    if(c!==undefined)batch.setColorAt(batch.count,color.setHex(c))
    batch.setMatrixAt(batch.count++,cursor.matrix)
  }
  const shaft=(batch,a,b,r,c)=>{
    axis.subVectors(b,a)
    const len=axis.length()
    if(len>.01)put(batch,new V().lerpVectors(a,b,.5),r,len,r,c,o=>o.quaternion.setFromUnitVectors(up,axis.normalize()))
  }
  const burst=[]
  const faults=new Map()
  function remove(id,f){
    root.remove(f.mesh)
    f.mesh.geometry.dispose()
    faults.delete(id)
  }
  return {
    reset(){
      burst.length=0;root.visible=false
      for(const [id,f] of faults)remove(id,f)
    },
    begin(){
      root.visible=true
      for(const f of faults.values())f.used=false
      for(const m of batches)m.count=0
    },
    body(b,d,site,ore){
      const giant=b.size==='giant',k=b.seed%4
      const face=faceAt(b,site),cuts=site?.cuts?.length||0
      let f=faults.get(b.id)
      if((face||cuts)&&d-b.r<(f?1050:900)){
        const spent=!!(site.mask&1)
        const stamp=JSON.stringify([site.offset??site.face,site.cuts])
        if(!f||f.spent!==spent||f.stamp!==stamp){
          if(f)remove(b.id,f)
          let shell=(giant?big[k]:shapes[k]).geometry
          if(cuts){
            const {vertices,exterior}=drilledShell(b,site.cuts)
            shell=finish(new T.BufferGeometry().setAttribute('position',vertices),giant?12+k:k,giant)
            const tone=shell.attributes.color
            for(let i=exterior;i<tone.count;i++)tone.setXYZ(i,tone.getX(i)*.78,tone.getY(i)*.68,tone.getZ(i)*.59)
          }
          const {geo,anchor}=face?fracturedStone(shell,b,face,ore,spent):{geo:shell}
          if(giant&&face)rockProjection(geo)
          if(cuts&&face)shell.dispose()
          const mesh=new T.Mesh(geo,rock)
          mesh.name='Fractured asteroid '+b.id
          mesh.userData.orbital=true
          mesh.position.copy(b)
          mesh.scale.setScalar(b.r)
          if(!giant)mesh.rotation.y=b.seed
          root.add(mesh)
          f={mesh,anchor,spent,stamp,offset:anchor?.clone().sub(b)}
          faults.set(b.id,f)
        }
        f.mesh.position.copy(b)
        f.anchor?.copy(f.offset).add(b)
        f.used=true
      }else put(giant?big[k]:shapes[k+(d>b.r*17?4:0)],b,b.r,b.r,b.r,undefined,giant?null:o=>o.rotation.y=b.seed)
      if(giant&&d<1600){
        const rnd=sequence(b.seed)
        for(const side of [-1,1])for(let j=0;j<55;j++){
          const u=slot.back+(slot.lip-slot.back)*rnd(),h=rnd(),r=b.r*(.004+.016*rnd())
          // Shallow broken rock and small stalactites around the vault edges.
          const p=new V(b.x+b.r*u,b.y+b.r*(slot.bed+.094*h),b.z+side*b.r*(slot.half+.004))
          if(j<19){p.x=b.x+b.r*(slot.back-.007);p.z=b.z+b.r*(rnd()-.5)*.19}
          put(crags,p,r,r*(1.1+2*rnd()),r,undefined,o=>o.rotation.set(.14*rnd(),rnd()*3,.19*rnd()))
        }
        for(const side of [-1,1])for(let i=0;i<=12;i++){
          const u=slot.back+.05*i
          const p=new V(b.x+b.r*u,b.y+b.r*ramp(u)+.8,b.z+b.r*(rampEdge(u,side)-side*.008))
          put(shard,p,.55,1.15,.55,i%3?0x8ddedd:0xffd58b)
        }
      }
    },
    split(b,age,reduced){
      // Debris between the separating bodies conveys their original
      // volume. Use the shared simulation clock, also for a late join.
      const giant=b.size==='giant',random=sequence(b.seed+293)
      const fade=1-T.MathUtils.smoothstep(age,1.1,3.3)
      for(let j=0;j<(giant?86:36);j++){
        const angle=random()*Math.PI*2,r=.22+.62*random(),h=(random()-.58)*.88
        const speed=.05+.24*random()
        const at=new V(Math.cos(angle)*r,h,Math.sin(angle)*r).multiplyScalar(b.r*(.74+speed*age)).add(b)
        const size=b.r*(.009+.041*random())*fade
        put(crags,at,size*1.4,size*.8,size,undefined,o=>o.rotation.set(angle+age,.4*j-age*1.7,age))
        if(!reduced&&age<1.3&&j%3===0){
          const hot=size*.34*(1-age/1.3)
          put(shard,at,hot,hot*1.4,hot,j%2?0xffb374:0xffddac,o=>o.rotation.set(age,j*3,j))
        }
      }
    },
    anchor(id){return faults.get(id)?.anchor},
    fragment(at,r,time,c,n){
      const t=time*(.31+.026*n)+n*2.4
      put(chunks[n%3],at,r,r,r,c,o=>o.rotation.set(t,t*.7,n+t*.43))
    },
    gem(at,r,c){
      for(let i=0;i<9;i++){
        const turn=i*2.4
        const p=new V().copy(at).add(new V(Math.cos(turn)*r*.53,.23*r*Math.sin(i*5),Math.sin(turn)*r*.53))
        const h=r*(.93+.36*Math.sin(i))
        put(crystal,p,r*.68,h,r*.68,i%4===0?0xffeabd:c,o=>o.rotation.set(Math.sin(turn),turn,Math.cos(turn)))
        put(shard,p,r*.18,h*.78,r*.18,i%4===0?0xfff4cf:c,o=>o.rotation.set(Math.sin(turn),turn,Math.cos(turn)))
      }
    },
    beam(a,b,r,t){
      shaft(streak,a,b,r,0xc7ffff);shaft(aura,a,b,r*3.8,0x48faff)
      put(coil,b,r*6,r*6,r*6,0x69efff,o=>o.lookAt(a))
      const q=new V().lerpVectors(b,a,t%1)
      put(coil,q,r*3,r*3,r*3,0xffffff,o=>o.lookAt(a))
    },
    hit(at,time,heavy){
      if(burst.length>=10)burst.shift()
      burst.push({at,time,heavy})
    },
    end(now,reduced){
      for(const [id,f] of faults)if(!f.used)remove(id,f)
      for(let i=burst.length-1;i>=0;i--){
        const {at,time,heavy}=burst[i],t=(now-time)*.001
        if(t>1.24){burst.splice(i,1);continue}
        const rng=sequence(43)
        for(let j=0;j<(reduced?9:30);j++){
          const speed=8+23*rng()
          const p=new V(rng()-.5,rng()-.5,rng()-.5).normalize().multiplyScalar(speed*t).add(at)
          const s=(1-t/1.24)*(heavy?1.38:.8)
          put(shard,p,s*.52,s*1.73,s*.52,j%2?0xf9bd83:0xc0f6fd,o=>o.rotation.set(t+j,2*j,t*3))
        }
      }
      for(const m of batches)if(m.count){
        m.instanceMatrix.needsUpdate=true
        if(m.instanceColor)m.instanceColor.needsUpdate=true
      }
    }}
}
