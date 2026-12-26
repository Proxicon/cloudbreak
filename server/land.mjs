import {HeadChanges} from './cave-runs.mjs'
import {getHeapStatistics} from 'node:v8'
import {grades,gradeKey,section,solidAt} from '../src/cutter.ts'
import {Support} from './support.mjs'
import {floodRooms,moduleBlocked} from '../src/modules.ts'
import {bore,passage} from '../src/excavation.ts'
import {network,cellId,signature} from '../src/cave-water.ts'
import {riverX,lakeWidth,shore} from '../src/terrain-data.ts'
import {mountainFlow} from '../src/headwaters.ts'
import {homeElevations} from '../src/valley.ts'
import {TerrainData,damX,damZ} from '../src/terrain-data.ts'
import {advanceIce,iceTop,freshIce,fracture} from '../src/pack.ts'
import {basin,channelDepths} from '../src/flow.ts'
import {newSea,route,level,breach} from '../src/tides.ts'
import {PlanetFluids} from '../src/planet-fluids.js'
import {swashKernel} from './swash.mjs'
import {inlandKernel} from './inland.mjs'
import {hourAt} from '../src/sky-clock.js'
import {radii,homeRegion} from '../src/globe.ts'
import {amplitude,crest,homeSwell} from '../src/swell.ts'

