import {homeRegion,radii} from './globe'
import type {Specimen} from './prospect-save'
import {basaltAt} from './coast'
import {outcropAnchor} from './outcrops'
import {springs,streamZ} from './headwaters'
import {biome,damX,damZ,habitatAt,hash,key,lakeWidth,planet,riverX,shore,track,type TerrainData} from './terrain-data'

// Typical height, space reserved for the stem and roots, and crown reach in metres.
// The baked models have unit height. Both clients use the same size distribution.
export const shapes={
  oak:[17,1.1,8],beech:[19,.85,6.8],birch:[14,.44,3.7],scotsPine:[17,.62,4.5],
  sycamore:[19,.94,7.4],cypress:[17,.92,4.7],riverGum:[21,.85,6.2],
  spruce:[21,.7,4.6],fir:[25,.76,5.3],larch:[19,.65,5],
  burOak:[16,1.05,8],camelThorn:[9,.55,5.2],marula:[12,.7,5.8],
  pohutukawa:[12,1.08,6.7],stonePine:[15,.7,5.9],datePalm:[12,.48,4.5],
  fanPine:[19,.85,6.8],fanTree:[13,.65,5.4],dragon:[13,1.1,7.8],
  willow:[17,1.1,7.6],jacaranda:[15,.82,6.2],cedar:[21,.85,6],
  kapok:[31,2.45,10.8],rainbowGum:[26,1.12,7.8],fig:[17,1.35,8],
  banyan:[21,2.65,10.4],loopRoot:[13,2.4,6.5],poinciana:[15,1.05,8.5],
  seaGrape:[7,.61,3.9],coconut:[16,.53,5.9],almond:[13,.78,5.4],
  breadfruit:[15,.77,6.4],royalPalm:[22,.66,5.2],
} as const
type Species=keyof typeof shapes
export type ForestHabitat='woodland'|'bank'|'ridge'|'grassland'|'coast'|'luminaRidge'|'hollow'|'canopy'|'shelter'|'islandRim'|'islandCore'
export type ForestTree={
  key:string,cell:string,habitat:ForestHabitat,species:Species,seed:number,
  x:number,y:number,z:number,yaw:number,scale:number,height:number,
  trunk:number,crown:number,landmark:boolean
}
// Planted trees keep one seed, location and species through harvest, drought
// and recovery. Their separate ledger is also used by the cutter and roads.
export type GroveTree={
  id:string,species:Species,seed:number,x:number,y:number,z:number,yaw:number,
  litres:number,age:number,stump:boolean,dead:boolean,wear:number,stress:number
}
export function cultivated(t:GroveTree):ForestTree{
  const [h,trunk,crown]=shapes[t.species]
  const scale=t.stump?1:Math.max(.045,t.litres/500)
  const spread=scale*(1+.22*Math.min(1,t.age/86400))
  return {key:t.id,cell:t.id,x:t.x,y:t.y,z:t.z,yaw:t.yaw,scale,seed:t.seed,
    habitat:'bank',species:t.species,height:h*scale,trunk:trunk*spread,crown:crown*spread,landmark:false}
}
type Blocked=(x:number,z:number,r:number)=>boolean

// Reserve space before choosing a species. A change to a palette, a cut or a
// lower graphics preset must never slide another tree into a vacated spot.
// Fit an even number of cells in each half-circumference. Reflect rows at
// a pole and turn by half a planet, as in globe.canonical, in integer space.
function slot(i:number,j:number,n:number,seed:number){
  const row=j-2*n*Math.floor((j+n)/(2*n)),flip=Math.abs(row+.5)>n/2
  const v=flip?Math.sign(row)*n-1-row:row
  const col=i+(flip?n:0),u=col-2*n*Math.floor((col+n)/(2*n))
  const dx=hash(u,v,seed+37),dz=hash(u,v,seed+319)
  return {i,j,u,v,dx,dz,flip,rank:hash(u,v,seed+607)}
}
type Slot=ReturnType<typeof slot>

