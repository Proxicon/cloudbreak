// Deterministic mineral and timber domain. Only changes to a site are saved.
// Rendering, collision and cutter contact all use the same convex stone faces.
import {biome,habitatAt,hash,key,planet,smooth,track,type TerrainData} from './terrain-data'
import {radii} from './globe'
import {acceptsGround,cultivated,forestTile,plant,type ForestTree,type GroveTree} from './forest'
import {Outcrops,type Formation,type Fall} from './outcrops'
import {cutRange,type Pose,type Grade} from './cutter'
import {miningModifiers} from './shipyard'
import type {VoidCell} from './caverns'
import {validTime,validProspect,stoneLimit,type ProspectState,type Mark,type Cut,type Drop,type Specimen} from './prospect-save'
import type {StoneShape,wheelRocks} from './wheel-rocks'
import {validSpecimens} from './test-sites.js'
export {validProspect,type ProspectState} from './prospect-save'

// The chase-camera check starts one metre behind the eye. The final
// resource ray always comes from the operator and uses the equipped range.
const maxShipSight=cutRange('Kestrel')*miningModifiers({range:true}).reach+1
type Point={x:number,y:number,z:number}
type Env={
  data:()=>TerrainData
  solid:(x:number,y:number,z:number)=>boolean
  support?:(x:number,z:number,y:number)=>number
  blocked:(x:number,y:number,z:number,r:number)=>boolean
  opened:(x:number,z:number)=>boolean
  cleared:()=>ReadonlySet<string>
  stone?:ReturnType<typeof wheelRocks>['target']
  wet?:(x:number,z:number)=>number
  occupied?:(x:number,y:number,z:number,r:number)=>boolean
  hazard?:(x:number,y:number,z:number,r:number)=>boolean
  forest?:(x:number,z:number,r:number)=>boolean
  treeRecovery?:(t:ForestTree)=>number
  wall?:(x:number,y:number,z:number)=>boolean
  fits?:(count:number)=>boolean
  dug?:(i:number,j:number,k:number)=>boolean
  liquid?:(i:number,j:number,k:number)=>boolean
}
const grades={
  oak:'hardwood',beech:'hardwood',birch:'timber',scotsPine:'timber',sycamore:'hardwood',
  cypress:'timber',riverGum:'hardwood',spruce:'timber',fir:'timber',larch:'timber',
  burOak:'hardwood',camelThorn:'timber',marula:'hardwood',pohutukawa:'hardwood',
  stonePine:'timber',datePalm:'timber',fanPine:'timber',fanTree:'hardwood',dragon:'hardwood',
  willow:'timber',jacaranda:'hardwood',cedar:'timber',kapok:'exotic',rainbowGum:'exotic',
  fig:'hardwood',banyan:'exotic',loopRoot:'exotic',poinciana:'hardwood',seaGrape:'hardwood',
  coconut:'timber',almond:'hardwood',breadfruit:'hardwood',royalPalm:'timber'
} as const satisfies Record<ForestTree['species'],string>
export const wood=(t:ForestTree)=>grades[t.species]
export const maturity=600, sprout=90, fallDuration=1.65
export const replacementDelay=1200
const sizes=['hand','small','medium','large','giant'] as const
const reach=[32,240,820,5200]
export type Reading=Point & {distance:number,depth:number,item?:string,size?:string}
type Shape=StoneShape|({type:'shard'} & Patch) |
  ({type:'rock'} & Pick<Formation,'x'|'y'|'z'|'form'|'yaw'|'height'|'scale'>) |
  ({type:'stem',radius:number} & Pick<ForestTree,'x'|'y'|'z'|'yaw'|'species'|'height'|'seed'>)
export type Hit=Point & {id:string,item:string,kind:'ore'|'tree'|'stump',rock?:'formation'|'slab'|'pebble'|'boulder',r:number,
  health:number,max:number,amount:number,shape:Shape}
type Result={item:string,amount:number,finished:boolean,rows:VoidCell[],falls?:Fall[]}

