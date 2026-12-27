import {rockMesh,rockTint} from './rock-mesh'
import {rockDetails} from './rock-details.js'
import * as T from 'three'
import {grassProfiles} from '../vendor/weedsjs/blades.js'
import {createPlantContacts} from '../vendor/weedsjs/contacts.js'
import {colonies,specimens} from './specimens.js'
import {biome,clamp,habitatAt,hash,key,planet,riverX,shore,smooth,track,type TerrainData} from './terrain-data'
import {homeRegion} from './globe'
import {rockLift} from './rock-contact'
import {outcropAnchor} from './outcrops'
import {grassMaterial} from './grass-material'
import {grassDetail,grassSlots} from './grass'

const species={...specimens,...rockDetails.clasts,...rockDetails.ember}
type Species=keyof typeof species
type Blade='meadow'|'painterly'|'lawn'
type Kind=Species|Blade|'stubble'|'fringe'
type Actor={id:string,x:number,y:number,z:number,jet?:boolean}
type Stem={x:number,y:number,z:number,size:number,yaw:number,dx:number,dz:number,kind:Kind,tint:T.Color,seat?:RockSeat}
type Tile={x:number,z:number,bounds:T.Sphere,stems:Stem[],a:number,b:number}
type Wake={x:number,z:number,until:number,duration:number}
type Flow={x:number,z:number,gust:number}
const outcrops=['stone','hoodoo','concretion','tsingy','basalt','moss','stone'] as const
const swatch=[0xddd7af,0xffb387,0xbad9ee,0xcab6ff,0xc28e75,0xc1cd96,0x98cfc1]
const flowers=['poppy','cornflower','oxeyeDaisy'] as const
const blades=(n:Kind):n is Blade=>n==='meadow'||n==='painterly'||n==='lawn'
const rocks=new Set(['stone','concretion','moss','basalt','hoodoo','tsingy',...Object.keys(rockDetails.clasts),...Object.keys(rockDetails.ember)])
const stone=(n:Kind)=>rocks.has(n)
const rigid=(n:Kind)=>stone(n)||['brainCoral','tableCoral','whiteWaterLily','duckweed','ivy','clematis'].includes(n)

// Keep the seeded roots, yaw and fade independent of the erosion palette.
// Tall remnants are sparse on slopes. Around a large outcrop only the low
// apron survives, leaving the space below a bridge legible at eye level.
const crowns=['hoodoo:spire','hoodoo:fork','hoodoo:neck','hoodoo:table'] as const
const apron=['hoodoo:cap','hoodoo:rib','hoodoo:base','hoodoo:fin'] as const
const chips=['stone:shale','stone:spall','stone:grit','stone'] as const
function emberStone(tower:boolean,x:number,z:number,slope:number,patch:number,data:TerrainData){
 const X=Math.floor(x/2),Z=Math.floor(z/2),seed=data.seed
 const choice=Math.floor(4*hash(Z,X,seed^0x34729))
 if(!tower)return chips[choice]
 const roll=hash(X,Z,seed^0x7792e1)
 if(slope<.28&&roll<.14+.28*patch){
  const site=outcropAnchor(data,X>>6,Z>>6)
  if(!site||Math.hypot(x-site.x,z-site.z)>19)return crowns[choice]
 }
 return apron[choice]
}

export function specimen(name:Species){return rockMesh(species[name])}

