import {MOON,MOON_SEED,BELT,CROSSING,validLunar} from '../src/lunar.js'

// A ship past the belt is still in Home coordinates, outside the ordinary
// flight ceiling. Only that hull and its attached cargo may exceed it.
const check=ok=>{if(!ok)throw Error('Invalid lunar checkpoint')}
export function lunarSchema(s){
  const moon=s.planets[MOON]
  if(moon!==undefined)check(moon?.id===MOON&&moon.seed===MOON_SEED)
  let used=!!moon
  const reserved=new Set()
  const validId=id=>typeof id==='string'&&id.length>0&&id.length<=128
  for(const v of Object.values(s.fleet)){
    if(v.planet===MOON)check(moon&&v.kind!=='Meridian')
    const task=v.task
    if(task?.beacon!==undefined||task?.pad!==undefined){
      // The driver may have lost the beacon between the last tick and the
      // checkpoint. Any interrupted landing resumes in hover, never on deck.
      check(v.kind==='Kestrel'&&v.planet===MOON&&v.air&&task.kind==='land'&&validId(task.beacon)&&
        !task.route&&!task.jump&&!task.cargo&&!task.dock&&task.to?.planet===MOON&&
        [task.to.x,task.to.y,task.to.z,task.to.yaw].every(Number.isFinite))
      if(task.pad!==undefined){
        check(validId(task.pad)&&!reserved.has(task.pad))
        reserved.add(task.pad)
      }
    }
    if(v.pad!==undefined){
      const pad=moon?.modules?.find(m=>m.k===14&&m.hp&&m.uid===v.pad)
      check(v.kind==='Kestrel'&&v.planet===MOON&&!v.air&&!v.lunar&&!v.carrier&&validId(v.pad)&&
        pad&&v.x===pad.x&&v.z===pad.z&&Math.abs(v.y-pad.y-.18)<.001&&!reserved.has(v.pad))
      reserved.add(v.pad)
    }
    if(v.lunar===undefined){
      check(v.lunarRecall===undefined)
      continue
    }
    const route=v.lunar
    check(v.kind==='Kestrel'&&s.players[v.owner]&&!v.docked&&!v.task&&!v.lock&&!v.carrier&&
      (v.planet===0||v.planet===MOON)&&route&&validLunar(route)&&
      [v.x,v.y,v.z,v.yaw].every(Number.isFinite)&&Math.abs(v.x)<=300000&&Math.abs(v.z)<=300000&&
      v.y>=-10000&&v.y<=BELT+CROSSING+1)
    if(route.leg==='cross'){
      check(!v.planet&&v.x===route.x&&v.z===route.z&&Math.abs(v.y-BELT-route.meters)<.01)
      if(route.paused)check(route.speed===0)
    }else{
      const leavingHome=route.leg==='climb'&&route.to===MOON
      check(!route.paused&&v.planet===(leavingHome?0:MOON)&&route.meters===(leavingHome?0:CROSSING))
    }
    if(v.lunarRecall!==undefined)check(v.lunarRecall===true&&route.to===0&&!route.paused&&
      s.players[v.owner]&&!v.driver&&!Object.values(s.players).some(p=>p.seat===v.id))
    else if(v.driver)check(s.players[v.driver]?.seat===v.id)
    used=true
  }
  for(const p of Object.values(s.players)){
    if(p.planet===MOON)check(moon)
    const v=s.fleet[p.seat]
    if(v?.lunar)check(p.planet===v.planet&&p.x===v.x&&p.y===v.y&&p.z===v.z)
  }
  return used?7:1
}