function separated(s:Slot,n:number,seed:number,gap:number){
  // Only a neighbouring cell can intersect the reservation. Inspect the
  // neighbours even across a chunk boundary, without sampling their terrain.
  const v=s.flip?1-s.dz:s.dz
  for(let j=v<gap?-1:0;j<=(v>1-gap?1:0);j++){
    for(let i=s.dx<gap?-1:0;i<=(s.dx>1-gap?1:0);i++){
      if(!i&&!j)continue
      const other=slot(s.i+i,s.j+j,n,seed)
      if(other.rank<s.rank||other.rank===s.rank&&(other.u<s.u||other.u===s.u&&other.v<s.v))continue
      const x=i+other.dx-s.dx,z=j+(other.flip?1-other.dz:other.dz)-v
      if(x*x+z*z<gap*gap)return false
    }
  }
  return true
}

// Do not fill the path through a Verdara arch or the centre of a Lumina
// mineral formation. These reservations also exist outside the visible ring.
function landmarkAt(id:number,seed:number,x:number,z:number,r:number){
  for(let i=Math.floor((x-r-16)/96);i<=Math.floor((x+r+16)/96);i++){
    for(let j=Math.floor((z-r-16)/96);j<=Math.floor((z+r+16)/96);j++){
      const arch=id===5
      const g=hash(j,i,seed+(arch?5:0))
      if(arch&&g<=.73)continue
      const f=hash(i,j,seed+(arch?14:0))
      const dx=(i+f)*96-x,dz=(j+g)*96-z
      if(arch?Math.abs(dx)<12+r&&Math.abs(dz)<8+r:dx*dx+dz*dz<(4+12*f+r)**2)return true
    }
  }
  return false
}

function homeHabitat(x:number,z:number,area:string):ForestHabitat|undefined{
  if(area==='Desert valley'||track(x,z).d<24||Math.abs(x-155)<84||Math.abs(z-65)<84)return
  const toRiver=Math.abs(x-riverX(z))
  if(toRiver<48||Math.abs(z-damZ)<60&&Math.abs(x-damX)<145)return
  if(area==='Beacon Reservoir'){
    // Keep clear of a reservoir drawn down by the sluice or a broken dam.
    if(toRiver<lakeWidth(z)+2)return
    return 'bank'
  }
  if(area==='Riverlands'){
    if(Math.abs(Math.sin(z/260))<.36)return
    return 'bank'
  }
  if(x>740&&x<2150&&z< -2300&&z> -4400){
    const spring=springs[z> -2978?0:z> -3608?1:2]
    if(Math.abs(z-streamZ(x,spring))<36)return
    return 'ridge'
  }
  const inland=shore(x)-z
  if(inland<192){
    if(inland<21&&inland> -200)return
    return 'coast'
  }
  if(area==='Woodland')return 'woodland'
  // Leave a driveable strip on either side of the wheel tracks in field.ts.
  const rut=Math.abs((z+33*Math.sin(x*.009)+144)%288)-144
  if(Math.abs(rut)<8)return
  return 'grassland'
}

function pick(habitat:ForestHabitat,r:number,patch:number,dry:number):Species{
  switch(habitat){
    case 'woodland':
      if(r<.12)return 'birch'
      if(r>.87)return 'scotsPine'
      return patch<.42?'scotsPine':r<.35?'beech':r<.78?'oak':'birch'
    case 'bank':return r<.44?'sycamore':r<.83?'cypress':'riverGum'
    case 'ridge':return r<.49?'spruce':r<.83?'fir':'larch'
    case 'grassland':return dry<.42?'burOak':r<.67?'camelThorn':'marula'
    case 'coast':return r<.36?'pohutukawa':r<.62?'stonePine':'datePalm'
    case 'luminaRidge':return r<.59?'fanPine':r<.86?'fanTree':'dragon'
    case 'hollow':return r<.36?'willow':r<.78?'jacaranda':'cedar'
    case 'canopy':return r<.31?'kapok':r<.63?'rainbowGum':'fig'
    case 'shelter':return r<.45?'banyan':r<.66?'loopRoot':'poinciana'
    case 'islandRim':return r<.32?'seaGrape':r<.82?'coconut':'almond'
    case 'islandCore':return r<.5?'breadfruit':r<.87?'almond':'royalPalm'
  }
}

// Open ground and wind-scoured ridges retain gaps. The common habitat sampler
// supplies coherent clusters across tiles rather than a uniform random mix.
const density:Record<ForestHabitat,number>={
  woodland:.49,bank:.77,ridge:.77,grassland:.16,coast:.74,
  luminaRidge:.46,hollow:.57,canopy:.88,shelter:.74,islandRim:.72,islandCore:.68
}

