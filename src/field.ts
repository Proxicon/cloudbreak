import * as T from 'three'
import {rockDetails} from './rock-details.js'
import {grassProfiles} from '../vendor/weedsjs/blades.js'
import {createPlantContacts} from '../vendor/weedsjs/contacts.js'
import {clamp,hash,key,planet,smooth,type TerrainData} from './terrain-data'
import {fieldRockY,fieldTiles,specimen,stone,type Blade,type Kind,type Tile,type Exterior,type lunarCover} from './field-tile'
export {fieldRockY,specimen} from './field-tile'
import {grassMaterial} from './grass-material'
import {grassDetail,grassSlots} from './grass'
import {drawPull} from './stone-draw'
import {profiles,type RoadKind} from './driving'

type Actor={id:string,x:number,y:number,z:number,jet?:boolean}
type Track={id:number|string,kind:RoadKind,x:number,y:number,z:number,yaw:number,contacts:number,
 pitch?:number,roll?:number,travel?:readonly number[]}
type Wake={x:number,z:number,until:number,duration:number}
type Flow={x:number,z:number,gust:number}
const blades=(n:Kind):n is Blade=>n==='meadow'||n==='painterly'||n==='lawn'
const rigid=(n:Kind)=>stone(n)||['brainCoral','tableCoral','whiteWaterLily','duckweed','ivy','clematis'].includes(n)

