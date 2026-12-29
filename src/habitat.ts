import * as T from 'three'
import {ring,line,oval,panel,part,softCube,Ti,carbon,nickel,Au,ice,batch} from './forge'
import {moonParts,parts,side,gate,step,H,tread,ds,label,face,slot,sealRooms,floodRooms,moduleBlocked,moduleFloor,stationConflict,bounds,control,type Module,type Transfer} from './modules'
export {parts,floodRooms,moduleBlocked,type Module,type Transfer} from './modules'
import {outpostModel} from './outpost-model'
import {groundRange,tiers,type PostView} from './outpost'
import {fixedGrade,materials,spanParts,buildCost,hitModule,maxHP,spend,stockText,missing,total,fine,type Stock,type Span} from './industry'

function station(g:T.Group,bench:boolean){
  const accent=bench?0xffab51:0x61dab6
  panel(g,carbon,0,.17,0,3.2,.3,1.7)
  panel(g,bench?nickel:0x5c4130,0,.78,0,2.96,1.12,1.48)
  panel(g,carbon,0,1.32,0,3.24,.19,1.72)
  panel(g,Ti,0,1.44,0,3.14,.09,1.64,.04)
  for(const a of [-1,1]){
    for(const b of [-1,1]){
      panel(g,carbon,1.42*a,.79,b*.72,.26,1.37,.26)
      panel(g,Au,1.43*a,.84,b*.85,.13,1,.04,.015)
    }
    line(g,Ti,[[1.48*a,1,.4],[1.69*a,1,.35],[1.69*a,1,-.35],[1.48*a,1,-.4]],.044)
    panel(g,accent,0,1.25,a*.831,2,.046,.055,.02)
    if(!bench){
      for(let i=0;i<5;i++)panel(g,0x966342,0,.42+i*.174,a*.73,2.72,.16,.105,.012)
      for(const x of [-1,1])panel(g,Ti,x*.8,.79,a*.8,.16,1,.065,.03)
      panel(g,carbon,0,1.08,a*.85,.53,.42,.09)
      panel(g,accent,0,1.1,a*.91,.29,.07,.04)
    }
  }
  if(!bench)return
  // The forge has an offset circular crucible, vented door and hinged press.
  panel(g,carbon,-.62,.79,.75,1.22,.79,.1)
  for(let i=0;i<4;i++)panel(g,accent,-.62,.58+i*.14,.81,.98,.042,.03,.01)
  for(let i=0;i<3;i++)panel(g,Ti,.67,.55+i*.23,.77,.81,.05,.08)
  oval(g,carbon,-.59,1.52,0,.65,.17,.65)
  oval(g,accent,-.59,1.65,0,.47,.05,.47,true)
  ring(g,Au,-.59,1.64,0,.56,2).rotation.x=Math.PI/2
  for(const a of [-1,1])panel(g,nickel,.73,1.93,a*.47,.32,1.02,.2)
  panel(g,carbon,.72,2.39,0,.74,.28,1.23)
  const piston=new T.Group()
  panel(piston,Ti,0,-.22,0,.28,.48,.31)
  panel(piston,Au,0,-.41,0,.71,.15,.58)
  batch(piston);g.add(piston);piston.position.set(.73,2.37,0)
  g.userData.press=piston
}
function model(m:Module){
  const g=new T.Group(),k=m.k
  const block=(c:number,x:number,y:number,z:number,w:number,h:number,d:number)=>panel(g,c,x,y,z,w,h,d,.045)
  const grade=m.material&&materials[m.material],coat=grade?grade.color:Ti
  if(m.lunar&&k>=11)outpostModel(g,m)
  else if(k>=11){
    station(g,k===11)
    for(const x of [-1.31,1.31])for(const z of [-.62,.62]){
      block(carbon,x,-.24,z,.33,.66,.34);block(nickel,x,-.43,z,.42,.31,.45)
    }
  }
  else if(side(k)){
    if(grade)block(coat,0,-.27,-6,12,.57,.58)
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
    if(grade&&!door){
      const wood=['timber','hardwood','exotic'].includes(m.material!)
      const rows=wood?10:4
      for(let i=0;i<rows;i++){
        const tone=new T.Color(coat).multiplyScalar(.81+.17*Math.cos(i*7.41)).getHex()
        const y=(i+.5)*6/rows
        block(tone,0,y,-6,11.96,6/rows-.03,.58)
        if(wood)for(const a of [-1,1]){
          const x=Math.sin(i*11)*2
          line(g,coat,[[x-3,y,a*.296-6],[x-.6,y+.055,a*.296-6],[x+.3,y-.018,a*.296-6],[x+2,y,a*.296-6]],.011)
        }
      }
      for(const a of [-1,1])block(carbon,a*5.89,3,-6,.19,6,.72)
      if(m.hp<grade.hp)for(const a of [-1,1]){
        line(g,carbon,[[-.3,5.96,-6+a*.317],[0,4.2,-6+a*.317],[-.49,3.8,-6+a*.317],[.51,1.9,-6+a*.317]],.06,false,false)
        if(m.hp<grade.hp/2)line(g,carbon,[[0,4.2,-6+a*.319],[1.28,3.3,-6+a*.319],[2.1,3.55,-6+a*.319],[3.6,1,-6+a*.319]],.045,false,false)
      }
    }

  }else if(k===3){
    block(carbon,0,5.56,0,4,.3,1)
    if(m.lunar)part(g,ice,softCube,0,5.35,0,3.65,.1,.78,true)
    else{
      block(ice,0,5.35,0,3.65,.1,.78)
      g.add(new T.PointLight(ice,28,11));g.children[g.children.length-1].position.y=5
    }
  }else if(k===7||k===8){
    if(k===7)for(let i=0;i<24;i++)block(nickel,0,(i+1)*.25-.13,5.75-i*.5,5,.26,.51)
    else block(nickel,0,2.84,0,10,.3,Math.hypot(12,6)).rotation.x=Math.atan(.5)
  }else{
    const y=k===2?6:k===9&&m.open?6:tread(m)
    block(carbon,0,y-.3,0,11.98,.48,11.98)
    if(k===0&&grade){
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
        const tone=new T.Color(coat).multiplyScalar(1-.055*((i+3*j+5)%3)).getHex()
        block(tone,i*3.99,y-.06,j*3.99,3.96,.12,3.96)
      }
      for(const x of [-1,1])for(const z of [-1,1]){
        block(carbon,x*5.54,y-.027,z*5.48,.53,.065,.16)
        block(Au,x*5.54,y-.016,z*5.48,.33,.059,.077)
      }
    }else for(let i=-1;i<=1;i++)block(k===9?Au:grade?coat:nickel,i*3.99,y-.06,0,3.96,.12,11.96)
    if(k===9)for(const a of [-1,1])block(ice,a*5.75,3,0,.25,6,.25)
  }
  batch(g)
  g.position.set(m.x,m.y,m.z);g.rotation.y=m.r*Math.PI/2
  return g
}
  // Flood-fill rooms on the inside of intact, closed panels.
