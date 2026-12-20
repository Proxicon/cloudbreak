import {parts,ds,slot,gate,moduleBlocked} from '../src/modules.ts'

const check=(ok,msg)=>{if(!ok)throw Error(msg)}
export function buildAction(g,w,p,m){
  if(!['placeModule','removeModule','undoModule','useModule'].includes(m.op))return false
  check(!p.seat,'Exit to use construction tools')
  const list=w.p.modules??=[]
  const bodies=[...Object.values(g.s.players),...Object.values(g.s.fleet)].filter(q=>q.planet===p.planet&&!q.seat&&!q.carrier)
  const clear=part=>!bodies.some(q=>moduleBlocked([part],q.x,q.y,q.z,q.kind?3:.4,q.kind?5:1.7))
  if(m.op==='useModule'){
    const o=list.find(o=>o.hp&&(gate(o.k)||o.k===9)&&Math.abs(p.y-o.y)<7&&Math.hypot(
      p.x-o.x-(o.k===9?0:6*ds[o.r][0]),p.z-o.z-(o.k===9?0:6*ds[o.r][1]))<5)
    check(o,'Stand beside a door or lift')
    if(o.k===6){
      const [a,b]=ds[o.r],u=(p.x-o.x)*a+(p.z-o.z)*b-6
      check(!o.cycle,'Airlock cycling')
      check(clear({...o,leaf:0}),'Step clear of the seal')
      if(Math.abs(u)<1.08&&Math.abs((p.x-o.x)*b-(p.z-o.z)*a)<1.3&&o.leaf){
        o.cycle=-6*o.leaf;o.leaf=0
      }else o.leaf=o.leaf?0:u>0?1:-1
    }else if(o.k===9){
      const riders=bodies.filter(q=>Math.abs(q.x-o.x)<6&&Math.abs(q.z-o.z)<6&&Math.abs(q.y-o.y-(o.open?6:0))<.7)
      const y=o.y+(o.open?0:6)
      check(riders.includes(p)&&riders.every(q=>!q.kind&&!moduleBlocked(list.filter(t=>t!==o),q.x,y,q.z,.4,1.7)),'Clear the lift')
      o.open=!o.open
      for(const q of riders)q.y=y
    }else{
      check(!o.open||clear({...o,open:false}),'Clear the door')
      o.open=!o.open
    }
  }else{
    const undo=m.op==='undoModule'
    const {x,y,z,k,r}=m
    const close=o=>Math.hypot(p.x-o.x,p.z-o.z)<22&&Math.abs(p.y-o.y)<=20
    const part={x,y,z,k,r,hp:100,open:false}
    if(!undo)check([x,y,z,k,r].every(Number.isSafeInteger)&&x%12===0&&z%12===0&&y%6===0&&
      k>=0&&k<parts.length&&r>=0&&r<4&&close(part),'Select a nearby grid space')
    const old=undo?list.at(-1):list.find(o=>slot(o)===slot(part))
    check(!old||old.owner===p.id&&close(old),'Only your own nearby parts can be changed')
    if(m.op==='placeModule'){
      const target=old?{...old,hp:100}:part
      check(clear(target),'Clear the build site')
      if(old)old.hp=100
      else{
        check(list.length<4096,'Module storage full')
        list.push({...part,owner:p.id})
      }
    }else{
      check(old,'No part here')
      list.splice(list.indexOf(old),1)
    }
  }
  w.graph=undefined;w.p.revision++
  return true
}