function frontierHabitat(id:number,y:number,slope:number,wet:number,stand:number,patch:number):ForestHabitat{
  if(id===3)return wet>.62&&y<70&&patch>.46&&slope<.08?'hollow':'luminaRidge'
  if(id===5)return wet>.67&&patch>.54&&slope<.06?'shelter':'canopy'
  if(id===6)return y<36||wet<.31||slope>.11?'islandRim':'islandCore'
  if(y<18)return 'coast'
  if(y>112)return 'ridge'
  return stand>.42?'woodland':'grassland'
}

// Check the same dynamic reservations and root footprint on a cached planting
// as on a freshly drawn tile. Openings and structures can change independently.
export function acceptsGround(data:TerrainData,x:number,z:number,y:number,r:number,crown:number,blocked?:Blocked){
  if(blocked?.(x,z,crown))return false
  const pad=Math.max(.48,r)
  if(r>1.5){
    // Large buttresses and aerial roots need continuous support beyond the
    // triangle under the trunk. Avoid openings on either side after a cut.
    for(let i=0;i<4;i++){
      const delta=i<2?pad:-pad,u=x+(i%2?delta:0),v=z+(i%2?0:delta)
      if(Math.abs(data.vertex(Math.round(u/4),Math.round(v/4))-y)>1||blocked?.(u,v,.2))return false
    }
  }
  // Test edit vertices touching the root footprint, including neighbour tiles.
  const left=Math.floor((x-pad)/4),right=Math.ceil((x+pad)/4)
  const top=Math.floor((z-pad)/4),bottom=Math.ceil((z+pad)/4)
  for(let a=left>>5;a<=right>>5;a++)for(let b=top>>5;b<=bottom>>5;b++){
    const edits=data.edits[key(a,b)]
    if(!edits)continue
    for(let i=Math.max(left,a*32);i<=Math.min(right,a*32+31);i++){
      for(let j=Math.max(top,b*32);j<=Math.min(bottom,b*32+31);j++){
        const bed=edits[(j-b*32)*32+i-a*32]
        if(Number.isFinite(bed)&&Math.abs(data.raw(i*4,j*4)-bed)>.12)return false
      }
    }
  }
  return true
}