// Packed, convex rings give the same hard planes in Three, Gelatin and the
// authority. Each face is ordered counter-clockwise as seen from outside.
type Vertex=[number,number,number]
type Face={vertices:Vertex[],normal:Vertex,h:number,band:number}
function crystal(n:number,rings:[number,number][],turn:number){
  const faces:Face[]=[],radial=Array.from({length:n},(_,j)=>{
    const a=turn+2*Math.PI*(j+.14*hash(j,n,337))/n
    return [Math.cos(a),Math.sin(a)]
  })
  const levels=rings.map(([y,r])=>radial.map(([x,z]):Vertex=>[x*r,y,z*r]))
  function face(vertices:Vertex[],band:number){
    const [a,b,c]=vertices
    const u=b.map((v,j)=>v-a[j]),v=c.map((w,j)=>w-a[j])
    const x=u[1]*v[2]-u[2]*v[1],y=u[2]*v[0]-u[0]*v[2],z=u[0]*v[1]-u[1]*v[0]
    const length=Math.hypot(x,y,z)
    faces.push({vertices,normal:[x/length,y/length,z/length],h:(a[0]*x+a[1]*y+a[2]*z)/length,band})
  }
  face(levels[0],0)
  for(let i=1;i<levels.length;i++)for(let j=0;j<n;j++){
    const k=(j+1)%n,a=levels[i-1],b=levels[i]
    face([a[j],b[j],b[k],a[k]],i)
  }
  face([...levels[levels.length-1]].reverse(),levels.length)
  return faces
}
export const minerals=[
  crystal(7,[[-1,.48],[-.48,.95],[.13,1],[.78,.67],[1,.29]],.57),
  crystal(6,[[-1,.51],[-.68,.94],[.5,1],[.93,.29],[1,.09]],.13),
  crystal(9,[[-1,.56],[-.44,1],[.34,.93],[.88,.63],[1,.32]],.24)
]
export type Patch=Point & {rx:number,ry:number,rz:number,yaw:number,shear:number,form:number,max:number,amount:number}
export type Deposit=Point & {i:number,k:number,id:string,item:string,depth:number,size:typeof sizes[number],patches:Patch[]}
// Lateral lean is a shear, applied before yaw. Keep the inverse transform
// here in sync with the instance matrix used by prospect-view.
export function clipPatch(p:Patch,x:number,y:number,z:number,dx:number,dy:number,dz:number,radius=0){
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  const a=((x-p.x)*c-(z-p.z)*s)/p.rx-(y-p.y)/p.ry*p.shear,b=(y-p.y)/p.ry,d=((x-p.x)*s+(z-p.z)*c)/p.rz
  const u=(dx*c-dz*s)/p.rx-dy/p.ry*p.shear,v=dy/p.ry,w=(dx*s+dz*c)/p.rz
  let low=-Infinity,high=Infinity
  for(const {normal:[nx,ny,nz],h} of minerals[p.form]){
    const pad=radius?radius*Math.hypot(nx/p.rx,nz/p.rz):0
    const room=h+pad-nx*a-ny*b-nz*d,rate=nx*u+ny*v+nz*w
    if(rate>1e-9)high=Math.min(high,room/rate)
    else if(rate< -1e-9)low=Math.max(low,room/rate)
    else if(room< -1e-9)return
    if(low>high)return
  }
  return {low,high}
}
const special=['ironOre','titaniumOre','nickelOre','crystal','tungstenOre','manganeseOre','cobaltOre']
function mineral(id:number,x:number,z:number,y:number,wet:number,depth:number,roll:number){
  if(id===7){
    // Basaltic highlands with metal-rich deep seams and occasional
    // violet ilmenite outcrops close enough to spot before drilling.
    if(roll<(depth>=12?.34:.12))return 'ilmenite'
    if(roll<.47)return 'ironOre'
    if(roll<.61)return 'copperOre'
    if(roll<.76)return 'titaniumOre'
    return roll<.91?'basalt':'stone'
  }
  if(id===0){
    const area=biome(x,z)
    if(area==='Beacon Reservoir'||area==='Riverlands'||area==='Sunrise Coast'){
      if(roll<.42||depth>25)return 'copperOre'
    }else if(roll<(area==='Woodland'?.12:.28)+(depth>4?.23:0))return 'ironOre'
    return wet<.37||depth>19?'granite':'stone'
  }
  if(id===1&&(y>64||depth>20)&&roll<.71||
     id===2&&y<0&&depth>=4&&roll<.74||
     id===3&&(y<76||wet>.61)&&roll<.63||
     id===4&&depth>=8&&roll<.66||
     id===5&&wet>.47&&roll<.63||
     id===6&&y< -65&&roll<.7)return special[id]
  if(id===4)return depth>4||roll<.46?'obsidian':'basalt'
  if(id===1||id===6)return wet<.41||depth>16?'basalt':'stone'
  return depth>10||y>76?'granite':'stone'
}
// One stable candidate per 64 m square. A site can cross a section face,
// so collision and scans query the owning square plus the narrow halo.
const pitch=64,halo=16
function site(data:TerrainData,i:number,k:number,extra=false){
  const seed=data.seed,id=planet(seed),rnd=(n:number)=>hash(i,k,seed+96131*n)
  const lesson=!id&&i===-1&&k===-2,quarry=!id&&i===0&&k===-2
  const shelf=id===7&&k===-2&&(i===0||i===1)
  if((lesson||quarry||shelf)?extra:(rnd(1)<.23)!==extra)return
  const x=shelf?(i?70:2):lesson?-38:quarry?30:i*pitch+6+4*Math.floor(14*rnd(2))
  const z=lesson?-102:quarry||shelf?-90:k*pitch+6+4*Math.floor(14*rnd(3))
  const half=Math.round(Math.PI*radii[id])
  if(Math.abs(x)>=half-halo||Math.abs(z)>=half/2-halo||data.protected(x,z))return
  if(!id){
    if(track(x,z).d<30||x> -116&&x<248&&z> -82&&z<142||Math.abs(x-155)<74&&z> -35||
       Math.abs(z-65)<64&&x>72)return
  }else if(id===7){
    if(Math.hypot(x,z)<58)return
  }else if(Math.hypot(x-42,z-62)<100||x> -15&&x<128&&z>50&&z<950||
    (id===3||id===5)&&(Math.hypot(x+124,z-96)<66||Math.hypot(x-205,z+163)<66||Math.hypot(x-424,z-314)<66))return
  // x and z are both cell centres. At the B-D diagonal the two raw
  // endpoints have equal weight even when later drilling removes the lip.
  const bed=.5*(data.raw(x-2,z+2)+data.raw(x+2,z-2))
  const roll=rnd(4),level=shelf?3:lesson||quarry?2:roll<.13?0:roll<.4?1:roll<.72?2:roll<.91?3:4
  const depth=shelf?(i?10:0):lesson?1.05:quarry?0:level===4?38+Math.floor(42*rnd(6)):
    rnd(5)<(level===3?.16:.46)?0:4+Math.floor(33*rnd(6))
  const wet=id===7?0:habitatAt(x,z,seed,bed).wet
  const item=shelf?(i?'titaniumOre':'ilmenite'):lesson?'ironOre':quarry?'stone':mineral(id,x,z,bed,wet,depth,rnd(7))
  return {id:key(i,k),i,k,x,y:bed-depth,z,item,depth,size:sizes[level]}
}
type Site=NonNullable<ReturnType<typeof site>>
const copyMark=(m:Mark):Mark=>({...m,wear:m.wear.slice(),...(m.drops&&{drops:m.drops.map(d=>({...d}))})})
const dropHeight=(d:Drop,now:number)=>Math.max(d.rest,d.from-4.905*Math.max(0,now-d.start)**2)
function assemble(s:Site,seed:number):Deposit{
  const level=sizes.indexOf(s.size),patches:Patch[]=[]
  const lunar=planet(seed)===7
  const count=[1,2,4,7,13][level],height=[.4,1.62,3.8,8.4,18][level] // giant = ten 1.8 m pilots
  const shape=s.item==='crystal'||s.item==='obsidian'?1:s.item==='stone'||s.item==='basalt'?2:0
  const jitter=(n:number)=>hash(s.i,s.k,seed+131071*n)
  for(let n=0;n<count;n++){
    const a=jitter(0)*Math.PI*2+2.4*n
    const ring=n===0?0:lunar&&level===3?.46:n<=5?.23:.401
    const span=height*ring*(.89+.2*jitter(n+18))
    const ry=height*(n===0?.5:.135+.222*jitter(n+52))
    const rx=ry*(n===0?.61:.49+.29*jitter(n+27))
    const sink=n===0?0:lunar&&s.depth===0?.1+.11*jitter(n+41):.3+.69*jitter(n+41)
    patches.push({x:s.x+span*Math.cos(a),y:s.y-(.5*height-ry)*sink,
      z:s.z+span*Math.sin(a),rx,ry,rz:rx*(.68+.32*jitter(n+35)),yaw:-a,shear:.08+.25*jitter(n+4),
      form:n&&n%3===0?(shape+1)%3:shape,max:[1,2,3,4,5][level]+Number(n===0&&level>1),
      amount:[2,5,9,14,20][level]+Number(n===0)*level})
  }
  return {...s,patches}
}

