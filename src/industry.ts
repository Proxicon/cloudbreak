// Shared, side-effect free catalogue and transactions. No renderer or browser dependencies.
import type {Module} from './modules'
import type {Helios,LightOp} from './helios'
export type Stock=Record<string,number>
export type Supplies={time:number,stock:Stock,stores:Record<string,Stock>,lights?:Helios[],yard?:import('./shipyard').SoloYard,outposts?:import('./outpost').Outposts}
export const lightLimit=256
export function validLights(lights:Helios[]|undefined,planet?:number,pilot?:(id:string)=>boolean){
  if(lights===undefined)return true
  if(!Array.isArray(lights)||lights.length>lightLimit*(planet===undefined?8:1))return false
  const counts=Array(8).fill(0),seen=new Set<string>()
  return lights.every(l=>{
    if(!l||!Number.isInteger(l.planet)||l.planet<0||l.planet>7||++counts[l.planet]>lightLimit||
      (planet!==undefined&&l.planet!==planet)||(pilot?!l.owner||!pilot(l.owner):l.owner!==undefined)||
      ![l.x,l.y,l.z,l.nx,l.ny,l.nz].every(Number.isFinite)||Math.max(Math.abs(l.x),Math.abs(l.y),Math.abs(l.z))>300000||
      Math.abs(Math.hypot(l.nx,l.ny,l.nz)-1)>.0001)return false
    const id=[l.planet,l.x,l.y,l.z].join()
    if(seen.has(id))return false
    seen.add(id)
    return true
  })
}
export function validSupplies(v:Supplies|undefined){
  return !!v&&Number.isFinite(v.time)&&v.time>=0&&v.time<1e12&&validStock(v.stock)&&validLights(v.lights)&&
    !!v.stores&&typeof v.stores==='object'&&!Array.isArray(v.stores)&&Object.keys(v.stores).length<=30000&&
    Object.entries(v.stores).every(([id,bag])=>/^(crate-[0-7]-[\da-f-]{36}|locker-[A-Za-z0-9 _-]{1,48})$/.test(id)&&validStock(bag))
}
export const MAX_STACK=999999
export const materials:Record<string,{name:string,color:number,hp:number,armor:number}>={
  timber:{name:'Timber',color:0xc88948,hp:65,armor:0},
  hardwood:{name:'Hardwood',color:0x955036,hp:105,armor:0},
  exotic:{name:'Exotic wood',color:0x934c68,hp:145,armor:0},
  stone:{name:'Stone',color:0x859098,hp:170,armor:0},
  granite:{name:'Granite',color:0xbd9d91,hp:215,armor:1},
  basalt:{name:'Basalt',color:0x545168,hp:260,armor:2},
  obsidian:{name:'Obsidian',color:0x49375f,hp:315,armor:3},
  iron:{name:'Iron',color:0x8fa2b5,hp:370,armor:4},
  steel:{name:'Hardened steel',color:0x486276,hp:490,armor:6},
  titanium:{name:'Titanium',color:0x9ac1c8,hp:620,armor:8},
  alloy:{name:'Star alloy',color:0xe2b767,hp:900,armor:12}
}
export const items:Record<string,{name:string,color:number}>={
  ...materials,
  copper:{name:'Copper',color:0xf8975e},nickel:{name:'Nickel',color:0x9ce0e9},
  cobalt:{name:'Cobalt',color:0x418bea},manganese:{name:'Manganese',color:0xb39add},
  tungsten:{name:'Tungsten',color:0xa0bcba},crystal:{name:'Luminous crystal',color:0xcb8cff},
  ilmenite:{name:'Ilmenite',color:0x9273de},
  helios:{name:'Helios floodlight',color:0xffda92},
  vanadium:{name:'Vanadium',color:0x7beabc},iridium:{name:'Iridium',color:0xd9adff},
  vehicleScanner:{name:'Vehicle scanner',color:0x79dca8},
  orbitalScanner:{name:'Orbital scanner',color:0x9abaeb},
  deepScanner:{name:'Deep scanner',color:0xe6b964}
}
type Recipe={cost:Stock,out:Stock,field?:boolean}
export const recipes:Record<string,Recipe>={helios:{cost:{iron:2,copper:1},out:{helios:5}}}
export const manufactured=(id:string)=>id==='helios'||id.endsWith('Scanner')
export const worldsOf:Record<string,string>={
  timber:'Home / Lumina / Ocean',hardwood:'Home / Lumina / Ocean / Verdara',exotic:'Verdara',stone:'Surface or cave',
  ironOre:'Home / Moon',copperOre:'Home rivers and coast / Moon',titaniumOre:'Ember / Moon',nickelOre:'Frostfall seabed',crystal:'Lumina',
  ilmenite:'Moon',
  tungstenOre:'Inferno',manganeseOre:'Verdara',cobaltOre:'Ocean World seabed',
  granite:'Exposed rock',basalt:'Ember or Inferno',obsidian:'Inferno',
  vanadium:'Asteroid caverns',iridium:'Asteroid caverns'
}
for(const metal of ['iron','copper','titanium','nickel','tungsten','manganese','cobalt']){
  const ore=metal+'Ore', {name,color}=items[metal]
  items[ore]={name:name+' ore',color}
  items[metal]={name:name+' ingot',color}
  worldsOf[metal]=worldsOf[ore]
  recipes[metal]={cost:{[ore]:2},out:{[metal]:1}}
}
recipes.ilmenite={cost:{ilmenite:1},out:{titanium:1}}
recipes.steel={cost:{iron:2,nickel:1,manganese:1},out:{steel:3}}
recipes.alloy={cost:{titanium:1,tungsten:1,cobalt:1,crystal:1},out:{alloy:2}}
recipes.vehicleScanner={cost:{iron:1,copper:1},out:{vehicleScanner:1}}
recipes.orbitalScanner={cost:{titanium:1,copper:2},out:{orbitalScanner:1}}
recipes.deepScanner={cost:{crystal:1,nickel:1,copper:1},out:{deepScanner:1}}
export function validStock(s:unknown):s is Stock{
  return !!s&&typeof s==='object'&&!Array.isArray(s)&&
    [Object.prototype,null].includes(Object.getPrototypeOf(s))&&
    Object.entries(s).every(([k,n])=>Object.hasOwn(items,k)&&Number.isSafeInteger(n)&&n>0&&n<=MAX_STACK)
}
export function addStock(to:Stock,item:string,n:number){
  if(!Object.hasOwn(items,item)||!Number.isSafeInteger(n))return false
  const next=(to[item]??0)+n
  if(next<0||next>MAX_STACK||!Number.isSafeInteger(next))return false
  if(next)to[item]=next
  else delete to[item]
  return true
}
// Only mutate personal stock after validating the entire operation. A
// stale preview can never turn a recovery request into a paid placement.
export function placeLight(stock:Stock,lights:Helios[],op:LightOp,l:Helios,owner?:string){
  if(op==='recoverLight'){
    const index=lights.indexOf(l)
    if(index<0||l.owner!==owner)throw Error('Only the installer can recover this light')
    if(!addStock(stock,'helios',1))throw Error('Pack full')
    lights.splice(index,1)
  }else{
    let count=0
    for(const other of lights)if(l.planet===other.planet){
      if(Math.hypot(other.x-l.x,other.y-l.y,other.z-l.z)<2)throw Error('Leave 2 m between lights')
      count++
    }
    if(count>=lightLimit)throw Error('Recover a light on this planet first')
    if(!addStock(stock,'helios',-1))throw Error('Craft Helios floodlights at a forge')
    lights.push(owner?{...l,owner}:l)
  }
  return (op==='mountLight'?'Mounted':'Recovered')+' Helios · '+(stock.helios??0)+' in pack'
}
export function total(bags:Stock[],id:string){return [...new Set(bags)].reduce((n,s)=>n+(s[id]??0),0)}
export function stockText(s:Stock){return Object.entries(s).map(([k,n])=>n+' '+(items[k]?.name??k)).join(' · ')}
export function missing(bags:Stock[],cost:Stock){
  const out:Stock={}
  for(const [k,n] of Object.entries(cost))if(n>total(bags,k))out[k]=n-total(bags,k)
  return out
}
export function spend(bags:Stock[],cost:Stock){
  if(!validStock(cost)||Object.keys(missing(bags,cost)).length)return false
  for(const [k,n] of Object.entries(cost)){
    let left=n
    for(const s of new Set(bags)){
      const take=Math.min(left,s[k]??0)
      if(take)addStock(s,k,-take)
      left-=take
      if(!left)break
    }
  }
  return true
}
export function transfer(from:Stock,to:Stock,item:string,amount:number){
  if(from===to||!Object.hasOwn(items,item)||!Number.isSafeInteger(amount)||amount<=0||
    (from[item]??0)<amount||(to[item]??0)+amount>MAX_STACK)return false
  return addStock(from,item,-amount)&&addStock(to,item,amount)
}
export const additives:Record<string,string>={steel:'vanadium',alloy:'iridium'}
export function forgeRecipe(recipe:string,boost=false):Recipe|undefined{
  if(!Object.hasOwn(recipes,recipe))return
  const r=recipes[recipe]
  if(!boost)return r
  if(!Object.hasOwn(additives,recipe))return
  return {cost:{...r.cost,[additives[recipe]]:1},out:{[recipe]:r.out[recipe]+1}}
}
export function craft(bags:Stock[],recipe:string,station:boolean,boost=false){
  if(!Object.hasOwn(recipes,recipe)||!bags.length)return false
  const r=forgeRecipe(recipe,boost)
  if(!r)return false
  if(!station&&!r.field)return false
  if(Object.entries(r.out).some(([k,n])=>(bags[0][k]??0)+n>MAX_STACK))return false
  if(!spend(bags,r.cost))return false
  for(const [k,n] of Object.entries(r.out))addStock(bags[0],k,n)
  return true
}
export const maxHP=(material?:string)=>material&&Object.hasOwn(materials,material)?materials[material].hp:100
export function hitModule(m:Module,power:number){
  if(!m.hp||!Number.isFinite(power)||power<=0)return false
  const armor=m.material?materials[m.material]?.armor??0:0
  if(power<armor)return false
  m.hp=Math.max(0,m.hp-Math.max(1,Math.round((power-armor*.6)*9)))
  return true
}
export function fixedGrade(k:number,lunar=false){
  if(k===3)return 'iron'
  if(k<11)return ''
  return lunar?(k===11?'stone':k===12?'iron':'titanium'):'timber'
}
export function buildCost(k:number,material:string,old?:Module,lunar=false):Stock{
  if(!Object.hasOwn(materials,material)||!Number.isInteger(k)||k<0||k>(lunar?14:12))throw Error('Select a valid material and part')
  material=fixedGrade(k,lunar)||material
  const same=old&&(old.material??'stone')===material
  const base:Stock=k===13?{iron:2,copper:2,titanium:1}:k===14?{stone:16,iron:4,titanium:6}:
    k===11?(lunar?{stone:4}:{timber:2,stone:2}):k===12?(lunar?{stone:2,iron:1}:{timber:2}):k===3?{iron:1}:
    {[material]:k===0||k===2||k===10?3:2}
  if(k===4||k===5||k===6||k===9||k===10)base.iron=(base.iron??0)+1
  if(same&&old.hp>0){
    const hp=maxHP(old.material)
    if(old.hp>=hp)throw Error('Already at full strength')
    for(const id of Object.keys(base))base[id]=Math.max(1,Math.ceil(base[id]*(hp-old.hp)/hp))
  }
  return base
}
export type Span={x:number,y:number,z:number,k:number,r:number,material?:string,width?:number,length?:number}
export const fine=(v:number)=>Math.round(v*20)/20
export function validPlacement({k,x,y,z}:Span){
  return k>=11&&k<=14?[x,y,z].every(n=>Number.isFinite(n)&&fine(n)===n):[x,y,z].every(Number.isSafeInteger)
}
export function spanParts(m:Span,lunar=false):Module[]{
  const {x,y,z,k,r,width=1,length=1}=m
  if(![k,r,width,length].every(Number.isSafeInteger)||!validPlacement(m)||k<11&&(x%12||z%12)||Math.max(Math.abs(x),Math.abs(z),Math.abs(y))>299900||
    r<0||r>3||k<0||k>(lunar?14:12)||width<1||width>5||length<1||length>5||
    width>1&&![0,1,2].includes(k)||length>1&&![0,2].includes(k))throw Error('Select a valid span up to five bays')
  const material=fixedGrade(k,lunar)||(m.material??'stone')
  if(typeof material!=='string'||!Object.hasOwn(materials,material))throw Error('Unknown building material')
  const [a,b]=[[0,-1],[-1,0],[0,1],[1,0]][r],list:Module[]=[]
  for(let i=0;i<width;i++)for(let j=0;j<length;j++)
    list.push({x:x+12*(-b*i+a*j),y,z:z+12*(a*i+b*j),k,r,material,hp:maxHP(material),open:false,...lunar?{lunar:true}:{}})
  return list
}
