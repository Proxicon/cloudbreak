// Authoritative, seed-stable sites. The same GeoloJS local prisms drive
// cutter hits, walkable tops and the opening beneath an arch.
import {hulls,hullHit,type Previous} from './rock-clearance'
import {lithicForms} from './outcrop-data.js'
import {radii} from './globe'
import {biome,damZ,habitatAt,hash,key,lakeWidth,planet,riverX,track,TerrainData} from './terrain-data'
import {routeGuard} from './runoff'
import {cellId} from './cave-water'
import {grades,solidAt,type Grade} from './cutter'
import type {VoidCell} from './caverns'
import {depleted,fractureLimit,release,type Fracture,type Specimen} from './prospect-save'

type Point={x:number,y:number,z:number}
type Guard=(x:number,y:number,z:number,r:number)=>boolean
type Env={
  data:()=>TerrainData
  solid:(x:number,y:number,z:number)=>boolean
  blocked:Guard
  hazard?:Guard
  occupied?:Guard
  opened:(x:number,z:number)=>boolean
  wet?:(x:number,z:number)=>number
}
export type Fall=Point&{bottom:number,height:number,dx:number,dz:number,yaw:number,scale:number}
export type Formation=Point&{
  i:number,k:number,id:string,item:string,form:number,yaw:number,scale:number,fallen:boolean,wear:number,
  radius:number,height:number,feet:Point[]
}
const pitch=128,cell=(v:number)=>Math.floor(v/pitch)
const forms=new Map(lithicForms.map((f,i)=>[f.name,i]))
function baseCorners(boxes:number[][]){
  // The support probes describe load-bearing roots. Check the outer toe
  // too, so that a neighbouring ravine cannot leave a tower floating.
  const points=boxes.filter(b=>b[1]-b[4]<.2).flatMap(([x,,z,u,,v])=>
    [-.84,.84].flatMap(a=>[-.84,.84].map(b=>[x+a*u,z+b*v])))
  const outer=new Set<number[]>()
  for(let i=0;i<8&&points.length;i++){
    const c=Math.cos(i*Math.PI/4),s=Math.sin(i*Math.PI/4)
    outer.add(points.reduce((a,b)=>a[0]*c+a[1]*s>b[0]*c+b[1]*s?a:b))
  }
  return [...outer]
}
const shapes=lithicForms.map(f=>({
  perimeter:baseCorners(f.boxes),
  height:Math.max(...f.boxes.map(b=>b[1]+b[4])),
  radius:Math.max(...f.boxes.map(b=>Math.hypot(Math.abs(b[0])+b[3],Math.abs(b[2])+b[5])))
}))
const boulder=forms.get('boulder')!
const catalog=[
  ['gate','graniteTor','tafoni','fold','corridor'],
  ['bridge','spires','mesa','chimneys','tafoni'],
  ['gate','organ','fold','graniteTor','corridor'],
  ['rosette','spires','gate','fold','corridor'],
  ['organ','rosette','mesa','spires','bridge'],
  ['gate','graniteTor','tafoni','corridor','fold'],
  ['gate','fold','organ','rosette','graniteTor'],
  ['graniteTor','organ','tafoni','spires','corridor']
]
const coast=['seaArch','seaStack','seaStack','seaArch']
const arid=['bridge','mesa','chimneys','tafoni','spires']
const secondary=[['pavement','talus'],['goblins','mushroom'],['talus','causeway'],['pavement','mushroom'],
  ['causeway','goblins'],['pavement','mushroom'],['causeway','talus'],['talus','pavement']]

