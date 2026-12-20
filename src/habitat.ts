import * as T from 'three'
import {panel,Ti,carbon,nickel,Au,ice,batch} from './forge'
import {sound} from './audio'
export const parts=['Foundation','Wall','Ceiling','Lamp','Blast door','Bulkhead','Airlock','Stairs','Ramp','Lift','Garage']
export type Module={x:number;y:number;z:number;k:number;r:number;open:boolean;hp:number;fill?:number;leaf?:-1|0|1;cycle?:number}
const side=(k:number)=>k===1||k>=4&&k<=6||k===10
const gate=(k:number)=>k===4||k===5||k===6||k===10
const step=12,H=6
const ds=[[0,-1],[-1,0],[0,1],[1,0]]
const label=(x:number,y:number,z:number)=>[x,y,z].join()
const face=(m:Module)=>label(m.x+6*ds[m.r][0],m.y,m.z+6*ds[m.r][1])
const slot=(m:Module)=>side(m.k)?face(m):label(m.x,m.y+(m.k===2?H:0),m.z)+'/'+(m.k===2?0:m.k)
function model(m:Module){
  const g=new T.Group(),k=m.k
  const block=(c:number,x:number,y:number,z:number,w:number,h:number,d:number)=>panel(g,c,x,y,z,w,h,d,.045)
  if(side(k)){
    const door=gate(k),span=k===10?10.8:k===6?3.4:k===5?3:6
    for(const a of [-1,1]){
      const w=(12-span)/2
      block(nickel,a*(6-w/2),3,-6,w,6,.55)
      block(Au,a*span/2,2.8,-6,.16,5.6,.73)
    }
    block(carbon,0,5.77,-6,span,.46,.72)
    if(k===6){
      for(const s of [-1,1]){
        block(carbon,s*1.91,2.85,-6,.38,5.7,3.6)
        if(m.leaf!==s)block(nickel,0,2.76,-6-s*1.65,3.45,5.52,.26)
        block(m.leaf===s?ice:Au,0,5.66,-6-s*1.65,3.55,.16,.32)
      }
      block(Ti,0,5.91,-6,3.8,.23,3.6)
    }
    if(k!==6&&!m.open)block(door?carbon:Ti,0,2.77,-6,span,5.54,.42)
    if(door)block(m.open?ice:Au,0,5.7,-5.6,span*.75,.1,.07)

  }else if(k===3){
    block(carbon,0,5.56,0,4,.3,1)
    block(ice,0,5.35,0,3.65,.1,.78)
    g.add(new T.PointLight(ice,28,11));g.children[g.children.length-1].position.y=5
  }else if(k===7||k===8){
    if(k===7)for(let i=0;i<24;i++)block(nickel,0,(i+1)*.25-.13,5.75-i*.5,5,.26,.51)
    else block(nickel,0,2.84,0,10,.3,Math.hypot(12,6)).rotation.x=Math.atan(.5)
  }else{
    const y=k===2?6:k===9&&m.open?6:0
    block(carbon,0,y-.3,0,11.98,.48,11.98)
    for(let i=-1;i<=1;i++)block(k===9?Au:nickel,i*3.99,y-.06,0,3.96,.12,11.96)
    if(k===9)for(const a of [-1,1])block(ice,a*5.75,3,0,.25,6,.25)
  }
  batch(g)
  g.position.set(m.x,m.y,m.z);g.rotation.y=m.r*Math.PI/2
  return g
}
  // Flood-fill rooms on the inside of intact, closed panels.
  function sealRooms(list:Module[],dry:Set<string>){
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
    m.fill=fill+(level-fill)/Math.abs(m.cycle||1)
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
    const goal=sealed?0:Math.min(6,Math.max(0,ports[0].h-start.y))*area
    let request=Math.max(-.15*area,Math.min(.3*area,goal-volume))
    for(const {x,y,z,h} of ports){
      if(Math.abs(request)<1e-7)break
      if(request>0&&h<=start.y+volume/area)continue
      // A port touches one 4 m cell. Equalise the two heads without
      // alternately emptying the lake into the room and back on each tick.
      const equilibrium=(h-start.y-volume/area)/(1/16+1/area)
      const amount=sealed||!transfer?request:request>0?Math.min(request,equilibrium):Math.min(0,Math.max(request,equilibrium))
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
      if(!side(m.k)){
        const f=m.y+(m.k===2||m.k===9&&m.open?6:0)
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
export function habitat(scene:T.Scene){
  let list:Module[]=[],index=0,r=0,up=0,on=false
  const dry=new Set<string>(),pieces=new Map<Module,T.Group>()
  const ghost=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color:ice,transparent:true,opacity:.27,depthWrite:false}))
  ghost.visible=false;scene.add(ghost)
  let target:Module
  function rebuild(m:Module){
    const old=pieces.get(m)
    if(old){scene.remove(old);old.traverse(o=>{if(o instanceof T.Mesh)o.geometry.dispose()});pieces.delete(m)}
    if(!m.hp)return
    const g=model(m);pieces.set(m,g);scene.add(g)
  }
  const rooms=new Map<string,Module>()
  const pools=new T.InstancedMesh(new T.PlaneGeometry(11.8,11.8).rotateX(-Math.PI/2),
    new T.MeshStandardMaterial({color:0x327f88,roughness:.28,side:T.DoubleSide,opacity:.68,transparent:true}),4096)
  pools.count=0;pools.visible=false;scene.add(pools)
  const offset=new T.Matrix4()
  let locks:Module[]=[]
  function surfaces(){
    let n=0
    for(const m of rooms.values())if(m.hp&&m.fill&&m.fill<6)
      pools.setMatrixAt(n++,offset.makeTranslation(m.x,m.y+m.fill,m.z))
    for(const m of locks)if(m.hp&&m.fill&&m.fill<5.5){
      const [a,b]=ds[m.r]
      pools.setMatrixAt(n++,offset.makeScale(.275,1,.275).setPosition(m.x+6*a,m.y+m.fill,m.z+6*b))
    }
    pools.count=n;pools.visible=n>0
    if(n){pools.instanceMatrix.needsUpdate=true;pools.computeBoundingSphere()}
  }
  function seal(){
    sealRooms(list,dry)
    locks=list.filter(m=>m.k===6&&m.hp)
    rooms.clear()
    for(const m of list)if(m.k===0)rooms.set(label(m.x,m.y,m.z),m)
    surfaces()
  }
  function waterLevel(x:number,y:number,z:number,ambient:number){
    for(const m of locks){
      const [a,b]=ds[m.r]
      if(y>=m.y&&y<m.y+5.5&&Math.abs(x-m.x-a*6)<1.65&&Math.abs(z-m.z-b*6)<1.65)
        return m.fill?m.y+m.fill:-10000
    }
    if(!rooms.size)return ambient
    const k=label(Math.round(x/12)*12,Math.floor((y+.02)/6)*6,Math.round(z/12)*12)
    const m=rooms.get(k)
    if(!m?.hp)return ambient
    if(m.fill==null)return dry.has(k)?-10000:ambient
    if(m.fill===6)return Math.max(ambient,m.y+6)
    return m.fill>0?m.y+m.fill:-10000
  }
  function floor(x:number,z:number,y:number){
    let top=-Infinity
    for(const m of list){
      if(!m.hp||side(m.k)||m.k===3||Math.abs(x-m.x)>6||Math.abs(z-m.z)>6)continue
      const [a,b]=ds[m.r]
      if((m.k===7||m.k===8)&&Math.abs((x-m.x)*b-(z-m.z)*a)>(m.k===7?2.5:5))continue
      const f=m.y+(m.k===2||m.k===9&&m.open?6:m.k===7||m.k===8?3+((x-m.x)*a+(z-m.z)*b)*.5:0)
      if(f<=y+.65)top=Math.max(top,f)
    }
    return top
  }
  function blocked(x:number,y:number,z:number,w:number,h:number){return moduleBlocked(list,x,y,z,w,h)}
  function use(p:T.Vector3,notice:(s:string)=>void){
    const m=list.find(m=>m.hp&&(gate(m.k)||m.k===9)&&Math.abs(p.y-m.y)<7&&Math.hypot(p.x-m.x-(m.k===9?0:6*ds[m.r][0]),p.z-m.z-(m.k===9?0:6*ds[m.r][1]))<5)
    if(!m)return false
    if(m.k===6){
      const [a,b]=ds[m.r],u=(p.x-m.x)*a+(p.z-m.z)*b-6
      const inChamber=Math.abs(u)<1.08&&Math.abs((p.x-m.x)*b-(p.z-m.z)*a)<1.3
      if(m.cycle){notice('Airlock cycling');return true}
      if(Math.abs(Math.abs(u)-1.65)<.57){notice('Step clear of the seal');return true}
      if(inChamber&&m.leaf){
        m.cycle=-m.leaf*6;m.leaf=0;notice('Airlock sealed • equalising')
      }else{
        m.leaf=m.leaf?0:u>0?1:-1
        notice(m.leaf?'Step inside • E Cycle':'Airlock secured')
      }
      m.open=false;rebuild(m);seal()
      sound.play('aperture','vehicles',.6,1,p,45);return true
    }
    if(m.k!==9&&m.open&&moduleBlocked([{...m,open:false}],p.x,p.y,p.z,.4,1.7)){notice('Step clear of the door');return true}
    m.open=!m.open
    if(m.k===9)p.y=m.y+(m.open?6:0)
    rebuild(m);seal();notice(parts[m.k]+(m.open?' active':' closed'));return true
  }
  let clearance=(_m:Module)=>true
  function place(p:T.Vector3,notice:(s:string)=>void,remove=false){
    if(!on||!target)return
    const old=list.find(m=>slot(m)===slot(target))
    if(!remove&&(!old||!old.hp)&&!clearance(target)){notice('Clear the vehicle or obstruction');return}
    if(!remove&&old&&!old.hp&&moduleBlocked([{...old,hp:100}],p.x,p.y,p.z,.4,1.7)){notice('Move clear before repairs');return}
    if(remove&&old){list.splice(list.indexOf(old),1);old.hp=0;rebuild(old)}
    else if(old){old.hp=100;rebuild(old);notice('Restored '+parts[old.k])}
    else if(!remove){
      if(list.length>=4096){notice('Module storage full');return}
      const m={...target}
      list.push(m)
      if(blocked(p.x,p.y,p.z,.4,1.7)){list.pop();notice('Move clear of build site');return}
      rebuild(m)
    }
    seal();sound.play('servo','vehicles',.35)
  }
  return {floor,blocked,use,place,waterLevel,setClearance(fn:typeof clearance){clearance=fn},
    flow(sample:(x:number,y:number,z:number)=>number,transfer?:Transfer){
      if(floodRooms(list,sample,dry,transfer,m=>{
        rebuild(m)
        sound.play('aperture','vehicles',.6,1,new T.Vector3(m.x,m.y,m.z),45)
      }))surfaces()
    },
    get enabled(){return on},
    dry:(x:number,y:number,z:number)=>dry.has(label(Math.round(x/12)*12,Math.floor((y+.02)/6)*6,Math.round(z/12)*12)),
    damage(p:T.Vector3,radius:number){
      for(const m of list)if(m.hp&&Math.hypot(m.x-p.x,m.y-p.y,m.z-p.z)<radius){m.hp=0;rebuild(m)}
      seal()
    },
    key(code:string){
      if(code==='Digit5'){on=!on;ghost.visible=on;up=0;return true}
      if(!on)return false
      if(code==='KeyR')r=(r+1)%4
      else if(code==='BracketLeft'||code==='BracketRight')index=(index+(code==='BracketLeft'?parts.length-1:1))%parts.length
      else if(code==='PageUp'||code==='PageDown')up+=code==='PageUp'?6:-6
      else return false
      return true
    },
    update(p:T.Vector3,dir:T.Vector3,ground:(x:number,z:number,y:number)=>number){
      for(const [m,g] of pieces)g.visible=Math.abs(p.x-m.x)+Math.abs(p.z-m.z)<800&&Math.abs(p.y-m.y)<550
      if(!on)return ''
      const x=Math.round((p.x+dir.x*12)/12)*12,z=Math.round((p.z+dir.z*12)/12)*12
      const y=Math.ceil(Math.max(ground(x,z,p.y),p.y-4)/6)*6+up
      target={x,y,z,k:index,r,hp:100,open:false}
      const wall=side(index)
      ghost.scale.set(11.97,wall?6:.3,wall?.5:11.97)
      ghost.rotation.y=r*Math.PI/2
      ghost.position.set(x+(wall?6*ds[r][0]:0),y+(wall?3:index===2?6:0),z+(wall?6*ds[r][1]:0))
      return parts[index]+' • '+y+' m   [ ] Part   R Rotate   PgUp/Dn Height   Click Place / Repair   X Remove   5 Close'
    },
    save:()=>list,
    restore(items:Module[]=[]){
      for(const g of pieces.values()){scene.remove(g);g.traverse(o=>{if(o instanceof T.Mesh)o.geometry.dispose()})}
      pieces.clear();list=items;for(const m of list)if(m.k===6&&m.open){m.open=false;m.leaf=-1}on=ghost.visible=false;list.forEach(rebuild);seal()
    }}
}
