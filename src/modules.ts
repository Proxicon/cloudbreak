export const parts=['Foundation','Wall','Ceiling','Lamp','Blast door','Bulkhead','Airlock','Stairs','Ramp','Lift','Garage','Workbench','Storage crate']
export const moonParts=[...parts.slice(0,11),'Stone refinery','Metal crate','Outpost beacon','Landing pad']
export type Module={x:number;y:number;z:number;k:number;r:number;open:boolean;hp:number;fill?:number;leaf?:-1|0|1;cycle?:number;material?:string;uid?:string;owner?:string;base?:string;lunar?:boolean;pump?:boolean;pressure?:string}
export const side=(k:number)=>k===1||k>=4&&k<=6||k===10
export const gate=(k:number)=>k===4||k===5||k===6||k===10
export const step=12,H=6
// Keep the walking surface above a flat excavated floor. Existing builds retain
// their original contact plane and the bay origin stays on the metre grid.
export const tread=(m:Module)=>m.k===14||m.k===0&&m.material?0.18:0
export const ds=[[0,-1],[-1,0],[0,1],[1,0]]
export const label=(x:number,y:number,z:number)=>[x,y,z].join()
export const face=(m:Module)=>label(m.x+6*ds[m.r][0],m.y,m.z+6*ds[m.r][1])
export const slot=(m:Module)=>side(m.k)?face(m):label(m.x,m.y+(m.k===2?H:0),m.z)+'/'+(m.k===2?0:m.k)

// The preview, placement checks and server ray tests all use the same faces.
export function bounds(m:Module){
  const {x,y,z,k}=m
  if(k===undefined)return {x,y:y+.3,z,w:2,h:.3,d:2}
  const [a,b]=ds[m.r]
  if(side(k)){
    const thickness=k===6?1.8:.3
    return {x:x+a*6,y:y+3,z:z+b*6,w:a?thickness:6,h:3,d:b?thickness:6}
  }
  if(k===13)return {x,y:y+4,z,w:1.6,h:4,d:1.6}
  if(k===14)return {x,y:y-.07,z,w:22,h:.25,d:22}
  if(k>=11)return {x,y:y+.725,z,w:a?.88:1.6,h:.725,d:a?1.6:.88}
  if(k===3)return {x,y:y+5.8,z,w:.55,h:.2,d:.55}
  if(k===7||k===8||k===9)return {x,y:y+3,z,w:6,h:3,d:6}
  return {x,y:y+(k===2?6:tread(m))-.25,z,w:6,h:.25,d:6}
}
export function stationConflict(a:Module,b:Module){
  const s=a.k>=11?a:b,other=s===a?b:a
  if(s.k!==14&&other.k===0&&s.y===other.y)return false // rests on this foundation
  const u=bounds(s),v=bounds(other)
  return Math.abs(u.x-v.x)<u.w+v.w-1e-6&&Math.abs(u.z-v.z)<u.d+v.d-1e-6&&Math.abs(u.y-v.y)<u.h+v.h-1e-6
}
export function hitsTrunk(m:Module,trees:{x:number,y:number,z:number,r:number,height:number}[]){
  const {x,z,w,d}=bounds(m)
  return trees.some(t=>t.y<m.y+1.45&&t.y+t.height>m.y&&
    Math.hypot(Math.max(0,Math.abs(t.x-x)-w),Math.max(0,Math.abs(t.z-z)-d))<t.r)
}

