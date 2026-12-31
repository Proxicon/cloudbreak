import {freshGeology,upgradeGround} from '../src/geology.js'
import {rainfall,routeGuard,settle,runoffSound} from '../src/runoff.ts'
import {Prospect} from '../src/prospect.ts'
import {members,shield,trace} from './bases.mjs'
import {undermines} from '../src/outpost.ts'
import {unsafeCrater} from '../src/crater-risk.ts'
import {HeadChanges} from './cave-runs.mjs'
import {excavationMemory} from './excavation-memory.mjs'
import {grades,gradeKey,section,solidAt} from '../src/cutter.ts'
import {recheckRadius} from '../src/bore-stations.js'
import {Support} from './support.mjs'
import {floodRooms,moduleBlocked,moduleFloor,ds,label,sealRooms,moonParts} from '../src/modules.ts'
import {fillIndex} from './oasis-ground.mjs'
import {bore,passage,openDrop} from '../src/excavation.ts'
import {machinery} from './aegis.mjs'
import {network,cellId,signature} from '../src/cave-water.ts'
import {riverX,lakeWidth,shore} from '../src/terrain-data.ts'
import {mountainFlow} from '../src/headwaters.ts'
import {homeElevations} from '../src/valley.ts'
import {TerrainData,damX,damZ} from '../src/terrain-data.ts'
import {advanceIce,iceTop,freshIce,fracture} from '../src/pack.ts'
import {basin,cell,channelDepths,natural} from '../src/flow.ts'
import {newSea,route,level,breach,wave} from '../src/tides.ts'
import {PlanetFluids} from '../src/planet-fluids.js'
import {retireSnowGrid} from './frostfall.mjs'
import {swashKernel} from './swash.mjs'
import {inlandKernel} from './inland.mjs'
import {hourAt} from '../src/sky-clock.js'
import {radii,homeRegion} from '../src/globe.ts'
import {amplitude,crest,homeSwell} from '../src/swell.ts'

export function planet(id,seed){
  return {id,seed,geology:freshGeology(),changes:[],buildings:[],ice:freshIce(),revision:0,hydro:id===0?newSea().hydro:undefined}
}

