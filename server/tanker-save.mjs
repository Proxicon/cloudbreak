import {hullCapacity,tankCapacity,rackSites} from '../src/oasis-hardware.js'

const checkSave=ok=>{if(!ok)throw Error('Invalid water tanker checkpoint')}
const amount=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max

// There is only one copy of the water. A mounted tank stores its hull ID,
// a rack stores a slot and a parked tank stores a surface pose.
export function validTankers(s){
  const ids=new Set(),hulls=new Set(),racks=new Set()
  checkSave(s.tankers===undefined||Array.isArray(s.tankers)&&s.tankers.length<=128)
  for(const p of Object.values(s.players))if(p.pondCheck!==undefined){
    const b=p.pondCheck
    checkSave(b&&amount(b.planet,7)&&s.planets[b.planet]&&amount(b.until,s.tick+20)&&
      [b.x,b.z].every(n=>Number.isFinite(n)&&Math.abs(n)<300000)&&amount(b.litres,Number.MAX_SAFE_INTEGER))
  }
  for(const v of Object.values(s.fleet))if(v.waterL!==undefined)
    checkSave(v.kind==='Kestrel'&&amount(v.waterL,hullCapacity(v)))
  for(const t of s.tankers??[]){
    checkSave(t&&typeof t.id==='string'&&/^tanker-[1-9]\d{0,15}$/.test(t.id)&&
      Number(t.id.slice(7))<s.nextId&&!ids.has(t.id)&&amount(t.waterL,tankCapacity)&&typeof t.open==='boolean')
    ids.add(t.id)
    if(t.operator!==undefined)checkSave(t.open&&typeof t.operator==='string'&&Object.hasOwn(s.players,t.operator))
    if(t.ship!==undefined){
      checkSave(!t.open&&t.rack===undefined&&typeof t.ship==='string'&&s.fleet[t.ship]?.kind==='Kestrel'&&!hulls.has(t.ship))
      hulls.add(t.ship)
    }else if(t.rack!==undefined){
      checkSave(!t.open&&!t.waterL&&amount(t.rack,rackSites.length-1)&&!racks.has(t.rack))
      racks.add(t.rack)
    }else{
      checkSave(amount(t.planet,7)&&s.planets[t.planet]&&
        [t.x,t.y,t.z,t.yaw].every(n=>Number.isFinite(n)&&Math.abs(n)<300000)&&
        Array.isArray(t.feet)&&t.feet.length===4&&t.feet.every(n=>Number.isFinite(n)&&Math.abs(n)<=.6)&&
        (!t.open||t.waterL>0))
    }
  }
  return true
}
