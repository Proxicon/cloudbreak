// Phase 7. All sound, including menu feedback, leaves through one master.
import {preview} from './deployment.js'
export const defaults = {music:.65,vehicles:.78,environment:.83,combat:.74,interface:.86}
export type Bus = keyof typeof defaults
type Point={x:number,z:number,y?:number}
type Clip={files:string[],loop:boolean,score:boolean}
type Voice={key:string,file:string,bus:Bus,source:AudioBufferSourceNode,level:GainNode,pan:StereoPannerNode,
  filter:BiquadFilterNode,dying:boolean,mark:number}
const root='./audio/phase-7/', storeKey=preview?'flood-preview-mix-v1':'gelatin-mix-v1', budget=96*1048576
const common='menu click firecatch firebrush fireout firequench roadlight step grass steel paddle spark laser pulse splash scan rain thunder packfire packburn packbrake fanstart fanhover flyby vectorwash fanstop rampdrive fieldrise fieldhold fielddrop lampswitch rainfall iceburst packwater rockburst oreland packstep cruiserush runshift'.split(' ')
common.push('baylink','lunarLock','lunarBurn','lunarIgnite','lunarBrake','lunarArrive','lunarRecall','wingbump','warp','skyflare','landing','arrive','rift','shield')
const clamp=(x:number)=>Math.min(1,Math.max(0,x))
const size=(b:AudioBuffer)=>b.numberOfChannels*b.length*4
function mix(){
  const levels={...defaults}
  let previous=.4
  try{
    const prior=!preview&&localStorage.getItem('cloudbreak-mix-v1')
    if(prior&&!localStorage.getItem(storeKey))localStorage.setItem(storeKey,prior)
    const x=JSON.parse(localStorage.getItem(storeKey)||'{}')
    for(const k of Object.keys(levels) as Bus[])if(Number.isFinite(x[k]))levels[k]=clamp(x[k])
    if(x.previous>0&&x.previous<=1)previous=+x.previous
  }catch{}
  const save=()=>{try{localStorage.setItem(storeKey,JSON.stringify({...levels,previous}))}catch{}}
  let ctx:AudioContext|undefined,master:GainNode,volume=.4,duckUntil=0,active=false
  let drawing=false,drawFrame=-1
  const channels={} as Record<Bus,GainNode>
  const cache=new Map<string,AudioBuffer>(),loading=new Map<string,Promise<AudioBuffer|undefined>>()
  const failed=new Set<string>(), next=new Map<string,number>(), times=new Map<string,number>()
  const live=new Set<Voice>(), loops=new Map<string,Voice>()
  const pendingWarm=new Set<string>()
  const events:{key:string,file:string,bus:Bus,time:number,delay:number}[]=[]
  let index:Record<string,Clip>={},catalog:Promise<void>|undefined
  let epoch=0,mark=0,world=-1,wet=0,bytes=0,peakBytes=0,peak=0,charge=0
  let projectile:Point|undefined,charged=false
  let eye:Point={x:0,z:0},rx=1,rz=0
  function warn(file:string){
    if(!failed.has(file))console.warn('Optional audio unavailable',file)
    failed.add(file)
  }
  function trim(extra=0){
    for(const [file,b] of cache){
      if(bytes+extra<=budget)break
      if([...live].some(v=>v.file===file))continue
      bytes-=size(b);cache.delete(file)
    }
  }
  function load(file:string){
    const hit=cache.get(file)
    if(hit){cache.delete(file);cache.set(file,hit);return Promise.resolve(hit)}
    if(!ctx||failed.has(file))return Promise.resolve(undefined)
    const pending=loading.get(file)
    if(pending)return pending
    const job=fetch(root+file).then(r=>{if(!r.ok)throw Error();return r.arrayBuffer()})
      .then(data=>ctx!.decodeAudioData(data)).then(b=>{
        trim(size(b))
        if(bytes+size(b)>budget)return
        cache.set(file,b);bytes+=size(b);peakBytes=Math.max(peakBytes,bytes)
        return b
      }).catch(()=>{warn(file);return undefined}).finally(()=>loading.delete(file))
    loading.set(file,job)
    return job
  }
  function warm(keys:string[]){
    // A pilot can choose a tool while the first bank request is in flight.
    if(!index.menu){for(const key of keys)pendingWarm.add(key);return}
    for(const key of keys)for(const f of index[key]?.files||[])void load(f)
  }
  function gains(){
    if(!ctx)return
    const t=ctx.currentTime
    master.gain.setTargetAtTime(volume*1.6,t,.012)
    for(const k of Object.keys(channels) as Bus[]){
      const soft=t<duckUntil&&levels.interface*volume>0&&k!=='interface'
      const recess=drawing&&k==='environment'&&levels.combat>0
      channels[k].gain.setTargetAtTime(levels[k]*(soft?.55:recess?.56:1),t,soft||recess?.035:.14)
    }
  }
  function unlock(){
    if(typeof AudioContext==='undefined')return
    if(!ctx){
      try{ctx=new AudioContext({latencyHint:'interactive'})}catch{return}
      master=ctx.createGain()
      const limiter=ctx.createDynamicsCompressor()
      limiter.threshold.value=-10;limiter.knee.value=8;limiter.ratio.value=10
      limiter.attack.value=.003;limiter.release.value=.2
      master.connect(limiter).connect(ctx.destination)
      for(const k of Object.keys(levels) as Bus[]){
        channels[k]=ctx.createGain();channels[k].gain.value=levels[k];channels[k].connect(master)
      }
      master.gain.value=volume*1.6
      catalog=fetch(root+'bank.json',{cache:'no-cache'}).then(r=>r.json()).then(data=>{
        if(data.version!==7)throw Error()
        index=data.cues;warm([...common,'jetsurge','roadgate','wheelstart','pwrstart','trackbrake',...pendingWarm])
        pendingWarm.clear()
      }).catch(()=>warn('bank.json'))
      ctx.onstatechange=()=>{if(ctx?.state!=='running')clear()}
    }
    if(ctx.state!=='running')void ctx.resume().catch(()=>{})
  }
  function retire(v:Voice,fade=.08){
    if(!ctx||v.dying)return
    v.dying=true
    v.level.gain.setTargetAtTime(0,ctx.currentTime,fade/4)
    v.source.stop(ctx.currentTime+fade)
  }
  function clear(){
    drawing=false;drawFrame=-1
    epoch++;loops.clear();times.clear();charge=0;duckUntil=0;theme=undefined;musicAt=0;gains()
    for(const v of live)retire(v,.04)
  }
  function setVolume(n:number){
    volume=Number.isFinite(n)?clamp(n):.4
    if(volume&&previous!==volume){previous=volume;save()}
    if(!volume)clear()
    gains()
  }
  function set(k:Bus,value:number){
    levels[k]=clamp(value);save();gains()
    if(!levels[k])for(const v of live)if(v.bus===k)retire(v,.05)
  }
  function position(p?:Point,range=80){
    if(!p)return [1,0]
    const x=p.x-eye.x,z=p.z-eye.z,d=Math.hypot(x,z,(p.y??0)-(eye.y??0))
    return [clamp(1-d/range)**1.55,Math.max(-.94,Math.min(.94,(rx*x+rz*z)/Math.max(5,d)))]
  }
  function tune(v:Voice,g:number,rate:number,pan:number,ext:boolean,fade:number){
    const t=ctx!.currentTime,depth=ext?wet:0
    v.level.gain.setTargetAtTime(g*(1-depth*.45),t,fade)
    v.pan.pan.setTargetAtTime(pan,t,.065)
    v.source.playbackRate.setTargetAtTime(rate,t,.1)
    v.filter.frequency.setTargetAtTime(19900*Math.pow(.042,depth),t,.09)
    v.mark=mark
  }
  function start(key:string,file:string,b:AudioBuffer,bus:Bus,g:number,rate:number,pan:number,ext:boolean,loop:boolean,requested:number){
    if(!ctx||ctx.state!=='running'||live.size>=(bus==='interface'?32:28))return
    const source=ctx.createBufferSource(),level=ctx.createGain(),filter=ctx.createBiquadFilter(),panner=ctx.createStereoPanner()
    source.buffer=b;source.loop=loop;source.playbackRate.value=rate
    filter.type='lowpass';filter.Q.value=-3;filter.frequency.value=19900*Math.pow(.042,ext?wet:0)
    level.gain.value=0;panner.pan.value=pan
    source.connect(filter).connect(panner).connect(level).connect(channels[bus])
    const v:Voice={source,key,file,bus,level,filter,pan:panner,mark,dying:false}
    live.add(v);peak=Math.max(peak,live.size)
    source.onended=()=>{
      live.delete(v);source.disconnect();filter.disconnect();panner.disconnect();level.disconnect()
      if(theme===v)theme=undefined
      if(bus==='music'&&index[key]?.score){const old=cache.get(file);if(old){cache.delete(file);bytes-=size(old)}}
    }
    tune(v,g,rate,pan,ext,loop?.14:bus==='music'?.35:.002)
    source.start()
    events.push({key,file,bus,time:performance.now(),delay:performance.now()-requested})
    if(events.length>120)events.shift()
    return v
  }
  // Never queue a late action across a pause, mute or planet change.
  function play(key:string,bus:Bus='interface',g=.58,rate=1,p?:Point,range=110,limit=.09,alert=false){
    if(!ctx||!volume||!levels[bus]||(!active&&bus!=='interface')||document.hidden)return
    const id=bus+key,t=ctx.currentTime,tag=epoch,request=performance.now()
    if(t-(times.get(id)??-100)<limit)return
    const [gain,pan]=position(p,range)
    if(gain*g<.006)return
    times.set(id,t)
    async function fire(){
      if(!index.menu)await catalog
      const list=index[key]?.files
      const i=next.get(key)??0
      let file=list?.[i]
      if(list)next.set(key,(i+1)%list.length)
      let b=file&&(cache.get(file)??await load(file))
      if(!b&&bus==='interface'){
        file=(key==='menu'?index.click:index.menu)?.files[0];b=file&&(cache.get(file)??await load(file))
      }
      if(!ctx||!b||tag!==epoch||!volume||!levels[bus]||document.hidden||performance.now()-request>350)return
      const v=start(key,file,b,bus,gain*g,rate,pan,!!p||bus==='combat',false,request)
      if(v&&alert&&bus==='interface'){duckUntil=ctx.currentTime+.62;gains()}
    }
    void fire()
  }
  function bed(key:string,bus:Bus,g:number,rate=1,p?:Point,range=115,ext=!!p,slot=key){
    if(!active||!ctx||!volume||!levels[bus]||g<.006)return
    // Give only the local cutter room over wind and rain while it has a lock.
    if(key==='fluxfield'&&!p)drawFrame=mark
    const [atten,pan]=position(p,range)
    if(atten*g<.006)return
    let v=loops.get(slot)
    if(v&&!v.dying&&v.key===key){tune(v,atten*g,rate,pan,ext,.085);return}
    const file=index[key]?.files[0]
    if(!file)return
    const b=cache.get(file)
    if(!b){void load(file);return}
    v=start(key,file,b,bus,atten*g,rate,pan,ext,true,performance.now())
    if(v)loops.set(slot,v)
  }
  let theme:Voice|undefined,musicAt=0,destination='',phrase='',alt=false,flight=0
  function score(name:string,flying:boolean,diving:boolean,dt:number){
    if(!ctx||!active)return
    const t=ctx.currentTime
    if(name!==destination){
      if(theme)retire(theme,1.6)
      destination=name;theme=undefined;alt=false;musicAt=t+1.35;flight=0
    }
    if(!volume||!levels.music)return
    flight=flying?Math.min(6,flight+dt):Math.max(0,flight-dt*2)
    if(theme){tune(theme,diving?.24:.42+flight*.02,1,0,false,.8);return}
    if(t<musicAt-2)return
    phrase=destination+(alt?'b':'')
    const file=index[phrase]?.files[0]
    if(!file)return
    const b=cache.get(file)
    if(!b){if(failed.has(file)){alt=!alt;musicAt=t+5}else void load(file);return}
    if(t<musicAt)return
    theme=start(phrase,file,b,'music',.4,1,0,false,false,performance.now())
    if(theme){alt=!alt;musicAt=t+b.duration+15+Math.random()*25}
  }
  function begin(n:number,point:Point,rightX:number,rightZ:number,depth:number,guided=false){
    // Keep the ship and its mixer voices through a continuous approach.
    // The normal end-of-frame sweep still retires sounds left on the surface.
    if(n!==world){if(world!==-1&&!guided)clear();world=n}
    mark++;eye=point;rx=rightX;rz=rightZ;wet=clamp(depth)
    if(ctx&&duckUntil&&ctx.currentTime>=duckUntil){duckUntil=0;gains()}
    if(projectile)bed('orbrush','combat',.24,1.03,projectile,380,true,'trail')
    if(charge>=1&&!charged)play('click','combat',.41,1.13)
    charged=charge>=1
    if(charge>0)bed('whine','combat',.22+.25*charge,.7+charge*.41)
  }
  function end(){
    if(drawing!==(drawFrame===mark)){drawing=drawFrame===mark;gains()}
    for(const [id,v] of loops)if(v.mark!==mark||v.dying||!live.has(v)){retire(v,.24);loops.delete(id)}
  }
  function shot(kind:string,power=1){
    const rate=({base:1.04,fortress:.82,nova:.62,rail0:1.28,rail1:.71,rail2:1.42,ship:1.13,titan:1.22,heavy:.92} as Record<string,number>)[kind]
    if(kind==='hand'){play('laser','combat',.68,1.15);return}
    if(kind==='flare'){play('flare','combat',.78);return}
    play('pulse','combat',.68+.23*power,rate||1)
    if(['nova','rail1','heavy'].includes(kind))play('boom','combat',.38,.88)
    if(['rail2','ship','titan'].includes(kind))play('laser','combat',.47,kind==='ship'?.77:1.26)
  }
  function impact(p:Point,water:boolean,r:number){
    if(water)play('splash','combat',r>20?1:.55,r>20?.85:1.34,p,900)
    else play(r<10?'spark':'debris','combat',.76,r>60?.8:1,p,760)
    if(r>15)play('blast','combat',r>65?1:.79,r>65?.77:1,p,1300,.2)
  }
  // Each committed transfer has two locations. Keep the downhill gravel at
  // the deposit, and never start a permanent water loop from a single event.
  function erosion(bank:Point,deposit:Point,volume:number){
    if(!Number.isFinite(volume)||volume<=0)return
    const load=clamp(Math.sqrt(volume)/2)
    play('bankrun','environment',.31+load*.25,1.08-load*.23,bank,95,1.8)
    play('bankmud','environment',.35+load*.27,1.14-load*.27,bank,62,1.1)
    play('bankdrift','environment',.36+load*.28,1.08-load*.24,deposit,75,1.3)
  }
  return {levels,set,flight(p?:Point){projectile=p},get previous(){return previous},unlock,play,bed,begin,end,score,shot,impact,erosion,warm,clear,setVolume,
    soundStart(){unlock();active=true},suspend(){active=false;clear()},dispose(){clear();void ctx?.close()},
    charge(n:number){charge=n},ready:()=>[...loops.keys()],
    report:()=>({levels,volume,active,world,theme:theme?.key,destination,musicAt,bytes,peakBytes,peak,voices:live.size,
      loops:[...loops.keys()],failed:[...failed],events:[...events],state:ctx?.state})
  }
}
export const sound=mix()
