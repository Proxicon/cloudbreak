import {freshGeology} from './geology.js'

// Signed 32 m cells in the simulation's east/south metre chart. The largest
// world is less than 250 km from its origin to either side of the date line.
export const surfaceCell=(x,z)=>Math.floor(x/32)*32768+Math.floor(z/32)

// A dry finite basin can override the sea over lowered terrain. Removing
// an override (zero on the wire) instead restores the normal land/sea rule.
export function packSurface(level,count){
  return 1+Math.round(level*4)*128+Math.min(64,count)
}
export function unpackSurface(key,value){
  const i=Math.round(key/32768),j=key-i*32768
  const h=Math.floor((value-1)/128)
  return {x:i*32+16,z:j*32+16,level:h/4,coverage:(value-1-h*128)/64}
}

// Independent from the local flood/pressure protocol. Its streamReset
// fires on crossing 8 km, right when a pilot needs BOTH resolutions.
export function receiveSurfaces(surfaces){
  let applied=0,serial=0
  return (frame,local)=>{
    const feed=frame.orbitalSurface
    if(feed){
      if(feed.reset){surfaces.clear();applied=0}
      if(feed.base!==applied)return false
      for(const id of feed.drop??[])surfaces.delete(id)
      for(const part of feed.bodies){
        const {id,seed}=part
        let body=surfaces.get(id)
        if(part.start){
          body={id,seed,water:new Map(),geology:freshGeology(),changes:[],
            version:++serial,editVersion:serial,ready:false}
          surfaces.set(id,body)
        }
        if(!body||body.seed!==seed)return false
        if(part.sky)body.sky=part.sky
        if(part.hydro)body.hydro=part.hydro
        if(part.generator!=null)body.geology.version=part.generator
        if(part.preserved){
          if(part.from!==body.geology.preserved.length)return false
          body.geology.preserved.push(...part.preserved)
          body.preserving=!!part.preserving
        }
        if(part.changes){
          if(part.offset!==body.changes.length)return false
          for(const [x,z,radius,depth,...drift] of part.changes){
            body.changes.push({x,z,radius,depth,drift:drift.length?drift:undefined})
          }
        }
        if(part.changes||part.preserved)body.editVersion=body.version=++serial
        if(part.cells){
          const rows=part.cells
          for(let i=0;i<rows.length;i+=2){
            const key=rows[i],value=rows[i+1]
            if(value===0)body.water.delete(key)
            else body.water.set(key,unpackSurface(key,value))
          }
          body.version=++serial
        }
        if(part.ready)body.ready=true
        if(part.sample!=null){
          body.sample=part.sample
          body.editsThrough=part.editsThrough
        }
        body.tick=frame.tick
      }
      applied=feed.update
    }
    // Local land already arrived in the authoritative map. Keep a separate
    // journal for the visual layer when the observer crosses onto the Moon.
    const active=surfaces.get(frame.planet)
    if(active&&local){
      if(local.seed!==active.seed)return false
      active.sky=frame.sky
      active.preserving=false
      active.tick=frame.tick
      if(active.localGeology!==local.geology||active.changes.length>local.changes.length){
        active.localGeology=local.geology
        active.geology={...freshGeology(),version:local.geology.version,preserved:local.geology.preserved.slice()}
        active.changes=local.changes.slice()
        active.editVersion=active.version=++serial
      }else if(active.changes.length<local.changes.length){
        for(let i=active.changes.length;i<local.changes.length;i++)active.changes.push(local.changes[i])
        active.editVersion=active.version=++serial
      }
    }
    return true
  }
}