export function planet(id,seed){
  return {id,seed,changes:[],buildings:[],ice:freshIce(),revision:0,hydro:id===0?newSea().hydro:undefined}
}
export class Land {
  appended=0
  hasWetCaves=false
  constructor(record,{mirror=false}={}){
    this.p=record
    this.terrain=new TerrainData(record.seed,record.id?new Float32Array(0):homeElevations(record.seed).heights)
    for(const e of record.changes)this.terrain.deform(e.x,e.z,e.radius,e.depth)
    this.local=new PlanetFluids(this.terrain,record.id,radii[record.id])
    this.local.solver.kernel=swashKernel()
    this.local.shore=(x,z,t)=>amplitude(record.id,x,z)*crest(x,z,t,record.id)
    this.iceNodes=record.id===2?new Map():undefined
    this.local.lid=(x,z)=>iceTop(this.terrain,record.ice,x,z,undefined,this.iceNodes)
    this.local.shelter=(x,y,z)=>record.modules?.some(m=>m.hp&&m.y>=y-.3&&Math.abs(m.x-x)<6&&Math.abs(m.z-z)<6)
    this.local.wall=(a,b)=>record.modules?.length&&moduleBlocked(record.modules,(a.x+b.x)/2,Math.max(a.low??a.bed,b.low??b.bed),(a.z+b.z)/2,.1,.2)
    // Airlock leaves move without replacing the panel or changing its open flag.
    this.local.wallKey=()=>{
      const parts=record.modules||[]
      return signature(parts)+';'+parts.filter(m=>m.k===6).map(m=>m.leaf??0).join()
    }
    if(record.fluids)this.local.restore(record.fluids)
    if(record.id===4){
      this.local.rock.cut(record.fluids?[]:record.caves??[],record.ramps)
      if(!record.fluids)for(const e of record.changes)this.local.patch(e.x,e.z,e.radius,true)
    }else if(!record.fluids&&!mirror)for(const e of record.changes)if(this.local.owns(e.x,e.z))this.local.patch(e.x,e.z,e.radius,true)
    this.waterTick=0
    // Append-only cell indices let each socket consume water revisions at
    // its own pace. Track cells that have actually changed since startup.
    this.wetRevision=0
    this.wetRows=new Set()
    this.unsavedHeads=new HeadChanges();this.dirtyBlocks=new Set()
    this.knownHeads=new Uint8Array(0)
    this.cells=new Map()
    this.ramps=grades(record.ramps)
    this.support=new Support(this.terrain)
    this.falls=[]
    for(const c of record.caves||[]){
      if(c[3]!==-10000)this.hasWetCaves=true
      this.cells.set(cellId(...c),c)
      this.support.record(c)
    }
    if(this.cells.size)this.collapse()
    this.spills=[]
    if(record.id===0){
      this.streams=mountainFlow((x,z)=>this.terrain.height(x,z),z=>riverX(z)+lakeWidth(z),record.streams)
      this.flow=basin((x,z)=>this.terrain.vertex(x/4,z/4),undefined,homeSwell,inlandKernel())
      if(record.flood)this.flow.restore(record.flood)
    }
  }
  exchange=(x,z,q,head)=>this.local.owns(x,z)?this.local.exchange(x,z,q,head):this.flow?.exchange(x,z,q,head)??0
  step(tick=this.waterTick*2,people=[]){
    const p=this.p
    if((p.id===2||p.id===6)&&this.waterTick%10===0){
      for(const actor of people)if(actor.planet===p.id&&actor.y<200){
        if(this.solver)this.solver.observe(actor.x,actor.z,tick/20)
        else this.local.observe(actor.x,actor.z,tick/20)
      }
    }
    if(p.id===4)this.local.occupied=(x,z,y,top)=>people.some(a=>a.planet===4&&a.y+12>y&&a.y-2<top&&Math.hypot(a.x-x,a.z-z)<(a.kind?20:4))||
      [...p.buildings,...p.modules??[]].some(b=>Math.abs(b.x-x)<8&&Math.abs(b.z-z)<8)
    this.seconds=tick/20
    if(!this.solver)this.local.step(.1,tick/20,hourAt(p.sky,tick),p.sky?.wind??1)
    else this.solver.climate(hourAt(p.sky,tick),p.sky?.wind??1)
    if(p.ice.waves.length||p.ice.floes.length){
      const count=p.ice.waves.length
      advanceIce(p.ice,.1)
      if(p.ice.waves.length!==count){this.iceNodes?.clear();p.revision++}
    }
    if(this.flow){
      route(p.hydro,.1,this.streams.step)
      if(!this.solver)this.surfaceStep()
    }
    if(!this.solver&&p.modules?.length&&this.waterTick%2===0){
      const airlock=p.modules.some(m=>m.cycle)
      if(floodRooms(p.modules,(x,y,z)=>this.passage(x,y,z)?.water??this.water(x,z),undefined,
         (x,y,z,q)=>this.graph?.transfer(x,y,z,q)??this.exchange(x,z,q))||airlock)p.revision++
    }
    this.waterTick++
    this.solver?.step()
  }
  surfaceStep(){
    this.spills.length=0
    this.flow.step(this.spills,this.seconds,1280)
  }
  noteHead(i){
    this.dirtyBlocks.add(i>>>10);this.unsavedHeads.add(i)
    if(i>=this.knownHeads.length){
      const bits=new Uint8Array(Math.max(this.p.caves.length,this.knownHeads.length*2))
      bits.set(this.knownHeads);this.knownHeads=bits
    }
    if(!this.knownHeads[i]){
      this.knownHeads[i]=1
      this.wetRows.add(i)
    }
  }
  // Keep both solvers at their original frequencies, on separate ticks.
  cavesStep(){
    const p=this.p
    if(!this.solver&&this.waterTick%2===1&&this.cells.size){
      // Dry tunnels on planets without an ocean have no source
      // until a room, a pump or an existing water head needs the graph.
      if(!this.flow&&!this.local.owns(0,0)&&!this.hasWetCaves&&!this.wetRows.size&&!p.modules?.length)return
      this.graph??=network(p.caves.slice(),this.terrain,p.modules||[],i=>this.noteHead(i),this.ramps)
      if(this.graph.tick((x,z)=>this.water(x,z),this.exchange))this.wetRevision++
    }
  }
  snapshot(){
    this.p.fluids=this.local.save()
    if(this.flow){
      this.p.flood=this.flow.snapshot()
      this.p.streams=this.streams.save()
    }
  }
  passage(x,y,z){
    if(!this.cells.size)return
    const room=passage(this.cells,this.terrain,x,y,z,this.ramps)
    if(room)room.bottom=Math.max(room.bottom,this.local.rock.floor(x,z,y))
    return room
  }
  solid(x,y,z){return !!this.local.rock.solid(x,y,z)||y<=this.terrain.height(x,z)&&solidAt(this.cells,this.ramps,x,y,z)}
  // Check current headroom for both tools. The number of historic cuts
  // is not a useful estimate of how much heap a new section will need.
  lowMemory(){
    const heap=getHeapStatistics()
    this.full=heap.used_heap_size>heap.heap_size_limit*.65
    return this.full
  }
  excavate(pose){
    if(this.lowMemory())return 'Low server memory · Drilling paused'
    if(this.local.rock.drill(pose,(x,y,z)=>this.solid(x,y,z))){this.p.revision++;return 'cut'}
    const {rows,profiles,reason}=section(this.terrain,this.cells,pose,this.ramps)
    if(reason||!rows.length&&!profiles.length)return reason
    this.p.gradeVersion=1
    for(const g of profiles){
      this.ramps.set(gradeKey(g),g)
      this.graph?.regrade(gradeKey(g))
      ;(this.p.ramps??=[]).push(g)
    }
    if(this.p.id===4)this.local.rock.cut(rows,profiles)
    this.append(rows)
    if(rows.length)this.collapse(rows)
    if(this.graph&&profiles.length&&this.wetRows.size)this.wetRevision++
    return 'cut'
  }
  drill(b){
    const dir={x:-Math.cos(b.pitch)*Math.sin(b.yaw),y:Math.sin(b.pitch),z:-Math.cos(b.pitch)*Math.cos(b.yaw)}
    if(this.p.id===4&&this.local.rock.mine(b.x,b.y,b.z,b.power)){this.p.revision++;return true}
    const add=bore(this.terrain,this.cells,b,dir,b.power)
    if(!add.length)return false
    if(this.lowMemory())return false
    if(this.p.id===4)this.local.rock.cut(add)
    this.append(add)
    this.collapse(add)
    return true
  }
  collapse(add,impact){
    const {cells,falls}=this.support.loose(add,impact)
    if(!cells.length)return
    if(this.p.id===4)this.local.rock.cut(cells)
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
      if(c[3]!==-10000)this.hasWetCaves=true
      this.cells.set(cellId(...c),c)
      this.support.record(c)
      this.graph?.append(c)
    }
    this.p.revision++
    this.appended++
  }
  ice(x,z){return iceTop(this.terrain,this.p.ice,x,z,(a,b)=>this.local.level(a,b))}
  floor(x,z){return Math.max(this.terrain.height(x,z),this.ice(x,z),this.local.rock.floor(x,z))}
  water(x,z){
    if(this.local.owns(x,z))return this.local.level(x,z)
    if(this.p.id)return -10000
    // The ocean boundary in level() overrides both inland samples.
    if(z>=shore(x)-26)return .6
    return level(this.p.hydro,0,x,z,Math.max(this.flow.waterline(x,z),this.streams.sample(x,z)))
  }
  surface(x,z,tick){
    const water=this.water(x,z)
    return water===.6&&!this.local.lookup(x,z)?water+amplitude(this.p.id,x,z)*crest(x,z,tick/20,this.p.id):water
  }
  cut(x,z,radius){
    if(!Number.isFinite(iceTop(this.terrain,this.p.ice,x,z)))return false
    if(fracture(this.p.ice,x,z,radius)){
      this.iceNodes?.clear()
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
    if(tiles.size){
      this.iceNodes?.clear()
      if(this.p.id===4)this.local.rock.mine(x,this.terrain.height(x,z)+depth,z,radius)
      if(this.local.owns(x,z)||this.p.id===4)this.local.patch(x,z,radius)
    }
    this.graph?.refresh(tiles)
    this.streams?.edit(x,z,radius)
    if(this.flow&&homeRegion(x,z))this.flow.breach(x,z,radius,old)
  }
}