// Candidates leave a margin in their 128 m owner tile. Even after repeated
// falls they cannot cross a tile edge or overlap a neighbouring site.
export function outcropAnchor(data:TerrainData,i:number,k:number){
  const seed=data.seed,id=planet(seed)
  if(hash(i,k,seed+45719)<.24)return
  const x=i*pitch+26+4*Math.floor(20*hash(i,k,seed+98363))
  const z=k*pitch+26+4*Math.floor(20*hash(i,k,seed+80221))
  const half=Math.round(Math.PI*radii[id])
  if(Math.abs(x)>half-32||Math.abs(z)>half/2-32||routeGuard(data,x,z,14))return
  if(!id){
    const r=Math.abs(x-riverX(z))
    if(track(x,z).d<36||Math.abs(x-155)<90||Math.abs(z-65)<90||
       Math.hypot(x,z)<270||r<49||z<damZ+120&&z> -4890&&r<lakeWidth(z)+34)return
  }else if(Math.hypot(x-42,z-62)<150||x> -36&&x<148&&z>20&&z<980||
    id===6&&Math.abs(x-42)<215||(id===3||id===5)&&
    (Math.hypot(x+124,z-96)<84||Math.hypot(x-205,z+163)<84||Math.hypot(x-424,z-314)<84))return
  return {x,z}
}

// Interpolate the original terrain triangle, excluding recent height edits.
// A cold cache after a saved excavation must produce the same foundations.
function original(d:TerrainData,x:number,z:number){
  const a=Math.floor(x/4)*4,b=Math.floor(z/4)*4,u=(x-a)/4,v=(z-b)/4
  const back=u+v>1,h=back?d.raw(a+4,b+4):d.raw(a,b)
  return h+(d.raw(a+4,b)-h)*(back?1-v:u)+(d.raw(a,b+4)-h)*(back?1-u:v)
}
function supports(x:number,z:number,form:number,yaw:number,scale:number,bed:(x:number,z:number)=>number){
  const c=Math.cos(yaw)*scale,s=Math.sin(yaw)*scale
  return lithicForms[form].feet.map(([u,v])=>{
    const a=x+u*c+v*s,b=z-u*s+v*c
    return {x:a,y:bed(a,b),z:b}
  })
}
function makeSite(d:TerrainData,i:number,k:number,placed?:Specimen){
  const anchor=placed??outcropAnchor(d,i,k)
  if(!anchor)return
  const {x,z}=anchor,seed=d.seed,p=planet(seed),level=original(d,x,z)
  const floor=p===4?19:2.7
  if(level<floor)return
  const nearCoast=p===6||!p&&biome(x,z)==='Sunrise Coast'
  const dry=!p&&habitatAt(x,z,seed,level).dry>.6
  const tidal=nearCoast&&level<16
  const pool=tidal?coast:dry?arid:catalog[p]
  const base=pool[Math.floor(pool.length*hash(i,k,seed+48191))]
  const rare=secondary[p][Math.floor(2*hash(i,k,seed+91777))]
  const name=placed?.name??(hash(i,k,seed+33763)<.17&&forms.has(rare)?rare:base)
  const form=forms.get(name)!,scale=placed?1:.86+.49*hash(i,k,seed+73679)
  const yaw=tidal?Math.atan2(original(d,x+4,z)-original(d,x-4,z),original(d,x,z+4)-original(d,x,z-4)):
    2*Math.PI*hash(i,k,seed+52181)
  const feet=supports(x,z,form,yaw,scale,(a,b)=>original(d,a,b))
  const low=Math.min(...feet.map(f=>f.y)),high=Math.max(...feet.map(f=>f.y))
  if(low<floor||high-low>1.65*scale||Math.abs(level-low)>1.45*scale)return
  const radius=shapes[form].radius*scale,height=shapes[form].height*scale
  const c=Math.cos(yaw)*scale,s=Math.sin(yaw)*scale
  for(const [u,v] of shapes[form].perimeter){
    const dy=original(d,x+u*c+v*s,z-u*s+v*c)-low
    if(dy< -.50*scale||dy>Math.min(3,height*.6))return
  }
  for(let u=Math.floor((x-radius)/4);u<=Math.ceil((x+radius)/4);u++)
    for(let v=Math.floor((z-radius)/4);v<=Math.ceil((z+radius)/4);v++)
      if(d.retained(4*u,4*v))return
  const item=name==='graniteTor'||name==='fold'||name==='talus'?'granite':
    name==='organ'||name==='rosette'||name==='causeway'||p===4?'basalt':'stone'
  return {id:key(i,k),i,k,x,y:low+.15*scale,z,form,yaw,scale,item,fallen:false,wear:0,radius,height,feet}
}