export type Position={x:number,y:number,z:number}
// Use the actual doorway, not the bay centre. Face direction breaks ties
// when the pilot is between adjacent controls.
export function control(m:Module,p:Position,yaw=0){
  if(!m.hp||!gate(m.k)&&m.k!==9&&m.k!==11&&m.k!==12&&m.k!==13||Math.abs(m.x-p.x)>16||Math.abs(m.z-p.z)>16)return
  const {x,z,w,d}=bounds(m),dx=x-p.x,dz=z-p.z
  const dy=m.y+(m.k===9&&m.open?6:0)-p.y
  if(Math.abs(dy)>(m.k===9?.7:3.5))return
  const dist=Math.hypot(dx,dz)
  if(m.k===9?(Math.abs(dx)>=6||Math.abs(dz)>=6):m.k>=11?
    Math.hypot(Math.max(0,Math.abs(dx)-w),Math.max(0,Math.abs(dz)-d))>5:dist>=5)return
  const score=dist+Math.abs(dy)+1.5*(dx*Math.sin(yaw)+dz*Math.cos(yaw))/(dist||1)
  const label=m.k===9?'Ride lift '+(m.open?'down':'up'):m.k===13?'Manage outpost':m.k===11?(m.lunar?'Refine minerals':'Use workbench'):m.k===12?'Open storage crate':
    m.k===6&&m.cycle?'Airlock cycling':m.k===6&&m.leaf&&dist<1.35?'Cycle airlock':
    (m.open||m.leaf?'Close ':'Open ')+parts[m.k].toLowerCase()
  return {label,score,x,y:m.y+1.4+(m.k===9&&m.open?6:0),z}
}
export function sealRooms(list:Module[],dry:Set<string>){
    dry.clear()
    const caps=new Set<string>(),walls=new Set<string>()
    for(const m of list)if(m.hp&&!m.open){
      if(side(m.k))walls.add(face(m))
      if(m.k===0||m.k===2)caps.add(label(m.x,m.y+(m.k===2?6:0),m.z))
    }
    const seen=new Set<string>()
    for(const m of list)if(m.k===0&&m.hp){
      const start=label(m.x,m.y,m.z)
      if(seen.has(start))continue
      const queue=[[m.x,m.y,m.z]],group:string[]=[]
      let leak=false
      for(let i=0;i<queue.length;i++){
        const [x,y,z]=queue[i],id=label(x,y,z)
        if(seen.has(id))continue
        seen.add(id);group.push(id)
        if(!caps.has(id)||!caps.has(label(x,y+6,z))){leak=true;continue}
        for(const [a,b] of ds)if(!walls.has(label(x+6*a,y,z+6*b))){
          const q=[x+12*a,y,z+12*b]
          if(!caps.has(label(q[0],y,q[2])))leak=true
          else queue.push(q)
        }
      }
      if(!leak)group.forEach(k=>dry.add(k))
    }
  }

