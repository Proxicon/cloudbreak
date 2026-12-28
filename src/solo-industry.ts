import type {Vector3} from 'three'
import type {createWorld} from './world'
import type {Pose} from './cutter'
import type {Reading,RoadTree} from './prospect'
import {harvestPulse} from './harvest'
import type {Manifest} from './industry-ui'
import {industrySound} from './industry-audio'
import {control,moduleBlocked,type Module,type Position} from './modules'
import {addStock,craft,items,recipes,stockText,transfer,MAX_STACK,manufactured,placeLight,type Stock,type Supplies} from './industry'
import {lightTarget,supported,type Helios,type LightOp} from './helios'

export function soloIndustry(world:ReturnType<typeof createWorld>,p:Vector3,o:{
  planet:()=>number,vehicle:()=>string,station:()=>boolean,selected:()=>string,notice:(s:string)=>void,save:()=>void
}){
  let stock:Stock={},stores:Record<string,Stock>={},time=0,active=false,planet=-1,nextScan=0,nextStone=0
  let scan:Reading[]|undefined,guide:Reading[]|undefined
  let lights:Helios[]=[],checked=-1
  const syncLights=()=>world.helios.sync(lights.filter(l=>l.planet===o.planet()))
  const editor=world.baseworks
  const crate=(uid:string)=>'crate-'+o.planet()+'-'+uid
  function visible(m:Module,to:Position){
    const n=Math.ceil(Math.hypot(to.x-p.x,to.y-p.y,to.z-p.z)*4)
    const others=editor.save().filter(q=>q!==m&&q.hp&&Math.abs(q.x-p.x)<25&&Math.abs(q.z-p.z)<25)
    for(let i=1;i<n;i++){
      const t=i/n,x=p.x+(to.x-p.x)*t,y=p.y+1.45+(to.y-p.y-1.45)*t,z=p.z+(to.z-p.z)*t
      if(world.caves.solid(x,y,z)||moduleBlocked(others,x,y,z,.01,.04))return false
    }
    return true
  }
  function nearby(yaw:number){
    let best:{part:Module,score:number,label:string,store?:string}|undefined
    for(const part of editor.save()){
      const point=control(part,p,yaw)
      if(!point||best&&best.score<=point.score||!visible(part,point))continue
      best={part,score:point.score,label:point.label,store:part.k===12&&part.uid?crate(part.uid):undefined}
    }
    return best
  }
  function read():Manifest{
    const available:Manifest['stores']=[]
    let station=o.station()
    const v=o.vehicle()
    function offer(id:string,name:string){available.push({id,name,stock:stores[id]??{}})}
    if(v)offer('locker-'+v,v+' locker')
    else for(const m of editor.save()){
      if(!m.hp||!m.uid||Math.hypot(m.x-p.x,m.y+1-p.y,m.z-p.z)>16)continue
      if(!visible(m,{x:m.x,y:m.y+1.4,z:m.z}))continue
      if(m.k===11)station=true
      if(m.k===12)offer(crate(m.uid),'Crate '+m.uid.slice(0,5))
    }
    return {stock,stores:available,station,scan,guide}
  }
  const bags=()=>{
    const c=o.selected()
    return c&&stores[c]&&read().stores.some(s=>s.id===c)?[stock,stores[c]]:[stock]
  }
  function execute(op:string,d:Record<string,unknown>={}){
    const state=read(),box=state.stores.find(s=>s.id===d.container)
    const deny=(msg:string)=>{industrySound('deny');return msg}
    if(op==='scanOre'){
      if(time<nextScan)return deny('Scanner charging')
      nextScan=time+1
      const tier=o.vehicle()==='Meridian'&&stock.orbitalScanner?3:o.vehicle()&&stock.vehicleScanner?2:1
      scan=world.prospect.scan(p,tier,time,!!stock.deepScanner)
      guide=world.prospect.guide(p,time)
      industrySound('scan')
      return scan.length+' signals nearby'
    }
    if(d.container&&!box)return deny('Storage out of reach')
    let message=''
    if(op==='craft'){
      const id=String(d.recipe)
      if(!state.station)return deny('Move closer to a forge')
      if(!craft(box?[stock,box.stock]:[stock],id,true))return deny('Check supplies and pack space')
      message='Made '+stockText(recipes[id].out)
      editor.press();industrySound(manufactured(id)?'craft':'smelt',p)
    }else if(op==='transferStock'&&box){
      const item=String(d.item),n=Number(d.amount)
      if(!transfer(d.take?box.stock:stock,d.take?stock:box.stock,item,n))return deny('Check the quantity')
      if(Object.keys(box.stock).length)stores[box.id]=box.stock
      else delete stores[box.id]
      industrySound('transfer');message=(d.take?'Took ':'Stored ')+n+' '+items[item].name
    }else return deny('Storage unavailable')
    active=true;o.save();return message
  }
  function collect(item:string,n:number){
    if(!n)return
    addStock(stock,item,n);active=true
    industrySound('collect')
    o.notice('+'+n+' '+items[item].name+' · '+stock[item]+' in pack')
  }
  let mining=false,felled=false
  function cut(pose:Pose,pressed:boolean,harvestOnly=false){
    if(pressed)mining=felled=false
    pose.harvest=undefined
    if(felled)return 'Release to select another target'
    const hit=world.prospect.target(pose,time)
    if(hit||harvestOnly)mining=true
    if(hit){
      if((!hit.rock||hit.health===1)&&(stock[hit.item]??0)+hit.amount>MAX_STACK)return 'Pack full'
      const result=world.strikeResource(hit,time)
      if(!result)return hit.rock?'Clear the fall zone':'Move closer'
      pose.harvest=harvestPulse(hit)
      active=true
      scan=guide=undefined
      const tree=hit.kind!=='ore'
      if(tree&&result.finished)felled=true
      if(hit.rock)industrySound(result.amount?'breakRock':'chipRock',hit,true,hit.item)
      else{
        industrySound(tree?'chop':'mine',hit)
        if(result.finished)industrySound(tree?'fell':'fracture',hit)
      }
      if(result.falls?.length)o.notice('Rockfall · mine the fallen slab')
      collect(result.item,result.amount)
      return 'cut'
    }
    if(mining)return 'Release and press again to dig'
    const action=world.excavate(pose)
    if(action==='cut'&&pose.strike&&time>=nextStone&&(stock.stone??0)<MAX_STACK){nextStone=time+.5;collect('stone',1)}
    return action
  }
  editor.charge(bags,(action,m)=>{active=true;industrySound(action,m,true,m.material)},
    m=>!m.uid||!Object.keys(stores[crate(m.uid)]??{}).length)
  return {read,execute,cut,nearby,
    get lightCount(){return stock.helios??0},
    light({op,yaw,pitch}:{op:LightOp,yaw:number,pitch:number}){
      const target=lightTarget(p,o.planet(),yaw,pitch,lights,world.caves.solid,world.rock)
      if(target?.op!==op)return o.notice('Aim at exposed rock or a light within 24 m')
      const {light:l,eye}=target
      if(op==='mountLight'&&world.protectedSite(l.x,l.z))return o.notice('Protected landing area or rail line')
      const n=Math.ceil(Math.hypot(l.x-eye.x,l.y-eye.y,l.z-eye.z)*8)
      for(let i=1;i<n;i++){
        const t=i/n
        if(editor.blocked(eye.x+(l.x-eye.x)*t,eye.y+(l.y-eye.y)*t,eye.z+(l.z-eye.z)*t,.03,.06))
          return o.notice('Clear the line of sight')
      }
      let message
      try{message=placeLight(stock,lights,op,l)}
      catch(e){industrySound('deny');return o.notice((e as Error).message)}
      syncLights()
      industrySound(op,l)
      active=true;o.notice(message);o.save()
    },
    roadTrees:(x:number,z:number,r:number)=>world.prospect.roadTrees(x,z,r,time),
    flatten(tree:RoadTree,angle:number){
      if(!world.prospect.flattenTree(tree,angle,time))return false
      // Even a pilot without any inventory needs the saved regrowth clock.
      active=true
      scan=guide=undefined
      return true
    },
    yard(place:()=>boolean){
      if(!stock.stone){o.notice('Collect stone with 4 first');industrySound('deny');return false}
      if(!place())return false
      addStock(stock,'stone',-1);active=true;industrySound('place',p);o.save();return true
    },
    step(dt:number){
      if(planet!==o.planet()){
        planet=o.planet();scan=guide=undefined;checked=-1
        world.helios.arm(false);syncLights()
      }
      if(lights.length&&checked!==world.terrainVersion()){
        checked=world.terrainVersion()
        let removed=false
        for(let i=lights.length-1;i>=0;i--){
          const l=lights[i]
          if(l.planet!==planet||supported(l,world.rock)||!addStock(stock,'helios',1))continue
          lights.splice(i,1)
          industrySound('recoverLight',l);removed=true
        }
        if(removed){syncLights();o.notice('Detached Helios returned to pack')}
      }
      time+=dt;world.industryTime(time)
      if(world.prospect.step(time)||world.prospect.movingOre)active=true
    },
    snapshot():Supplies|undefined{
      if(!active)return
      // A recipe or building can spend the last stack before the crate is dismantled.
      const filled=Object.entries(stores).filter(([,bag])=>Object.keys(bag).length>0)
      return structuredClone({time,stock,stores:Object.fromEntries(filled),lights:lights.length?lights:undefined})
    },
    restore(value?:Supplies){
      const state=value&&structuredClone(value)
      stock=state?.stock??{};stores=state?.stores??{};time=state?.time??0;active=!!state
      lights=state?.lights??[]
      nextStone=nextScan=0;scan=guide=undefined;planet=-1;world.industryTime(time)
    }}
}