function vertical(f:Formation,x:number,z:number,y:number,r:number,h:number,test:'solid'|'floor'|'roof'|'obstructs'){
  let floor=-Infinity,roof=Infinity
  const c=Math.cos(f.yaw),s=Math.sin(f.yaw),a=(x-f.x)*c-(z-f.z)*s,b=(x-f.x)*s+(z-f.z)*c
  for(const [u,v,w,rx,ry,rz] of lithicForms[f.form].boxes){
    const dx=Math.max(0,Math.abs(a-u*f.scale)-rx*f.scale),dz=Math.max(0,Math.abs(b-w*f.scale)-rz*f.scale)
    if(dx*dx+dz*dz>r*r)continue
    const low=f.y+(v-ry)*f.scale,high=f.y+(v+ry)*f.scale
    if(test==='solid'&&low<=y&&high>=y||test==='obstructs'&&high>y+.27&&low<y+h)return 1
    if(low<y+.2)floor=Math.max(floor,high)
    else roof=Math.min(roof,low)
  }
  return test==='floor'?floor:test==='roof'?roof:0
}
function intersect(f:Formation,x:number,y:number,z:number,dx:number,dy:number,dz:number){
  const c=Math.cos(f.yaw),s=Math.sin(f.yaw)
  const a=[(x-f.x)*c-(z-f.z)*s,y-f.y,(x-f.x)*s+(z-f.z)*c],v=[dx*c-dz*s,dy,dx*s+dz*c]
  let distance=Infinity
  prism:for(const box of lithicForms[f.form].boxes){
    let low=0,high=distance
    for(let n=0;n<3;n++){
      const p=box[n]*f.scale-a[n],r=box[n+3]*f.scale
      if(Math.abs(v[n])<1e-9){
        if(Math.abs(p)>r)continue prism
      }else{
        const t=p/v[n],h=r/Math.abs(v[n])
        low=Math.max(low,t-h);high=Math.min(high,t+h)
        if(low>high)continue prism
      }
    }
    distance=low
  }
  return distance
}

