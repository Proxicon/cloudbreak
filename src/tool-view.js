import * as T from 'three'

export function toolBar(parent){
  const bar=document.createElement('div')
  bar.className='equipment'
  bar.setAttribute('aria-label','Equipped tools')
  bar.hidden=true
  parent.append(bar)
  let previous=''
  return (names,index,cutter,status)=>{
    bar.hidden=!names.length
    const key=[...names,index,cutter,status].join('|')
    if(previous===key)return
    previous=key
    bar.replaceChildren()
    for(const i of [...names.keys(),...cutter?[3]:[]]){
      const slot=document.createElement('span')
      const glyph=i===3?'M4 8V4H8M16 4H20V8M20 16V20H16M8 20H4V16M8 12H16M12 8V16':
        'M14 4L4 14H10L8 20L20 9H13Z'
      slot.innerHTML='<kbd>'+(i+1)+'</kbd><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="'+glyph+'"/></svg>'
      slot.setAttribute('aria-current',String(index===i))
      const label=document.createElement('b')
      label.textContent=i===3?'Excavator':names[i]
      slot.append(label)
      bar.append(slot)
    }
    const info=document.createElement('small')
    info.textContent=status||'Scroll · Tools'
    bar.append(info)
  }
}
export function cycle(count,index,hasCutter,wheel){
  const ids=Array.from({length:count},(_,i)=>i)
  if(hasCutter)ids.push(3)
  return ids[(ids.indexOf(index)+(wheel>0?1:-1)+ids.length)%ids.length]
}

// Reuse one beam assembly per visible emitter. Loop lifetime follows the
// authoritative input lease. A changing contact never restarts the coil.
export function beams(scene,sound){
  const active=new Map()
  const geometry=new T.CylinderGeometry(1,1,1,8)
  const core=new T.MeshBasicMaterial({color:0xcaffff,toneMapped:false})
  const glow=new T.MeshBasicMaterial({color:0x33ffd4,transparent:true,opacity:.25,depthWrite:false,blending:T.AdditiveBlending})
  const ring=new T.TorusGeometry(1,.023,6,4)
  const up=new T.Vector3(0,1,0),delta=new T.Vector3()
  return (list,local)=>{
    const live=new Set()
    for(const p of list){
      if(p.blocked)continue
      const id=p.id,at=id===local?undefined:p
      live.add(id)
      let fx=active.get(id)
      if(!fx){
        const group=new T.Group(),rim=new T.Mesh(ring,core)
        group.add(new T.Mesh(geometry,core),new T.Mesh(geometry,glow))
        scene.add(group,rim)
        fx={group,rim,contact:false,lastRock:0,at}
        active.set(id,fx)
        sound.play('cuton','combat',.42,1,at,105)
      }
      fx.at=at
      const gain=p.width>10?.84:1
      if(p.ready)sound.bed('cutbeam','combat',.31,gain,at,130,!!at,'coil'+id)
      if(p.contact)fx.lastRock=performance.now()
      const loaded=p.ready&&fx.lastRock>0&&performance.now()-fx.lastRock<480
      if(loaded){
        if(!fx.contact)sound.play('cutstone','combat',.29,gain,at,95,.35)
        sound.bed('cutload','combat',.47,gain,at,90,!!at,'rock'+id)
      }
      fx.contact=loaded
      const {group,rim}=fx
      const d=p.ready?p.reach:1.2,h=p.kind==='Pilot'?1.23:p.above*.38
      const r=Math.min(.26,.012+p.width*.006)
      const side=p.kind==='Pilot'?.34:0
      const start=group.position.set(p.x-side*p.dz,p.y+h,p.z+side*p.dx)
      delta.set(p.x+p.dx*d,p.y+h+p.slope*d,p.z+p.dz*d).sub(start)
      start.addScaledVector(delta,.5)
      group.scale.set(r,delta.length(),r)
      group.children[1].scale.set(4,1,4)
      group.quaternion.setFromUnitVectors(up,delta.normalize())
      rim.position.set(p.x+p.dx*d,p.y+h+p.slope*d,p.z+p.dz*d)
      rim.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),delta)
      rim.rotateZ(Math.PI/4)
      rim.scale.setScalar(p.ready?Math.min(p.width,.48*p.above)*1.36:.18)
    }
    for(const [id,fx] of active)if(!live.has(id)){
      scene.remove(fx.group,fx.rim)
      sound.play('cutoff','combat',.27,1,fx.at,100)
      active.delete(id)
    }
  }
}
