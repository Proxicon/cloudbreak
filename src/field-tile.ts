import {rockMesh,rockTint} from './rock-mesh'
import {rockDetails} from './rock-details.js'
import * as T from 'three'
import {grassProfiles} from '../vendor/weedsjs/blades.js'
import {colonies,specimens} from './specimens.js'
import {biome,habitatAt,hash,key,planet,riverX,shore,smooth,track,type TerrainData} from './terrain-data'
import {homeRegion} from './globe'
import {rockLift} from './rock-contact'
import {outcropAnchor} from './outcrops'
import type {Module} from './modules'

const species={...specimens,...rockDetails.clasts,...rockDetails.ember}
type Species=keyof typeof species
export type Blade='meadow'|'painterly'|'lawn'
export type Kind=Species|Blade|'stubble'|'fringe'
type Stem={x:number,y:number,z:number,size:number,yaw:number,dx:number,dz:number,kind:Kind,tint:T.Color,seat?:RockSeat,stoneId?:string}
export type Tile={x:number,z:number,bounds:T.Sphere,stems:Stem[],a:number,b:number}
const outcrops=['stone','hoodoo','concretion','tsingy','basalt','moss','stone','basalt'] as const
const swatch=[0xddd7af,0xffb387,0xbad9ee,0xcab6ff,0xc28e75,0xc1cd96,0x98cfc1,0xc1c5da]
const flowers=['poppy','cornflower','oxeyeDaisy'] as const
const rocks=new Set([...outcrops,...Object.keys(rockDetails.clasts),...Object.keys(rockDetails.ember)])
type Stone=typeof outcrops[number]|keyof typeof rockDetails.clasts|keyof typeof rockDetails.ember
export const stone=(n:Kind):n is Stone=>rocks.has(n)

// Cover loose lunar scatter without cutting a tile or consuming the resource.
// The renderer and cutter use the same full-size roots, independent of LOD.
// Reindex on placement, removal or a fresh server snapshot. Damage/repair
// changes hp in place, so consult the live part when testing a root.
export function lunarCover(parts:()=>Module[]|undefined){
 const cells=new Map<number,Module[]>()
 let previous:Module[]=[]
 const cell=(v:number)=>Math.floor(v/32)
 function covered(x:number,y:number,z:number,size:number){
  const near=cells.get(cell(x)*20001+cell(z))
  if(!near)return false
  for(const m of near){
   if(!m.hp||Math.abs(y-m.y)>2.5)continue
   const reach=(m.k===14?22:m.k===0?6:1.6)+Math.SQRT2*size
   if(Math.abs(x-m.x)<=reach&&Math.abs(z-m.z)<=reach)return true
  }
  return false
 }
 return ()=>{
  const list=parts()
  if(!list?.length){
   if(previous.length){previous=[];cells.clear()}
   return
  }
  if(list.length!==previous.length||list.some((m,i)=>previous[i]!==m)){
   previous=list.slice()
   cells.clear()
   for(const m of list){
    if(m.k!==0&&m.k<11)continue
    // The largest field root overhangs its centre by less than 3 m.
    const r=(m.k===14?22:m.k===0?6:1.6)+3
    for(let i=cell(m.x-r);i<=cell(m.x+r);i++)for(let j=cell(m.z-r);j<=cell(m.z+r);j++){
     const key=i*20001+j,group=cells.get(key)
     if(group)group.push(m)
     else cells.set(key,[m])
    }
   }
  }
  return cells.size?covered:undefined
 }
}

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

export type Exterior=(gx:number,gz:number)=>T.Vector3[][]|undefined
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

export function fieldTiles(water:(x:number,z:number)=>number,opened:(x:number,z:number)=>boolean,rocksOnly=false){
 return function seedTile(a:number,b:number,data:TerrainData,cleared:Set<string>):Tile{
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
   if(id&&Math.hypot(x,z)<120){
     // Keep the landing skids and both approach deposits accessible.
     if(id!==7||Math.hypot(x,z)<38||Math.abs(x)<16||Math.abs(x-70)<12)continue
   }
   const top=water(x,z),depth=top-y
   const {wet,patch,dry,shade,style}=habitatAt(x,z,seed,y,area)
   const yaw=rand(4)*6.283,amount=rand(8)
   const add=(kind:Kind,size:number,tint=white,Y=y,ox=0,oz=0,slot=0)=>{
    // Slot zero is the primary root. Gravel can share that root or lose
    // individual companions to water without renumbering the surviving stones.
    const p:Stem={x:x+ox,y:Y,z:z+oz,kind,size,yaw,dx,dz,tint}
    if(stone(kind))p.stoneId='f:'+a+','+b+':'+((4*j+i)*4+slot)
    stems.push(p)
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
     add(kind,scale*(.78+.43*rand(198+k)),tint,afloat?top+.073:floor,ox,oz,k+1)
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
    if(rocksOnly)continue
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
   const desert=home&&area==='Desert valley',barren=id===1||id===2||id===4||id===7||desert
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
    const kind=id===1||desert?'oxideChip':id===2||id===7?'slateChip':id===3?'violetGneiss':
      id===4?'lavaChip':id===5&&wet>.5?'lump':strand?'chalkPebble':bank?'riverCobble':'trovant'
    const big=kind==='lump'||kind==='trovant'
    bedLoad(kind,big?.32+rand(13)*.23:.14+rand(13)*.18,big?1:3)
    if(big)continue
   }
   if(rocksOnly||barren||!id&&area==='Sunrise Coast'&&home&&y<2.8)continue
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
}
