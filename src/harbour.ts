import {crest,amplitude} from './swell'
import {Ti,carbon,Au,nickel,ring,line,panel,layer,range,batch} from './forge'
import {sound} from './audio'
import * as T from 'three'
import {plain} from './floodplain'
import {piece as box,group} from './models'
import {damX as X,damZ as Z,clamp,riverX,shore,lakeWidth,hash,oceanAt} from './terrain-data'
import {lake,wave,reservoir,route,reach,breach,type Sea} from './tides'
import type {createWorld} from './world'
type World=ReturnType<typeof createWorld>
export function harbour(scene:T.Scene,w:World,notice:(s:string)=>void){
 const home=group(scene),wall=group(home),cyan=0x83ffff,yellow=Au,steel=carbon,white=Ti
 wall.position.set(X,0,Z)
 function water(parent:T.Group,n:number,m:number){
  const geo=new T.PlaneGeometry(1,1,n,m).rotateX(-Math.PI/2)
  const obj=new T.Mesh(geo,w.waterMat),pos=geo.getAttribute('position'),uv=geo.getAttribute('uv')
  const floor=parent!==home?new T.BufferAttribute(new Float32Array(pos.count),1):null
  if(floor)geo.setAttribute("seabed",floor)
  const shade=new T.BufferAttribute(new Float32Array(pos.count*3),3)
  geo.setAttribute('color',shade)
  obj.frustumCulled=false;parent.add(obj)
  return {obj,draw:(fn:(u:number,v:number)=>number[])=>{
   for(let i=0;i<pos.count;i++){
    const [x,y,z,t,bed]=fn(i%(n+1)/n,Math.floor(i/(n+1))/m)
    pos.setXYZ(i,x,y,z);uv.setXY(i,x/48,z/50);if(floor)floor.setX(i,bed??0)
    shade.setXYZ(i,.012+t*.11,.12+t*.38,.23+t*.24)
   }
   if(floor)floor.needsUpdate=true
   pos.needsUpdate=uv.needsUpdate=shade.needsUpdate=true;geo.computeVertexNormals()
  }}
 }
 // A coarse border beyond the flight limits keeps the sea continuous
 // at the limb without spending the shore's vertex budget in deep water.
 const border=20,cols=208,rowsAtSea=136
 const ocean=water(group(scene),cols+2*border,rowsAtSea+2*border),pool=water(home,58,126),flood=water(home,plain.cols,plain.rows),chamber=water(home,3,5)
 ocean.obj.userData.sea=true
 // At cruise altitude the 2 m wave grid spans only a few pixels. Recenter
 // a separate surface on a 256 m lattice and let the water shader do ripples.
 const wide=water(group(scene),80,80)
 wide.obj.userData.sea=true
 wide.obj.visible=false
 let wx=NaN,wz=NaN,wideRevision=-1
 function distantOcean(p:T.Vector3,place:number){
  const cx=Math.round(p.x/256)*256,cz=Math.round(p.z/256)*256
  if(wx===cx&&wz===cz&&wideRevision===w.coastRevision())return
  wx=cx;wz=cz;wideRevision=w.coastRevision()
  function span(u:number){
   const i=Math.round((u-.5)*80)
   const r=Math.max(0,Math.abs(i)-21)
   return 48*i+Math.sign(i)*r*r*84
  }
  wide.draw((u,v)=>{
   const x=cx+span(u),z=cz+span(v)
   const inland=!oceanAt(place,x,z)
   const bed=inland?0:w.bedAt(x,z)
   return [x,inland?-900:.6,z,clamp(1+bed/31,.05,.97),bed]
  })
 }
 // The floodplain is a fixed grid. Only the height varies as the wave travels.
 // Avoid rebuilding 56,771 positions, UVs, colours and normals on every tick.
 flood.draw((u,v)=>[plain.x+u*plain.cols*plain.step,-10,Z+v*plain.rows*plain.step,.65])
 flood.obj.visible=false
 const floodGeo=flood.obj.geometry,heights=floodGeo.getAttribute('position')
 const rows=new Float64Array(plain.rows+1).fill(NaN)
 const axes=rows.map((_,j)=>riverX(Z+j*plain.step))
 // The reservoir is level across each row. Its banks and texture coordinates
 // are fixed even when the water drops.
 pool.draw((u,v)=>{
  const z=-4890+v*(4890+Z-32)
  return [riverX(z)+(u-.5)*2*(lakeWidth(z)+32),.6,z,Math.abs(2*u-1)*.72]
 })
 const lakePos=pool.obj.geometry.getAttribute('position')
 const lakeNormal=pool.obj.geometry.getAttribute('normal')
 let previousHigh=NaN
 function drawPool(d:Sea['hydro'],high:number){
  if(previousHigh===high)return
  previousHigh=high
  for(let j=0;j<lakePos.count;j+=59){
   const z=lakePos.getZ(j),y=lake(d,z),slope=(lake(d,z-1)-lake(d,z+1))*.5
   const ny=1/Math.sqrt(1+slope*slope)
   for(let k=j;k<j+59;k++){lakePos.setY(k,y);lakeNormal.setXYZ(k,0,ny,slope*ny)}
  }
  lakePos.needsUpdate=lakeNormal.needsUpdate=true
 }
 let floodRevision=-1
 function drawWave(d:Sea['hydro']){
  const revision=w.stats().edits
  let first=plain.rows,last=0,from=plain.rows,to=-1
  for(let j=0;j<=plain.rows;j++){
   const z=Z+j*plain.step,q=wave(d,z)
   if(q>.008){first=Math.min(first,j);last=j}
   if(revision===floodRevision&&rows[j]===q)continue
   rows[j]=q
   const halfWidth=30+Math.min(1000,q*115)
   for(let i=0;i<=plain.cols;i++){
    const k=j*(plain.cols+1)+i,x=plain.x+i*plain.step
    const wet=q>.008&&Math.abs(x-axes[j])<halfWidth&&w.reaches(x,z,q+.6)
    const y=wet ? Math.fround(.6+q) : -10
    if(heights.getY(k)!==y){heights.setY(k,y);from=Math.min(from,j);to=j}
   }
  }
  floodRevision=revision
  const start=Math.max(0,first-1),end=Math.min(plain.rows,last+1)
  floodGeo.setDrawRange(start*plain.cols*6,Math.max(0,end-start)*plain.cols*6)
  if(to<0)return
  // Include the one-row halo on each side in the finite differences.
  const normals=floodGeo.getAttribute('normal') as T.BufferAttribute
  const width=plain.cols+1,begin=Math.max(0,from-1)*width,limit=Math.min(plain.rows+1,to+2)*width
  for(let k=begin;k<limit;k++){
   const i=k%width
   const x=heights.getY(i?k-1:k)-heights.getY(i<plain.cols?k+1:k)
   const z=heights.getY(k>=width?k-width:k)-heights.getY(k+width<heights.count?k+width:k)
   const y=plain.step*2,inv=1/Math.sqrt(x*x+y*y+z*z)
   normals.setXYZ(k,x*inv,y*inv,z*inv)
  }
  for(const attr of [heights as T.BufferAttribute,normals]){
   attr.clearUpdateRanges()
   attr.addUpdateRange(begin*3,(limit-begin)*3)
   attr.needsUpdate=true
  }
 }
 // The forebay and tailrace widen at the lock. Leave the entire 26 m
 // chamber open so its own water plane can drop below the reservoir.
 const apron=[-1,1,-1,1].map(()=>water(home,6,2)),tail=water(home,48,25)
 apron.forEach((side,i)=>side.draw((u,v)=>[X+(i%2?1:-1)*(13+107*(i%2?u:1-u)),0,Z+(i<2?-32:0)+v*32,.48]))
 tail.draw((u,v)=>{
  const z=Z+32+98*v,x=riverX(z)+(u-.5)*2*(110-76*v*v)
  return [x,.618,z,Math.abs(2*u-1)*.78]
 })
 chamber.draw((u,v)=>[X+26*(u-.5),0,Z+64*(v-.5),.75])
 // Concentrate the ocean vertices within walking distance. The edge remains at
 // the coast and the displacement fades before the coarse horizon triangles.
 const colour=ocean.obj.geometry.getAttribute('color')
 const op=ocean.obj.geometry.getAttribute('position'),on=ocean.obj.geometry.getAttribute('normal')
 // Sampling the 249 × 177 seabed can take several hundred milliseconds
 // on Home. Fill a separate grid in small batches. Only switch the visible
 // vertices, cut mask and wave origin together, after the last sample.
 const staged=new Float32Array(op.count*4)
 function seaGrid(place:number,near:boolean,cx=Infinity,cz=Infinity){
  function focus(i:number,n:number,mid:number,half:number,lo:number,hi:number){
   if(i<0)return lo+i*720
   if(i>n)return hi+(i-n)*720
   if(!near)return T.MathUtils.lerp(lo,hi,i/n)
   const edge=i<n/2?lo:hi,bound=clamp(mid,lo+half*2,hi-half*2),dist=Math.abs(i-n/2)
   if(dist<half)return bound+2*(i-n/2)
   return T.MathUtils.lerp(bound+Math.sign(i-n/2)*half*2,edge,((dist-half)/(n/2-half))**1.74)
  }
  const remote=near&&(Math.abs(cx)>8150||Math.abs(cz)>7300)
  const stride=cols+2*border+1
  let cursor=0
  return (until:number)=>{
   while(cursor<op.count){
    const end=Math.min(op.count,cursor+128)
    for(;cursor<end;cursor++){
     const i=cursor%stride-border,j=Math.floor(cursor/stride)-border
     const x=remote?focus(i,cols,cx,46,cx-5200,cx+5200):focus(i,cols,cx,46,-9300,9300)
     const z=remote?focus(j,rowsAtSea,cz,37,cz-5200,cz+5200):place?focus(j,rowsAtSea,cz,37,-8500,8500):
       focus(j+border,rowsAtSea+border,cz,37,shore(x)-26,8500)
     const dry=remote&&!oceanAt(place,x,z)
     const offset=cursor*4
     staged[offset]=x;staged[offset+1]=dry?-900:.6
     staged[offset+2]=z;staged[offset+3]=w.caves.seaBed(x,z)
    }
    if(cursor<op.count&&performance.now()>=until)return false
   }
   ox=cx;oz=cz
   // Never carry the previous camera's cut mask into the new normals.
   if(masked){index.array.set(original);index.needsUpdate=true;masked=false}
   nearby.length=0
   let k=0
   ocean.draw(()=>{
    const i=k++,at=i*4,x=staged[at],z=staged[at+2],bed=staged[at+3]
    depthAt[i]=.6-bed
    const d=near?Math.hypot(x-ox,z-oz):Infinity
    envelope[i]=d<91&&staged[at+1]>0?amplitude(place,x,z)*(1-T.MathUtils.smoothstep(d,50,91)):0
    return [x,staged[at+1],z,clamp(1+bed/31,.05,.97),bed]
   })
   owner=undefined
   return true
  }
 }
 const depthAt=new Float32Array(op.count),envelope=new Float32Array(op.count)
 // Project finite heads onto the existing sea grid. Wet triangles retain
 // their actual ocean material, world UVs and shared edges on both sides.
 // Only a dry excavation or a different vertical pool cuts the sheet.
 const index=ocean.obj.geometry.index!,original=index.array.slice()
 const offset=new Float32Array(op.count),weight=new Uint8Array(op.count),faces=new Uint8Array(op.count)
 const nearby:number[]=[]
 let masked=false
 let owner:ReturnType<World['fluids']>|undefined,version=-1,rooms=-1,managed=-1
 function joinSea(local:ReturnType<World['fluids']>,cuts:number){
  if(owner===local&&version===local.revision&&rooms===cuts&&managed===local.water.size)return
  const clear=managed>0||rooms>0
  owner=local;version=local.revision;rooms=cuts;managed=local.water.size
  if(!clear&&!managed&&!rooms)return
  // Only the grid origin changes the set of nearby triangles. Cache their
  // sample positions across solver ticks and incoming pressure updates.
  if(!nearby.length&&Number.isFinite(ox))for(let i=0;i<original.length;i+=3){
   const a=original[i],b=original[i+1],c=original[i+2]
   const x=(op.getX(a)+op.getX(b)+op.getX(c))/3,z=(op.getZ(a)+op.getZ(b)+op.getZ(c))/3
   if(Math.abs(x-ox)<=256&&Math.abs(z-oz)<=256)nearby.push(i,x,z)
  }
  const dst=index.array
  let changed=false
  masked=false
  offset.fill(0);weight.fill(0);faces.fill(0)
  for(let j=0;j<nearby.length;j+=3){
   const i=nearby[j],x=nearby[j+1],z=nearby[j+2]
   const a=original[i],b=original[i+1],c=original[i+2]
   let head:number|undefined
   const room=cuts?w.caves.seaCut(x,z):undefined
   if(room)head=room[3]>0&&room[3]<4?room[3]:-Infinity
   else if(managed){
    const pool=local.lookup(x,z)
    if(pool&&!pool.lid)head=pool.h>1e-7&&pool.bed<.6?pool.bed+pool.h:-Infinity
   }
   const dry=head===-Infinity
   if(dst[i+1]!==(dry?a:b)){
    dst[i+1]=dry?a:b;dst[i+2]=dry?a:c;changed=true
   }
   if(dry){masked=true;continue}
   faces[a]++;faces[b]++;faces[c]++
   if(head===undefined)continue
   weight[a]++;weight[b]++;weight[c]++
   offset[a]+=head-.6;offset[b]+=head-.6;offset[c]+=head-.6
  }
  if(changed)index.needsUpdate=true
  for(let i=0;i<op.count;i++){
   if(weight[i])offset[i]/=faces[i]
   if(!envelope[i]&&op.getY(i)>-900)op.setY(i,.6+offset[i])
  }
 }
 let ox=Infinity,oz=Infinity,coastRevision=-1
 let pending:{near:boolean,revision:number,advance:ReturnType<typeof seaGrid>}|undefined
 // The ocean is hidden during the crossing. Stage the first seabed in
 // frame-sized slices there, using the same sampler as the near shore.
 let firstGrid:ReturnType<typeof seaGrid>|undefined
 function swell(p:T.Vector3,place:number,t:number){
  if(firstGrid&&firstGrid(p.y>=6000?performance.now()+1.5:Infinity))firstGrid=undefined
  if(p.y>=6000){wide.obj.visible=home.visible=ocean.obj.visible=false;return}
  if(place!==0&&place!==6&&place!==2){wide.obj.visible=false;return}
  const offshore=(place===6||place===2)||Math.abs(p.x)>8150||Math.abs(p.z)>7300
  const local=w.fluids(),cuts=w.caves.seaRevision(),inspect=(local.water.size>0||cuts>0)&&p.y<360
  wide.obj.visible=offshore&&!inspect&&p.y>(wide.obj.visible?75:98)
  ocean.obj.visible=!wide.obj.visible
  if(wide.obj.visible){distantOcean(p,place);return}
  const focused=Number.isFinite(ox)
  const near=(inspect||p.y<(focused?98:75))&&(offshore||p.z>shore(p.x)-(focused?248:200))
  const revision=w.coastRevision()+w.caves.seaGeometry()
  const moved=near!==focused||near&&(Math.abs(ox-p.x)>26||Math.abs(oz-p.z)>26)
  if(!moved&&revision===coastRevision)pending=undefined
  else if(!pending||pending.near!==near||pending.revision!==revision){
   const cx=near?Math.round(p.x/2)*2:Infinity,cz=near?Math.round(p.z/2)*2:Infinity
   pending={near,revision,advance:seaGrid(place,near,cx,cz)}
   // Keep nearby edits current while the rest of the bed is rebuilt.
   if(focused&&revision!==coastRevision){
    const bed=ocean.obj.geometry.getAttribute('seabed')
    for(let i=0;i<op.count;i++)if(envelope[i]){
     const x=op.getX(i),z=op.getZ(i)
     if(Math.abs(x-p.x)>24||Math.abs(z-p.z)>24)continue
     const h=w.caves.seaBed(x,z)
     depthAt[i]=.6-h;bed.setX(i,h)
    }
    bed.needsUpdate=true
   }
  }
  if(pending?.advance(performance.now()+2.5)){
   coastRevision=pending.revision;pending=undefined
  }
  joinSea(local,cuts)
  if(!Number.isFinite(ox))return
  const stride=cols+2*border+1
  for(let i=0;i<op.count;i++)if(envelope[i]){
   const x=op.getX(i),z=op.getZ(i),a=envelope[i]
   const shallow=1-T.MathUtils.smoothstep(depthAt[i],1,8)
   // The crest used for collision is also the vertex height. Breaking
   // detail belongs in foam and normals, never a second displacement.
   // Tracked water already carries wave forcing. At a shared edge blend
   // its measured level with the open swell once, then add impact pulses.
   const free=weight[i]?a*(1-weight[i]/faces[i]):a
   const dy=offset[i]+free*crest(x,z,t,place)+w.motion.waveAt(x,z)
   op.setY(i,.6+dy)
   const surf=1-T.MathUtils.smoothstep(depthAt[i]+dy,.02,.55)
   const breaker=T.MathUtils.smoothstep(dy,.33,.83)*shallow
   const white=(surf+breaker)*(.68+.3*Math.sin(1.3*x+z*1.7+2*t))
   const tint=clamp(1+(.6-depthAt[i])/31,.05,.97)
   colour.setXYZ(i,.012+tint*.11+white,.12+tint*.38+white,.23+tint*.24+white)
  }
  for(let i=stride+1;i<op.count-stride-1;i++)if(envelope[i]){
   const gx=(op.getY(i-1)-op.getY(i+1))/Math.max(.1,op.getX(i+1)-op.getX(i-1))
   const gz=(op.getY(i-stride)-op.getY(i+stride))/Math.max(.1,op.getZ(i+stride)-op.getZ(i-stride))
   on.setXYZ(i,gx,1,gz)
  }
  colour.needsUpdate=op.needsUpdate=on.needsUpdate=true
  // Within the focused 2 m lattice the lip and midpoint of each 4 m
  // spill coincide with actual sea vertices, including swell and hits.
  if(cuts)w.caves.seaLips(ox,oz,seaLip)
 }
 function seaLip(x:number,z:number){
  const stride=cols+2*border+1,mid=(rowsAtSea/2+border)*stride+cols/2+border
  const u=(x-op.getX(mid))/2,v=(z-op.getZ(mid))/2
  if(Math.abs(u)>=46||Math.abs(v)>=37||!Number.isInteger(u)||!Number.isInteger(v))return
  const i=mid+u+v*stride
  if(faces[i]&&op.getX(i)===x&&op.getZ(i)===z)return op.getY(i)
 }
 const gates:T.Group[]=[],spills:T.Group[]=[],falls:T.Mesh[]=[]
 const portal=(x:number,y:number,z:number,a:number,b:number,c:number)=>box(wall,steel,x,y,z,a,b,c)
 for(const k of [-1,1]){
  portal(k*15,11,0,4,46,69)
  box(wall,yellow,k*15,34,0,4.2,.6,69)
  for(let j=0;j<7;j++)box(wall,j%2?yellow:cyan,k*12.94,4*j,0,.25,.45,5,undefined,true)
  const gate=group(wall);gate.position.z=k*32;gates.push(gate)
  box(gate,steel,0,11,0,26,42,2)
  for(let j=0;j<6;j++)box(gate,yellow,0,j*5,0,26,.65,2.2)
  const inset=layer(gate,'Lock door');range(inset,210)
  for(const side of [-1,1]){
   for(let i=0;i<5;i++){
    const y=2.5+5*i
    panel(inset,nickel,side*6.24,y,k*1.05,11.8,4.03,.46)
    line(inset,carbon,[[side*.81,y-1.68,k*1.35],[side*11.66,y+1.68,k*1.35]],.19,false,false)
   }
   for(const y of [4.62,22.43])ring(inset,Ti,side*9,y,k*1.52,1.41)
  }
  batch(inset,false)
  box(gate,cyan,0,32,0,26,.5,2.6,undefined,true)
  for(let i=0;i<5;i++){
   const x=k*(28+i*22),part=group(wall)
   part.position.x=x
   box(part,i%2?0x627780:0x6c8691,0,6,0,22,49,18)
   box(part,white,0,31,0,22,2,19)
   box(part,steel,0,9,9.4,16,32,1)
   for(const s of [-1,1])box(part,white,s*9,8,10,2.3,45,5).rotation.x=-.11
   box(part,cyan,0,31,9.7,20,.28,.4,undefined,true)
   spills.push(part)
   const fall=box(wall,0x7cfbff,x,12,12,14,22,2,undefined,true);falls.push(fall)
  }
 }
 const drops=new T.InstancedMesh(new T.IcosahedronGeometry(1),new T.MeshBasicMaterial({color:0xd7fffe}),220),tmp=new T.Object3D()
 wall.add(drops);drops.frustumCulled=false
 const berth=group(home);berth.position.set(riverX(-2750),22,-2750)
 for(const k of [-1,1]){
  box(berth,steel,k*8,0,0,6,1.5,34);box(berth,yellow,k*5.3,.8,0,.48,.1,33)
  for(const z of [-14,14]){box(berth,white,k*10,2,z,.58,6,.58);box(berth,cyan,k*10,5,z,.6,1,.6,undefined,true)}
 }
 box(berth,steel,0,0,-17,22,1.5,4)
 const bollards=layer(berth,'Dock fittings');range(bollards,144)
 for(const s of [-1,1])for(const z of [-12,-4,4,12]){
  panel(bollards,nickel,s*6.86,.86,z,2.15,.26,6.67)
  ring(bollards,carbon,s*5.12,.21,z,.64,1.93).rotation.y=Math.PI/2
  line(bollards,Au,[[s*6,.95,z-.52],[s*6,1.48,z],[s*6,.95,z+.52]],.108)
 }
 batch(bollards,false)
 let last=-1,render=-1,clock=0
 function step(s:Sea,place:number,dt:number,waterDt=dt,replica=false){
  const d=s.hydro,l=d.lock
  clock+=replica?dt:waterDt;if(!replica)route(d,waterDt,w.feed)
  home.visible=!place;ocean.obj.visible=!place||(place===6||place===2)
  if(place!==last){
   wideRevision=-1;ox=oz=Infinity;coastRevision=w.coastRevision()+w.caves.seaGeometry();last=place;render=-1;floodRevision=-1
   pending=undefined
   firstGrid=!place||place===6||place===2?seaGrid(place,false):undefined
  }
  if(place)return
  const low=.6+wave(d,Z+33),high=reservoir(d)
  apron.forEach((a,i)=>a.obj.position.y=i<2?high:low)
  const inlet=l.sign===1?high:low,outlet=l.sign===1?low:high
  const approach=(v:number,target:number,rate:number)=>v+clamp(target-v,-dt*rate,dt*rate)
  if(l.phase&&!replica){
   const v=s.craft[l.pilot]
   if(d.repair>0||v.place!==0){
    v.z=Z-l.sign*70;v.x=X;v.y=l.sign===1?high:low;l.phase=0;l.pilot=-1;notice('Lock paused • moved clear')
   }else{
    l.elapsed+=dt
    const next=()=>{l.phase++;l.elapsed=0;sound.play('gate','environment',.64,1.22)}
    if(l.phase===1){l.height=approach(l.height,inlet,9);if(Math.abs(l.height-inlet)<.1)next()}
    else if(l.phase===2){
     if(l.elapsed>.9){v.x=approach(v.x,X,16);v.y=inlet;v.yaw=l.sign===1?Math.PI:0
      if(Math.abs(v.x-X)<2)v.z=approach(v.z,Z,18)
      if(Math.abs(v.z-Z)<1)next()}
    }else if(l.phase===3){if(l.elapsed>1)next()}
    else if(l.phase===4){l.height=approach(l.height,outlet,5);if(Math.abs(l.height-outlet)<.1)next()}
    else if(l.elapsed>.95){
     v.z=approach(v.z,Z+l.sign*68,17)
     if(Math.abs(v.z-Z)>66){l.phase=0;l.pilot=-1;notice('Clear to sail');sound.play('menu','interface',.54,1.19)}
    }
   }
  }
  const height=l.phase===2?inlet:l.phase===5?outlet:l.height
  chamber.obj.position.y=l.height=height
  if(l.phase>=2&&!replica)s.craft[l.pilot].y=height
  for(let i=0;i<2;i++){
   const open=(i===0)===(l.sign===1)?l.phase===2:l.phase===5
   gates[i].position.y=approach(gates[i].position.y,open?-46:0,57)
  }
  berth.position.y=high
  const count=d.repair>12?10:d.gate*2
  drops.count=0
  for(let i=0;i<10;i++){
   const j=(i%5)*2+Number(i>=5)
   const part=spills[i],fall=falls[i],f=d.repair>0?clamp((d.repair-j*.68)/5,0,1):0
   part.position.y=-f*(j<7?29:10)
   fall.visible=j<count&&high>low+.2
   if(!fall.visible)continue
   fall.position.y=(high+low)*.5;fall.scale.y=high-low;fall.scale.x=12+Math.sin(clock*14+i)
   fall.rotation.x=-.3
   for(let a=0;a<22;a++){
    const t=(hash(i,a,9)+clock*1.4)%1
    tmp.position.set(part.position.x+hash(a,i,6)*15-7,low+Math.sin(t*Math.PI)*4,16+t*10)
    tmp.scale.setScalar(.28+1.2*(1-t));tmp.updateMatrix();drops.setMatrixAt(drops.count++,tmp.matrix)
   }
  }
  if(drops.count)drops.instanceMatrix.needsUpdate=true
  if(render!==d.ticks&&(render<0||count||d.stored<18e6||flood.obj.visible||d.wave.some(n=>n>10))){
   render=d.ticks
   drawPool(d,high)
   flood.obj.visible=d.wave.some(n=>n>70)
   if(flood.obj.visible)drawWave(d)
  }
 }
 function key(code:string,s:Sea,z:number){
  const d=s.hydro,l=d.lock
  if(code==='KeyU'){
   if(!d.repair){d.gate=(d.gate+1)%4;d.gateTime=30;notice('Sluices open • '+d.gate+' / 3')}
   else notice('Repairs • '+Math.ceil(d.repair)+' s')
  }else if(code==='Backslash'){breach(d);notice('Dam breach! Auto repair started')}
  else if(code==='KeyO'){d.pump=reach(z);notice('Local pumps • draining to sea')}
  else if(code==='KeyE'&&s.pilot>=0&&s.pilot<=1&&Math.abs(z-Z)<155&&Math.abs(s.craft[s.pilot].x-X)<100){
   if(d.repair||l.phase)notice('Lock busy • Y for rescue')
   else {Object.assign(l,{phase:1,elapsed:0,pilot:s.pilot,sign:z<Z?1:-1,fromX:s.craft[s.pilot].x,fromZ:z});notice('Lock assist • matching levels')}
  }else return false
  sound.play('click','interface',.44,.93);return true
 }
 return {step,key,berth,swell}
}