const plantings=new WeakMap<TerrainData,Map<string,ForestTree[]>>()
export function planted(data:TerrainData){return plantings.get(data)}
export function plant(data:TerrainData,sites:Specimen[]){
  const tiles=new Map<string,ForestTree[]>()
  for(const {kind,name,x,y,z} of sites){
    if(kind!=='tree'||!Object.hasOwn(shapes,name))continue
    const species=name as Species,[height,trunk,crown]=shapes[species]
    const cell=key(Math.floor(x/4),Math.floor(z/4)),tile=key(Math.floor(x/128),Math.floor(z/128))
    const trees=tiles.get(tile)??[]
    trees.push({key:planet(data.seed)+':'+data.seed+':'+cell+':forest:3',cell,habitat:'woodland',species,
      x,y,z,yaw:0,scale:1,height,trunk,crown,landmark:false,seed:Math.floor(hash(x,z,data.seed)*0x100000000)})
    tiles.set(tile,trees)
  }
  if(tiles.size)plantings.set(data,tiles)
  else plantings.delete(data)
}
export function forestTile(data:TerrainData,cx:number,cz:number,cleared:ReadonlySet<string>,blocked?:Blocked):ForestTree[]{
  const trees:ForestTree[]=[],seed=data.seed,id=planet(seed)
  for(const t of planted(data)?.get(key(cx,cz))??[]){
    if(!cleared.has(t.cell)&&acceptsGround(data,t.x,t.z,t.y,t.trunk,t.crown,blocked))trees.push(t)
  }
  if(id!==0&&id!==3&&id!==5&&id!==6)return trees
  const half=Math.round(Math.PI*radii[id]),n=2*Math.round(half/32),pitch=half/n
  const x0=cx*128,z0=cz*128,gap=(id===5?7.9:3.35)/pitch
  // Leave the arch passage and the landing apron clear. Never shift the
  // reservation in response to wear or a fallen block moving downhill.
  const outcrop=outcropAnchor(data,cx,cz)
  const maxDensity=id===3?density.hollow:id===6?density.islandRim:id===5?density.canopy:density.ridge
  // Longitude offset keeps neighbour candidates from always straddling a
  // 4 m clearance boundary. Each slot still has a unique canonical address.
  for(let i=Math.floor(x0/pitch-.125);i<(x0+128)/pitch-.125;i++){
    for(let j=Math.floor(z0/pitch);j<(z0+128)/pitch;j++){
      const s=slot(i,j,n,seed)
      const x=(i+.125+s.dx)*pitch,z=(j+(s.flip?1-s.dz:s.dz))*pitch
      if(x<x0||x>=x0+128||z<z0||z>=z0+128)continue
      if(outcrop&&(x-outcrop.x)**2+(z-outcrop.z)**2<13**2)continue
      const lon=(s.u+.125+s.dx)*pitch,u=lon>=half?lon-2*half:lon,v=(s.v+s.dz)*pitch
      // Preserve the island launch, family arrival berths and objective sites.
      // The caller supplies additional reservations for solo sites and pads.
      if(id===6&&(Math.abs(u-42)<206||(u-42)**2+(v-62)**2<270**2))continue
      if(id&&((u-42)**2+(v-62)**2<95**2||u> -15&&u<128&&v>50&&v<950))continue
      if(id===3||id===5){
        if((u+124)**2+(v-96)**2<65**2||(u-205)**2+(v+163)**2<65**2||(u-424)**2+(v-314)**2<65**2)continue
      }
      const chance=hash(s.u,s.v,seed+173)
      if(chance>(id===3?.8:.9))continue
      const area=!id&&homeRegion(u,v)?biome(u,v):''
      const home=area?homeHabitat(u,v,area):undefined
      if(area&&(!home||chance>density[home]*1.4))continue
      if(!separated(s,n,seed,gap))continue

      // Use the actual ground triangle rather than a smoothed height function.
      const gx=Math.floor(u/4),gz=Math.floor(v/4),tx=u/4-gx,tz=v/4-gz
      const back=tx+tz>1
      const a=data.vertex(gx+Number(back),gz+Number(back))
      if(id===6?a<8:a< -1)continue
      // Sample climate on the containing triangle before paying for its other
      // corners. The density test uses only the height-independent channels.
      const {patch,stand,wet,shade,dry}=habitatAt(u,v,seed,a,area)
      const coverage=.48+.73*patch+.19*shade
      if(home==='grassland'&&patch<.62||chance>(home?density[home]:maxDensity)*coverage)continue
      const dx=data.vertex(gx+1,gz)-a,dz=data.vertex(gx,gz+1)-a
      const slope=(dx*dx+dz*dz)/16
      if(slope>.55)continue
      const y=back?a+dx*(1-tz)+dz*(1-tx):a+dx*tx+dz*tz
      if(id===6?y<=10:y<1)continue
      if(home==='bank'&&y<(area==='Beacon Reservoir'?24:2.2)||home==='ridge'&&y<23||home==='coast'&&y<3.25)continue
      const habitat=home??frontierHabitat(id,y,slope,wet,stand,patch)
      if(habitat==='grassland'&&patch<.62||chance>density[habitat]*coverage)continue
      const cell=key(gx,gz)
      if(cleared.size&&(cleared.has(cell)||(u!==x||v!==z)&&cleared.has(key(Math.floor(x/4),Math.floor(z/4)))))continue
      const species=pick(habitat,hash(s.u,s.v,seed+352),patch,dry)
      const [size,foot,width]=shapes[species]
      const landmark=hash(s.u,s.v,seed+507)<.055
      const scale=landmark?1.38:.65+.55*hash(s.u,s.v,seed+706)
      const trunk=foot*scale,crown=width*scale
      if(home&&basaltAt(u,v,trunk))continue
      if((id===3||id===5)&&landmarkAt(id,seed,u,v,trunk))continue
      const ground=x===u&&z===v?y:data.height(x,z)
      if(!acceptsGround(data,x,z,ground,trunk,crown,blocked))continue
      const yaw=Math.PI*2*hash(s.u,s.v,seed+436)
      // A 4 m cell can intersect at most two rows and two columns. Record
      // the original slot, even if its neighbours were rejected or removed.
      const slotIndex=(s.u&1)+2*(s.v&1)
      trees.push({
        key:`${id}:${seed}:${cell}:forest:${slotIndex}`,cell,habitat,species,
        seed:Math.floor(hash(s.u,s.v,seed+1021)*0x100000000),
        x,y:ground,z,yaw:s.flip?Math.PI-yaw:yaw,scale,height:size*scale,trunk,crown,landmark
      })
    }
  }
  return trees
}