// Nearby pilots, cutter rays and water repeatedly sample the same four
// corners. Cache only Home's unedited substrate. TerrainData.vertex still
// checks live edits and rail clearance before it asks for a raw height.
class HomeTerrain extends TerrainData {
  #keys=new Int32Array(16384)
  #heights=new Float64Array(this.#keys.length)
  restoreGeology(state){
    super.restoreGeology(state)
    this.#keys.fill(0)
  }
  raw(x,z,classic,meridian,legacyIce){
    const i=x/4,j=z/4
    if(classic||meridian||legacyIce||!Number.isInteger(i)||!Number.isInteger(j)||!homeRegion(x,z))
      return super.raw(x,z,classic,meridian,legacyIce)
    // The surface solver's nonzero cell key is unique inside homeRegion.
    const key=cell(x,z),slot=(Math.imul(i,73856093)^Math.imul(j,19349663))&(this.#keys.length-1)
    if(this.#keys[slot]!==key){
      this.#heights[slot]=super.raw(x,z)
      this.#keys[slot]=key
    }
    return this.#heights[slot]
  }
}
export class Land {
  appended=0
  hasWetCaves=false
  constructor(record,{mirror=false,game}={}){
    this.game=game
    this.p=record
    fillIndex(this)
    const actors=game?[...Object.values(game.s.players),...Object.values(game.s.fleet)].filter(a=>a.planet===record.id):[]
    const geology=upgradeGround(record,actors)
    this.terrain=record.id?new TerrainData(record.seed,new Float32Array(0),geology):
      new HomeTerrain(record.seed,homeElevations(record.seed).heights,geology)
    const through=record.waterEditsThrough??record.changes.length
    delete record.waterEditsThrough
    const restored=record.changes.slice(0,through)
    for(const e of restored)this.terrain.deform(e.x,e.z,e.radius,e.depth,e.drift)
    this.local=new PlanetFluids(this.terrain,record.id,radii[record.id])
    this.local.solver.kernel=swashKernel()
    this.local.shore=(x,z,t)=>amplitude(record.id,x,z)*crest(x,z,t,record.id)
    this.iceNodes=record.id===2?new Map():undefined
    // A drifting shard can support a pilot, but it cannot reseal a
    // 4 m ocean column. The shelf cache is invalidated on each fracture.
    const shelf={floes:[],get cuts(){return record.ice.cuts}}
    this.local.lid=(x,z,fixed)=>iceTop(this.terrain,fixed?shelf:record.ice,x,z,undefined,this.iceNodes)
    this.local.weatherTime=(game?.s.tick??0)/20
    this.local.shelter=(x,y,z)=>record.modules?.some(m=>m.hp&&m.y>=y-.3&&Math.abs(m.x-x)<6&&Math.abs(m.z-z)<6)
    this.local.wall=(a,b)=>record.modules?.length&&moduleBlocked(record.modules,(a.x+b.x)/2,Math.max(a.low??a.bed,b.low??b.bed),(a.z+b.z)/2,.1,.2)
    // Airlock leaves move without replacing the panel or changing its open flag.
    this.local.wallKey=()=>{
      const parts=record.modules||[]
      return signature(parts)+';'+parts.filter(m=>m.k===6).map(m=>m.leaf??0).join()
    }
    if(record.fluids)this.local.restore(record.fluids)
    if(record.id===2&&!mirror&&record.fluids?.precipitation>0&&!record.fluids.snowModel)
      retireSnowGrid(this.local,record)
    if(record.id===4){
      this.local.rock.cut(record.fluids?[]:record.caves??[],record.ramps)
      if(!record.fluids)for(const e of record.changes)this.local.patch(e.x,e.z,e.radius,true)
    }else if(!record.fluids&&!mirror)for(const e of restored)if(this.local.owns(e.x,e.z))this.local.patch(e.x,e.z,e.radius,true)
    this.waterTick=0
    // Append-only cell indices let each socket consume water revisions at
    // its own pace. Track cells that have actually changed since startup.
    this.wetRevision=0
    this.unsavedHeads=new HeadChanges();this.dirtyBlocks=new Set()
    // Empty until the first change. Keep dry transitions visible to slow
    // readers without retaining a second Set of millions of row indices.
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
    this.spills=[]
    if(record.id===0){
      this.streams=mountainFlow((x,z)=>this.terrain.height(x,z),z=>riverX(z)+lakeWidth(z),record.streams,
        (x,z)=>Number.isFinite(this.terrain.edits[(x>>7)+','+(z>>7)]?.[((z>>2)&31)*32+((x>>2)&31)]))
      this.flow=basin((x,z)=>this.terrain.vertex(x/4,z/4),undefined,homeSwell,inlandKernel())
      if(record.flood)this.flow.restore(record.flood)
    }
    // A recovered action may include craters newer than the last water
    // checkpoint. Reopen those beds and river sources in edit order.
    for(const e of record.changes.slice(through))this.deform(e.x,e.z,e.radius,e.depth,e.drift)
    if(!mirror){
      this.cleared=new Set(record.cleared??[])
      this.opened=(x,z)=>this.cells.size>0&&!solidAt(this.cells,this.ramps,x,this.terrain.height(x,z)-.001,z)
      this.resourceEpoch=0
      this.prospect=new Prospect({
        data:()=>this.terrain,
        support:(x,z,y)=>Math.max(
          passage(this.cells,this.terrain,x,y,z,this.ramps)?.bottom??this.terrain.height(x,z),
          this.local.rock.floor(x,z,y),y>=-2.8?this.ice(x,z):-Infinity,
          record.modules?.length?moduleFloor(record.modules,x,z,y):-Infinity),
        solid:(x,y,z)=>this.rock(x,y,z)||y>=-2.8&&this.ice(x,z)>=y,
        blocked:(x,y,z,r)=>this.guarded({x,y,z},r,true),
        hazard:(x,y,z,r)=>this.hazard(x,z,r),
        occupied:(x,y,z,r)=>record.changes.some(q=>!q.drift&&Math.hypot(q.x-x,q.z-z)<=r+q.radius)||
          game&&[...Object.values(game.s.players),...Object.values(game.s.fleet)].some(q=>
            q.planet===record.id&&Math.hypot(q.x-x,q.y-y,q.z-z)<r+(q.kind?12:1)),
        dug:(i,j,k)=>this.cells.has(cellId(i,j,k)),
        liquid:(i,j,k)=>(this.cells.get(cellId(i,j,k))?.[3]??-10000)>j*4,
        opened:this.opened,
        cleared:()=>this.cleared,
        treeRecovery:t=>record.burns?.some(b=>b.until>(game?.s.tick??0)&&(t.x-b.x)**2+(t.z-b.z)**2<10)?0:1,
        forest:(x,z,r)=>record.buildings.some(m=>m.hp&&(m.x-x)**2+(m.z-z)**2<(r+3)**2)||
          record.modules?.some(m=>m.hp&&m.k<11&&(m.x-x)**2+(m.z-z)**2<(r+7)**2&&Math.abs(m.y-this.terrain.height(x,z))<16),
        wet:(x,z)=>Math.max(this.water(x,z),this.ice(x,z)),
        wall:(x,y,z)=>moduleBlocked(record.modules??[],x,y,z,.03,.03),
        fits:()=>!this.lowMemory()
      })
      this.prospect.restore(record.prospect,record.caves,members(record),(game?.s.tick??0)/20)
      this.prospect.setGrove(record.grove?.trees??[])
      if(!record.prospect)this.saveProspect()
      if(this.cells.size)this.collapse()
    }
  }
  exchange=(x,z,q,head)=>{
    if(this.local.inland&&q<0)this.local.ensure(x,z)
    return this.local.owns(x,z)?this.local.exchange(x,z,q,head):
      this.streams?.exchange(x,z,q,head)??this.flow?.exchange(x,z,q,head)??0
  }
  hazard(x,z,r){
    if(routeGuard(this.terrain,x,z,r)||this.guarded({x,z,y:0,h:100000},r,true))return true
    const state=this.game?.s
    return !!state&&[...Object.values(state.players),...Object.values(state.fleet)].some(a=>
      a.planet===this.p.id&&Math.hypot(a.x-x,a.z-z)<r+
        (['Alpha','Bravo','Delta'].includes(a.kind)?76:a.kind==='Kestrel'?26:a.kind?14:1.5))
  }
  recheck(x,z,r,visible=true){
    if(!this.prospect)return
    const prior=this.prospect.revision
    const pieces=this.prospect.recheck(x,z,r)
    if(prior!==this.prospect.revision)this.saveProspect()
    if(visible&&pieces.length)this.falls.push(...pieces)
  }
  releaseOre(x,z,r){
    if(!this.prospect)return
    const prior=this.prospect.revision
    this.prospect.releaseOre(x,z,r+6)
    if(prior!==this.prospect.revision)this.saveProspect()
  }
  erode(seconds){
    const p=this.p,g=this.game
    if(!g||!this.prospect)return
    const people=Object.values(g.s.players).filter(a=>a.planet===p.id&&g.active.has(a.id))
    const blocked=(x,z,r)=>{
      if(this.hazard(x,z,r))return true
      // Protect intact floors and roofs, not only visible cave mouths.
      for(let i=Math.floor((x-r)/4);i<=Math.ceil((x+r)/4);i++)
        for(let k=Math.floor((z-r)/4);k<=Math.ceil((z+r)/4);k++)
          if(this.support.columns.has(i*160001+k))return true
      return p.changes.some(e=>!e.drift&&Math.hypot(e.x-x,e.z-z)<r+e.radius)
    }
    const e=rainfall(this.terrain,seconds,people,this.prospect,blocked)
    if(!e)return
    this.deform(e.x,e.z,e.radius,e.depth,e.drift)
    settle(this.terrain,e)
    p.changes.push(e)
    p.revision++
    this.recheck(e.x,e.z,e.radius,people.length>0)
    if(people.length)g.events.push({id:g.s.nextId++,type:'erosion',planet:p.id,tick:g.s.tick,...runoffSound(e)})
  }
  step(tick=this.waterTick*2,people=[]){
    const p=this.p
    // A transient peak during a save must clear even if nobody tries
    // another cut. Every new attempt also checks current headroom.
    if(this.full&&tick%20===0)this.lowMemory()
    if(p.id!==7&&tick%200===0)this.erode(tick/20)
    if(tick%20===0&&this.prospect?.step(tick/20))this.saveProspect()
    if(p.id===2)this.local.weatherTime=tick/20
    if(p.id===6&&this.waterTick%10===0){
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
      // Calving is delayed. A released seat cannot keep a protected
      // opening vulnerable until the pressure wave arrives.
      if(count)p.ice.waves=p.ice.waves.filter(([x,z,t])=>t>.1||!this.unsafeIce(x,z,86))
      advanceIce(p.ice,.1,undefined,(x,z,r)=>{
        this.iceNodes?.clear()
        this.releaseOre(x,z,r)
      })
      if(p.ice.waves.length!==count){this.iceNodes?.clear();p.revision++}
    }
    if(this.flow&&!this.solver){
      route(p.hydro,.1,this.streams.step)
      this.surfaceStep()
    }
    if(!this.solver&&p.modules?.length&&this.waterTick%2===0){
      const airlock=p.modules.some(m=>m.cycle)
      if(floodRooms(p.modules,(x,y,z)=>this.passage(x,y,z)?.water??this.water(x,z),undefined,
         (x,y,z,q)=>this.graph?.transfer(x,y,z,q)??this.exchange(x,z,q))||airlock)p.revision++
    }
    this.waterTick++
    this.solver?.step()
  }
  // Cave removal changes row identities. Retire the drained pressure
  // graph, then let the normal worker startup seed the replacement.
  takeGraph(){
    if(!this.solver)return true
    if(!this.solver.acquire())return false
    const old=this.solver
    this.solver=undefined
    this.restartWaterAt=(this.game?.s.tick??0)+40
    void old.close()
    return true
  }
  surfaceStep(focus){
    this.spills.length=0
    this.flow.step(this.spills,this.seconds,1280,focus)
  }
  noteHead(i){
    this.dirtyBlocks.add(i>>>10);this.unsavedHeads.add(i)
    if(i>=this.knownHeads.length){
      const bits=new Uint8Array(Math.max(this.p.caves.length,this.knownHeads.length*2))
      bits.set(this.knownHeads);this.knownHeads=bits
    }
    this.knownHeads[i]=1
  }
  // Keep both solvers at their original frequencies, on separate ticks.
  cavesStep(){
    const p=this.p
    if(!this.solver&&this.waterTick%2===1&&this.cells.size){
      // Dry tunnels on planets without an ocean have no source
      // until a room, a pump or an existing water head needs the graph.
      if(!this.flow&&!this.local.water.size&&!this.local.owns(0,0)&&!this.hasWetCaves&&!this.knownHeads.length&&!p.modules?.length)return
      this.graph??=network(p.caves.slice(),this.terrain,p.modules||[],i=>this.noteHead(i),this.ramps)
      if(this.graph.tick((x,z,col)=>this.water(x,z,true,col),this.exchange))this.wetRevision++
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
    if(room){
      room.bottom=Math.max(room.bottom,this.local.rock.floor(x,z,y),this.prospect?.floor(x,z,y)??-Infinity)
      room.top=Math.min(room.top,this.prospect?.roof(x,y,z)??Infinity)
    }
    return room
  }
  saveProspect(){
    this.p.prospect=this.prospect.save()
    this.resourceEpoch++
  }
  guarded(q,r=0,all=false){
    if(machinery(this.p,q,r))return true
    if(this.p.id===7&&this.p.modules?.length&&undermines(this.p.modules,q,r))return true
    return this.game&&shield(this.game,this.p,q,r,all)
  }
  // A tunnel may be safe at the cutter but sever the last contact of an
  // overhanging shelf. Include that shelf before any grade, ore or map edit.
  supportRisk(rows,profiles=[]){
    const modules=this.p.modules
    if(this.p.id!==7||!modules?.length)return
    const check=(cells,graded=false)=>{
      for(const [i,j,k,y,dx,dz] of cells){
        const box={x:i*4+2,z:k*4+2,w:2,d:2,y:graded?y:j*4+2,h:graded?4+2*(Math.abs(dx)+Math.abs(dz)):2}
        const part=modules.find(m=>undermines([m],box))
        if(part)return 'Protect the '+moonParts[part.k].toLowerCase()+' supports'
      }
    }
    const direct=check(rows)||check(profiles,true)
    if(direct||!rows.length)return direct
    const loose=this.support.preview(rows)
    return check(loose)||(loose.length&&!this.prospect.safeCut(loose)?'Unsafe rockfall':undefined)
  }
  unsafe(rows,grade=false){
    if(!this.p.aegis&&!this.p.modules?.length&&!this.p.buildings.length)return false
    return rows.some(([i,j,k,y,dx,dz])=>this.guarded({
      x:i*4+2,y:grade?y:j*4+2,z:k*4+2,w:2,d:2,h:grade?4+2*(Math.abs(dx)+Math.abs(dz)):2
    }))
  }
  unsafeRock(x,y,z,r){
    return this.local.rock.layers.some(s=>s.rock&&Math.hypot(s.x-x,s.z-z)<=r+2&&y-r<=s.low+s.rock&&y+r>=s.low&&
      this.guarded({x:s.x,y:s.low+s.rock/2,z:s.z,w:2,h:s.rock/2,d:2}))
  }
  unsafeCrater(x,z,radius,depth){
    if(!this.p.aegis&&!this.p.modules?.length&&!this.p.buildings.length)return false
    return unsafeCrater(this.terrain,x,z,radius,depth,(q,r)=>this.guarded(q,r))
  }
  solid(x,y,z){return this.rock(x,y,z)||!!this.prospect?.solid(x,y,z)}
  rock(x,y,z){return !!this.local.rock.solid(x,y,z)||y<=this.terrain.height(x,z)&&solidAt(this.cells,this.ramps,x,y,z)}
  lowMemory(){
    this.full=!!excavationMemory().blockedBy
    return this.full
  }
  excavate(pose){
    if(this.lowMemory())return 'Drilling paused to protect saves'
    const from={x:pose.x,y:pose.y+pose.eye,z:pose.z}
    const blocked=(x,y,z)=>!!trace(this.p,from,{x,y,z})
    if(this.local.rock.layers.length)for(let t=0;t<=pose.reach;t+=.25){
      const x=pose.x+t*pose.dx*pose.flat,y=pose.y+pose.eye+t*pose.dy,z=pose.z+t*pose.dz*pose.flat
      if(this.local.rock.solid(x,y,z)){
        const r=Math.max(2,pose.width)
        if(blocked(x,y,z)||this.unsafeRock(x,y,z,r))return 'Base protected'
        pose.strike=[x,y,z]
        if(this.local.rock.mine(x,y,z,r)){this.releaseOre(x,z,r);this.p.revision++;return 'cut'}
      }
      if(this.solid(x,y,z))break
    }
    const {rows,profiles,reason}=section(this.terrain,this.cells,pose,this.ramps)
    if(reason||!rows.length&&!profiles.length)return reason
    const risk=this.supportRisk(rows,profiles)
    if(risk)return risk
    if(!this.prospect.safeCut(rows,profiles))return 'Unsafe rockfall'
    if(blocked(...pose.strike)||this.unsafe(rows)||this.unsafe(profiles,true))return 'Base protected'
    this.p.gradeVersion=1
    for(const g of profiles){
      this.ramps.set(gradeKey(g),g)
      this.graph?.regrade(gradeKey(g))
      ;(this.p.ramps??=[]).push(g)
    }
    if(this.p.id===4)this.local.rock.cut(rows,profiles)
    this.append(rows)
    if(rows.length)this.collapse(rows)
    this.recheck(pose.strike[0],pose.strike[2],recheckRadius(pose))
    if(this.graph&&profiles.length&&this.knownHeads.length)this.wetRevision++
    return 'cut'
  }
  drill(b){
    const dir={x:-Math.cos(b.pitch)*Math.sin(b.yaw),y:Math.sin(b.pitch),z:-Math.cos(b.pitch)*Math.cos(b.yaw)}
    if(this.prospect?.solid(b.x,b.y,b.z)||this.p.id===4&&this.unsafeRock(b.x,b.y,b.z,b.power))return false
    if(this.p.id===4&&this.local.rock.mine(b.x,b.y,b.z,b.power)){
      this.releaseOre(b.x,b.z,b.power)
      this.p.revision++
      return true
    }
    const add=bore(this.terrain,this.cells,b,dir,b.power)
    if(!add.length||this.unsafe(add)||this.supportRisk(add)||!this.prospect.safeCut(add))return false
    if(this.lowMemory())return false
    if(this.p.id===4)this.local.rock.cut(add)
    this.append(add)
    this.collapse(add)
    this.recheck(b.x,b.z,Math.max(80,b.power+5))
    return true
  }
  collapse(add,impact){
    const {cells,falls}=this.support.loose(add,impact)
    if(!cells.length||this.unsafe(cells)||!this.prospect.safeCut(cells))return
    if(this.p.id===4)this.local.rock.cut(cells)
    this.append(cells)
    if(add||impact){
      const patches=new Set()
      for(const [i,,k] of cells){
        const a=i>>4,b=k>>4,key=a*16384+b
        if(patches.has(key))continue
        patches.add(key)
        this.recheck(a*64+32,b*64+32,48)
      }
      for(const f of falls){
        f.bottom=this.passage(f.x,f.y,f.z)?.bottom??f.y
        if(f.bottom<f.y)this.falls.push(f)
      }
    }
  }
  append(add){
    this.rockRise?.invalidate()
    this.prospect?.invalidateTrees()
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
  roomWater(x,y,z,ambient){
    const parts=this.p.modules
    if(!parts?.length)return ambient
    let room
    for(const m of parts){
      if(!m.hp||y<m.y-.02||y>=m.y+5.98)continue
      if(m.k===6){
        const [a,b]=ds[m.r]
        if(y<m.y+5.5&&Math.abs(x-m.x-a*6)<1.65&&Math.abs(z-m.z-b*6)<1.65)
          return m.fill?m.y+m.fill:-10000
      }
      if(m.k===0&&Math.abs(x-m.x)<6&&Math.abs(z-m.z)<6)room=m
    }
    if(!room)return ambient
    if(room.fill==null){
      const dry=new Set()
      sealRooms(parts,dry)
      return dry.has(label(room.x,room.y,room.z))?-10000:ambient
    }
    if(room.fill===6)return Math.max(ambient,room.y+6)
    return room.fill>0?room.y+room.fill:-10000
  }
  water(x,z,pressure=false,column){
    if(this.local.owns(x,z))return this.local.level(x,z)
    if(this.p.id)return -10000
    // Only the fixed aperture coordinates and terrain recipe are stable.
    // Read the current channel, reservoir, river wave and floor every step.
    const site=column&&(column.site??={distance:Math.abs(x-riverX(z)),coast:shore(x),width:lakeWidth(z),
      slot:undefined,empty:undefined})
    // The ocean boundary in level() overrides both inland samples.
    if(z>=(site?.coast??shore(x))-26)return .6
    const stream=pressure?this.streams.pressure(x,z):this.streams.sample(x,z)
    const top=level(this.p.hydro,0,x,z,Math.max(this.flow.waterline(x,z,site),stream),site)
    if(!pressure&&this.cells.size&&this.support.columns.has(Math.floor(x/4)*160001+Math.floor(z/4))&&
       (this.streams.upland(x,z)||z>damZ&&natural(x,z)))
      return openDrop(this.cells,this.terrain,x,z,this.ramps)?.water??top
    return top
  }
  // Prescribed water outside the finite solver. Only visit the active
  // river corridor, including the changing reservoir and flood wave.
  *riverSurface(){
    const hydro=this.p.hydro
    for(let z=-4880;z<4000;z+=32){
      const centre=riverX(z)
      const width=z<damZ?lakeWidth(z)+32:
        Math.max(z<damZ+130?110:30,30+Math.min(1000,wave(hydro,z)*115))
      for(let x=32*Math.ceil((centre-width-16)/32)+16;x<=centre+width;x+=32){
        if(z>=shore(x)-26)continue
        // The finite water pass already counted edited reaches. Sampling
        // a single wet square here would paint all 64 neighbours wet.
        const baseline=natural(x,z)&&this.flow.depthAt(cell(x,z))===undefined?.6:-10000
        const height=level(hydro,0,x,z,baseline)
        if(height> -10000)yield [x,z,height]
      }
    }
  }
  surface(x,z,tick){
    const water=this.water(x,z)
    return water===.6&&!this.local.lookup(x,z)?water+amplitude(this.p.id,x,z)*crest(x,z,tick/20,this.p.id):water
  }
  unsafeIce(x,z,radius){
    // The pack underside sits at -2.8m. Include fractured subcells and
    // any drifting floe removed by the expanding hole.
    const r=Math.max(13,radius)
    return this.guarded({x,z,y:29,h:32},r+8)||
      this.p.ice.floes.some(([a,b,s])=>Math.hypot(a-x,b-z)<=r+s&&this.guarded({x:a,z:b,y:29,h:32},s))
  }
  cut(x,z,radius){
    if(!Number.isFinite(iceTop(this.terrain,this.p.ice,x,z)))return false
    if(this.unsafeIce(x,z,radius))return true
    if(fracture(this.p.ice,x,z,radius)){
      this.iceNodes?.clear()
      this.releaseOre(x,z,Math.max(13,radius))
      if(radius>=45)this.p.ice.waves.push([x+radius*.9,z,1.4])
      this.p.revision++
    }
    return true
  }
  dig(x,z,radius,depth,impact){
    const p=this.p
    if(!this.prospect.safeErosion(x,z,radius,depth)||this.unsafeCrater(x,z,radius,depth)||this.p.id===4&&this.unsafeRock(x,this.terrain.height(x,z),z,radius+depth))return false
    if(p.id===7&&p.modules?.length&&this.cells.size){
      // Preview a blast with its real lip and seam stamps. Only the blocks
      // touched by the stamp need private writable height buffers.
      const t=this.terrain,trial=new TerrainData(t.seed,t.home,t.geology)
      const touched=trial.deform(x,z,radius,depth)
      trial.edits=Object.create(t.edits)
      for(const key of touched)if(t.edits[key])trial.edits[key]=t.edits[key].slice()
      trial.deform(x,z,radius,depth)
      const loose=this.support.preview(null,{x,z,radius},trial)
      if(loose.length&&(this.unsafe(loose)||!this.prospect.safeCut(loose)))return false
    }
    if(this.flow&&Math.abs(z-damZ)<radius+12&&Math.abs(x-damX)<radius+115)breach(p.hydro)
    this.deform(x,z,radius,depth,undefined,impact?.changed)
    if(this.cells.size)this.collapse(null,{x,z,radius})
    this.recheck(x,z,radius)
    p.changes.push({x,z,radius,depth})
    p.revision++
    impact?.finish()
    return true
  }
  deform(x,z,radius,depth,drift,changed){
    const old=this.flow&&homeRegion(x,z)?channelDepths(x,z,radius,(i,j)=>this.terrain.vertex(i,j)):undefined
    const tiles=this.terrain.deform(x,z,radius,depth,drift,changed)
    if(tiles.size){
      this.rockRise?.invalidate()
      this.prospect?.invalidateTrees()
      this.iceNodes?.clear()
      if(this.p.id===4&&depth>0)this.local.rock.mine(x,this.terrain.height(x,z)+depth,z,radius)
      if(this.local.owns(x,z)||this.p.id===4||this.local.inland&&this.local.water.size)this.local.patch(x,z,radius)
    }
    this.graph?.refresh(tiles)
    this.streams?.edit(x,z,radius)
    if(this.flow&&homeRegion(x,z))this.flow.breach(x,z,radius,old)
  }
}
