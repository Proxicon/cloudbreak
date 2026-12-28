import {addStock,items,MAX_STACK,type Stock} from './industry'
import {garageKinds,type GarageKind} from './garage'
import {specimens} from './test-sites.js'
import {spawnRock} from './space-mining.js'
import {nearby} from './asteroids.js'
import type {Prospect} from './prospect'

const orbitalOres=[...specimens.rock.filter(n=>n.endsWith('Ore')||n==='crystal'),'vanadium','iridium']
const sizes=['small','medium','giant']
type Position={x:number,y:number,z:number}
type Authority={
  stock:Stock,planet:number,position:Position,yaw:number,prospect:Prospect,
  belt:Parameters<typeof spawnRock>[0],obstructed:(q:Position,r:number)=>boolean,
  miner:()=>string,kestrel:()=>void,garage:(kind:GarageKind)=>void
}

// Build completions from the same registries used by the authority. Labels
// are searchable, but the stable inventory key is what goes over the wire.
export function suggestions(){
  const rows=[{text:'spawn miner',info:'New hull · Meridian berth'},
    {text:'spawn kestrel',info:'Recall your Kestrel'},
    ...garageKinds.map(kind=>({text:'spawn '+kind,info:'Call your '+kind}))]
  for(const [kind,names] of Object.entries(specimens))
    for(const name of names)rows.push({text:'spawn '+kind+' '+name,info:'Harvestable · ground'})
  for(const size of sizes)for(const item of orbitalOres)
    rows.push({text:'spawn asteroid '+size+' '+item,info:'Orbit · '+items[item].name})
  return [...Object.entries(items).map(([id,item])=>({text:'give '+id+' ',info:item.name+' · quantity'})),...rows]
}

export function command(raw:unknown,a:Authority){
  if(typeof raw!=='string'||raw.length>96)throw Error('Choose a command from the list')
  const [op,key,arg,item,extra]=raw.trim().split(/\s+/)
  if(op==='give'){
    if(!Object.hasOwn(items,key))throw Error('Choose an item from the list')
    if(item||!arg||!/^\d{1,6}$/.test(arg)||Number(arg)<1)throw Error('Quantity must be a whole number from 1 to '+MAX_STACK)
    if(!addStock(a.stock,key,Number(arg)))throw Error('Pack limit is '+MAX_STACK+' per item')
    return '+'+Number(arg)+' '+items[key].name+' · '+a.stock[key]+' in pack'
  }
  if(op!=='spawn'||extra||!key)throw Error('Try give ironOre 50 or spawn tree oak')
  if(!arg){
    if(key==='miner')return a.miner()
    if(key==='kestrel'){a.kestrel();return 'Kestrel inbound'}
    const kind=garageKinds.find(k=>k.toLowerCase()===key.toLowerCase())
    if(kind){a.garage(kind);return kind+' arriving · X to cancel'}
  }
  const p=a.position
  if(key==='asteroid'){
    if(p.y<22000)throw Error('Climb above 22 km for asteroid spawns')
    const size=arg??'small',ore=item??'ironOre'
    if(!sizes.includes(size)||!orbitalOres.includes(ore))throw Error('Choose a valid asteroid size and mineral')
    const r=size==='giant'?200:size==='medium'?74:24,distance=r*1.25+110
    const at={x:p.x-Math.sin(a.yaw)*distance,y:p.y,z:p.z-Math.cos(a.yaw)*distance}
    if(!a.belt||Math.max(Math.abs(at.x),Math.abs(at.z))>260000||nearby(a.planet,at,r*1.25,a.belt).length||a.obstructed(at,r*1.25))
      throw Error('Face open space away from other ships and rocks')
    spawnRock(a.belt,a.planet,at,size,ore)
    return size+' asteroid · '+items[ore].name+' · '+Math.round(distance)+' m ahead'
  }
  if(item||key!=='tree'&&key!=='rock'&&key!=='formation')throw Error('Choose a spawn and variant from the list')
  const name=arg??specimens[key][0]
  if(!specimens[key].includes(name))throw Error('Choose a valid '+key+' variant')
  const q=a.prospect.place(key,name,p,a.yaw)
  return name+' · '+Math.round(Math.hypot(q.x-p.x,q.z-p.z))+' m · X '+q.x+' Z '+q.z
}
