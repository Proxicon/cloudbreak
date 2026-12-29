import {Vector3} from 'three'
import {MOON,lunarAim,lunarSight} from './lunar.js'

// The sight uses the actual view ray, including in first person and on foot.
// The label stays below the target so neither the range nor the ring hides it.
export function lunarHud(camera,world){
  const hud=document.createElement('div'),label=document.createElement('strong')
  const sub=document.createElement('div'),progress=document.createElement('div')
  hud.id='lunar-range'
  hud.style.cssText='position:fixed;top:calc(50% + 52px);left:50%;transform:translateX(-50%);z-index:5;pointer-events:none;text-align:center;color:#ebfcff;font:600 11px/1.5 system-ui;letter-spacing:.04em;text-shadow:0 1px 3px #020719;padding:6px 14px;background:linear-gradient(90deg,transparent,#061422e6 14% 86%,transparent)'
  label.style.cssText='font-size:13px;letter-spacing:.12em;font-variant-numeric:tabular-nums'
  sub.style.color='#90e6ff'
  progress.style.cssText='height:2px;margin:3px auto 0;background:#97edff;transform-origin:left'
  hud.append(label,sub,progress)
  hud.hidden=true;document.body.append(hud)
  const ray=new Vector3()
  const height=(_id,x,z)=>world.heightAt(x,z)
  const set=(el,value)=>{if(el.textContent!==value)el.textContent=value}
  return ({active,planet,at,route,lock,recall,ship,cruise,belt,beacon=''})=>{
    if(!active||planet!==0&&planet!==MOON){hud.hidden=true;return}
    camera.getWorldDirection(ray)
    const yaw=Math.atan2(-ray.x,-ray.z),pitch=Math.asin(Math.min(1,Math.max(-1,ray.y)))
    let aim=lunarAim(planet,at,yaw,pitch,route?.leg==='approach'?null:route)
    if(route?.paused&&!aim.on){
      const alt=lunarAim(planet,at,yaw,pitch,route,route.to===MOON?0:MOON)
      if(alt.on)aim=alt
    }
    const approach=route?.leg==='approach'
    const ground=approach?Math.max(0,at.y-world.heightAt(at.x,at.z)):0
    const orbit=route?.leg==='arc'&&route.to===MOON
    const far=ship&&aim.hidden&&planet===MOON&&!orbit&&!approach
    const looking=aim.on&&lunarSight(planet,at,aim,height,belt)
    if(!looking&&!route&&!far&&recall==null){hud.hidden=true;return}
    hud.hidden=false
    const paused=route?.paused
    const turn=Math.atan2(Math.sin(aim.yaw-yaw),Math.cos(aim.yaw-yaw))
    const cue=far&&!aim.on?(Math.abs(turn)>.095?turn>0?'◀  ':'▶  ':aim.pitch>pitch?'▲  ':'▼  '):''
    const moon=approach||orbit||aim.to===MOON
    const named=beacon&&(!route||route.beacon)
    const title=moon?(named?'MOON · '+beacon:'MOON'):'HOME'
    const km=(approach?ground:orbit?at.y:aim.distance)/1000
    set(label,recall!=null?'SHIP RETURNING':cue+title+'   ·   '+km.toFixed(1)+' km')
    const message=recall!=null?Math.ceil(recall)+' s to Home':
      paused?'Hovering   ·   Aim at either world and press F':
      approach?'Braking   ·   1.5 km hover':
      orbit?'Circling to the beacon   ·   F to hover':
      route?(route.leg==='arc'?'Clearing lunar horizon':route.leg==='climb'?'Climbing':Math.round(route.speed)+' m/s')+'   ·   F to hover':
      !ship?'Fly here by starship':far&&!aim.on?'Aim along the horizon cue':
      cruise?(lock>0?'Acquiring course':'Center to lock'):'F   /   Assisted flight'
    set(sub,message)
    progress.hidden=!lock
    if(lock)progress.style.transform='scaleX('+Math.min(1,lock)+')'
  }
}