export const stem=(t:ForestTree)=>Math.min(.052*t.height,Math.max(.21,t.trunk*.71))
export type RoadStump=Point & {tree:ForestTree,r:number,height:number}
export type RoadTree=RoadStump & {small:boolean}
const noClearings=new Set<string>()
export const stumpHeight=.72
const stumpRadius=(t:ForestTree)=>stem(t)*1.1
const range=(p:Point,q:Point)=>Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)
const tile=(v:number)=>Math.floor(v/pitch)
const near=(p:Point,x:number,z:number,r:number)=>(p.x-x)**2+(p.z-z)**2<=r*r
type Contact={epoch:number,pose:Pose,tree?:ForestTree,planting?:GroveTree,body?:Deposit,patch?:number,rock?:Formation}
function trunkHit(t:ForestTree,p:Pose,stump:boolean){
  const radius=stump?stumpRadius(t):stem(t),top=stump?stumpHeight:t.height*.56
  const x=p.x-t.x,y=p.y+p.eye-t.y,z=p.z-t.z
  const a=p.flat**2,b=(x*p.dx+z*p.dz)*p.flat,c=x*x+z*z-radius*radius
  const d=b*b-a*c
  if(d<0)return
  let low=0,high=p.reach
  if(a<1e-10){if(c>0)return}
  else{low=Math.max(low,(-b-Math.sqrt(d))/a);high=Math.min(high,(-b+Math.sqrt(d))/a)}
  if(Math.abs(p.dy)<1e-10){if(y<0||y>top)return}
  else{
    const u=-y/p.dy,v=(top-y)/p.dy
    low=Math.max(low,Math.min(u,v));high=Math.min(high,Math.max(u,v))
  }
  if(low<=high)return low
}
export class Prospect{
  private env:Env
  private marks=new Map<string,Mark>()
  private stones=new Map<string,{wear:number,x:number,z:number,radius:number}>()
  stoneGone=(id:string)=>this.stones.get(id)?.wear===0
  private wearStone(id:string,wear:number){
    const previous=this.stones.get(id)
    if(previous){previous.wear=wear;return}
    // Resolve the parent tile once, not for every pilot's nearby snapshot.
    const [a,b]=id.slice(2,id.lastIndexOf(':')).split(',').map(Number)
    const size=id[0]==='f'?8:128
    this.stones.set(id,{wear,x:(a+.5)*size,z:(b+.5)*size,radius:size===8?480:1900})
  }
  private trees=new Map<string,Cut>()
  private tended:GroveTree[]=[]
  setGrove(sites:GroveTree[]){this.tended=sites}
  private roadGroves=new Map<string,ForestTree[]>()
  private cache=new Map<string,Deposit|null>()
  private contacts=new WeakMap<Hit,Contact>()
  private next=Infinity
  private epoch=0
  private seconds=0
  private falling=new Set<string>()
  private settling=new Map<string,number>()
  private specimens:Specimen[]=[]
  private plantedOre=new Map<string,Site>()
  private rocks:Outcrops
  constructor(env:Env){this.env=env;this.rocks=new Outcrops(env)}
  bindStones(sample:ReturnType<typeof wheelRocks>){this.env.stone=sample.target}
  private installOre(t:Specimen){
    const {x,y,z,name:item}=t,i=tile(x),k=tile(z),id=key(i,k)
    this.plantedOre.set(id,{x,y,z,i,k,id,item,depth:0,size:'medium'})
    this.cache.delete(id)
  }
  // Each test object occupies an empty slot in the original site grid.
  // A command cannot overwrite another pilot's tree, ore wear or fall ledger.
  place(kind:Specimen['kind'],name:string,origin:Point,yaw:number){
    const e=this.env,d=e.data()
    if(this.specimens.length>=128)throw Error('Surface specimen limit reached')
    const pad=kind==='formation'?13:kind==='tree'?6:3
    for(const distance of [10,14,19,26,34,46,60])for(const delta of [0,-.32,.32,-.67,.67,-1,1]){
      const x=Math.round(origin.x-distance*Math.sin(yaw+delta)),z=Math.round(origin.z-distance*Math.cos(yaw+delta))
      const y=d.height(x,z),t={x,y,z,kind,name},next=[...this.specimens,t]
      if(distance<pad+3||Math.abs(origin.y-y)>26||!validSpecimens(next)||e.opened(x,z)||e.blocked(x,y,z,pad)||
        e.occupied?.(x,y,z,pad)||e.hazard?.(x,y,z,pad)||y<(e.wet?.(x,z)??-Infinity)||
        this.obstructs(x,y,z,pad,12)||this.roadTrees(x,z,pad,this.seconds).length)continue
      if(kind==='formation'){
        const margin=(v:number)=>Math.abs(v-128*Math.floor(v/128)-64)
        if(margin(x)>40||margin(z)>40||!this.rocks.install(t))continue
      }else if(kind==='rock'){
        const i=tile(x),k=tile(z)
        if(this.marks.has(key(i,k))||this.body(i,k))continue
        this.installOre(t)
      }else{
        const i=Math.floor(x/128),k=Math.floor(z/128),cell=key(Math.floor(x/4),Math.floor(z/4))
        if(this.plantings(i,k).some(tree=>tree.cell===cell))continue
        plant(d,next)
        if(!this.grove(i,k).some(tree=>tree.x===x&&tree.z===z)){plant(d,this.specimens);continue}
        this.invalidateTrees()
      }
      this.specimens=next
      this.epoch++
      return t
    }
    throw Error('No clear spot ahead · face open dry ground and retry')
  }
  get revision(){return this.epoch}
  get worldSeed(){return this.env.data().seed}
  blocksHull(...args:Parameters<Outcrops['blocksHull']>){return this.rocks.blocksHull(...args)}
  formations(x:number,z:number,r:number){return this.rocks.nearby(x,z,r)}
  feet(x:number,z:number,r:number){return this.rocks.feet(x,z,r)}
  safeErosion(x:number,z:number,r:number,depth=0){return this.rocks.safeErosion(x,z,r,depth)}
  safeCut(rows:VoidCell[],profiles?:Grade[]){return this.rocks.safeCut(rows,profiles)}
  recheck(x:number,z:number,r:number){
    this.invalidateTrees()
    const falls=this.rocks.recheck(x,z,r)
    if(falls.length)this.epoch++
    this.releaseOre(x,z,r+6)
    return falls
  }
  // Sample the actual sheared lower face, including its rim, so a narrow
  // bore does not pull a wide crystal through an intact ledge. Use the
  // connected air column at each foot, not the terrain roof or waterline.
  private landing(p:Patch){
    const e=this.env,bottom=p.y-p.ry,c=Math.cos(p.yaw),s=Math.sin(p.yaw)
    const floor=(x:number,z:number)=>e.support?.(x,z,bottom)??e.data().height(x,z)
    let bed=floor(p.x,p.z)
    if(bed>=bottom-.001||e.solid(p.x,p.y,p.z))return p.y
    for(const [u,,v] of minerals[p.form][0].vertices){
      const x=(u-p.shear)*p.rx,z=v*p.rz
      bed=Math.max(bed,floor(p.x+c*x+s*z,p.z-s*x+c*z))
      if(bed>=bottom-.001)return p.y
    }
    return bed+p.ry
  }
  releaseOre(x:number,z:number,r:number){
    this.visited(x,z,r,b=>{
      let mark=this.marks.get(b.id)
      for(const [n,p] of b.patches.entries()){
        if(this.wear(b,n)>=p.max)continue
        const old=mark?.drops?.find(d=>d.n===n)
        const rest=this.landing(p)
        if(rest>=(old?.rest??p.y)-.001)continue
        if(!mark){
          if(this.marks.size>=100000)return
          this.marks.set(b.id,mark={i:b.i,k:b.k,wear:[]})
        }
        if(old&&p.y>old.rest)old.rest=rest // further digging must not reset velocity
        else{
          const drop={n,start:this.seconds,from:p.y,rest}
          if(old)Object.assign(old,drop)
          else (mark.drops??=[]).push(drop)
        }
        this.falling.add(b.id)
        this.epoch++
      }
    },true)
  }
  get movingOre(){return this.falling.size>0}
  gravity(now:number,land?:(x:number,y:number,z:number,drop:number)=>void){
    if(!validTime(now))return
    const previous=this.seconds
    this.seconds=now
    for(const id of this.falling){
      const mark=this.marks.get(id)!
      const b=this.body(mark.i,mark.k)
      let moving=false
      if(b)for(const d of mark.drops!){
        const p=b.patches[d.n]
        if(!p||this.wear(b,d.n)>=p.max)continue
        p.y=dropHeight(d,now)
        if(!d.n)b.y=p.y
        if(p.y>d.rest)moving=true
        else if(land&&dropHeight(d,previous)>d.rest&&now-previous<.5)
          land(p.x,p.y-p.ry,p.z,d.from-d.rest)
      }
      if(!moving)this.falling.delete(id)
    }
  }
  private body(i:number,k:number,original=false){
    const id=key(i,k),m=this.marks.get(id)
    if(m?.skip||m?.due!==undefined)return
    const cached=this.cache.get(id)
    if(cached!==undefined)return cached??undefined
    const data=this.env.data(),s=this.plantedOre.get(id)??site(data,i,k,m?.extra)
    const b=s?assemble(s,data.seed):null
    if(b){
      for(const [n,p] of b.patches.entries()){
        const d=m?.drops?.find(q=>q.n===n)
        if(d)p.y=dropHeight(d,this.seconds)
        // Already excavated worlds predate the drop ledger. Resolve them
        // on first use without claiming ore or scanning the cave journal.
        else if(!original&&this.env.support)p.y=this.landing(p)
      }
      b.y=b.patches[0].y
    }
    if(this.cache.size>=768)this.cache.delete(this.cache.keys().next().value!)
    this.cache.set(id,b)
    return b??undefined
  }
  wear(b:Deposit,n:number){return this.marks.get(b.id)?.wear[n]??0}
  cut(t:ForestTree){return this.trees.get(t.key)}
  growth(t:ForestTree,now:number){
    const m=this.trees.get(t.key)
    if(!m||m.cut===undefined)return 1
    if(m.removed)return 0
    const age=now-m.cut
    if(age<sprout)return 0
    return .09+.91*smooth(sprout,maturity,age)
  }
  private visited(x:number,z:number,r:number,visit:(b:Deposit)=>void,original=false){
    const endX=tile(x+r+halo),endZ=tile(z+r+halo)
    for(let i=tile(x-r-halo);i<=endX;i++)for(let k=tile(z-r-halo);k<=endZ;k++){
      const b=this.body(i,k,original)
      if(b&&(b.x-x)**2+(b.z-z)**2<=(r+halo)**2)visit(b)
    }
  }
  deposits(x:number,z:number,r:number){
    const result:Deposit[]=[]
    this.visited(x,z,r,b=>result.push(b))
    return result
  }
  private surface(x:number,y:number,z:number,test:'floor'|'roof'|'solid'){
    const outcrop=this.rocks.surface(x,y,z,test)
    if(test==='solid'&&outcrop)return 1
    let floor=test==='floor'?outcrop:-Infinity,roof=test==='roof'?outcrop:Infinity
    for(let i=tile(x-halo);i<=tile(x+halo);i++)for(let k=tile(z-halo);k<=tile(z+halo);k++){
      const b=this.body(i,k)
      if(!b||Math.abs(b.x-x)>halo||Math.abs(b.z-z)>halo)continue
      for(let n=0;n<b.patches.length;n++){
        const p=b.patches[n]
        if(Math.abs(p.x-x)>p.rx*1.4||Math.abs(p.z-z)>p.rx*1.4||this.wear(b,n)>=p.max)continue
        const interval=clipPatch(p,x,0,z,0,1,0)
        if(!interval)continue
        if(test==='solid'&&y>=interval.low&&y<=interval.high)return 1
        if(interval.low<y+.2||interval.high<=y+.45)floor=Math.max(floor,interval.high)
        if(interval.low>=y+.2)roof=Math.min(roof,interval.low)
      }
    }
    return test==='solid'?0:test==='floor'?floor:roof
  }
  solid(x:number,y:number,z:number){return this.surface(x,y,z,'solid')===1}
  obstructs(x:number,y:number,z:number,r:number,h:number){
    return this.rocks.obstructs(x,y,z,r,h)||this.depositObstructs(x,y,z,r,h)
  }
  depositObstructs(x:number,y:number,z:number,r:number,h:number){
    // Expand the same rock planes by the actor's horizontal footprint.
    // A small ankle clearance lets the pilot step onto a low facet.
    for(let i=tile(x-r-halo);i<=tile(x+r+halo);i++)for(let k=tile(z-r-halo);k<=tile(z+r+halo);k++){
      const b=this.body(i,k)
      if(!b||Math.abs(b.x-x)>r+halo||Math.abs(b.z-z)>r+halo)continue
      for(let n=0;n<b.patches.length;n++){
        const p=b.patches[n]
        if(y+.27>p.y+p.ry||y+h<p.y-p.ry||(x-p.x)**2+(z-p.z)**2>(r+p.rx*1.4)**2||this.wear(b,n)>=p.max)continue
        const interval=clipPatch(p,x,0,z,0,1,0,r)
        if(interval&&interval.high>y+.27&&interval.low<y+h)return true
      }
    }
    return false
  }
  floor(x:number,z:number,y:number){return this.surface(x,y,z,'floor')}
  roof(x:number,y:number,z:number){return this.surface(x,y,z,'roof')}
  private excluded=(x:number,z:number,r:number)=>{
    const e=this.env
    return e.opened(x,z)||(e.forest?.(x,z,r)??e.blocked(x,e.data().height(x,z),z,r))
  }
  private grove(i:number,k:number){
    return forestTile(this.env.data(),i,k,this.env.cleared(),this.excluded)
  }
  private plantings(i:number,k:number){
    const id=key(i,k)
    let grove=this.roadGroves.get(id)
    if(!grove){
      grove=forestTile(this.env.data(),i,k,noClearings)
      if(this.roadGroves.size>=256)this.roadGroves.delete(this.roadGroves.keys().next().value!)
      this.roadGroves.set(id,grove)
    }
    return grove
  }
  private rooted(t:ForestTree,cleared:ReadonlySet<string>){
    if(cleared.size&&(cleared.has(t.cell)||cleared.has(key(Math.floor(t.x/4),Math.floor(t.z/4)))))return false
    return acceptsGround(this.env.data(),t.x,t.z,t.y,t.trunk,t.crown,this.excluded)
  }
  invalidateTrees(){this.roadGroves.clear()}
  roadStumps(x:number,z:number,r:number,now=this.seconds):RoadStump[]{
    const result:RoadStump[]=[]
    for(const site of this.tended)if(site.stump&&near(site,x,z,r+3)){
      if(this.env.opened(site.x,site.z))continue
      const tree=cultivated(site),radius=stumpRadius(tree)
      if(near(tree,x,z,r+radius))result.push({x:site.x,y:site.y,z:site.z,tree,r:radius,height:stumpHeight})
    }
    if(!this.trees.size)return result
    const span=r+3,cleared=this.env.cleared()
    // Search the same cached plantings as the bumper, including debug
    // trees. The stump is fixed from the first frame of the falling crown
    // until uprooting or sprouting. A flattened sapling leaves no stump.
    for(let i=Math.floor((x-span)/128);i<=Math.floor((x+span)/128);i++)
      for(let k=Math.floor((z-span)/128);k<=Math.floor((z+span)/128);k++){
        for(const t of this.plantings(i,k)){
          if(!near(t,x,z,span))continue
          const m=this.trees.get(t.key)
          if(m?.cut===undefined||m.removed||m.crushed||now>=m.cut+sprout)continue
          const radius=stumpRadius(t)
          if(!near(t,x,z,r+radius)||!this.rooted(t,cleared))continue
          result.push({x:t.x,y:t.y,z:t.z,tree:t,r:radius,height:stumpHeight})
        }
      }
    return result
  }
  roadTrees(x:number,z:number,r:number,now:number):RoadTree[]{
    const result:RoadTree[]=[],e=this.env,cleared=e.cleared()
    for(const site of this.tended)if(!site.stump&&site.litres>0&&near(site,x,z,r+3)){
      if(e.opened(site.x,site.z))continue
      const tree=cultivated(site),radius=stem(tree)
      if(near(tree,x,z,r+radius))result.push({x:site.x,y:site.y,z:site.z,tree,r:radius,height:tree.height,small:false})
    }
    // Include roots across a section edge. Even the widest landmark stem
    // is under 3 m. Only cache plantings, never live clearance or growth.
    const span=r+3
    for(let i=Math.floor((x-span)/128);i<=Math.floor((x+span)/128);i++)
      for(let k=Math.floor((z-span)/128);k<=Math.floor((z+span)/128);k++){
        for(const t of this.plantings(i,k)){
          if(!near(t,x,z,span))continue
          const scale=this.growth(t,now)*(e.treeRecovery?.(t)??1)
          const radius=stem(t)*scale,height=t.height*scale
          if(scale<=0||!near(t,x,z,r+radius))continue
          if(!this.rooted(t,cleared))continue
          // A short, thick trunk can still stop the bumper. A new shoot
          // from the same slot yields until it has grown back.
          const small=radius<=.32&&height<=12&&(this.trees.size<100000||this.trees.has(t.key))
          result.push({x:t.x,y:t.y,z:t.z,tree:t,r:radius,height,small})
        }
      }
    return result
  }
  flattenTree(contact:RoadTree,angle:number,now:number){
    if(!validTime(now)||!Number.isFinite(angle))return false
    // Another vehicle or a cutter may already have felled this tree.
    const live=this.roadTrees(contact.x,contact.z,0,now).find(q=>q.tree.key===contact.tree.key)
    if(!live?.small)return false
    const t=live.tree
    this.trees.set(t.key,{id:t.key,x:t.x,y:t.y,z:t.z,wear:0,when:now,cut:now,
      angle:Math.atan2(Math.sin(angle),Math.cos(angle)),crushed:this.growth(t,now)})
    this.next=Math.min(this.next,now+maturity)
    this.epoch++
    return true
  }
  restingTilt(t:ForestTree,scale:number,angle:number){
    const reach=.72*t.height*scale
    const ground=this.env.data().height(t.x+Math.sin(angle)*reach,t.z+Math.cos(angle)*reach)
    return Math.atan2(reach,ground-t.y)
  }
  private trunkSites(x:number,z:number,r:number,visit:(t:ForestTree)=>void){
    for(let i=Math.floor((x-r)/128);i<=Math.floor((x+r)/128);i++)
      for(let k=Math.floor((z-r)/128);k<=Math.floor((z+r)/128);k++){
        for(const t of this.plantings(i,k))if((x-t.x)**2+(z-t.z)**2<=r*r)visit(t)
      }
  }
  target(p:Pose,now=this.seconds){
    if(!validTime(now)||![p.x,p.y,p.z,p.dx,p.dy,p.dz,p.flat,p.eye,p.reach].every(Number.isFinite)||
       p.reach<0||p.reach>(p.kind==='Kestrel'?maxShipSight:100))return
    const x=p.x,y=p.y+p.eye,z=p.z,dx=p.dx*p.flat,dy=p.dy,dz=p.dz*p.flat
    let distance=p.reach+.00001,found:Hit|undefined
    const contact:Contact={epoch:this.epoch,pose:{...p}}
    // Enclose the projected segment rather than searching a full range
    // behind the ship. A vertical shot needs only the sites under the eye.
    const half=p.reach*.5
    this.visited(x+dx*half,z+dz*half,Math.abs(p.flat)*half,b=>{
      for(let n=0;n<b.patches.length;n++){
        const a=b.patches[n],health=a.max-this.wear(b,n)
        if(health<=0)continue
        const ray=clipPatch(a,x,y,z,dx,dy,dz)
        if(!ray||ray.high<0||ray.low>=distance)continue
        distance=Math.max(0,ray.low)
        const chamber=b.size==='giant'&&!this.marks.get(b.id)?.opened&&!this.marks.get(b.id)?.drops
        found={id:b.id+'#'+n,item:b.item,kind:'ore',x:x+dx*distance,y:y+dy*distance,z:z+dz*distance,
          r:chamber?36:Math.max(a.ry,1)*2.6,health,max:a.max,amount:a.amount,shape:{type:'shard',...a}}
        contact.body=b;contact.patch=n
      }
    })
    const rock=this.rocks.target(x,y,z,dx,dy,dz,distance)
    if(rock){
      const {f,d,health,max,amount}=rock
      distance=d
      found={id:'rock:'+f.id,item:f.item,kind:'ore',rock:f.fallen?'slab':'formation',
        x:x+d*dx,y:y+d*dy,z:z+d*dz,r:f.radius,health,max,amount,
        shape:{type:'rock',x:f.x,y:f.y,z:f.z,form:f.form,yaw:f.yaw,height:f.height,scale:f.scale}}
      contact.rock=f
    }
    const trunkHalf=distance*.5
    this.trunkSites(x+dx*trunkHalf,z+dz*trunkHalf,Math.abs(p.flat)*trunkHalf+3,t=>{
      const m=this.trees.get(t.key),stump=m?.cut!==undefined
      if(m?.removed||m?.crushed||stump&&(now-m.cut!<fallDuration||now-m.cut!>=sprout))return
      const d=trunkHit(t,p,stump)
      if(d===undefined||d>=distance||!this.rooted(t,this.env.cleared())||(this.env.treeRecovery?.(t)??1)<1)return
      distance=d
      const max=stump?2:Math.min(7,Math.ceil(2+stem(t)*2))
      found={id:t.key,item:wood(t),kind:stump?'stump':'tree',x:x+dx*d,y:y+dy*d,z:z+dz*d,
        r:stump?2:Math.max(2,t.height*.6),health:max-(m?.wear??0),max,
        amount:stump?0:Math.max(10,Math.round(t.height*1.45)),
        shape:{type:'stem',x:t.x,y:t.y,z:t.z,species:t.species,yaw:t.yaw,height:t.height,seed:t.seed,radius:stem(t)}}
      contact.tree=t
    })
    // A cultivated stump uses the same ray and cutting cadence as its wild
    // counterpart. Only mature trees yield timber, preventing repeated
    // harvesting of a newly watered shoot.
    for(const site of this.tended){
      if(!site.stump&&!site.dead&&site.litres<500||!near(site,x,z,distance+3))continue
      if(this.env.opened(site.x,site.z))continue
      const t=cultivated(site),stump=site.stump,d=trunkHit(t,p,stump)
      if(d===undefined||d>=distance)continue
      distance=d
      const max=stump?2:Math.min(7,Math.ceil(2+stem(t)*2))
      found={id:t.key,item:wood(t),kind:stump?'stump':'tree',x:x+dx*d,y:y+dy*d,z:z+dz*d,
        r:stump?2:Math.max(2,t.height*.6),health:max-site.wear,max,
        amount:stump||site.dead?0:Math.max(10,Math.round(t.height*1.45)),
        shape:{type:'stem',x:t.x,y:t.y,z:t.z,species:t.species,yaw:t.yaw,height:t.height,seed:t.seed,radius:stem(t)}}
      contact.planting=site
    }
    const stone=this.env.stone?.(x,y,z,dx,dy,dz,distance)
    if(stone){
      const {id,item,rock,d,max,amount,shape}=stone
      distance=d
      found={id,item,kind:'ore',rock,x:x+d*dx,y:y+d*dy,z:z+d*dz,r:shape.extent,
        health:Math.max(1,max-(this.stones.get(id)?.wear??0)),max,amount,shape}
    }
    if(!found)return
    // Terrain, ramp faces, ice and closed building panels shield resources.
    // This is the centre ray, never a swept vehicle-width brush.
    for(let d=0;d<distance-.001;d+=.145){
      const u=x+d*dx,v=y+d*dy,w=z+d*dz
      if(this.env.solid(u,v,w)||this.env.wall?.(u,v,w))return
    }
    if(this.env.solid(found.x,found.y,found.z)||this.env.wall?.(found.x,found.y,found.z))return
    p.strike=[found.x,found.y,found.z]
    this.contacts.set(found,contact)
    return found
  }
  justMined(p:Pose,now:number){
    return this.rocks.justMined(now,p.x,p.y+p.eye,p.z,p.dx*p.flat,p.dy,p.dz*p.flat,p.reach)
  }
  strike(hit:Hit,now:number):Result|undefined{
    const c=this.contacts.get(hit)
    if(!c||c.epoch!==this.epoch||!validTime(now))return
    this.contacts.delete(hit)
    const current=this.target(c.pose,now)
    if(!current||current.id!==hit.id||current.health!==hit.health||current.kind!==hit.kind)return
    const finished=current.health===1
    let rows:VoidCell[]=[]
    let falls:Fall[]|undefined
    if(current.shape.type==='stone'){
      if(this.stoneGone(current.id)||!this.stones.has(current.id)&&this.stones.size>=stoneLimit)return
      this.wearStone(current.id,finished?0:current.max-current.health+1)
    }else if(c.planting){
      // The server applies completed harvests and root credits together.
      c.planting.wear=finished?0:c.planting.wear+1
    }else if(c.tree){
      const t=c.tree
      if(!this.trees.has(t.key)&&this.trees.size>=100000)return
      const m=this.trees.get(t.key)??{id:t.key,x:t.x,y:t.y,z:t.z,wear:0,when:now,angle:0}
      m.when=now
      m.angle=Math.atan2(c.pose.dx,c.pose.dz)
      if(!finished)m.wear++
      else if(current.kind==='stump')m.removed=true
      else{
        m.cut=now;m.wear=0
        this.next=Math.min(this.next,now+maturity)
      }
      this.trees.set(t.key,m)
    }else if(c.rock){
      // Collision already knows the resting position. Prevent another
      // cutter from harvesting the invisible slab during its descent.
      if(now<(this.settling.get(hit.id)??0))return
      falls=this.rocks.strike(c.rock,now)
      if(!falls)return
      this.settling.delete(hit.id)
      if(falls.length){
        const f=falls[0]
        this.settling.set(hit.id,now+Math.sqrt(2*(f.y-f.bottom)/9.81))
      }
    }else{
      const b=c.body!,n=c.patch!
      if(!this.marks.has(b.id)&&this.marks.size>=100000)return
      const m:Mark=this.marks.get(b.id)??{i:b.i,k:b.k,wear:[]}
      if(!m.opened&&b.size==='giant'){
        if(!m.drops)rows=this.chamber(b)
        m.opened=true
      }
      while(m.wear.length<=n)m.wear.push(0)
      m.wear[n]++
      if(finished&&b.patches.every((p,i)=>(m.wear[i]??0)>=p.max)&&!this.plantedOre.has(b.id)){
        m.due=now+replacementDelay
        this.next=Math.min(this.next,m.due)
      }
      this.marks.set(b.id,m)
    }
    this.epoch++
    return {item:current.item,amount:finished?current.amount:0,finished,rows,falls}
  }

