import {homeElevations} from '../src/valley.ts'
import {TerrainData,damX,damZ} from '../src/terrain-data.ts'
import {advanceIce,iceTop,freshIce,fracture} from '../src/pack.ts'
import {basin,natural,regional} from '../src/flow.ts'
import {newSea,route,level,breach} from '../src/tides.ts'
import {homeRegion} from '../src/globe.ts'
import {amplitude,crest} from '../src/swell.ts'

export function planet(id,seed){
  return {id,seed,changes:[],buildings:[],ice:freshIce(),revision:0,hydro:id===0?newSea().hydro:undefined}
}
export class Land {
  constructor(record){
    this.p=record
    this.terrain=new TerrainData(record.seed,record.id?new Float32Array(0):homeElevations(record.seed).heights)
    for(const e of record.changes)this.terrain.deform(e.x,e.z,e.radius,e.depth)
    if(record.id===0){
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
      route(p.hydro,.1)
      this.flow.step()
    }
  }
  snapshot(){if(this.flow)this.p.flood=this.flow.snapshot()}
  floor(x,z){return Math.max(this.terrain.height(x,z),iceTop(this.terrain,this.p.ice,x,z))}
  water(x,z){
    if(this.p.id)return [2,6].includes(this.p.id)?.6:-10000
    if(!homeRegion(x,z))return .6
    return level(this.p.hydro,0,x,z,Math.max(this.flow.levelAt(x,z),natural(x,z)||regional(x,z)?.6:-10000))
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
    this.terrain.deform(x,z,radius,depth)
    if(this.flow&&homeRegion(x,z))this.flow.breach(x,z,radius)
    p.changes.push({x,z,radius,depth})
    p.buildings=p.buildings.filter(b=>Math.hypot(b.x-x,b.z-z)>radius)
    p.revision++
  }
}