export class Outcrops{
  private env:Env
  private cache=new Map<string,Formation|null>()
  private marks=new Map<string,Fracture>()
  private specimens=new Map<string,Specimen>()
  private spent:Formation[]=[]
  private spentAt=-1
  constructor(env:Env){this.env=env}
  install(specimen:Specimen){
    const i=cell(specimen.x),k=cell(specimen.z),id=key(i,k)
    if(this.marks.has(id)||this.site(i,k)||this.specimens.has(id))return false
    const f=makeSite(this.env.data(),i,k,specimen)
    if(!f||!this.landing(f))return false
    this.specimens.set(id,specimen);this.cache.delete(id)
    return true
  }
  load(marks:Fracture[]=[],sites:Specimen[]=[]){
    this.cache.clear();this.marks.clear()
    this.specimens.clear()
    for(const t of sites)if(t.kind==='formation')this.specimens.set(key(cell(t.x),cell(t.z)),t)
    this.spent.length=0
    for(const m of marks)this.marks.set(key(m.i,m.k),{...m,rest:m.rest&&{...m.rest}})
  }
  save(origin?:Point){
    const marks:Fracture[]=[]
    for(const m of this.marks.values()){
      if(origin&&Math.hypot(origin.x-m.i*pitch-64,origin.z-m.k*pitch-64)>600)continue
      marks.push(m.rest?{...m,rest:{...m.rest}}:{i:m.i,k:m.k,wear:m.wear})
    }
    return marks
  }
  private site(i:number,k:number){
    const id=key(i,k),prior=this.cache.get(id)
    if(prior!==undefined)return prior
    const m=this.marks.get(id)
    const f=m?.wear===depleted?null:makeSite(this.env.data(),i,k,this.specimens.get(id))??null
    if(f&&m){
      if(m.rest){
        f.fallen=true;f.form=boulder;f.x+=m.rest.dx;f.z+=m.rest.dz;f.y=m.rest.y
        f.scale=.88+.17*hash(i,k,this.env.data().seed+63179)
        f.height=shapes[f.form].height*f.scale;f.radius=shapes[f.form].radius*f.scale
        f.feet=supports(f.x,f.z,f.form,f.yaw,f.scale,()=>f.y)
      }
      f.wear=m.wear/(f.fallen?depleted:release)
    }
    if(this.cache.size>=768)this.cache.delete(this.cache.keys().next().value!)
    this.cache.set(id,f)
    return f
  }
  nearby(x:number,z:number,r:number){
    const sites:Formation[]=[]
    for(let i=cell(x-r);i<=cell(x+r);i++)for(let k=cell(z-r);k<=cell(z+r);k++){
      const f=this.site(i,k)
      if(f&&(f.x-x)**2+(f.z-z)**2<=(r+f.radius)**2)sites.push(f)
    }
    return sites
  }
  surface(x:number,y:number,z:number,test:'solid'|'floor'|'roof'){
    const f=this.site(cell(x),cell(z))
    if(f&&(x-f.x)**2+(z-f.z)**2<=f.radius*f.radius)return vertical(f,x,z,y,0,0,test)
    return test==='floor'?-Infinity:test==='roof'?Infinity:0
  }
  blocksHull(kind:string,x:number,y:number,z:number,yaw:number,from?:Previous){
    const hull=hulls.get(kind)
    if(!hull)return false
    // Across a pole or the date line the projected coordinates jump.
    // In that case test the destination, not a chord across the planet.
    if(from&&Math.hypot(from.x-x,from.z-z)>512)from=undefined
    const a=from?.x??x,b=from?.z??z,edge=hull.reach
    const left=Math.min(a,x)-edge,right=Math.max(a,x)+edge
    const top=Math.min(b,z)-edge,bottom=Math.max(b,z)+edge
    for(let i=cell(left);i<=cell(right);i++)for(let k=cell(top);k<=cell(bottom);k++){
      const f=this.site(i,k)
      if(!f||f.x+f.radius<left||f.x-f.radius>right||f.z+f.radius<top||f.z-f.radius>bottom||
        Math.min(y,from?.y??y)>f.y+f.height+3)continue
      if(hullHit(hull,f,x,y,z,yaw,from))return true
    }
    return false
  }
  obstructs(x:number,y:number,z:number,r:number,h:number){
    for(let i=cell(x-r);i<=cell(x+r);i++)for(let k=cell(z-r);k<=cell(z+r);k++){
      const f=this.site(i,k)
      if(f&&(x-f.x)**2+(z-f.z)**2<=(f.radius+r)**2&&vertical(f,x,z,y,r,h,'obstructs'))return true
    }
    return false
  }
  target(x:number,y:number,z:number,dx:number,dy:number,dz:number,limit:number){
    let found
    for(const f of this.nearby(x,z,limit)){
      const d=intersect(f,x,y,z,dx,dy,dz)
      if(d>=limit)continue
      limit=d
      const max=f.fallen?depleted:release
      // No yield on detachment. The final strike against the one remaining
      // slab is the only one that can move material into a pack.
      found={f,d,max,health:max-(this.marks.get(f.id)?.wear??0),amount:f.fallen?12:0}
    }
    return found
  }