// Many tapered ribbons per draw instance. The reduced patch retains the same
// roots as the near patch. Its wider blades carry the field colour into the soil.
function swath(kind:Blade|'stubble'|'fringe',next?:T.BufferGeometry){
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
 const id=(x:number,z:number)=>Math.floor(x)*1048576+Math.floor(z)
 let t=0,sweep=0
 function press(ax:number,az:number,bx:number,bz:number,r:number,force:number,duration:number){
  const dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz
  for(let i=Math.floor(Math.min(ax,bx)-r);i<=Math.max(ax,bx)+r;i++)
   for(let j=Math.floor(Math.min(az,bz)-r);j<=Math.max(az,bz)+r;j++){
    const u=l2?clamp(((i+.5-ax)*dx+(j+.5-az)*dz)/l2,0,1):0
    const x=i+.5-ax-u*dx,z=j+.5-az-u*dz,d=Math.sqrt(x*x+z*z)
    if(d>=r)continue
    const f=force*(1-smooth(.16,1,d/r)),k=id(i,j),old=marks.get(k)
    if(old&&old.until>t&&f*f<(old.x**2+old.z**2)*((old.until-t)/old.duration)**2*.93)continue
    const q=old??{x:0,z:0,until:0,duration:0}
    q.x=x*f/Math.max(.3,d);q.z=z*f/Math.max(.3,d)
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
  }
 }
 function at(x:number,z:number,out:T.Vector2){
  const a=marks.get(id(x,z))
  if(!a||t>=a.until)return out.set(0,0)
  return out.set(a.x,a.z).multiplyScalar(smooth(0,1,(a.until-t)/a.duration))
 }
 return {at,jet,step,reset(){marks.clear();previous.clear();actors.clear()}}
}

type Exterior=(gx:number,gz:number)=>T.Vector3[][]|undefined
type RockSeat={faces:T.Vector3[][],plane:number,scale:number,y:number}

// A full-size field rock reaches less than one cell beyond its centre.
// Keep just the visible ground under it, including the surviving cave lip.
function rockSeat(p:Stem,data:TerrainData,exterior?:Exterior):RockSeat{
 const {x,z,size}=p,faces:T.Vector3[][]=[]
 const radius=Math.SQRT2*size // verified against the baked horizontal radii
 const point=(i:number,j:number)=>new T.Vector3(i*4,data.vertex(i,j),j*4)
 let plane=0,gentle=true
 for(let j=Math.floor((z-radius)/4);j<=Math.floor((z+radius)/4);j++)
  for(let i=Math.floor((x-radius)/4);i<=Math.floor((x+radius)/4);i++){
   const skin=exterior?.(i,j)
   if(skin){faces.push(...skin);gentle=false;continue}
   const u=x-i*4,v=z-j*4,edge=(u+v-4)*Math.SQRT1_2
   if(u>=0&&u<=4&&v>=0&&v<=4)plane=Math.min(u,4-u,v,4-v,Math.abs(edge))*Math.SQRT1_2
   const b=point(i,j+1),c=point(i+1,j)
   if(edge<=radius)faces.push([point(i,j),b,c])
   if(edge>=-radius)faces.push([c,b,point(i+1,j+1)])
  }
 // If all slopes agree within .014, the ground differs from the tangent
 // by at most .014 × sqrt(2) × scale. Scaling a full solve then changes
 // burial by at most .04 × scale, well inside the embedded part.
 if(gentle&&faces.every(([a,b,c])=>{
   // Both grid triangles have an axis-aligned corner, at a or c.
   const lower=a.x===b.x
   const dx=(c.y-(lower?a.y:b.y))*.25
   const dz=((lower?b.y:c.y)-a.y)*.25
   return (dx-p.dx)**2+(dz-p.dz)**2<=.014**2
 }))plane=size
 return {faces,plane,scale:0,y:0}
}

// Scale about the soil, never the elevated mesh origin. The spires in a
// formation share a buried base. Lifting the whole group at the highest
// point of a slope would expose the roots of its downhill columns.
export function fieldRockY(p:Stem,geometry:T.BufferGeometry,scale:number,data:TerrainData,exterior?:Exterior){
 if(p.kind==='basalt'||p.kind==='hoodoo'||p.kind==='tsingy')return p.y+.28*scale
 const seat=p.seat??=rockSeat(p,data,exterior)
 // Inside one triangle the support height relative to the root scales
 // linearly. A ridge can change the point of contact during the fade.
 const sample=scale<=seat.plane?seat.plane:scale
 if(sample!==seat.scale){
  seat.scale=sample
  // Embed 28 cm at unit scale, including through the distance fade.
  seat.y=rockLift(geometry,p.x,p.z,p.yaw,sample,seat.faces,.28*sample)
  if(seat.plane>=p.size)seat.faces.length=0
 }
 return scale===sample?seat.y:p.y+(seat.y-p.y)*scale/sample
}

