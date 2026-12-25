import {getHeapStatistics} from 'node:v8'
import {grades,gradeKey,section,solidAt} from '../src/cutter.ts'
import {Support} from './support.mjs'
import {floodRooms} from '../src/modules.ts'
import {bore,passage} from '../src/excavation.ts'
import {network,cellId} from '../src/cave-water.ts'
import {riverX,lakeWidth} from '../src/terrain-data.ts'
import {mountainFlow} from '../src/headwaters.ts'
import {homeElevations} from '../src/valley.ts'
import {TerrainData,damX,damZ} from '../src/terrain-data.ts'
import {advanceIce,iceTop,freshIce,fracture} from '../src/pack.ts'
import {basin,channelDepths} from '../src/flow.ts'
import {newSea,route,level,breach} from '../src/tides.ts'
import {homeRegion} from '../src/globe.ts'
import {amplitude,crest} from '../src/swell.ts'

const unlimited=(_x,_z,volume)=>volume
export function planet(id,seed){
  return {id,seed,changes:[],buildings:[],ice:freshIce(),revision:0,hydro:id===0?newSea().hydro:undefined}
}
export class Land {
  appended=0
  constructor(record){
    this.p=record
    this.terrain=new TerrainData(record.seed,record.id?new Float32Array(0):homeElevations(record.seed).heights)
    for(const e of record.changes)this.terrain.deform(e.x,e.z,e.radius,e.depth)
    this.waterTick=0
    // Append-only cell indices let each socket consume water revisions at
    // its own pace. Track cells that have actually changed since startup.
    this.wetRevision=0
    this.wetRows=new Set()
    this.cells=new Map()
    this.ramps=grades(record.ramps)
    this.support=new Support(this.terrain)
    this.falls=[]
    for(const c of record.caves||[]){
      this.cells.set(cellId(...c),c)
      this.support.record(c)
    }
    if(this.cells.size)this.collapse()
    this.spills=[]
    if(record.id===0){
      this.streams=mountainFlow((x,z)=>this.terrain.height(x,z),z=>riverX(z)+lakeWidth(z),record.streams)
      this.flow=basin((x,z)=>this.terrain.vertex(x/4,z/4))
      if(record.flood)this.flow.restore(record.flood)
    }
  }
  step(){
    const p=this.p
    if(p.ice.waves.length||p.ice.floes.length){
      const count=p.ice.waves.length
      advanceIce(p.ice,.1)
      if(p.ice.waves.length!==count)p.revision++
    }
    if(this.flow){
      route(p.hydro,.1,this.streams.step)
      if(!this.solver)this.surfaceStep()
    }
    if(p.modules?.length&&this.waterTick%2===0){
      const airlock=p.modules.some(m=>m.cycle)
      if(floodRooms(p.modules,(x,y,z)=>this.passage(x,y,z)?.water??this.water(x,z))||airlock)p.revision++
    }
    this.waterTick++
    this.solver?.step()
  }
  surfaceStep(){
    this.spills.length=0
    this.flow.step(this.spills)
    this.spills.length=Math.min(this.spills.length,1280)
  }
  // Keep both solvers at their original frequencies, on separate ticks.
  cavesStep(){
    const p=this.p
    if(!this.solver&&this.waterTick%2===1&&this.cells.size){
      this.graph??=network(p.caves.slice(),this.terrain,p.modules||[],i=>this.wetRows.add(i),this.ramps)
      if(this.graph.tick((x,z)=>this.water(x,z),this.flow?.exchange??unlimited))this.wetRevision++
    }
  }
  snapshot(){
    if(this.flow){
      this.p.flood=this.flow.snapshot()
      this.p.streams=this.streams.save()
    }
  }
  passage(x,y,z){if(this.cells.size)return passage(this.cells,this.terrain,x,y,z,this.ramps)}
  solid(x,y,z){return y<=this.terrain.height(x,z)&&solidAt(this.cells,this.ramps,x,y,z)}
  // Check current headroom for both tools. The number of historic cuts
  // is not a useful estimate of how much heap a new section will need.
  lowMemory(){
    const heap=getHeapStatistics()
    this.full=heap.used_heap_size>heap.heap_size_limit*.65
    return this.full
  }
  excavate(pose){
    if(this.lowMemory())return 'Low server memory · Drilling paused'
    const {rows,profiles,reason}=section(this.terrain,this.cells,pose,this.ramps)
    if(reason||!rows.length&&!profiles.length)return reason
    this.p.gradeVersion=1
    for(const g of profiles){
      this.ramps.set(gradeKey(g),g)
      this.graph?.regrade(gradeKey(g))
      ;(this.p.ramps??=[]).push(g)
    }
    this.append(rows)
    if(rows.length)this.collapse(rows)
    if(this.graph&&profiles.length&&this.wetRows.size)this.wetRevision++
    return 'cut'
  }
  drill(b){
    const dir={x:-Math.cos(b.pitch)*Math.sin(b.yaw),y:Math.sin(b.pitch),z:-Math.cos(b.pitch)*Math.cos(b.yaw)}
    const add=bore(this.terrain,this.cells,b,dir,b.power)
    if(!add.length)return false
    if(this.lowMemory())return false
    this.append(add)
    this.collapse(add)
    return true
  }
  collapse(add,impact){
    const {cells,falls}=this.support.loose(add,impact)
    if(!cells.length)return
    this.append(cells)
    if(add||impact){
      for(const f of falls){
        f.bottom=this.passage(f.x,f.y,f.z)?.bottom??f.y
        if(f.bottom<f.y)this.falls.push(f)
      }
    }
  }
  append(add){
    const list=this.p.caves??=[]
    for(const c of add){
      list.push(c)
      this.cells.set(cellId(...c),c)
      this.support.record(c)
      this.graph?.append(c)
    }
    this.p.revision++
    this.appended++
  }
  floor(x,z){return Math.max(this.terrain.height(x,z),iceTop(this.terrain,this.p.ice,x,z))}
  water(x,z){
    if(this.p.id)return [2,6].includes(this.p.id)?.6:-10000
    if(!homeRegion(x,z))return .6
    return level(this.p.hydro,0,x,z,Math.max(this.flow.waterline(x,z),this.streams.sample(x,z)))
  }
  surface(x,z,tick){
    const water=this.water(x,z)
    return water===.6?water+amplitude(this.p.id,x,z)*crest(x,z,tick/20):water
  }
  cut(x,z,radius){
    if(!Number.isFinite(iceTop(this.terrain,this.p.ice,x,z)))return false
    if(fracture(this.p.ice,x,z,radius)){
      if(radius>=45)this.p.ice.waves.push([x+radius*.9,z,1.4])
      this.p.revision++
    }
    return true
  }
  dig(x,z,radius,depth){
    const p=this.p
    if(this.flow&&Math.abs(z-damZ)<radius+12&&Math.abs(x-damX)<radius+115)breach(p.hydro)
    const impact=this.terrain.height(x,z)
    for(const m of p.modules||[])if(m.hp&&Math.hypot(m.x-x,m.z-z,m.y-impact)<radius){
      m.hp=0;this.graph=undefined
    }
    this.deform(x,z,radius,depth)
    if(this.cells.size)this.collapse(null,{x,z,radius})
    p.changes.push({x,z,radius,depth})
    p.buildings=p.buildings.filter(b=>Math.hypot(b.x-x,b.z-z)>radius)
    p.revision++
  }
  deform(x,z,radius,depth){
    const old=this.flow&&homeRegion(x,z)?channelDepths(x,z,radius,(i,j)=>this.terrain.vertex(i,j)):undefined
    const tiles=this.terrain.deform(x,z,radius,depth)
    this.graph?.refresh(tiles)
    this.streams?.edit(x,z,radius)
    if(this.flow&&homeRegion(x,z))this.flow.breach(x,z,radius,old)
  }
}