// Each intact 12 x 12 m foundation records the water in its own storey.
// Pumps run on the same fixed tick as the connected cave, even off planet.
export type Transfer=(x:number,y:number,z:number,volume:number)=>number
export function floodRooms(list:Module[],sample:(x:number,y:number,z:number)=>number,dry?:Set<string>,transfer?:Transfer,opened?:(m:Module)=>void){
  if(!list.length)return false
  if(!dry){dry=new Set();sealRooms(list,dry)}
  let changed=false
  const panels=new Set<string>(),rooms=new Map<string,Module>()
  for(const m of list){
    if(!m.hp)continue
    if(side(m.k)&&!m.open)panels.add(face(m))
    if(m.k===0)rooms.set(label(m.x,m.y,m.z),m)
  }
  for(const m of list)if(m.hp&&m.k===6&&(m.cycle||m.leaf)){
    const end=Math.sign(m.cycle||m.leaf!) as -1|1
    const [a,b]=ds[m.r],dist=6+end*3
    const room=rooms.get(label(m.x+a*(end>0?12:0),m.y,m.z+b*(end>0?12:0)))
    const level=room?.fill??Math.min(6,Math.max(0,sample(m.x+dist*a,m.y+.5,m.z+dist*b)-m.y))
    const fill=m.fill??0
    const request=36*(level-fill)/Math.abs(m.cycle||1)
    if(m.pump&&end<0&&m.pressure==='Pressurised'&&transfer){
      // Empty the lock through the external discharge, never into the dry hall.
      m.fill=fill+transfer(m.x+9*a,m.y+.5,m.z+9*b,-36*fill/Math.abs(m.cycle||1))/36
      if(m.cycle===-1&&m.fill>.001)m.cycle=-2
    }else if(room){
      const amount=Math.max(-36*fill,Math.min(144*(room.fill??0),request))
      room.fill=(room.fill??0)-amount/144
      m.fill=fill+amount/36
    }else m.fill=fill+(transfer?.(m.x+dist*a,m.y+.5,m.z+dist*b,request)??request)/36
    if(fill!==m.fill)changed=true
    if(m.cycle){
      m.cycle-=end
      if(!m.cycle){m.leaf=end;opened?.(m)}
    }
  }
  const seen=new Set<Module>()
  for(const start of rooms.values()){
    if(seen.has(start))continue
    const sealed=dry.has(label(start.x,start.y,start.z))
    const connected=[start],outside:number[][]=[]
    seen.add(start)
    for(const room of connected){
      for(const [a,b] of ds){
        const wall=panels.has(label(room.x+6*a,room.y,room.z+6*b))
        const next=rooms.get(label(room.x+12*a,room.y,room.z+12*b))
        if(!next&&(!wall||sealed))outside.push([room.x+9*a,room.y+.5,room.z+9*b])
        if(!wall&&next&&!seen.has(next)){seen.add(next);connected.push(next)}
      }
    }
    if(!outside.length)outside.push([start.x,start.y+6.5,start.z])
    const area=144*connected.length
    let volume=connected.reduce((v,r)=>v+(r.fill??0)*144,0)
    const ports=outside.map(([x,y,z])=>({x,y,z,h:sample(x,y,z)})).sort((a,b)=>b.h-a.h)
    // A retrofitted entrance shares the pressure of its excavated interior.
    const lock=list.find(m=>m.hp&&m.pump&&connected.includes(rooms.get(label(m.x,m.y,m.z))!))
    if(lock&&lock.pressure==='Pressurised'){
      const [a,b]=ds[lock.r]
      ports.unshift({x:lock.x+9*a,y:lock.y+.5,z:lock.z+9*b,h:0})
    }
    const goal=lock?.pressure==='Pressurised'||sealed?0:Math.min(6,Math.max(0,ports[0].h-start.y))*area
    let request=Math.max(-.15*area,Math.min(.3*area,goal-volume))
    for(const {x,y,z,h} of ports){
      if(Math.abs(request)<1e-7)break
      if(request>0&&h<=start.y+volume/area)continue
      // A port touches one 4 m cell. Equalise the two heads without
      // alternately emptying the lake into the room and back on each tick.
      const equilibrium=(h-start.y-volume/area)/(1/16+1/area)
      const amount=lock?.pressure==='Pressurised'||sealed||!transfer?request:request>0?Math.min(request,equilibrium):Math.min(0,Math.max(request,equilibrium))
      const moved=transfer?transfer(x,y,z,amount):amount
      volume+=moved;request-=moved
    }
    const next=Math.min(6,Math.max(0,volume/area))
    for(const room of connected)if(room.fill!==next){room.fill=next;changed=true}
  }
  return changed
}
export function moduleBlocked(list:Module[],x:number,y:number,z:number,w:number,h:number){
    return list.some(m=>{
      if(!m.hp||m.k===3||m.k===7||m.k===8)return false
      const [a,b]=ds[m.r],u=Math.abs((x-m.x)*b-(z-m.z)*a),v=(x-m.x)*a+(z-m.z)*b
      if(m.k===13)return u<w+1.6&&Math.abs(v)<w+1.6&&y<m.y+8&&y+h>m.y
      if(m.k===14)return u<w+22&&Math.abs(v)<w+22&&y<m.y-.45&&y+h>m.y-.32
      if(m.k===11||m.k===12)return u<w+1.6&&Math.abs(v)<w+.88&&y<m.y+1.45&&y+h>m.y
      if(!side(m.k)){
        const f=m.y+tread(m)+(m.k===2||m.k===9&&m.open?6:0)
        return u<6&&Math.abs(v)<6&&y+h>f-.45&&y<f-.66
      }
      if(m.k===6&&y+h>m.y&&y<m.y+6&&u<1.7+w){
        const d=v-6
        return Math.abs(d)<1.8+w&&(u+w>1.7||y+h>m.y+5.5||
          m.leaf!==1&&Math.abs(d-1.65)<w+.14||m.leaf!==-1&&Math.abs(d+1.65)<w+.14)
      }
      return y+h>m.y&&y<m.y+6&&u<6+w&&Math.abs(v-6)<w+.3&&(!m.open||u+w>(m.k===10?5.4:m.k===6?1.7:m.k===5?1.5:3)||y+h>m.y+5.5)
    })
  }
export function moduleFloor(list:Module[],x:number,z:number,y:number){
    let top=-Infinity
    for(const m of list){
      if(m.hp&&m.k===14&&Math.abs(x-m.x)<=22&&Math.abs(z-m.z)<=22&&m.y+.18<=y+.65)top=Math.max(top,m.y+.18)
      if(!m.hp||m.k>=11||side(m.k)||m.k===3||Math.abs(x-m.x)>6||Math.abs(z-m.z)>6)continue
      const [a,b]=ds[m.r]
      if((m.k===7||m.k===8)&&Math.abs((x-m.x)*b-(z-m.z)*a)>(m.k===7?2.5:5))continue
      const f=m.y+tread(m)+(m.k===2||m.k===9&&m.open?6:m.k===7||m.k===8?3+((x-m.x)*a+(z-m.z)*b)*.5:0)
      if(f<=y+.65)top=Math.max(top,f)
    }
    return top
  }