// Many tapered ribbons per draw instance. The reduced patch retains the same
// roots as the near patch. Its wider blades carry the field colour into the soil.
export function swath(kind:Blade|'stubble'|'fringe',next?:T.BufferGeometry){
 const fringe=kind==='fringe',far=fringe||kind==='stubble',spec=grassProfiles[far?'meadow':kind]
 const p:number[]=[],c:number[]=[],ix:number[]=[]
 const destination:number[]=[],roots:number[]=[]
 const root=new T.Color(spec.root),tip=new T.Color(spec.fresh),ear=new T.Color(spec.dry),col=new T.Color()
 for(let i=0;i<(fringe?10:far?26:133);i++){
  const a=hash(i,7,82)*Math.PI*2,u=Math.cos(a),v=Math.sin(a)
  const x=(hash(i,1,97)-.5)*2.35,z=(hash(i,25,82)-.5)*2.35
  const spike=kind==='meadow'&&hash(i,1,31)<spec.seedHeads
  const h=(spike?1.66:.84+(hash(i,2,965)-.44)*spec.heightVariation*1.6)
  const w=spec.width*(fringe?8.5:far?5:kind==='lawn'?2.9:2.17)*(1+spec.widthVariation*hash(i,3,78))
  const reach=(kind==='lawn'?.04:.11)+.26*hash(i,663,47),rings=far?1:spike?4:2
  const offset=p.length/3
  for(let j=0;j<=rings;j++){
   const t=spike?[0,.46,.76,.89,1][j]:j/rings
   const radius=w*(spike?(j===3?.53:.14):1-t*.94)
   col.copy(root).lerp(tip,.14+.86*t).lerp(ear,spike&&j>1?.87:.32*hash(i,36,8)*t)
   col.multiplyScalar(.78+.6*hash(i,35,42)+.25*t)
   for(const s of [-radius,radius]){
    p.push(x+reach*t*t*u-s*v,h*t-.062,z+reach*t*t*v+s*u)
    c.push(col.r,col.g,col.b)
    // Each reduced ribbon has just two pairs of vertices. Fold extra
    // rows into the tip pair, keeping exactly its two original triangles.
    destination.push(i*4+(j?2:0)+(s>0?1:0))
    roots.push(x,-.062,z)
   }
   if(j){const m=offset+j*2;ix.push(m-2,m-1,m,m,m-1,m+1)}
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(p,3))
 g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.setIndex(ix)
 g.computeVertexNormals()
 const n=g.getAttribute('normal')
 for(let i=0;i<n.count;i++)n.setXYZ(i,n.getX(i)*.42,.87,n.getZ(i)*.42)
 if(next&&kind!=='fringe'){
  // Disappearing blades collapse onto their own roots. The other blades
  // finish with the same colour and lighting as the cheaper geometry.
  const targets={position:'grassPosition',normal:'grassNormal',color:'grassColor'} as const
  for(const [source,name] of Object.entries(targets)){
   const to=next.getAttribute(source)
   const a=source==='position'?new Float32Array(roots):new Float32Array(g.getAttribute(source).array)
   for(let i=0;i<destination.length;i++){
    const j=destination[i]
    if(j>=to.count)break
    a.set(to.array.subarray(3*j,3*j+3),3*i)
   }
   g.setAttribute(name,new T.BufferAttribute(a,3))
  }
  g.userData.grassSlot=grassSlots[kind]
 }
 return g
}

// Store bending at the point of contact. A bounded spatial cache also serves
// returning pilots, without replaying every aircraft trail against every stem.
export function disturbance(){
 const marks=new Map<number,Wake>(),actors=createPlantContacts({capacity:4,recovery:.18})
 const previous=new Map<number|string,{x:number,z:number,t:number}>()
 const wheels=new Map<Track['id'],{kind:RoadKind,t:number,mask:number,patches:Float64Array}>()
 const id=(x:number,z:number)=>Math.floor(x)*1048576+Math.floor(z)
 let t=0,sweep=0
 function press(ax:number,az:number,bx:number,bz:number,r:number,force:number,duration:number,sideX=0,sideZ=0){
  const dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz
  for(let i=Math.floor(Math.min(ax,bx)-r);i<=Math.max(ax,bx)+r;i++)
   for(let j=Math.floor(Math.min(az,bz)-r);j<=Math.max(az,bz)+r;j++){
    const u=l2?clamp(((i+.5-ax)*dx+(j+.5-az)*dz)/l2,0,1):0
    const x=i+.5-ax-u*dx,z=j+.5-az-u*dz,d=Math.sqrt(x*x+z*z)
    if(d>=r)continue
    const f=force*(1-smooth(.16,1,d/r)),k=id(i,j),old=marks.get(k)
    if(old&&old.until>t&&f*f<(old.x**2+old.z**2)*((old.until-t)/old.duration)**2*.93)continue
    const q=old??{x:0,z:0,until:0,duration:0}
    if(sideX||sideZ){q.x=sideX*f;q.z=sideZ*f}
    else{q.x=x*f/Math.max(.3,d);q.z=z*f/Math.max(.3,d)}
    q.duration=duration;q.until=t+duration
    if(!old)marks.set(k,q)
   }
 }
 function jet(n:number|string,x:number,z:number,power:number,small=false){
  if(power<.025)return
  const last=previous.get(n),follow=last&&t-last.t<.18&&(last.x-x)**2+(last.z-z)**2<45**2
  press(follow?last.x:x,follow?last.z:z,x,z,small?3.6:13,power*(small?1.45:2.1),small?4:13)
  previous.set(n,{x,z,t})
 }
 function roll(v:Track,data:Pick<TerrainData,'height'>){
  if(!v.contacts){wheels.delete(v.id);return}
  const p=profiles[v.kind],n=p.axles.length
  let trail=wheels.get(v.id)
  if(!trail||trail.kind!==v.kind){
   trail={kind:v.kind,t,mask:0,patches:new Float64Array(4*n)}
   wheels.set(v.id,trail)
  }
  const {patches}=trail,follow=t-trail.t<.18?trail.mask:0
  const c=Math.cos(v.yaw),s=Math.sin(v.yaw),cp=Math.cos(v.pitch??0),sp=Math.sin(v.pitch??0)
  const cr=Math.cos(v.roll??0),sr=Math.sin(v.roll??0)
  let mask=0
  for(let i=0;i<2*n;i++){
   const bit=1<<i
   if(!(v.contacts&bit))continue
   // Same hub transform and contact order as the suspension. A wheel on
   // a bridge, carrier or cave floor must not part the meadow overhead.
   const side=i<n?-1:1,x=side*p.track,z=p.axles[i%n],hub=p.radius+(v.travel?.[i]??0)
   const u=x*cr+hub*sr,w=z*cp+(x*sr-hub*cr)*sp
   const wx=v.x+c*u+s*w,wz=v.z-s*u+c*w
   const bottom=v.y+z*sp+(hub*cr-x*sr)*cp-p.radius
   if(!(Math.abs(bottom-data.height(wx,wz))<.65))continue
   const a=patches[2*i],b=patches[2*i+1]
   // A recall, interrupted contact or planet wrap starts a fresh patch.
   const connect=(follow&bit)&&(wx-a)**2+(wz-b)**2<12**2
   // Part each tyre lane outwards even for roots on its exact centre line.
   press(connect?a:wx,connect?b:wz,wx,wz,p.radius+.49,2.3,2.65,side*c,-side*s)
   patches[2*i]=wx;patches[2*i+1]=wz
   mask|=bit
  }
  trail.mask=mask;trail.t=t
  // Lighter pressure between the tyres, only with both sides supported.
  if((mask&((1<<n)-1))&&(mask>>n)){
   const end=p.axles[n-1]*cp
   for(const side of [-1,1]){
    const x=v.x+side*c*p.track*.5,z=v.z-side*s*p.track*.5
    press(x-s*end,z-c*end,x+s*end,z+c*end,p.track*.5+.76,1.05,2.35,side*c,-side*s)
   }
  }
 }
 function step(dt:number,walkers:Actor[]){
  t+=dt
  actors.advance(dt,walkers.slice(0,4))
  for(let i=0;i<actors.count;i++){
   const a=actors.sample(i) as {fromX:number,fromZ:number,x:number,z:number}
   press(a.fromX,a.fromZ,a.x,a.z,1.25,1.04,.72)
  }
  if(t>sweep||marks.size>32000){
   sweep=t+.5
   for(const [k,m] of marks)if(m.until<=t||marks.size>32000)marks.delete(k)
   for(const [k,m] of previous)if(t-m.t>.2)previous.delete(k)
   for(const [k,m] of wheels)if(t-m.t>.2)wheels.delete(k)
  }
 }
 function at(x:number,z:number,out:T.Vector2){
  const a=marks.get(id(x,z))
  if(!a||t>=a.until)return out.set(0,0)
  return out.set(a.x,a.z).multiplyScalar(smooth(0,1,(a.until-t)/a.duration))
 }
 return {at,jet,roll,step,reset(){marks.clear();previous.clear();wheels.clear();actors.clear()}}
}

export function livingField(scene:T.Scene,water:(x:number,z:number)=>number,opened:(x:number,z:number)=>boolean,modern=false,exterior?:Exterior,
 spent?:(id:string)=>boolean,coverAt?:ReturnType<typeof lunarCover>){
 const tiles=new Map<string,Tile>(),pools=new Map<Kind,T.InstancedMesh>()
 const grass=grassMaterial(modern),lod=grassDetail()
 const wake=disturbance(),delta=new T.Vector2(),m=new T.Matrix4(),scorched=new T.Color()
 const leaf=new T.MeshStandardMaterial({vertexColors:true,roughness:.79,side:T.DoubleSide})
 const mineral=new T.MeshStandardMaterial({vertexColors:true,roughness:.89})
 mineral.userData.surface=25
 leaf.userData.surface=26
 const stats=scene.userData.fieldStats={tiles:0,stems:0,blades:0,rocks:0,flowers:0,detail:0,blending:0}
 const wash:{id:number,x:number,z:number,power:number}[]=[]
 const tracks:Track[]=[]
 let clock=0,refresh=0,cover=0
 let resident:{x:number,z:number,radius:number}|undefined
 function pool(kind:Kind):T.InstancedMesh{
  let mesh=pools.get(kind)
  if(!mesh){
   const blend=blades(kind)||kind==='stubble'
   const geo=blend?swath(kind,pool(kind==='stubble'?'fringe':'stubble').geometry):
    kind==='fringe'?swath(kind):specimen(kind)
   const capacity=kind==='fringe'?24576:kind==='stubble'?8750:blend?3950:kind in rockDetails.clasts?720:kind in rockDetails.ember?1536:stone(kind)?5800:1280
   mesh=new T.InstancedMesh(geo,blend?grass.material:stone(kind)?mineral:leaf,capacity)
   if(blend){
    geo.setAttribute('grassBlend',new T.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(T.DynamicDrawUsage))
    mesh.customDepthMaterial=grass.depth
   }
   mesh.name='Habitat · '+kind;mesh.count=0;mesh.receiveShadow=true;mesh.frustumCulled=false
   pools.set(kind,mesh);scene.add(mesh)
  }
  return mesh
 }
 const seedTile=fieldTiles(water,opened)
 function draw(data:TerrainData,cleared:Set<string>,eye:T.Vector3,dt:number,flow:Flow,low:boolean,light:boolean,people:Actor[],frustum?:T.Frustum,flying=false,roof=false,urgent=false){
  // A narrow shaft should not remove the visible meadow at its rim.
  const ground=eye.y>700?0:data.height(eye.x,eye.z)
  const altitude=eye.y-ground>47&&eye.y<400?eye.y-Math.max(ground,
    data.height(eye.x-25,eye.z),data.height(eye.x+25,eye.z),data.height(eye.x,eye.z-25),data.height(eye.x,eye.z+25)):eye.y-ground
  const id=planet(data.seed)
  // Keep a wide skirt while climbing. Lighter profiles thin individual
  // tufts before shortening the view, preserving the far hillside.
  const high=smooth(14,85,altitude)
  // Do not maintain a flight-sized meadow above a tunnel roof. Ease the
  // distant fringe back in as the opening approaches. Near roots and
  // their interaction history stay active at the mouth and in shafts.
  cover=T.MathUtils.damp(cover,roof?smooth(3,22,-altitude):0,5,dt)
  const openRange=(low?110:148)+(flying?94:high*45)
  const radius=T.MathUtils.lerp(openRange,86,cover)*(1-smooth(148,398,altitude))
  const walkers:Actor[]=[]
  people.forEach(p=>{
   const above=p.y-data.height(p.x,p.z)
   if(above< -1||above>10)return
   if(p.jet)wake.jet(p.id,p.x,p.z,clamp(1-above/10,0,1),true)
   else if(above<2.1)walkers.push(p)
  })
  wake.step(dt,walkers)
  if(radius>0)for(const v of tracks){
   if((eye.x-v.x)**2+(eye.z-v.z)**2<(radius+8)**2)wake.roll(v,data)
  }
  tracks.length=0
  for(const jet of wash)wake.jet(jet.id,jet.x,jet.z,jet.power)
  wash.length=0;clock+=dt
  for(const mesh of pools.values())mesh.count=0
  stats.stems=stats.blades=stats.rocks=stats.flowers=0
  const cx=Math.floor(eye.x/8),cz=Math.floor(eye.z/8)
  // A hovering ship can keep several thousand mostly empty ice tiles
  // resident. Skip the ring search while inside their 7 m apron.
  const settled=id===2&&resident&&Math.hypot(eye.x-resident.x,eye.z-resident.z)+Math.abs(radius-resident.radius)<1&&
    !!radius===!!resident.radius
  if(!settled)for(const [k,o] of tiles)if(!radius||(eye.x-o.x)**2+(eye.z-o.z)**2>(radius+18)**2)tiles.delete(k)
  // Grow outwards. Bound work even on a teleport or fast descent.
  const limit=low?23:light?36:56
  let made=0
  // Visit only each ring's perimeter. Never re-scan the inner square.
  if(!settled&&radius>0)outer:for(let r=0;r<=Math.ceil(radius/8)+1;r++)for(let s=0;s<Math.max(1,8*r);s++){
   const edge=r?Math.floor(s/(2*r)):0,t=r?s%(2*r)-r:0
   const a=cx+[t,r,-t,-r][edge],b=cz+[-r,t,r,-t][edge]
   if((a*8+4-eye.x)**2+(b*8+4-eye.z)**2>(radius+7)**2)continue
   const k=key(a,b)
   if(!tiles.has(k)){tiles.set(k,seedTile(a,b,data,cleared));if(++made>=limit)break outer}
  }
  if(!settled)resident=id===2&&made<limit?{x:eye.x,z:eye.z,radius}:undefined
  // Recheck a single resident tile for changing water levels per frame.
  // Preserve the seeded roots, and keep the cost independent of flood area.
  if(!id&&tiles.size&&dt>0){
   const [k,o]=tiles.entries().next().value!
   tiles.delete(k)
   tiles.set(k,++refresh%2===0||o.stems.some(p=>p.y<23)?seedTile(o.a,o.b,data,cleared):o)
  }
  stats.tiles=tiles.size
  lod.step(dt,low,light||urgent,urgent)
  stats.detail=lod.near
  stats.blending=0
  const covered=id===7&&radius>0?coverAt?.():undefined
  for(const tile of tiles.values()){
   if(!tile.stems.length)continue
   // Retain offscreen shadow casters near the viewer and all contact history.
   if(frustum&&(tile.x-eye.x)**2+(tile.z-eye.z)**2>18**2&&!frustum.intersectsSphere(tile.bounds))continue
   for(const p of tile.stems){
    const {x,y,z,yaw,size,kind,tint}=p,d2=(eye.x-x)**2+(eye.z-z)**2
    if(d2>radius*radius||cleared.size&&cleared.has(key(Math.floor(x/4),Math.floor(z/4))))continue
    const grass=blades(kind),rock=stone(kind),d=Math.sqrt(d2)
    const pull=p.stoneId&&scene.userData.harvestPulls?.get(p.stoneId)
    if(p.stoneId&&!pull&&(spent?.(p.stoneId)||covered?.(x,y,z,size)))continue
    const jitter=hash(x,z,41)
    const range=grass||rock?radius:Math.min(radius,(low?41:62)+jitter*16)
    if(d>=range)continue
    // Stagger the transition by root, blending the outer band over tens of metres.
    const fade=1-smooth(range*(.55+.18*jitter),range,d)
    const near=lod.near+jitter*12,mid=lod.mid+jitter*18
    const reduced=grass&&d>near
    const fringe=reduced&&d>mid
    const mesh=pool(fringe?'fringe':reduced?'stubble':kind)
    if(mesh.count>=mesh.instanceMatrix.count)continue
    const h=size*fade
    const origin=rock?fieldRockY(p,mesh.geometry,h,data,exterior):y
    if(!Number.isFinite(origin))continue
    const i=mesh.count++,ca=Math.cos(yaw),sa=Math.sin(yaw)
    let span=grass?1:h
    if(grass&&!fringe){
     const blend=reduced?smooth(mid-9,mid,d):smooth(near-6,near,d)
     mesh.geometry.attributes.grassBlend.setX(i,blend)
     if(blend>0)stats.blending++
     if(reduced)span+=.1*blend
    }else if(fringe)span=1.1
    const dx=grass?p.dx:0,dz=grass?p.dz:0
    let vx=0,vz=0
    if(!rigid(kind)){
     const marine=!grass&&(id===6||!id)&&y<0&&!['cattail','reeds','floweringRush'].includes(kind)
     const wave=Math.sin(x*.27+z*.135-clock*(marine?.77:2.35))
     const bend=(.13+.09*wave+.046*Math.sin(z*.94-clock*3.2))*(1+flow.gust)
     if(marine){vx=.24*wave;vz=.12}
     else{
      wake.at(x,z,delta)
      vx=bend*flow.x+delta.x;vz=bend*flow.z+delta.y
     }
    }
    const vertical=h/Math.sqrt(1+vx*vx+vz*vz)
    m.set(ca*span,vx*vertical,sa*span,x,
     (ca*dx-sa*dz)*span,vertical,(sa*dx+ca*dz)*span,origin,
     -sa*span,vz*vertical,ca*span,z,0,0,0,1)
    if(pull)drawPull(m,pull)
    mesh.setMatrixAt(i,m)
    const shade=grass&&scene.userData.burnTint?scene.userData.burnTint(x,z):1
    mesh.setColorAt(i,shade===1?tint:scorched.copy(tint).multiplyScalar(shade))
    stats.stems++
    if(grass)stats.blades+=fringe?10:reduced?26:133
    else if(rock)stats.rocks++
    else stats.flowers++
   }
  }
  let refreshShadows=false
  for(const [kind,mesh] of pools){
   const wasCasting=mesh.visible&&mesh.castShadow
   mesh.visible=mesh.count>0
   // Bound the shadow cost of loose gravel by triangles, independently of grass density.
   mesh.castShadow=mesh.visible&&!low&&(stone(kind)?mesh.count*mesh.geometry.index!.count<150000:!light&&mesh.count<64)
   if((kind==='fringe'||mesh.geometry.attributes.grassBlend)&&(wasCasting||mesh.castShadow))refreshShadows=true
   if(!mesh.visible)continue
   mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor!.needsUpdate=true
   const blend=mesh.geometry.attributes.grassBlend
   if(blend instanceof T.InstancedBufferAttribute){
    blend.clearUpdateRanges();blend.addUpdateRange(0,mesh.count);blend.needsUpdate=true
   }
  }
  return refreshShadows
 }
 function reset(){resident=undefined;tiles.clear();wake.reset();wash.length=tracks.length=0;cover=0;lod.reset()}
 return {draw,wash,tracks,reset,invalidate(touched:Set<string>,impact?:T.Vector3,radius=0,openings?:Set<string>){
   resident=undefined
   if(openings){
    for(const column of openings){
     const [i,j]=column.split(',').map(Number)
     // The next 4 m cell can hold a rock that overhangs this opening.
     for(let a=(i-1)>>1;a<=((i+1)>>1);a++)
      for(let b=(j-1)>>1;b<=((j+1)>>1);b++)tiles.delete(key(a,b))
    }
    return
   }
   for(const [k,{x,z}] of tiles){
    if(impact&&radius>0&&(x-impact.x)**2+(z-impact.z)**2>(radius+12)**2)continue
    for(const a of [-10,10])for(const b of [-10,10])
     if(touched.has(key(Math.floor((x+a)/128),Math.floor((z+b)/128))))tiles.delete(k)
   }
  },dispose(){
  for(const mesh of pools.values()){scene.remove(mesh);mesh.geometry.dispose();mesh.dispose()}
  leaf.dispose();mineral.dispose();grass.material.dispose();grass.depth?.dispose()
 }}
}