export function livingField(scene:T.Scene,water:(x:number,z:number)=>number,opened:(x:number,z:number)=>boolean,modern=false,exterior?:Exterior){
 const tiles=new Map<string,Tile>(),pools=new Map<Kind,T.InstancedMesh>()
 const grass=grassMaterial(modern),lod=grassDetail()
 const wake=disturbance(),delta=new T.Vector2(),m=new T.Matrix4()
 const leaf=new T.MeshStandardMaterial({vertexColors:true,roughness:.79,side:T.DoubleSide})
 const mineral=new T.MeshStandardMaterial({vertexColors:true,roughness:.89})
 mineral.userData.surface=25
 leaf.userData.surface=26
 const stats=scene.userData.fieldStats={tiles:0,stems:0,blades:0,rocks:0,flowers:0,detail:0,blending:0}
 const wash:{id:number,x:number,z:number,power:number}[]=[]
 let clock=0,refresh=0,cover=0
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
 function seedTile(a:number,b:number,data:TerrainData,cleared:Set<string>):Tile{
  const seed=data.seed,id=planet(seed),stems:Stem[]=[],white=new T.Color(1,1,1)
  // Cache the 4 m corners. Interpolate on exactly the same diagonal as terrainMesh.
  const elev:number[]=[],cut:boolean[]=[]
  for(let j=0;j<3;j++)for(let i=0;i<3;i++){
   const u=a*2+i,v=b*2+j,y=data.vertex(u,v)
   elev.push(y);cut.push(!!data.edits[key(u>>5,v>>5)]&&Math.abs(data.raw(u*4,v*4)-y)>.12)
  }
  for(let j=0;j<4;j++)for(let i=0;i<4;i++){
   const k=(i>>1)+3*(j>>1)
   if(cut[k]||cut[k+1]||cut[k+3]||cut[k+4])continue
   const X=a*4+i,Z=b*4+j,rand=(n:number)=>hash(X,Z,seed+n)
   const x=X*2+.59+rand(40)*.82,z=Z*2+.59+rand(91)*.82
   if(cleared.has(key(X>>1,Z>>1))||opened(x,z))continue
   const u=(x-4*(X>>1))*.25,v=(z-4*(Z>>1))*.25,lower=u+v<=1
   const dx=(lower?elev[k+1]-elev[k]:elev[k+4]-elev[k+3])*.25
   const dz=(lower?elev[k+3]-elev[k]:elev[k+4]-elev[k+1])*.25
   const y=lower?elev[k]+4*(u*dx+v*dz):elev[k+4]+4*((u-1)*dx+(v-1)*dz)
   if(dx*dx+dz*dz>.86)continue
   const home=!id&&homeRegion(x,z),area=biome(x,z)
   if(home&&(Math.hypot(x,z)<275||track(x,z).d<15||Math.abs(z-65)<55&&x>90||Math.abs(x-155)<55&&z<110))continue
   if(id&&Math.hypot(x,z)<120)continue
   const top=water(x,z),depth=top-y
   const {wet,patch,dry,shade,style}=habitatAt(x,z,seed,y,area)
   const yaw=rand(4)*6.283,amount=rand(8)
   const add=(kind:Kind,size:number,tint=white,Y=y,ox=0,oz=0)=>{
    stems.push({x:x+ox,y:Y,z:z+oz,kind,size,yaw,dx,dz,tint})
   }
   // Keep companion roots inside the same 4 m clearing and on the
   // supporting triangle. Reserve channels through the denser banks.
   function cluster(kind:Species,n:number,scale:number,tint=white,afloat=false,offset=0){
    for(let k=offset;k<n+offset;k++){
     const ox=k?(rand(206+k)-.5)*1.86:0,oz=k?(rand(236+k)-.5)*1.86:0
     const a=u+ox*.25,b=v+oz*.25
     if(a<=0||b<=0||a>=1||b>=1||(a+b<=1)!==lower)continue
     const floor=y+dx*ox+dz*oz
     if(afloat&&top-floor<.085)continue
     if(!afloat&&depth<=0&&floor<top-.03)continue
     add(kind,scale*(.78+.43*rand(198+k)),tint,afloat?top+.073:floor,ox,oz)
     stems.at(-1)!.yaw+=k*2.4
    }
   }
   // The loose fraction is sorted by current, slope and parent rock. Place
   // it on the same triangle as its neighbours, never on a flooded surface.
   const bedLoad=(kind:Species,scale:number,count:number)=>{
    const [r,g,b]=rockTint[id],light=.76+.41*rand(652)
    cluster(kind,count,scale,new T.Color(r*light,g*light,b*light))
   }
   const strand=id===6||home&&area==='Sunrise Coast'
   const bank=home&&(area==='Riverlands'||area==='Beacon Reservoir')
   const shoal=depth> -1.8&&depth<2.2
   if((strand||bank)&&shoal&&amount<.15&&patch>.32&&Math.abs(x-42)>85){
    const kind=strand?(rand(60)<.14?'split':'chalkPebble'):'riverCobble'
    bedLoad(kind,kind==='split'?.36:.12+rand(11)*.15,kind==='split'?1:3)
   }
   if(depth>.05){
    if(!id&&home&&area==='Beacon Reservoir'&&depth<4.2&&amount<.56&&patch>.35&&Math.abs(z+2048)>170){
     cluster(rand(41)<.58?'whiteWaterLily':'duckweed',3,1.85,white,true)
    }else if((id===6||!id&&(!home||z>shore(x)))&&depth>1.4&&depth<68&&Math.abs(x-42)>85&&amount<.64){
     const group=patch>.58?colonies.coralGarden:patch<.34?colonies.reef:colonies.lagoon
     const [name,,,scale]=group[Math.floor(rand(23)*group.length)]
     const tint=new T.Color(1.48,1.26,1.32)
     cluster(name as Species,2,(scale as number)*(2.4+rand(9)*1.6),tint)
     if(depth<34&&rand(26)<.62)cluster(rand(12)<.79?'turtleGrass':'redOgo',3,1.27,tint,false,3)
     }else if(home&&area==='Riverlands'&&depth<1.09&&amount<.83&&Math.abs(x-riverX(z))>21&&Math.abs(Math.sin(z/260))>.32)
      cluster(rand(20)<.65?'reeds':'cattail',5,1.23)
    continue
   }
   if(id===4&&y<16)continue
   const desert=home&&area==='Desert valley',barren=id===1||id===2||id===4||desert
   if(amount<(barren?.088:.013)){
    const size=.18+rand(7)**3*(barren?1.54:.76)
    if(id===1){
     const kind=emberStone(size>.69&&patch>.39,x,z,dx*dx+dz*dz,patch,data)
     const rust=hash(Z,X,seed^0xbaadc),light=.85+.51*hash(X,Z,seed^0x3936)
     add(kind,size,new T.Color(1.19,.91-.32*rust,.73-.38*rust).multiplyScalar(light))
     continue
    }
    // Keep high-detail formations in clusters. Most of the scatter is gravel.
    const kind=size>.69&&patch>.39?outcrops[id]:!barren&&wet>.49&&shade>.22&&size>.37?'moss':'stone'
    const tint=kind==='stone'&&id===2?new T.Color(.54,1.22,1.91):
      kind==='stone'&&id===4?new T.Color(.39,.52,.72):new T.Color(swatch[id]).multiplyScalar(1.3)
    add(kind,size,tint)
    continue
   }
   // Scatter angular spalls at the foot of steep ground, then occasional
   // weathered nodules and porous spring deposits in the damp vegetation.
   const slope=dx*dx+dz*dz
   if(!shoal&&amount>.18&&amount<.18+(slope>.13?.105:.024)&&patch>.41){
    const kind=id===1||desert?'oxideChip':id===2?'slateChip':id===3?'violetGneiss':
      id===4?'lavaChip':id===5&&wet>.5?'lump':strand?'chalkPebble':bank?'riverCobble':'trovant'
    const big=kind==='lump'||kind==='trovant'
    bedLoad(kind,big?.32+rand(13)*.23:.14+rand(13)*.18,big?1:3)
    if(big)continue
   }
   if(barren||!id&&area==='Sunrise Coast'&&home&&y<2.8)continue
   if(home&&depth> -2.4&&amount<.72&&(area==='Beacon Reservoir'||area==='Riverlands'&&Math.abs(Math.sin(z/260))>.3)){
    cluster(rand(55)<.26?'floweringRush':rand(32)>.57?'cattail':'reeds',4,.78+.45*rand(20))
    continue
   }
   // Follow broad contours with two worn wheel lines and a flowering verge.
   const rut=home&&area==='Grasslands'&&dry<.8&&y<43?Math.abs((z+33*Math.sin(x*.009)+144)%288)-144:99
   const path=Math.abs(Math.abs(rut)-1.18)
   if(path<.65)continue
   const spec=grassProfiles[style],growth=(.86+.59*patch+spec.heightVariation*(rand(95)-.5))*smooth(.56,1.4,path)
   const tint=new T.Color(1,1,1)
   if(id===3)tint.setRGB(.53,1.14,6.7)
   else if(id===5)tint.setRGB(.66,1.12,1.22)
   else tint.setRGB(.59+dry*1.92+patch*.51,.76+.16*dry+.22*patch,.57+dry*.42)
   tint.multiplyScalar(.73+.33*rand(54)+.23*patch)
   add(style,spec.height*growth,tint)
   if((shade>.61||id===5||id===3)&&amount<.11+.17*patch)add('woodFern',.7+.9*rand(82),tint)
   else if(amount<(path<5?.91:.14+smooth(.28,.76,patch)*.46)&&style!=='lawn'&&dry<.94){
    const name=flowers[Math.floor(rand(15)*3)]
    cluster(name,path<5?5:3,growth*1.38)
   }
  }
  // Include tall reeds, bent tips and floating leaves above the bed.
  const x=a*8+4,z=b*8+4,bottom=Math.min(...elev)-2,top=Math.max(...elev)+7
  const bounds=new T.Sphere(new T.Vector3(x,(top+bottom)/2,z),Math.hypot(9,(top-bottom)/2))
  return {stems,a,b,x,z,bounds}
 }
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
  for(const jet of wash)wake.jet(jet.id,jet.x,jet.z,jet.power)
  wash.length=0;clock+=dt
  for(const mesh of pools.values())mesh.count=0
  stats.stems=stats.blades=stats.rocks=stats.flowers=0
  const cx=Math.floor(eye.x/8),cz=Math.floor(eye.z/8)
  for(const [k,o] of tiles)if(!radius||(eye.x-o.x)**2+(eye.z-o.z)**2>(radius+18)**2)tiles.delete(k)
  // Grow outwards. Bound work even on a teleport or fast descent.
  const limit=low?23:light?36:56
  let made=0
  // Visit only each ring's perimeter. Never re-scan the inner square.
  if(radius>0)outer:for(let r=0;r<=Math.ceil(radius/8)+1;r++)for(let s=0;s<Math.max(1,8*r);s++){
   const edge=r?Math.floor(s/(2*r)):0,t=r?s%(2*r)-r:0
   const a=cx+[t,r,-t,-r][edge],b=cz+[-r,t,r,-t][edge]
   if((a*8+4-eye.x)**2+(b*8+4-eye.z)**2>(radius+7)**2)continue
   const k=key(a,b)
   if(!tiles.has(k)){tiles.set(k,seedTile(a,b,data,cleared));if(++made>=limit)break outer}
  }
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
  for(const tile of tiles.values()){
   // Retain offscreen shadow casters near the viewer and all contact history.
   if(frustum&&(tile.x-eye.x)**2+(tile.z-eye.z)**2>18**2&&!frustum.intersectsSphere(tile.bounds))continue
   for(const p of tile.stems){
    const {x,y,z,yaw,size,kind,tint}=p,d2=(eye.x-x)**2+(eye.z-z)**2
    if(d2>radius*radius||cleared.size&&cleared.has(key(Math.floor(x/4),Math.floor(z/4))))continue
    const grass=blades(kind),rock=stone(kind),d=Math.sqrt(d2)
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
    mesh.setMatrixAt(i,m);mesh.setColorAt(i,tint)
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
 function reset(){tiles.clear();wake.reset();wash.length=0;cover=0;lod.reset()}
 return {draw,wash,reset,invalidate(touched:Set<string>,impact?:T.Vector3,radius=0,openings?:Set<string>){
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