  private supported(f:Formation,p:Point){
    // GeoloJS arches include 70 cm roots below local zero. A single
    // surviving contact holds the span. The compact block has shallower feet.
    return this.env.solid(p.x,f.y-f.scale*(f.fallen?.16:.65),p.z)
  }
  feet(x:number,z:number,r:number){
    return this.nearby(x,z,r).flatMap(f=>f.feet.filter(p=>this.supported(f,p)).map(p=>({x:p.x,z:p.z})))
  }
  private canChange(f:Formation){
    return this.marks.has(f.id)||this.marks.size<fractureLimit
  }
  private guarded(x:number,y:number,z:number,r:number){
    const e=this.env
    return e.blocked(x,y,z,r)||(e.hazard??e.occupied)?.(x,y,z,r)
  }
  private landing(f:Formation,d=this.env.data(),preflight=false,
    intact?:(x:number,y:number,z:number)=>boolean){
    const e=this.env,m=this.marks.get(f.id),scale=.88+.17*hash(f.i,f.k,d.seed+63179)
    const start=f.y+(f.fallen?0:f.height*.63)
    if(!this.canChange(f)||this.guarded(f.x,f.y+f.height*.5,f.z,Math.hypot(f.radius,f.height*.5)))return
    // Try a vertical drop first, then a bounded fan onto solid, dry ground.
    // No floor across a tunnel lip, a retained route or a reservoir edge.
    let ledge
    for(let n=0;n<17;n++){
      const angle=f.yaw+n*Math.PI/4,step=n===0?0:n<=8?3.5:7
      const dx=step*Math.cos(angle),dz=step*Math.sin(angle)
      const x=f.x+dx,z=f.z+dz
      const localX=(m?.rest?.dx??0)+dx,localZ=(m?.rest?.dz??0)+dz
      if(Math.hypot(localX,localZ)>16)continue
      const pad=supports(x,z,boulder,f.yaw,scale,(u,v)=>d.height(u,v))
      pad.push({x,y:d.height(x,z),z})
      const low=Math.min(...pad.map(p=>p.y)),high=Math.max(...pad.map(p=>p.y))
      // A deep blast may leave only steep faces. Embed the uphill flank,
      // leaving the downhill face visible. Prefer a level resting place.
      const steep=high-low>.92,bottom=steep?pad[4].y:low
      // On the second fall a lower bed is required. Before a terrain change
      // the block's own supporting floor is still present.
      if((!preflight||!f.fallen)&&bottom>start-.07||steep&&ledge)continue
      if(pad.some(p=>d.protected(p.x,p.z)||d.retained(p.x,p.z)||e.opened(p.x,p.z)||
        (e.wet?.(p.x,p.z)??-10000)>=p.y-.12||!e.solid(p.x,p.y-.08,p.z)||intact&&!intact(p.x,p.y-.08,p.z)))continue
      const height=shapes[boulder].height*scale
      const count=Math.max(1,Math.ceil(Math.hypot(dx,dz,2*(start-bottom))/2))
      let unsafe=false
      for(let j=0;j<=count;j++){
        const t=j/count,u=f.x+t*dx,v=f.z+t*dz,y=start+(bottom-start)*t*t
        if(d.retained(u,v)||d.protected(u,v)||this.guarded(u,y+height*.5,v,3.4)){
          unsafe=true;break
        }
      }
      if(unsafe)continue
      const result={rest:{dx:localX,y:bottom,dz:localZ},fall:{x:f.x,y:start,z:f.z,dx,dz,bottom,height,yaw:f.yaw,scale}}
      if(!steep)return result
      ledge=result
    }
    return ledge
  }
  safeCut(rows:VoidCell[],profiles:Grade[]=[]){
    // A horizontal blast hundreds of metres underground does not threaten
    // a surface arch. Test the actual cut cells and sloped floor profiles.
    if(!rows.length&&!profiles.length)return true
    // Recovery can reconnect widely separated galleries. Only inspect
    // changed owner tiles, never the entire rectangle between them.
    const tiles=new Map<number,number>()
    for(const list of [rows,profiles])for(const [i,j,k] of list){
      const id=(i>>5)*8192+(k>>5)
      if((tiles.get(id)??-Infinity)<j)tiles.set(id,j)
    }
    const sites:Formation[]=[]
    for(const [id,j] of tiles){
      const i=Math.round(id/8192),f=this.site(i,id-i*8192)
      if(f&&f.y-1<=4*j+8)sites.push(f)
      else tiles.delete(id)
    }
    if(!sites.length)return true
    const cells=new Map<number,VoidCell>(),ramps=grades(profiles)
    for(const row of rows)if(tiles.has((row[0]>>5)*8192+(row[2]>>5)))cells.set(cellId(row[0],row[1],row[2]),row)
    for(const [i,j,k] of profiles)cells.set(cellId(i,j,k),[i,j,k,-10000])
    const intact=(x:number,y:number,z:number)=>solidAt(cells,ramps,x,y,z)
    let free=fractureLimit-this.marks.size
    for(const f of sites){
      const y=f.y-f.scale*(f.fallen?.16:.65)
      if(f.feet.some(p=>this.supported(f,p)&&intact(p.x,y,p.z)))continue
      if(!this.marks.has(f.id)&&--free<0||!this.landing(f,this.env.data(),true,intact))return false
    }
    return true
  }
  safeErosion(x:number,z:number,r:number,depth=0){
    let free=fractureLimit-this.marks.size
    const d=this.env.data()
    let preview:TerrainData|undefined
    // A changed vertex can influence a foot through any touching triangle.
    const halo=r+(depth>0?6:0)
    for(const f of this.nearby(x,z,halo)){
      if(f.feet.some(p=>(p.x-x)**2+(p.z-z)**2>halo*halo&&this.supported(f,p)))continue
      if(depth>0){
        // Predict the post-blast slope and water clearance with the actual
        // stamp. Only clone touched tiles, and only if a support is at risk.
        if(!preview){
          preview=new TerrainData(d.seed,d.home,d.geology)
          const pad=r+32
          for(let i=cell(x-pad);i<=cell(x+pad);i++)for(let k=cell(z-pad);k<=cell(z+pad);k++){
            const id=key(i,k)
            if(d.edits[id])preview.edits[id]=d.edits[id].slice()
          }
          preview.deform(x,z,r,depth)
        }
        const projected=preview
        if(f.feet.some(p=>this.supported(f,p)&&projected.height(p.x,p.z)>=f.y-f.scale*(f.fallen?.16:.65)))continue
      }
      if(!this.marks.has(f.id)&&--free<0||!this.landing(f,preview??d,!preview))return false
    }
    return true
  }
  private commit(f:Formation,wear:number,rest?:Fracture['rest']){
    const {i,k}=f
    this.marks.set(f.id,rest?{i,k,wear,rest}:{i,k,wear})
    this.cache.delete(f.id)
  }
  recheck(x:number,z:number,r:number){
    const falls:Fall[]=[]
    for(const f of this.nearby(x,z,r+6)){
      if(f.feet.some(p=>this.supported(f,p)))continue
      const result=this.landing(f)
      if(!result)continue
      this.commit(f,this.marks.get(f.id)?.wear??0,result.rest)
      falls.push(result.fall)
    }
    return falls
  }
  // During one authoritative step several pilots can aim at the same face.
  // The losing ray must not drill the ground behind it and award free stone.
  justMined(now:number,x:number,y:number,z:number,dx:number,dy:number,dz:number,reach:number){
    return now===this.spentAt&&this.spent.some(f=>intersect(f,x,y,z,dx,dy,dz)<=reach)
  }
  strike(f:Formation,now:number){
    if(!this.canChange(f)||this.site(f.i,f.k)!==f)return
    const old=this.marks.get(f.id),wear=(old?.wear??0)+1
    if(f.fallen&&wear===depleted){
      if(this.guarded(f.x,f.y+f.height*.5,f.z,f.radius))return
      if(this.spentAt!==now){this.spentAt=now;this.spent.length=0}
      this.spent.push(f)
    }
    if(!f.fallen&&wear===release){
      const result=this.landing(f)
      if(!result)return
      this.commit(f,wear,result.rest)
      return [result.fall]
    }
    this.commit(f,wear,old?.rest)
    return []
  }
}