  // A first strike can open a dry geode around a giant. The approach cut
  // remains untouched. Refuse the entire extra volume if an existing gallery,
  // roof, water head or retained site intersects the shell.
  private chamber(b:Deposit){
    const rows:VoidCell[]=[],e=this.env,data=e.data(),id=planet(data.seed)
    if(id===4||id===2||id===6||e.blocked(b.x,b.y,b.z,24))return []
    const base=Math.floor((b.y-9)/4)
    let shafts=0
    for(let i=Math.floor((b.x-17)/4);i<=Math.floor((b.x+17)/4);i++)
      for(let k=Math.floor((b.z-17)/4);k<=Math.floor((b.z+17)/4);k++){
        const x=4*i+2,z=4*k+2,r2=((x-b.x)/17)**2+((z-b.z)/15)**2
        if(r2>1)continue
        const top=Math.ceil((b.y+13*Math.sqrt(1-r2))/4)
        if(data.protected(x,z)||Math.min(data.vertex(i,k),data.vertex(i+1,k),data.vertex(i,k+1),data.vertex(i+1,k+1))<4*top+9||
           (e.wet?.(x,z)??-10000)>base*4||!e.solid(x,base*4-2,z)||e.dug?.(i,base-1,k))return []
        // A narrow dry shaft can be the actual point of discovery. Never
        // punch upwards into the floor of an independent gallery.
        if(!e.solid(x,top*4+2,z)||e.dug?.(i,top,k)){
          if(!e.dug?.(i,top-1,k)||!e.dug(i,top-2,k)||++shafts>6)return []
        }else if(e.opened(x,z)||e.dug?.(i,top+1,k))return []
        for(let j=base;j<top;j++){
          if(e.liquid?.(i,j,k)||e.liquid?.(i+1,j,k)||e.liquid?.(i-1,j,k)||
             e.liquid?.(i,j,k+1)||e.liquid?.(i,j,k-1))return []
          if(e.dug?.(i,j,k))continue
          if(e.solid(x,j*4+2,z))rows.push([i,j,k,-10000])
        }
      }
    if(e.fits&&!e.fits(rows.length))return []
    return rows
  }
  private viable(s:Site){
    const e=this.env,d=e.data(),b=assemble(s,d.seed)
    // Entire horizontal footprint plus the vertex halo of every intersected
    // cave cell. A pristine centre alone would allow a new overhanging shard.
    const radius=Math.ceil(Math.max(...b.patches.map(p=>Math.hypot(p.x-b.x,p.z-b.z)+p.rx*1.4)))
    const pad=radius+3
    if(e.blocked(b.x,b.y,b.z,pad)||e.occupied?.(b.x,b.y,b.z,pad)||this.rocks.obstructs(b.x,b.y-pad,b.z,pad,2*pad))return false
    for(let i=Math.floor((b.x-pad)/4);i<=Math.ceil((b.x+pad)/4);i++)
      for(let k=Math.floor((b.z-pad)/4);k<=Math.ceil((b.z+pad)/4);k++){
        const x=i*4,z=k*4
        if(d.protected(x,z)||e.cleared().has(key(i,k))||e.opened(x+2,z+2)||
           Number.isFinite(d.edits[key(i>>5,k>>5)]?.[(k&31)*32+(i&31)]))return false
        const bed=d.height(x+2,z+2)
        for(let j=Math.floor((s.y-pad)/4);j<=Math.floor((s.y+pad)/4);j++){
          if(e.dug?.(i,j,k)||j*4+2<bed&&!e.solid(x+2,j*4+2,z+2))return false
        }
      }
    return true
  }
  private replace(m:Mark,now:number){
    const d=this.env.data(),old=site(d,m.i,m.k,m.extra)
    if(!old||this.marks.size>=100000)return false
    for(let t=0;t<64;t++){
      const n=(m.retry??0)*64+t
      const i=m.i+Math.floor(hash(m.i,m.k,d.seed+n*3571)*41)-20
      const k=m.k+Math.floor(hash(m.i,m.k,d.seed+n*7907+9)*41)-20
      const id=key(i,k)
      if(this.marks.has(id)||this.plantedOre.has(id))continue
      const candidate=site(d,i,k,true)
      if(!candidate||candidate.item!==old.item||!this.viable(candidate))continue
      this.marks.set(id,{i,k,extra:true,wear:[]})
      this.cache.delete(id)
      m.skip=true;delete m.due
      return true
    }
    m.due=now+60;m.retry=(m.retry??0)+1
    return true
  }
  step(now:number){
    this.gravity(now)
    for(const [id,until] of this.settling)if(until<=now)this.settling.delete(id)
    if(!validTime(now)||now<this.next)return false
    this.next=Infinity
    let changed=false
    for(const [id,t] of this.trees){
      if(t.cut===undefined||t.removed)continue
      if(now>=t.cut+maturity){
        // forestTile also checks all root supports, persistent clearings,
        // neighbouring ramp openings, terrain changes and reserved plots.
        if(this.grove(Math.floor(t.x/128),Math.floor(t.z/128)).some(p=>p.key===id)){
          this.trees.delete(id);changed=true
        }else this.next=Math.min(this.next,now+15)
      }else this.next=Math.min(this.next,t.cut+maturity)
    }
    let budget=4
    for(const m of this.marks.values()){
      if(m.due===undefined)continue
      if(now>=m.due&&budget-->0)changed=this.replace(m,now)||changed
      if(m.due!==undefined)this.next=Math.min(this.next,m.due)
    }
    if(changed)this.epoch++
    return changed
  }
  scan(origin:Point,tier:number,now:number,advanced=false,scale=1){
    const results:Reading[]=[],d=this.env.data(),r=reach[tier]*scale
    if(!r||!validTime(now)||![origin.x,origin.y,origin.z].every(Number.isFinite))return results
    const orbit=tier===3,step=orbit?4:1
    const regions=new Set<string>()
    // At orbital height sample a coarser lattice and report regions, never
    // a downloadable list of every vein. Local readings use live patch faces.
    for(let i=tile(origin.x-r);i<=tile(origin.x+r);i+=step)
      for(let k=tile(origin.z-r);k<=tile(origin.z+r);k+=step){
        const id=key(i,k),m=this.marks.get(id)
        if(m?.skip||m?.due!==undefined)continue
        const s=this.plantedOre.get(id)??site(d,i,k,m?.extra)
        if(!s||!near(origin,s.x,s.z,r))continue
        const b=orbit&&!m?.drops?undefined:this.body(i,k)
        const p=b?.patches.find((a,n)=>(m?.wear[n]??0)<a.max)
        if(orbit){
          const x=256*Math.floor(s.x/256)+128,z=256*Math.floor(s.z/256)+128,region=key(x,z)
          if(regions.has(region))continue
          regions.add(region)
          const depth=p?Math.max(0,d.height(p.x,p.z)-p.y):s.depth
          const reading:Reading={x,y:Math.round((p?.y??s.y)/20)*20,z,distance:Math.hypot(origin.x-x,origin.z-z),depth:10*Math.round(depth/10)}
          if(advanced){reading.item=s.item;reading.size=s.size}
          results.push(reading)
          continue
        }
        if(!p)continue
        const distance=range(origin,p)
        if(distance>r)continue
        const depth=Math.max(0,(this.env.support?.(p.x,p.z,p.y)??d.height(p.x,p.z))-p.y)
        if(!tier&&(depth>p.ry||this.env.solid(p.x,p.y+p.ry,p.z)))continue
        const reading:Reading={x:p.x,y:p.y,z:p.z,distance,depth:Math.round(depth/(advanced?1:2))*(advanced?1:2)}
        if(advanced||!tier){reading.item=s.item;reading.size=s.size}
        results.push(reading)
      }
    if(!orbit)for(const f of this.formations(origin.x,origin.z,r)){
      if(!f.fallen)continue
      const x=f.x,y=f.y+f.height*.5,z=f.z,distance=range(origin,{x,y,z})
      if(distance>r)continue
      const reading:Reading={x,y,z,distance,depth:0}
      if(advanced||!tier){reading.item=f.item;reading.size='slab'}
      results.push(reading)
    }
    results.sort((a,b)=>a.distance-b.distance)
    if(!tier)return results
    // Avoid crowding the extended-range display with the same eight nearby
    // outcrops as the handheld. Keep the closest signals, cover the full
    // radius, and reserve slots for distinctive readings on a deep scan.
    const count=orbit?12:8
    const selected=new Set(results.slice(0,4))
    if(advanced){
      const seen=new Set([...selected].map(v=>v.item))
      for(const v of results)if(!seen.has(v.item)){selected.add(v);seen.add(v.item)}
      const giant=results.find(v=>v.size==='giant')
      if(giant)selected.add(giant)
    }
    if(tier>=2){
      const space=count-selected.size
      for(let n=0;n<space;n++){
        const v=results.find(v=>v.distance>=r*(.36+.57*n/space)&&!selected.has(v))
        if(v)selected.add(v)
      }
    }
    for(const v of results){
      if(selected.size>=count)break
      selected.add(v)
    }
    return [...selected].sort((a,b)=>a.distance-b.distance).slice(0,count)
  }
  guide(origin:Point,now:number){
    const out:Reading[]=[],d=this.env.data()
    if(!validTime(now)||![origin.x,origin.y,origin.z].every(Number.isFinite))return out
    if(planet(d.seed)===7&&near(origin,2,-90,reach[1])){
      // Show the arrival outcrop only while a real crown remains exposed.
      const seam=this.body(0,-2)
      if(seam)for(const [i,p] of seam.patches.entries()){
        if(this.wear(seam,i)>=p.max)continue
        const x=p.x+Math.cos(p.yaw)*p.rx*p.shear,y=p.y+p.ry,z=p.z-Math.sin(p.yaw)*p.rx*p.shear
        if(this.env.solid(x,y,z))continue
        out.push({x,y,z,item:seam.item,depth:0,size:'outcrop',distance:range(origin,p)})
        break
      }
    }
    if(planet(d.seed))return out
    let tree:Reading|undefined,stone:Reading|undefined
    const a=Math.floor(origin.x/128),b=Math.floor(origin.z/128)
    for(let n=0;n<=8;n++){
      for(let i=a-n;i<=a+n;i++)for(let k=b-n;k<=b+n;k++){
        if(Math.max(Math.abs(i-a),Math.abs(k-b))!==n)continue
        if(!tree||tree.distance>128*(n-1))for(const t of this.grove(i,k)){
          if(wood(t)!=='timber'||this.cut(t)?.cut!==undefined)continue
          const {x,y,z}=t,distance=range(t,origin)
          if(!tree||distance<tree.distance)tree={x,y,z,distance,item:'timber',depth:0,size:t.species}
        }
        for(let u=2*i;u<2*i+2;u++)for(let v=2*k;v<2*k+2;v++){
          const s=this.body(u,v)
          if(!s||s.item!=='stone'||s.depth>0)continue
          for(const [j,p] of s.patches.entries()){
            if(this.wear(s,j)>=p.max||this.env.solid(p.x,p.y+p.ry,p.z))continue
            const {x,y,z}=p,distance=range(p,origin)
            if(!stone||distance<stone.distance)stone={x,y,z,distance,item:'stone',depth:0,size:s.size}
          }
        }
      }
      if(tree&&stone&&Math.max(tree.distance,stone.distance)<128*n)break
    }
    if(tree)out.push(tree)
    if(stone)out.push(stone)
    // Only point out the visible cap during onboarding. The buried parts
    // require normal exploration or scanner progression after that.
    const seam=this.body(-1,-2)
    if(seam&&this.wear(seam,0)<seam.patches[0].max&&range(seam,origin)<reach[1]){
      const {x,y,z}=seam
      if(!this.env.solid(x,y+1.49,z))out.push({x,y:y+1.49,z,item:seam.item,depth:0,size:'outcrop',distance:range(seam,origin)})
    }
    return out
  }
  private state(origin?:Point){
    const ore:Mark[]=[],trees:Cut[]=[]
    for(const m of this.marks.values()){
      if(!origin||near(origin,m.i*64+32,m.k*64+32,400))ore.push(copyMark(m))
    }
    for(const t of this.trees.values())if(!origin||near(origin,t.x,t.z,1900))trees.push({...t})
    const state:ProspectState={seed:this.env.data().seed,ore,trees}
    for(const [id,m] of this.stones){
      if(origin&&!near(origin,m.x,m.z,m.radius))continue
      state.stones??=[]
      state.stones.push([id,m.wear])
    }
    if(this.specimens.length)state.specimens=this.specimens.map(s=>({...s}))
    const fractures=this.rocks.save(origin)
    if(fractures.length)state.fractures=fractures
    return state
  }
  save(){return this.state()}
  nearby(origin:Point,_now:number){return this.state(origin)}
  private load(s:ProspectState){
    this.invalidateTrees()
    this.stones.clear()
    for(const [id,wear] of s.stones??[])this.wearStone(id,wear)
    this.trees.clear();this.marks.clear();this.falling.clear();this.settling.clear();this.next=Infinity
    for(const id of this.plantedOre.keys())this.cache.delete(id)
    this.plantedOre.clear()
    const before=this.specimens
    this.specimens=s.specimens?.map(t=>({...t}))??[]
    if(!this.last||JSON.stringify(before)!==JSON.stringify(this.specimens))plant(this.env.data(),this.specimens)
    for(const t of this.specimens)if(t.kind==='rock')this.installOre(t)
    this.rocks.load(s.fractures,this.specimens)
    for(const t of s.trees){
      this.trees.set(t.id,{...t})
      if(!t.removed&&t.cut!==undefined)this.next=Math.min(this.next,t.cut+maturity)
    }
    for(const m of s.ore){
      const id=key(m.i,m.k)
      this.marks.set(id,copyMark(m))
      if(m.drops?.some(d=>dropHeight(d,this.seconds)>d.rest))this.falling.add(id)
      if(m.due!==undefined)this.next=Math.min(this.next,m.due)
    }
    this.epoch++
  }
  private last=''
  sync(s?:ProspectState){
    if(!s||s.seed!==this.env.data().seed)return
    const signature=JSON.stringify(s)
    if(signature===this.last||!validProspect(s))return
    this.last=signature
    for(const [k,m] of this.marks)if(m.extra||m.drops)this.cache.delete(k)
    this.load(s)
    for(const [k,m] of this.marks)if(m.extra||m.drops)this.cache.delete(k)
  }
  restore(s?:ProspectState,caves:VoidCell[]=[],modules:Point[]=[],now=this.seconds){
    this.last='';this.cache.clear();this.seconds=now
    const d=this.env.data()
    if(validProspect(s)&&s.seed===d.seed){this.load(s);return}
    this.load({seed:d.seed,trees:[],ore:[]})
    // Legacy galleries are player work. Exclude any overlapping natural
    // formation once on migration, before future excavation can expose ore.
    const exclude=(x:number,y:number,z:number,r:number)=>{
      this.visited(x,z,r,b=>{
        if(b.patches.some(p=>range(p,{x,y,z})<=r+p.ry*1.3)){
          this.marks.set(b.id,{i:b.i,k:b.k,skip:true,wear:[]})
        }
      },true)
    }
    for(const [i,j,k] of caves)exclude(i*4+2,j*4+2,k*4+2,3.47)
    for(const m of modules)exclude(m.x,m.y,m.z,11)
    // Older craters were height edits, not void cells. Visit sparse edited
    // tiles only. Protect the swept height of the affected terrain triangles
    // while retaining undisturbed, deeper ore for future discovery.
    for(const [tile,values] of Object.entries(d.edits)){
      const [cx,cz]=tile.split(',').map(Number)
      this.visited(cx*128+64,cz*128+64,96,b=>{
        for(const p of b.patches){
          const pad=1.4*p.rx+4
          for(let u=Math.max(32*cx,Math.ceil((p.x-pad)/4));u<=Math.min(32*cx+31,(p.x+pad)/4);u++)
            for(let v=Math.max(32*cz,Math.ceil((p.z-pad)/4));v<=Math.min(32*cz+31,(p.z+pad)/4);v++){
              const edited=values[(v&31)*32+(u&31)]
              if(!Number.isFinite(edited))continue
              const raw=d.raw(4*u,4*v)
              if(Math.min(raw,edited)>p.y+p.ry||Math.max(raw,edited)<p.y-p.ry)continue
              this.marks.set(b.id,{i:b.i,k:b.k,skip:true,wear:[]})
              return
            }
        }
      },true)
    }
    // Compare legacy overlap against original geometry only. Retained
    // sites can now resolve their live support on the first query.
    this.cache.clear()
  }
}
