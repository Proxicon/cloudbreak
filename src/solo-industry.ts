import type {Vector3} from 'three'
import type {createWorld} from './world'
import type {Pose} from './cutter'
import type {Hit,Reading,RoadTree} from './prospect'
import {continueDeposit,harvestPulse,lunarBeams} from './harvest'
import type {Manifest} from './industry-ui'
import {industrySound} from './industry-audio'
import {control,moduleBlocked,slot,type Module,type Position} from './modules'
import {addStock,craft,items,forgeRecipe,stockText,transfer,MAX_STACK,manufactured,placeLight,type Stock,type Supplies} from './industry'
import {lightTarget,supported,type Helios,type LightOp} from './helios'
import {newYard,fit,deliver,funded,miningModifiers,takeCargo,yardSound,type YardView} from './shipyard'
import {activeSite,destination,newOutposts,ores,postBags,postBefore,postCanRemove,postCommand,postPlace,postRemove,postView,siteFor,tickOutposts,type Outposts,type PostContext} from './outpost'

export function soloIndustry(world:ReturnType<typeof createWorld>,p:Vector3,o:{
  planet:()=>number,vehicle:()=>string,station:()=>boolean,selected:()=>string,notice:(s:string)=>void,save:()=>void
  yardAccess:()=>{present:boolean,docked:boolean,board:boolean,seated:boolean}
  moonModules:()=>Module[],moonShip:()=>{x:number,y:number,z:number,landed:boolean,pad?:string|null}|undefined
  relics:()=>number[],board:(cargo:number[])=>void,commit:(supplies:Supplies,cargo:number[])=>Promise<boolean>
}){
  let stock:Stock={},stores:Record<string,Stock>={},time=0,active=false,planet=-1,nextScan=0,nextStone=0
  let yard=newYard(),writing=false
  const current=()=>yard.ships[yard.active]
  const label=(i:number)=>i?'Miner '+i:'Kestrel'
  const id=(i:number)=>i?'Miner-'+i:'Kestrel'
  function spawnMiner(target=yard){
    if(target.ships.length>=64)throw Error('Shipyard full')
    const serial=target.ships.length
    target.ships.push({gear:{},hold:{}})
    if(target===yard)active=true
    return label(serial)+' ready · board at Meridian'
  }
  function manifest():YardView{
    const {present,docked,seated,board}=o.yardAccess()
    const source=docked?id(yard.active):undefined
    return {present,board,source,solo:true,seated:seated?id(yard.active):undefined,
      hand:yard.hand,orders:[{owner:'solo',name:'My fleet',paid:yard.paid}],
      ships:yard.ships.map((h,i)=>({id:id(i),name:label(i),gear:h.gear,hold:h.hold,own:true,
        free:board,stowed:i!==yard.active,unload:i===yard.active&&docked}))}
  }
  // Save the complete next order, inventory and hull together. Never report
  // a successful debit or switch until the checkpoint is durable.
  async function order(op:string,d:Record<string,unknown>){
    if(writing)return 'Shipyard busy'
    const view=manifest()
    if(!view.present)return 'Dock at Meridian to use the shipyard'
    const i=view.ships.findIndex(h=>h.id===d.ship),h=view.ships[i]
    const next=structuredClone(yard),pack={...stock}
    let cargo=o.relics(),message=''
    if(op==='deliver'){
      if(d.ship&&!h?.unload)return 'Dock this ship before delivering'
      const n=deliver(next.paid,pack,h?next.ships[i].hold:undefined)
      if(!n)return 'No outstanding materials available'
      message='Delivered '+n+' ingots'+(funded(next.paid)?' · ready to construct':'')
    }else if(op==='construct'){
      if(!funded(next.paid))return 'Finish the material order'
      if(next.ships.length>=64)return 'Shipyard full'
      message=spawnMiner(next)
      next.paid={}
    }else if(op==='takeCargo'){
      if(!h?.unload||!takeCargo(pack,next.ships[i].hold,MAX_STACK))return 'Dock your ship and check pack space'
      message='Ore moved to pack'
    }else if(op==='fit'){
      const gear=d.ship==='hand'?next.hand:h&&(h.stowed||h.unload)?next.ships[i].gear:undefined
      if(!gear||!fit(gear,String(d.key),pack))return 'Check equipment and pack supplies'
      message=(h?.name??'Handheld')+' upgraded'
    }else if(op==='boardHull'&&view.board&&h){
      if(i!==next.active){
        next.ships[next.active].relics=cargo
        next.active=i
        cargo=next.ships[i].relics??[]
        delete next.ships[i].relics
      }
      message='Aboard '+h.name
    }else return 'Park your ship inside Meridian before switching'
    writing=true
    try{
      if(!await o.commit(supplies(pack,next),cargo))return 'Save failed · order and supplies unchanged'
      stock=pack;yard=next;active=true
    }catch{return 'Save failed · order and supplies unchanged'}
    finally{writing=false}
    if(op==='boardHull')o.board(cargo)
    industrySound(yardSound(op))
    return message
  }
  let scan:Reading[]|undefined,guide:Reading[]|undefined
  let lights:Helios[]=[],checked=-1
  const syncLights=()=>world.helios.sync(lights.filter(l=>l.planet===o.planet()))
  const editor=world.baseworks
  const crate=(uid:string)=>'crate-'+o.planet()+'-'+uid
  let posts:Outposts|undefined,nextPost=0
  // The live editor follows the player. Away from the Moon its parts are in
  // the same remembered world used by expedition saves and return flights.
  const moon=()=>o.planet()===7?editor.save():o.moonModules?.()??[]
  const outpostFlight=(key?:string)=>posts?destination(posts,moon(),'solo',key):undefined
  function context(automatic=false):PostContext{
    const ship=o.moonShip?.()
    const modules=moon()
    // Manual supply works beside a parked ship. Automation requires the
    // exact active pad recorded by the landing controller at touchdown.
    if(automatic&&ship?.landed){
      const pad=ship.pad&&modules.find(m=>m.uid===ship.pad&&m.k===14&&m.hp)
      ship.landed=!!pad&&ship.x===pad.x&&ship.z===pad.z&&Math.abs(ship.y-pad.y-.18)<.001
    }
    return {state:posts??newOutposts(),modules,actor:'solo',planet:o.planet(),pos:p,pack:stock,
      seated:!!o.vehicle?.(),crate:(uid,write=false)=>{
        const key='crate-7-'+uid
        return write?(stores[key]??={}):stores[key]
      },
      ships:ship?[{...ship,owner:'solo',id:id(yard.active),name:label(yard.active),hold:current().hold}]:[]}
  }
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
    if(v==='Kestrel')offer('locker-'+id(yard.active),label(yard.active)+' locker')
    else if(v)offer('locker-'+v,v+' locker')
    else for(const m of editor.save()){
      if(!m.hp||!m.uid||Math.hypot(m.x-p.x,m.y+1-p.y,m.z-p.z)>16)continue
      if(!visible(m,{x:m.x,y:m.y+1.4,z:m.z}))continue
      if(m.k===11)station=true
      if(m.k===12)offer(crate(m.uid),'Crate '+m.uid.slice(0,5))
    }
    return {stock,stores:available,station,scan,guide,yard:manifest(),hold:current().hold,outpost:postView(context())}
  }
  const bags=(at?:Module)=>{
    const c=o.selected()
    const list=[stock]
    if(o.planet()===7){
      const ctx=context(),old=at&&ctx.modules.find(m=>slot(m)===slot(at))
      const local=old?siteFor(ctx.state,old)===activeSite(ctx):at?.k!==13
      list.push(...postBags(ctx,local?'build':'craft',at))
    }
    // A lunar crate selection is for manual transfers only. Construction
    // can draw from linked output stores through postBags above.
    if(o.planet()!==7&&c&&stores[c]&&read().stores.some(s=>s.id===c))list.push(stores[c])
    return [...new Set(list)]
  }
  function execute(op:string,d:Record<string,unknown>={}){
    if(writing)return 'Shipyard busy'
    const state=read(),box=state.stores.find(s=>s.id===d.container)
    const deny=(msg:string)=>{industrySound('deny');return msg}
    if(op==='scanOre'){
      if(time<nextScan)return deny('Scanner charging')
      nextScan=time+1
      const tier=o.vehicle()==='Meridian'&&stock.orbitalScanner?3:o.vehicle()&&stock.vehicleScanner?2:1
      scan=world.prospect.scan(p,tier,time,!!stock.deepScanner,miningModifiers(o.vehicle()==='Kestrel'?current().gear:!o.vehicle()?yard.hand:undefined).scan)
      guide=world.prospect.guide(p,time)
      industrySound('scan')
      return scan.length+' signals nearby'
    }
    if(d.container&&!box)return deny('Storage out of reach')
    let message=''
    if(op==='outpost'){
      if(d.container)return deny('Choose a lunar facility')
      const ctx=context()
      try{message=postCommand(ctx,d)}catch(e){return deny((e as Error).message)}
      if(posts||ctx.state.sites.length||ctx.state.cargo.length||ctx.state.source.solo)posts=ctx.state
      industrySound(d.action==='upgrade'||d.action==='industrial'?'postUpgrade':d.action==='select'?'postBeacon':
        d.action==='unload'?'padCargo':'transfer',p)
    }else if(op==='craft'){
      const id=String(d.recipe)
      if(!state.station)return deny('Move closer to a forge')
      const recipe=forgeRecipe(id,d.boost===true)
      const list=[stock]
      if(o.planet()===7)list.push(...postBags(context(),'craft'))
      else if(box)list.push(box.stock)
      if(!recipe||!craft([...new Set(list)],id,true,d.boost===true))return deny('Check supplies and pack space')
      message='Made '+stockText(recipe.out)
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
  function collect(item:string,n:number,bag:Stock){
    if(!n)return
    addStock(bag,item,n);active=true
    industrySound('collect')
    o.notice('+'+n+' '+items[item].name+' · '+bag[item]+(bag===stock?' in pack':' in hold'))
  }
  let mining=false,felled=false
  function cut(pose:Pose,pressed:boolean,harvestOnly=false,expected?:Pick<Hit,'id'|'kind'>,interval?:number){
    if(pressed)mining=felled=false
    pose.harvest=undefined
    if(felled)return 'Release to select another target'
    const hit=world.prospect.target(pose,time)
    if(expected&&(hit?.id!==expected.id||hit.kind!==expected.kind))return 'Target no longer in sight'
    const ship=o.planet()===7&&pose.kind==='Kestrel'
    const bag=ship?current().hold:stock
    if(hit||harvestOnly)mining=true
    if(hit){
      if(o.planet()===7&&hit.shape.type==='shard'&&!expected)return 'Click the exposed deposit to lock'
      const room=MAX_STACK-(bag[hit.item]??0)
      if((!ship&&!hit.rock||hit.health===1)&&hit.amount>room)return ship?'Ship hold full':'Pack full'
      const result=world.strikeResource(hit,time)
      if(!result)return hit.rock?'Clear the fall zone':'Move closer'
      pose.harvest=harvestPulse(hit,result.falls?.[0],world.weatherTime?.()??time,interval)
      if(ship&&expected&&hit.shape.type==='shard'){
        result.amount+=lunarBeams(world.prospect,pose,pose.harvest,time,yard.active!==0,
          room-result.amount,other=>world.strikeResource(other,time))
      }
      if(expected)continueDeposit(world.prospect,pose,pose.harvest,time)
      active=true
      scan=guide=undefined
      const tree=hit.kind!=='ore'
      if(tree&&result.finished)felled=true
      if(hit.rock)industrySound(result.amount?'breakRock':'chipRock',hit,true,hit.item)
      else{
        industrySound(tree?'chop':'mine',hit)
        if(result.finished)industrySound(tree?'fell':'fracture',hit)
      }
      if(result.falls?.length)o.notice(expected?'Tracking the falling slab':'Rockfall · mine the fallen slab')
      collect(result.item,result.amount,bag)
      return 'cut'
    }
    if(mining)return 'Release and press again to dig'
    const action=world.excavate(pose)
    if(action==='cut'&&pose.strike&&time>=nextStone&&(bag.stone??0)<MAX_STACK){nextStone=time+.5;collect('stone',1,bag)}
    return action
  }
  editor.charge(bags,(action,m)=>{
    active=true
    industrySound(m.lunar&&action==='place'?'postBuild':action,m,true,m.material)
  },
    m=>(o.planet()!==7||postCanRemove(posts,m)&&!(m.k===14&&o.moonShip?.()?.pad===m.uid))&&
      (!m.uid||!Object.keys(stores[crate(m.uid)]??{}).length))
  editor.beforePlace?.(m=>{
    if(o.planet()!==7)return
    if(m.k===14&&m.uid&&o.moonShip?.()?.pad===m.uid)throw Error('Clear the landing pad first')
    postBefore(context(),m)
  })
  editor.onPlace?.(m=>{
    if(o.planet()!==7)return
    const ctx=context()
    postPlace(ctx,m)
    posts=ctx.state;active=true
  })
  editor.onRemove?.(m=>{if(o.planet()===7)postRemove(posts,m)})
  function supplies(pack=stock,fleet=yard):Supplies{
    // A recipe or building can spend the last stack before the crate is dismantled.
    const filled=Object.entries(stores).filter(([,bag])=>Object.keys(bag).length>0)
    return structuredClone({time,stock:pack,stores:Object.fromEntries(filled),yard:fleet,lights:lights.length?lights:undefined,outposts:posts})
  }
  const snapshot=()=>active?supplies():undefined
  return {read,execute,cut,nearby,order,snapshot,outpostFlight,
    get handGear(){return yard.hand},get gear(){return current().gear},get miner(){return yard.active!==0},
    get hold(){return current().hold},get stock(){return stock},get writing(){return writing},
    markChanged(){active=true},spawnMiner:()=>spawnMiner(),
    storedRelic:(index:number)=>yard.ships.some(h=>h.relics?.includes(index)),
    get lightCount(){return stock.helios??0},
    light({op,yaw,pitch}:{op:LightOp,yaw:number,pitch:number}){
      if(writing)return o.notice('Shipyard busy')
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
      if(posts&&dt>0&&!writing&&time+1e-8>=nextPost){
        nextPost=(Math.floor(time*2+1e-8)+1)/2
        // Jobs, holds and crates share the normal autosave, travel and pause
        // checkpoint. Avoid a full terrain clone for every half-second ingot.
        const ctx=context(true),ship=ctx.ships[0]
        const cargo=()=>ores.reduce((n,item)=>n+(ship.hold[item]??0),0)
        const before=planet===7&&ship?.landed?cargo():0
        if(tickOutposts(ctx,time)){
          active=true
          if(before&&cargo()<before)industrySound('padCargo',ship)
        }
      }
    },
    restore(value?:Supplies){
      const state=value&&structuredClone(value)
      yard=state?.yard??newYard()
      stock=state?.stock??{};stores=state?.stores??{};time=state?.time??0;active=!!state
      lights=state?.lights??[]
      posts=state?.outposts;nextPost=0
      nextStone=nextScan=0;scan=guide=undefined;planet=-1;world.industryTime(time)
    }}
}