export function habitat(scene:T.Scene){
  let list:Module[]=[],index=0,r=0,up=0,on=false
  let moon=false,placed=(m:Module)=>{},removed=(m:Module)=>{},before=(m:Module)=>{}
  const names=()=>moon?moonParts:parts
  let site:PostView['site'],plants:PostView['machines']=[]
  const dry=new Set<string>(),pieces=new Map<Module,T.Group>()
  // Three caches lit programs by light count. A lamp entering the draw
  // distance during V descent must never recompile the whole scene.
  const bayLights=[new T.PointLight(ice,0,11),new T.PointLight(ice,0,11)]
  for(const light of bayLights){light.name='Lunar bay lamp';scene.add(light)}
  function illuminate(light:T.PointLight,m?:Module){
    light.intensity=m?28:0
    if(m)light.position.set(m.x,m.y+5,m.z)
  }
  // Repeated bays share their immutable buffers. Keep motion and lighting on
  // individual clones. Never build the whole settlement on the handoff frame.
  const templates=new Map<string,T.Group>(),pending=new Set<Module>()
  const release=(g:T.Group)=>g.traverse(o=>{if(o instanceof T.Mesh)o.geometry.dispose()})
  function lunarModel(m:Module){
    const hp=maxHP(m.material)
    const key=[m.k,m.material,m.open,m.leaf??0,m.hp<hp/2?2:m.hp<hp?1:0].join('/')
    let sample=templates.get(key)
    if(!sample){
      sample=model(m)
      sample.userData={}
      templates.set(key,sample)
    }
    const g=sample.clone()
    if(m.k===11)g.userData.press=g.getObjectByName('Ore press')
    if(m.k===13)g.userData.antenna=g.getObjectByName('Beacon antenna')
    g.position.set(m.x,m.y,m.z);g.rotation.y=m.r*Math.PI/2
    return g
  }
  const ghost=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color:ice,transparent:true,opacity:.27,depthWrite:false}))
  const obstruction=new T.Mesh(ghost.geometry,new T.MeshBasicMaterial({color:0xff572e,transparent:true,opacity:.58,depthWrite:false}))
  ghost.visible=obstruction.visible=false;scene.add(ghost,obstruction)
  let checking:Module|undefined
  const slots=new Map<string,Module>()
  function intersects(q:Module,part:Module){
    if(!q.hp)return false
    if(q.k>=11||part.k>=11)return stationConflict(q,part)
    if(Math.abs(q.x-part.x)>12||Math.abs(q.z-part.z)>12)return false
    const a=q.y+(q.k===2?6:0),b=part.y+(part.k===2?6:0)
    if(Math.abs(a-b)>=6)return false
    if(q.x===part.x&&q.z===part.z&&[7,8,9,11,12].includes(part.k)&&[7,8,9,11,12].includes(q.k))return true
    return slot({...q,y:-Number(q.k===2)*6})===slot({...part,y:-Number(part.k===2)*6})
  }
  let target:Module,material='timber',width=1,length=1,grab:Span|undefined,deltaX=0,deltaY=0
  let grabX=0,grabZ=0
  let supply:(at?:Module)=>Stock[]=()=>[],effect=(action:string,m:Module)=>{},canRemove=(_m:Module)=>true
  let pressStart=-1e4,shortcut=5
  function selection():Span{return grab??{...target,material,width,length}}
  function dimensions(){
    if(![0,1,2].includes(index))width=1
    if(index!==0&&index!==2)length=1
  }
  function configure(k:number,mat:string,w=1,h=1){
    if(!names()[k]||!Object.hasOwn(materials,mat))return
    index=k;material=mat;width=w;length=h;dimensions();on=true;grab=undefined;up=0
  }
  function preview(m:Span,p:T.Vector3){
    checking=undefined
    const plan=spanParts(m,moon),cost:Stock={},changes:{part:Module,old?:Module}[]=[]
    for(const part of plan){
      checking=part
      const old=slots.get(slot(part))
      if(!old&&list.some(q=>intersects(q,part)))throw Error('Clear the existing part first')
      if(old&&old.k!==part.k)throw Error('Another part occupies this space')
      if(Math.hypot(part.x-p.x,part.z-p.z)>72||Math.abs(part.y-p.y)>20)throw Error('Out of reach')
      if(!old?.hp&&!clearance(part))throw Error('Clear the site or change height')
      if(moduleBlocked([part],p.x,p.y,p.z,.4,1.7))throw Error('Step clear of the build site')
      before(old??part)
      const price=buildCost(part.k,part.material!,old,moon)
      for(const [k,n] of Object.entries(price))cost[k]=(cost[k]??0)+n
      changes.push({part,old})
    }
    checking=undefined
    if(list.length+changes.filter(q=>!q.old).length>4096)throw Error('Module storage full')
    const need=missing(supply(changes[0].old??plan[0]),cost)
    return {cost,changes,need}
  }
  function rebuild(m:Module){
    pending.delete(m)
    const old=pieces.get(m)
    if(old){scene.remove(old);if(!m.lunar)release(old);pieces.delete(m)}
    if(!m.hp)return
    const g=m.lunar?lunarModel(m):model(m);pieces.set(m,g);scene.add(g)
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
    slots.clear();for(const m of list)slots.set(slot(m),m)
    sealRooms(list,dry)
    locks=list.filter(m=>m.k===6&&m.hp)
    rooms.clear()
    for(const m of list)if(m.k===0)rooms.set(label(m.x,m.y,m.z),m)
    surfaces()
  }
  function roomAt(x:number,y:number,z:number){
    if(!rooms.size)return ''
    const i=Math.round(x/12)*12,j=Math.round(z/12)*12,h=Math.floor(y+.02)
    for(let n=0;n<6;n++){
      const k=label(i,h-n,j)
      if(rooms.has(k))return k
    }
    return ''
  }
  function waterLevel(x:number,y:number,z:number,ambient:number){
    for(const m of locks){
      const [a,b]=ds[m.r]
      if(y>=m.y&&y<m.y+5.5&&Math.abs(x-m.x-a*6)<1.65&&Math.abs(z-m.z-b*6)<1.65)
        return m.fill?m.y+m.fill:-10000
    }
    if(!rooms.size)return ambient
    const k=roomAt(x,y,z)
    const m=rooms.get(k)
    if(!m?.hp)return ambient
    if(m.fill==null)return dry.has(k)?-10000:ambient
    if(m.fill===6)return Math.max(ambient,m.y+6)
    return m.fill>0?m.y+m.fill:-10000
  }
  function floor(x:number,z:number,y:number){return moduleFloor(list,x,z,y)}
  function blocked(x:number,y:number,z:number,w:number,h:number){return moduleBlocked(list,x,y,z,w,h)}
  function use(p:T.Vector3,notice:(s:string)=>void,chosen?:Module){
    const m=chosen??list.find(m=>(gate(m.k)||m.k===9)&&control(m,p))
    if(!m||!list.includes(m)||!control(m,p)||!gate(m.k)&&m.k!==9)return false
    if(m.k===6){
      const [a,b]=ds[m.r],u=(p.x-m.x)*a+(p.z-m.z)*b-6
      const inChamber=Math.abs(u)<1.08&&Math.abs((p.x-m.x)*b-(p.z-m.z)*a)<1.3
      if(m.cycle){notice('Airlock cycling');return true}
      if(moduleBlocked([{...m,leaf:0}],p.x,p.y,p.z,.4,1.7)){notice('Step clear of the seal');return true}
      if(inChamber&&m.leaf){
        m.cycle=-m.leaf*6;m.leaf=0;notice('Airlock sealed • equalising')
      }else{
        m.leaf=m.leaf?0:u>0?1:-1
        notice(m.leaf?'Step inside • E Cycle':'Airlock secured')
      }
      m.open=false;rebuild(m);seal()
      effect(m.leaf?'doorOpen':'doorClose',{...m,...bounds(m)});return true
    }
    if(m.k!==9&&m.open&&moduleBlocked([{...m,open:false}],p.x,p.y,p.z,.4,1.7)){notice('Step clear of the door');return true}
    if(m.k===9&&moduleBlocked(list.filter(o=>o!==m),p.x,m.y+(m.open?0:6),p.z,.4,1.7)){notice('Clear the lift');return true}
    m.open=!m.open
    if(m.k===9)p.y=m.y+(m.open?6:0)
    effect(m.k===9?'rideLift':m.open?'doorOpen':'doorClose',{...m,...bounds(m)})
    rebuild(m);seal();notice(parts[m.k]+(m.k===9?m.open?' raised':' lowered':m.open?' open':' closed'));return true
  }
  let clearance=(_m:Module)=>true
  function place(p:T.Vector3,notice:(s:string)=>void,remove=false){
    if(!on||!target)return
    try{
      const picked=selection()
      if(remove){
        const old=list.find(m=>slot(m)===slot({...picked,open:false,hp:100}))
        if(!old)return
        if(!canRemove(old))throw Error(moon?'Empty storage and remove linked parts first':'Empty the crate first')
        removed(old)
        list.splice(list.indexOf(old),1);old.hp=0;rebuild(old);effect('dismantle',old)
      }else{
        const {cost,changes,need}=preview(picked,p)
        if(!spend(supply(changes[0].old??changes[0].part),cost))throw Error('Need '+stockText(need))
        for(const {part,old} of changes){
          if(old){
            old.material=part.material;old.hp=part.hp;rebuild(old)
          }else{
            if(moon||part.k===12||part.k===11)part.uid=crypto.randomUUID()
            list.push(part);placed(part);rebuild(part)
          }
        }
        effect(changes[0].old?'repair':'place',changes[0].part)
        notice((changes.length>1?changes.length+' × ':'')+names()[picked.k]+' · '+stockText(cost))
      }
      seal()
    }catch(e){notice((e as Error).message)}
    finally{grab=undefined}
  }
  return {floor,blocked,use,place,waterLevel,configure,selection,
    settings:()=>({k:index,material,width,length}),
    telemetry(view?:PostView){site=view?.site;plants=view?.machines??[]},
    get plants(){return plants},
    lunar(value:boolean){
      if(value===moon)return
      for(const light of bayLights)illuminate(light)
      site=undefined;plants=[]
      moon=value;index=0;material=moon?'stone':'timber';width=length=1;up=0;grab=undefined
    },
    onPlace(fn:typeof placed){placed=fn},onRemove(fn:typeof removed){removed=fn},beforePlace(fn:typeof before){before=fn},
    charge(source:typeof supply,sound:typeof effect,remove:typeof canRemove){supply=source;effect=sound;canRemove=remove},
    resources(source:typeof supply){supply=source},
    begin(){if(on&&target){grab=selection();grabX=grab.x;grabZ=grab.z;deltaX=deltaY=0}},
    drag(dx:number,dy:number){
      if(!grab)return false
      deltaX+=dx;deltaY+=dy
      if([0,1,2].includes(index))grab.width=Math.min(5,width+Math.floor(Math.abs(deltaX)/58))
      if(index===0||index===2)grab.length=Math.min(5,length+Math.floor(Math.abs(deltaY)/58))
      return true
    },
    cancel(){grab=undefined},
    get dragging(){return !!grab},
    press(){pressStart=performance.now()},
    setClearance(fn:typeof clearance){clearance=fn},
    flow(sample:(x:number,y:number,z:number)=>number,transfer?:Transfer){
      if(floodRooms(list,sample,dry,transfer,m=>{
        rebuild(m)
        effect('doorOpen',{...m,...bounds(m)})
      }))surfaces()
    },
    get target(){return target},
    get enabled(){return on},
    dry:(x:number,y:number,z:number)=>dry.has(roomAt(x,y,z)),
    damage(p:T.Vector3,radius:number){
      for(const m of list)if(m.hp&&Math.hypot(m.x-p.x,m.y-p.y,m.z-p.z)<radius&&hitModule(m,radius)){rebuild(m);effect(m.hp?'hit':'breach',m)}
      seal()
    },
    setShortcut(n:number){shortcut=n},
    key(code:string){
      if(code==='Digit5'){on=!on;grab=undefined;ghost.visible=on;obstruction.visible=false;up=0;return true}
      if(!on)return false
      if(grab)return true
      if(code==='KeyR')r=(r+1)%4
      else if(code==='BracketLeft'||code==='BracketRight')index=(index+(code==='BracketLeft'?names().length-1:1))%names().length
      else if(code==='PageUp'||code==='PageDown')up+=code==='PageUp'?6:-6
      else return false
      dimensions();return true
    },
    update(p:T.Vector3,dir:T.Vector3,ground:(x:number,z:number,y:number)=>number){
      const now=performance.now()/1000,age=now-pressStart/1000
      if(pending.size){
        const end=now*1000+2
        for(const m of pending){
          if(Math.abs(p.x-m.x)>3000||Math.abs(p.z-m.z)>3000)continue
          rebuild(m)
          if(performance.now()>=end)break
        }
      }
      let first:Module|undefined,second:Module|undefined,near=54,far=54
      for(const [m,g] of pieces){
        const distance=Math.hypot(p.x-m.x,p.y-m.y,p.z-m.z)
        const limit=m.k===14||m.k===13?2400:800
        g.visible=moon?distance<limit*(g.visible?1.05:.95):Math.abs(p.x-m.x)+Math.abs(p.z-m.z)<800&&Math.abs(p.y-m.y)<550
        if(!g.visible||distance>280)continue
        if(m.lunar&&m.k===3&&distance<far){
          if(distance<near){second=first;far=near;first=m;near=distance}
          else{second=m;far=distance}
        }
        if(g.userData.antenna)g.userData.antenna.rotation.y=now*1.1
        if(g.userData.press){
          const cycle=plants.some(q=>q.id===m.uid&&q.running)?now*2:age<1.6?age/.4:0
          g.userData.press.position.y=2.37-.23*Math.sin(cycle*Math.PI)**2
        }
      }
      illuminate(bayLights[0],first);illuminate(bayLights[1],second)
      if(!on)return ''
      const station=index>=11,pad=index===14,reach=pad?26:12
      let x=Math.round((p.x+dir.x*12)/12)*12,z=Math.round((p.z+dir.z*12)/12)*12
      if(station){
        // Hold and drag relative to the view to fine tune the footprint
        // without turning the camera. Quantise after rotating onto the grid.
        const len=Math.hypot(dir.x,dir.z)||1
        x=fine(grab?grabX-(deltaX*dir.z+deltaY*dir.x)/len/80:p.x+dir.x*reach)
        z=fine(grab?grabZ+(deltaX*dir.x-deltaY*dir.z)/len/80:p.z+dir.z*reach)
      }
      let bed=ground(x,z,p.y)
      if(pad)for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++)bed=Math.max(bed,ground(x+4.4*i,z+4.4*j,p.y+2))
      let level=(station?fine:Math.round)(Math.max(bed,p.y-4)),best=Infinity
      // Set a new bay on the nearest metre, then carry that level along a wall.
      for(const m of list){
        const span=Math.abs(m.x-x)+Math.abs(m.z-z)
        if(span>(pad?40:12)||Math.abs(m.y-p.y)>7)continue
        if(station){
          if(m.k===index&&!up){
            const box=bounds(m)
            if(Math.abs(m.x-x)<box.w&&Math.abs(m.z-z)<box.d&&Math.abs(m.y-p.y)<3.5){
              x=m.x;z=m.z;level=m.y;break
            }
          }
          if(pad||!m.hp||m.k!==0&&m.k!==2||Math.abs(m.x-x)>6||Math.abs(m.z-z)>6)continue
          const y=m.y+(m.k===2?6:0)
          if(Math.abs(y-p.y)<Math.min(best,3.5)){level=y;best=Math.abs(y-p.y)}
          continue
        }
        if(m.k>=11)continue
        const score=span+Math.abs(m.y-p.y)
        if(score<best&&(!span||m.y>=bed-.65&&m.y<=bed+2)){best=score;level=m.y}
      }
      const y=station?fine(level+up):level+up
      target={x,y,z,k:index,r,hp:100,open:false}
      if(grab&&station)Object.assign(grab,{x,y,z})
      const pick=selection(),wall=side(pick.k),w=pick.width??1,h=pick.length??1
      const [a,b]=ds[pick.r]
      ghost.visible=true
      ghost.scale.set(index>=11?3.2:11.97+12*(w-1),wall?6:index>=11?1.6:.3,wall?.5:index>=11?1.72:11.97+12*(h-1))
      if(pad)ghost.scale.set(44,.5,44)
      if(index===13)ghost.scale.set(3.2,8,3.2)
      ghost.rotation.y=pick.r*Math.PI/2
      ghost.position.set(pick.x+(wall?6*a:0)+6*(-b*(w-1)+a*(h-1)),pick.y+(wall?3:index===2?6:pad?-.07:index===13?4:index>=11?.8:tread({...target,material})),pick.z+(wall?6*b:0)+6*(a*(w-1)+b*(h-1)))
      let detail='',ok=false
      obstruction.visible=false
      const grade=fixedGrade(index,moon)||material
      try{
        const {need,cost,changes}=preview(pick,p);ok=!Object.keys(need).length
        const action=changes[0].old?'Refit':'Build'
        const bags=supply(changes[0].old??changes[0].part)
        detail=ok?action+' · '+stockText(cost)+' ('+total(bags,grade)+' available)':'Need '+stockText(need)
      }catch(e){
        detail=(e as Error).message
        if(checking&&w*h>1){
          obstruction.visible=true
          obstruction.rotation.copy(ghost.rotation)
          obstruction.scale.set(12,wall?6.05:.38,wall?.69:12)
          obstruction.position.set(checking.x+(wall?6*a:0),ghost.position.y,checking.z+(wall?6*b:0))
        }
      }
      ghost.material.color.setHex(ok?ice:0xff7459)
      const size=station?' · '+x.toFixed(2)+', '+z.toFixed(2)+' m · Drag 5 cm':w*h>1?' · '+w*12+(h>1?' × '+h*12:'')+' m':''
      const coverage=site?' · '+site.name+' '+Math.round(groundRange(site,pick))+'/'+tiers[site.tier]+' m':''
      return (ok?'✓ ':'× ')+materials[grade].name+' '+names()[index]+size+coverage+' · '+detail+'   I Kit · R Rotate · PgUp/Dn · Drag · X Remove · '+shortcut+' Close'
    },
    save:()=>list,
    restore(items:Module[]=[],keep=false){
      for(const light of bayLights)illuminate(light)
      for(const [m,g] of pieces){scene.remove(g);if(!m.lunar)release(g)}
      pending.clear();pieces.clear()
      if(templates.size>64){templates.forEach(release);templates.clear()}
      list=items
      for(const m of list)if(m.k===6&&m.open){m.open=false;m.leaf=-1}
      if(!keep){on=ghost.visible=obstruction.visible=false;grab=undefined}
      for(const m of list)if(m.lunar&&m.hp)pending.add(m);else rebuild(m)
      seal()
    }}
}
